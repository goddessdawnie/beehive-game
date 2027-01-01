-- Shared task pull: source selection stays inside the current owner-locked
-- exchange. Only the trusted Edge adapter may reserve/finish a generated menu.
-- Existing offers/receipts remain intact; no new task until explicit redemption.
ALTER TABLE bee.play_task_batches ADD COLUMN pull_slots integer[],
 ADD COLUMN pull_started_at timestamptz;
ALTER TABLE bee.play_task_offers DROP CONSTRAINT gem_vault_task_offers_source_check,
 ADD CONSTRAINT play_task_offers_source_check CHECK(source IN ('task','possibility','generated')),
 ADD COLUMN detail text, ADD COLUMN category text, ADD COLUMN source_updated_at timestamptz;
CREATE FUNCTION bee.task_pull_slots(p_mode text,p_slots integer[]) RETURNS integer[]
LANGUAGE sql VOLATILE SET search_path='' AS $$
 SELECT coalesce(array_agg(s ORDER BY s),'{}'::integer[]) FROM unnest(p_slots) s
 WHERE p_mode='generated' OR (p_mode='mixed' AND random()<0.30)
$$;
-- One live candidate pool: existing excludes creative; generated can use them
-- and may choose any small eligible source or invent a new task.
CREATE FUNCTION bee.task_pull_candidates(p_owner uuid,p_pref text,p_policy text,p_mode text)
RETURNS TABLE(source text,source_id uuid,title text,difficulty text,source_updated_at timestamptz,
 priority integer,category text,notes text)
LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT c.*,coalesce(t.task_category,a.category,'other'),coalesce(t.instructions,a.notes)
 FROM bee.play_task_candidates(p_owner,p_pref,'boost') c
 LEFT JOIN public.tasks t ON c.source='task' AND t.id=c.source_id AND t.owner_id=p_owner
 LEFT JOIN public.activity_catalog a ON c.source='possibility' AND a.id=c.source_id AND a.owner_id=p_owner
 WHERE p_mode IN ('existing','generated')
 AND (p_mode='generated' OR lower(btrim(coalesce(t.task_category,(SELECT category FROM public.activity_catalog z WHERE z.id=t.activity_id AND z.owner_id=p_owner),a.category,'')))<>'creative')
 AND (p_policy='boost' OR (p_policy='quote' AND length(c.title) BETWEEN 4 AND 60
  AND c.title ~ '^[[:alpha:][:digit:] .,''!?()&/-]+$'
  AND CASE c.source WHEN 'task' THEN bee.play_task_available(t,'Anywhere','cryptogram')
     ELSE a.property IS NULL OR a.property='Both' END))
$$;
REVOKE ALL ON FUNCTION bee.task_pull_slots(text,integer[]),bee.task_pull_candidates(uuid,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION bee.play_task_pick_boost(p_owner uuid,p_pref text,p_count integer,p_exclude_game text,p_exclude_instance text)
RETURNS TABLE(source text,source_id uuid,title text,difficulty text,draw_order bigint)
LANGUAGE sql VOLATILE SET search_path='' AS $$
 WITH distinct_titles AS MATERIALIZED (
  SELECT DISTINCT ON (bee.play_task_title_key(c.title)) c.source,c.source_id,c.title,c.difficulty,
   bee.play_task_boost_weight(c.source,t.due_at,t.planned_on,now()) weight
  FROM bee.task_pull_candidates(p_owner,p_pref,'boost','existing') c
  LEFT JOIN public.tasks t ON c.source='task' AND t.owner_id=p_owner AND t.id=c.source_id
  WHERE NOT EXISTS(SELECT 1 FROM bee.play_task_offers o
   WHERE o.owner_id=p_owner AND o.game_key=p_exclude_game AND o.instance_id=p_exclude_instance
    AND (bee.play_task_title_key(o.title)=bee.play_task_title_key(c.title) OR (o.source=c.source AND o.source_id=c.source_id)))
  ORDER BY bee.play_task_title_key(c.title),c.priority,random()
 ), scored AS MATERIALIZED (
  SELECT d.*,-ln(1.0-random())/d.weight score FROM distinct_titles d
 )
 SELECT s.source,s.source_id,s.title,s.difficulty,row_number() OVER (ORDER BY s.score,s.source_id)
 FROM scored s ORDER BY s.score,s.source_id LIMIT p_count
$$;
CREATE OR REPLACE FUNCTION bee.play_task_reserve(p_owner uuid,p_game text,p_instance text,p_pref text,p_count integer)
RETURNS jsonb LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 PERFORM bee.check_owner(p_owner);
 IF p_game IS NULL OR p_game !~ '^[a-z][a-z0-9-]{0,63}$' OR p_instance IS NULL OR length(p_instance) NOT BETWEEN 1 AND 128
  OR p_pref IS NULL OR p_pref NOT IN ('Florence','Williamsburg','Anywhere') OR p_count IS NULL OR p_count NOT BETWEEN 1 AND 16 THEN
  RAISE EXCEPTION 'Invalid Play task offer request';
 END IF;
 IF p_game='gem-vault' AND NOT EXISTS(SELECT 1 FROM bee.gem_vault_catalog WHERE owner_id=p_owner AND level_id=p_instance AND attempt IS NOT NULL) THEN
  RAISE EXCEPTION 'Unknown vault';
 END IF;
 INSERT INTO bee.play_task_batches(owner_id,game_key,instance_id,location_pref,offer_limit)
 VALUES(p_owner,p_game,p_instance,p_pref,p_count) ON CONFLICT(owner_id,game_key,instance_id) DO NOTHING;
 IF FOUND THEN
  INSERT INTO bee.play_task_offers(owner_id,game_key,instance_id,slot,source,source_id,title,difficulty)
  SELECT p_owner,p_game,p_instance,p.draw_order::smallint,p.source,p.source_id,p.title,p.difficulty
  FROM bee.play_task_pick_boost(p_owner,p_pref,p_count,NULL,NULL) p;
  IF p_game IN ('gem-vault','nonogram','pixel-paint') THEN
   UPDATE bee.play_task_batches SET pull_slots=bee.task_pull_slots('mixed',ARRAY(SELECT generate_series(1,p_count)))
   WHERE owner_id=p_owner AND game_key=p_game AND instance_id=p_instance;
  END IF;
 END IF;
 RETURN bee.play_task_offers_for(p_owner,p_game,p_instance);
END;
$$;
CREATE OR REPLACE FUNCTION bee.play_task_reroll(p_owner uuid,p_game text,p_instance text,p_slots integer[],p_request uuid,p_expected_version integer,p_expected_cost integer)
RETURNS jsonb LANGUAGE plpgsql SET search_path='' AS $$
DECLARE v_batch bee.play_task_batches%ROWTYPE; v_reason text; v_new jsonb; v_keep jsonb;
 v_count integer; v_cost constant integer:=10; v_version integer;
BEGIN
 PERFORM bee.play_exchange_lock(p_owner);
 IF p_request IS NULL OR p_slots IS NULL OR cardinality(p_slots) NOT BETWEEN 1 AND 16 OR
  array_position(p_slots,NULL) IS NOT NULL OR
  EXISTS(SELECT 1 FROM unnest(p_slots) x WHERE x NOT BETWEEN 1 AND 16) OR
  (SELECT count(DISTINCT x) FROM unnest(p_slots) x)<>cardinality(p_slots) THEN
  RAISE EXCEPTION 'Invalid task menu reroll';
 END IF;
 SELECT * INTO v_batch FROM bee.play_task_batches WHERE owner_id=p_owner AND game_key=p_game AND instance_id=p_instance FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'No task menu was reserved for this game'; END IF;
 -- Existing ledger debit is the compact durable idempotency receipt. No
 -- additional audit table or task records. Owner lock serializes token check.
 v_reason:='play_task_reroll:'||p_game||':'||p_instance||':'||p_request::text;
 IF EXISTS(SELECT 1 FROM public.reward_ledger WHERE owner_id=p_owner AND reason=v_reason AND coins_delta=-v_cost) THEN
  RETURN jsonb_build_object('menu_version',v_batch.menu_version,'task_offers',bee.play_task_offers_for(p_owner,p_game,p_instance),'reroll_charged',false,'reroll_cost',v_cost);
 END IF;
 IF p_expected_version IS DISTINCT FROM v_batch.menu_version THEN
  RAISE EXCEPTION 'Task menu changed; refresh the game before rerolling' USING ERRCODE='22023';
 END IF;
 IF p_expected_cost IS DISTINCT FROM v_cost THEN
  RAISE EXCEPTION 'Coin price changed; refresh the game before rerolling' USING ERRCODE='22023';
 END IF;
 IF EXISTS(SELECT 1 FROM bee.play_task_offers WHERE owner_id=p_owner AND game_key=p_game AND instance_id=p_instance
  AND slot=ANY(p_slots) AND completed_task_id IS NOT NULL) THEN
  RAISE EXCEPTION 'This benefit already has a completed task';
 END IF;
 -- Only new eligible titles can justify a fee. Do not repeat either the
 -- current group or a choice held for a different benefit of this instance.
 SELECT coalesce(jsonb_agg(jsonb_build_object('source',p.source,'source_id',p.source_id,
  'title',p.title,'difficulty',p.difficulty,'offered_at',now()) ORDER BY p.draw_order),'[]'::jsonb) INTO v_new
 FROM bee.play_task_pick_boost(p_owner,v_batch.location_pref,cardinality(p_slots),p_game,p_instance) p;
 v_count:=jsonb_array_length(v_new);
 IF v_count=0 THEN RAISE EXCEPTION 'No new eligible tasks; no coins spent'; END IF;
 -- A short pool may have fewer than three fresh choices. Fill remaining
 -- positions with still eligible old choices, retaining original offer time.
 WITH kept AS (
  SELECT o.source,o.source_id,o.title,o.difficulty,o.offered_at
  FROM bee.play_task_offers o
  WHERE o.owner_id=p_owner AND o.game_key=p_game AND o.instance_id=p_instance AND o.slot=ANY(p_slots)
   AND EXISTS(SELECT 1 FROM bee.task_pull_candidates(p_owner,v_batch.location_pref,'boost','existing') c
    WHERE c.source=o.source AND c.source_id=o.source_id AND c.title=o.title AND c.difficulty=o.difficulty)
  ORDER BY o.slot LIMIT cardinality(p_slots)-v_count
 ) SELECT coalesce(jsonb_agg(to_jsonb(k)),'[]'::jsonb) INTO v_keep FROM kept k;
 PERFORM bee.play_spend_coins(p_owner,v_cost,v_reason,p_expected_cost);
 DELETE FROM bee.play_task_offers WHERE owner_id=p_owner AND game_key=p_game AND instance_id=p_instance AND slot=ANY(p_slots) AND completed_task_id IS NULL;
 INSERT INTO bee.play_task_offers(owner_id,game_key,instance_id,slot,source,source_id,title,difficulty,offered_at)
 SELECT p_owner,p_game,p_instance,p_slots[e.ordinal::integer],e.value->>'source',(e.value->>'source_id')::uuid,
  e.value->>'title',e.value->>'difficulty',(e.value->>'offered_at')::timestamptz
 FROM jsonb_array_elements(v_new||v_keep) WITH ORDINALITY e(value,ordinal);
 UPDATE bee.play_task_batches SET menu_version=menu_version+1,pull_slots=bee.task_pull_slots('mixed',p_slots),pull_started_at=NULL,offer_limit=greatest(offer_limit,(SELECT max(x) FROM unnest(p_slots) x))
 WHERE owner_id=p_owner AND game_key=p_game AND instance_id=p_instance RETURNING menu_version INTO v_version;
 RETURN jsonb_build_object('menu_version',v_version,'task_offers',bee.play_task_offers_for(p_owner,p_game,p_instance),'reroll_charged',true,'reroll_cost',v_cost);
END;
$$;
CREATE OR REPLACE FUNCTION bee.play_task_offers_for(p_owner uuid,p_game text,p_instance text)
RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('slot',slot,'title',title,'difficulty',difficulty,'detail',detail)) ORDER BY slot),'[]'::jsonb)
 FROM bee.play_task_offers WHERE owner_id=p_owner AND game_key=p_game AND instance_id=p_instance
$$;
CREATE OR REPLACE FUNCTION bee.play_task_redeem(p_owner uuid,p_game text,p_instance text,p_slot integer)
RETURNS uuid LANGUAGE plpgsql SET search_path='' AS $$
DECLARE o bee.play_task_offers%ROWTYPE; t public.tasks%ROWTYPE; a public.activity_catalog%ROWTYPE;
 v_pref text; v_result jsonb;
BEGIN
 PERFORM bee.play_exchange_lock(p_owner);
 SELECT * INTO o FROM bee.play_task_offers WHERE owner_id=p_owner AND game_key=p_game AND instance_id=p_instance AND slot=p_slot FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'No task was offered for this unlock'; END IF;
 IF o.completed_task_id IS NOT NULL THEN RETURN o.completed_task_id; END IF;
 SELECT location_pref INTO v_pref FROM bee.play_task_batches WHERE owner_id=p_owner AND game_key=p_game AND instance_id=p_instance;
 IF o.source='generated' THEN
  -- A generated task is not allowed to replace or duplicate a task already
  -- scheduled at another time. Reuse an exact currently eligible match only.
  SELECT * INTO t FROM public.tasks WHERE owner_id=p_owner
   AND bee.play_task_title_key(title)=bee.play_task_title_key(o.title)
   AND (status='open' OR (status='completed' AND completed_at>=o.offered_at))
   ORDER BY (status='completed') DESC,created_at,id LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN
   INSERT INTO public.tasks(owner_id,title,status,difficulty,reward_coins,instructions,task_origin,task_category,task_location)
   VALUES(p_owner,o.title,'open',o.difficulty,bee.reward(o.difficulty),o.detail,'kae',o.category,CASE WHEN v_pref='Anywhere' THEN NULL ELSE v_pref END)
   RETURNING * INTO t;
  END IF;
 ELSIF o.source='task' THEN
  SELECT * INTO t FROM public.tasks WHERE owner_id=p_owner AND id=o.source_id FOR UPDATE;
 ELSE
  SELECT * INTO a FROM public.activity_catalog WHERE owner_id=p_owner AND id=o.source_id FOR SHARE;
  IF NOT FOUND OR NOT a.active OR (o.source_updated_at IS NOT NULL AND a.updated_at IS DISTINCT FROM o.source_updated_at) OR a.title IS DISTINCT FROM o.title OR bee.play_task_possibility_size(a) IS DISTINCT FROM o.difficulty
    OR NOT bee.play_task_location_matches(v_pref,a.property,array_to_string(a.locations,', ')) THEN
    RAISE EXCEPTION 'Offered task is no longer available';
  END IF;
  SELECT * INTO t FROM public.tasks WHERE owner_id=p_owner
   AND (activity_id=a.id OR bee.play_task_title_key(title)=bee.play_task_title_key(a.title))
   AND (status='open' OR (status='completed' AND completed_at>=o.offered_at))
   ORDER BY (status='completed') DESC,created_at,id LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN
   v_result:=bee.command(p_owner,gen_random_uuid(),'possibility.activate',jsonb_build_object('activity_id',a.id,'difficulty',o.difficulty));
   SELECT * INTO t FROM public.tasks WHERE owner_id=p_owner AND id=(v_result->'result'->>'id')::uuid FOR UPDATE;
  END IF;
 END IF;
 IF t.id IS NULL OR (o.source='task' AND o.source_updated_at IS NOT NULL AND t.status='open' AND t.updated_at IS DISTINCT FROM o.source_updated_at) OR t.title IS DISTINCT FROM o.title OR t.difficulty IS DISTINCT FROM o.difficulty
  OR NOT bee.play_task_location_matches(v_pref,(SELECT property FROM public.activity_catalog WHERE id=t.activity_id AND owner_id=p_owner),t.task_location)
  OR EXISTS(SELECT 1 FROM bee.play_task_offers WHERE owner_id=p_owner AND completed_task_id=t.id)
  OR NOT coalesce(bee.play_task_available(t,v_pref,'boost') OR (t.status='completed' AND t.completed_at>=o.offered_at),false) THEN
  RAISE EXCEPTION 'Offered task is no longer available';
 END IF;
 IF t.status='open' THEN t:=bee.complete_task_with_notes(p_owner,t.id,NULL); END IF;
 UPDATE bee.play_task_offers SET completed_task_id=t.id WHERE owner_id=p_owner AND game_key=p_game AND instance_id=p_instance AND slot=p_slot;
 RETURN t.id;
END;
$$;
CREATE OR REPLACE FUNCTION public.cryptogram_reserve_creative(p_owner uuid,p_id uuid,p_seed bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE history jsonb; candidates jsonb;
BEGIN
 IF p_owner IS NULL OR p_id IS NULL OR p_seed IS NULL OR NOT p_seed BETWEEN 0 AND 4294967295 THEN RAISE EXCEPTION 'Invalid draw'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('bee:'||p_owner::text,0));
 IF EXISTS(SELECT 1 FROM bee.cryptogram_issues WHERE owner_id=p_owner AND puzzle_id=p_id) THEN RETURN NULL; END IF;
 IF (SELECT count(*) FROM bee.cryptogram_issues WHERE owner_id=p_owner AND (kind='personal' OR generated) AND created_at>now()-interval '1 hour')>=12
 OR (SELECT count(*) FROM bee.cryptogram_issues WHERE owner_id=p_owner AND (kind='personal' OR generated) AND created_at>now()-interval '24 hours')>=40 THEN RETURN NULL; END IF;
 IF (SELECT count(*) FROM bee.cryptogram_issues WHERE owner_id=p_owner AND generated AND created_at>now()-interval '1 hour')>=6
 OR (SELECT count(*) FROM bee.cryptogram_issues WHERE owner_id=p_owner AND generated AND created_at>now()-interval '24 hours')>=20 THEN RETURN NULL; END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC),'[]'::jsonb) INTO history FROM
 (SELECT task_title AS title,task_detail AS detail,created_at FROM bee.cryptogram_issues WHERE owner_id=p_owner AND kind='task' AND task_title IS NOT NULL AND created_at>now()-interval '14 days' ORDER BY created_at DESC,puzzle_id LIMIT 24) x;
 INSERT INTO bee.cryptogram_issues(owner_id,puzzle_id,kind,seed,generated) VALUES(p_owner,p_id,'task',p_seed,true);
 SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) INTO candidates FROM
 (SELECT c.* FROM bee.task_pull_candidates(p_owner,'Anywhere','quote','generated') c
  WHERE NOT EXISTS(SELECT 1 FROM bee.cryptogram_issues i WHERE i.owner_id=p_owner AND i.created_at>now()-interval '7 days'
   AND ((c.source='task' AND i.task_id=c.source_id) OR (c.source='possibility' AND i.activity_id=c.source_id)))
  ORDER BY c.priority,hashtextextended(c.source_id::text,p_seed) LIMIT 150) x;
 RETURN jsonb_build_object('reserved',true,'history',history,'candidates',candidates);
END;
$$;
ALTER TABLE bee.cryptogram_issues DROP CONSTRAINT cryptogram_issues_source_check,
 ADD CONSTRAINT cryptogram_issues_source_check CHECK(
  (NOT generated AND task_detail IS NULL AND task_category IS NULL AND task_difficulty IS NULL AND
   ((kind IN ('personal','original','humor','inspiration','dragon') AND task_title IS NULL AND num_nonnulls(task_id,activity_id)=0) OR
    (kind='task' AND task_title IS NOT NULL AND num_nonnulls(task_id,activity_id)=1)))
  OR
  (generated AND kind='task' AND num_nonnulls(task_id,activity_id)<=1 AND
   ((answer_hash IS NULL AND num_nonnulls(task_id,activity_id)=0 AND task_title IS NULL AND task_detail IS NULL AND task_category IS NULL AND task_difficulty IS NULL)
    OR (answer_hash IS NOT NULL AND task_title IS NOT NULL AND task_detail IS NOT NULL
     AND task_category IS NOT NULL AND task_difficulty IS NOT NULL
     AND length(btrim(task_category)) BETWEEN 1 AND 120
     AND task_difficulty IN ('tiny','medium'))))
 );
CREATE OR REPLACE FUNCTION public.cryptogram_task_action(p_owner uuid,p_id uuid,p_choice text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE i bee.cryptogram_issues; r bee.cryptogram_receipts; t public.tasks; a public.activity_catalog;
 today date:=(now() AT TIME ZONE 'America/New_York')::date;
 choice text:=p_choice; bonus_paid boolean:=false;
BEGIN
 IF p_owner IS NULL OR p_id IS NULL OR p_choice IS NULL OR p_choice NOT IN ('today','anytime','complete','dismiss','unavailable') THEN RAISE EXCEPTION 'Invalid quest action'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('bee:'||p_owner::text,0));
 SELECT * INTO i FROM bee.cryptogram_issues WHERE owner_id=p_owner AND puzzle_id=p_id AND kind='task' AND answer_hash IS NOT NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'No quest attached'; END IF;
 SELECT * INTO r FROM bee.cryptogram_receipts WHERE owner_id=p_owner AND puzzle_id=p_id FOR UPDATE;
 IF NOT FOUND OR r.answer_hash<>i.answer_hash THEN RAISE EXCEPTION 'Decode the message first'; END IF;
 IF r.action IS NOT NULL THEN RETURN jsonb_build_object('action',r.action,'task_id',r.task_id,'bonus',r.bonus); END IF;
 IF choice IN ('today','anytime','complete') THEN
  IF i.generated AND i.task_id IS NULL AND i.activity_id IS NULL THEN
   -- An exact new match may be activated instead of creating a duplicate.
   -- Already-completed-today and future/scheduled matches are refused by
   -- the shared validation below.
   SELECT * INTO t FROM public.tasks WHERE owner_id=p_owner
    AND lower(regexp_replace(btrim(title),'[[:space:]]+',' ','g'))=lower(regexp_replace(btrim(i.task_title),'[[:space:]]+',' ','g'))
    AND (status='open' OR (status='completed' AND (completed_at AT TIME ZONE 'America/New_York')::date=today))
    ORDER BY (status='completed') DESC,created_at DESC,id LIMIT 1 FOR UPDATE;
   IF NOT FOUND THEN
    INSERT INTO public.tasks(owner_id,title,status,difficulty,reward_coins,instructions,task_origin,task_category)
    VALUES(p_owner,i.task_title,'open',i.task_difficulty,bee.reward(i.task_difficulty),i.task_detail,'kae',i.task_category)
    RETURNING * INTO t;
   END IF;
  ELSIF i.task_id IS NOT NULL THEN
   SELECT * INTO t FROM public.tasks WHERE owner_id=p_owner AND id=i.task_id FOR UPDATE;
   IF NOT FOUND OR t.title IS DISTINCT FROM i.task_title OR t.updated_at IS DISTINCT FROM i.source_updated_at THEN choice:='unavailable'; END IF;
  ELSE
   SELECT * INTO a FROM public.activity_catalog WHERE owner_id=p_owner AND id=i.activity_id AND active FOR SHARE;
   IF NOT FOUND OR a.title IS DISTINCT FROM i.task_title OR (CASE WHEN i.generated THEN bee.play_task_possibility_size(a) ELSE a.suggested_difficulty END) IS DISTINCT FROM (CASE WHEN i.generated THEN i.task_difficulty ELSE 'tiny' END) OR a.updated_at IS DISTINCT FROM i.source_updated_at THEN choice:='unavailable';
   ELSE
    SELECT * INTO t FROM public.tasks x WHERE x.owner_id=p_owner AND
     (x.activity_id=a.id OR lower(btrim(x.title))=lower(btrim(a.title))) AND
     (x.status='open' OR (x.status='completed' AND (x.completed_at AT TIME ZONE 'America/New_York')::date=today))
     ORDER BY (x.status='open') DESC,x.created_at DESC,x.id LIMIT 1 FOR UPDATE;
    IF NOT FOUND THEN
     INSERT INTO public.tasks(owner_id,title,status,difficulty,reward_coins,instructions,task_origin,activity_id,task_category,task_location)
     VALUES(p_owner,a.title,'open',coalesce(i.task_difficulty,'tiny'),bee.reward(coalesce(i.task_difficulty,'tiny')),a.notes,'kae',a.id,a.category,nullif(array_to_string(a.locations,', '),''))
     RETURNING * INTO t;
    END IF;
   END IF;
  END IF;
  -- Don't silently alter deadlines, recurrence, or a task moved to a future day.
  IF choice<>'unavailable' AND (t.status<>'open' OR t.due_at IS NOT NULL OR t.recurrence_rule IS NOT NULL OR (t.planned_on IS NOT NULL AND t.planned_on>today)) THEN choice:='unavailable'; END IF;
  IF choice IN ('today','anytime') THEN
   UPDATE public.tasks SET planned_on=CASE WHEN choice='today' THEN today ELSE NULL END,updated_at=clock_timestamp() WHERE id=t.id AND owner_id=p_owner;
  ELSIF choice='complete' THEN
   t:=bee.set_task_status(p_owner,t.id,'completed');
   IF NOT EXISTS(SELECT 1 FROM bee.cryptogram_receipts WHERE owner_id=p_owner AND task_id=t.id AND bonus) THEN
    INSERT INTO public.reward_ledger(owner_id,task_id,coins_delta,reason)
     VALUES(p_owner,t.id,5,'cryptogram_immediate:'||p_id::text);
    bonus_paid:=true;
   END IF;
  END IF;
 END IF;
 UPDATE bee.cryptogram_receipts SET action=choice,task_id=CASE WHEN choice IN ('today','anytime','complete') THEN t.id END,bonus=bonus_paid
 WHERE owner_id=p_owner AND puzzle_id=p_id RETURNING * INTO r;
 RETURN jsonb_build_object('action',r.action,'task_id',r.task_id,'bonus',r.bonus);
END;
$$;
CREATE FUNCTION public.cryptogram_finish_task_pull(p_owner uuid,p_id uuid,p_hash text,p_title text,p_detail text,p_category text,p_difficulty text,p_source text,p_source_id uuid,p_source_version timestamptz)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE c record; v_updated timestamptz;
BEGIN
 IF p_hash IS NULL OR p_hash !~ '^[0-9a-f]{64}$' OR p_title IS NULL OR length(p_title) NOT BETWEEN 4 AND 60
  OR p_title !~ '^[[:alpha:][:digit:] .,''!?()&/-]+$' OR p_detail IS NULL OR length(p_detail) NOT BETWEEN 1 AND 240
  OR p_category IS NULL OR length(btrim(p_category)) NOT BETWEEN 1 AND 120
  OR p_difficulty IS NULL OR p_difficulty NOT IN ('tiny','medium') OR ((p_source IS NULL) IS DISTINCT FROM (p_source_id IS NULL)) OR ((p_source IS NULL) IS DISTINCT FROM (p_source_version IS NULL))
  THEN RAISE EXCEPTION 'Invalid generated quest'; END IF;
 PERFORM bee.play_exchange_lock(p_owner);
 IF NOT EXISTS(SELECT 1 FROM bee.cryptogram_issues WHERE owner_id=p_owner AND puzzle_id=p_id AND generated AND answer_hash IS NULL) THEN RETURN false; END IF;
 IF EXISTS(SELECT 1 FROM bee.cryptogram_issues WHERE owner_id=p_owner AND puzzle_id<>p_id AND task_title IS NOT NULL
  AND created_at>now()-interval '14 days' AND bee.play_task_title_key(task_title)=bee.play_task_title_key(p_title)) THEN RETURN false; END IF;
 IF p_source IS NOT NULL THEN
  SELECT * INTO c FROM bee.task_pull_candidates(p_owner,'Anywhere','quote','generated') x
   WHERE x.source=p_source AND x.source_id=p_source_id AND x.title=p_title AND x.difficulty=p_difficulty;
  IF NOT FOUND OR c.source_updated_at IS DISTINCT FROM p_source_version THEN RETURN false; END IF;
  v_updated:=c.source_updated_at;
  IF EXISTS(SELECT 1 FROM bee.cryptogram_issues i WHERE i.owner_id=p_owner AND i.created_at>now()-interval '7 days'
   AND ((p_source='task' AND i.task_id=p_source_id) OR (p_source='possibility' AND i.activity_id=p_source_id))) THEN RETURN false; END IF;
 ELSE
  IF EXISTS(SELECT 1 FROM public.tasks WHERE owner_id=p_owner AND bee.play_task_title_key(title)=bee.play_task_title_key(p_title)
   AND (status='open' OR (status='completed' AND (completed_at AT TIME ZONE 'America/New_York')::date=(now() AT TIME ZONE 'America/New_York')::date))) THEN RETURN false; END IF;
 END IF;
 UPDATE bee.cryptogram_issues SET answer_hash=p_hash,task_title=p_title,task_detail=p_detail,task_category=p_category,task_difficulty=p_difficulty,
  task_id=CASE WHEN p_source='task' THEN p_source_id END,activity_id=CASE WHEN p_source='possibility' THEN p_source_id END,source_updated_at=v_updated
 WHERE owner_id=p_owner AND puzzle_id=p_id AND generated AND answer_hash IS NULL;
 RETURN FOUND;
END;
$$;
REVOKE ALL ON FUNCTION public.cryptogram_finish_task_pull(uuid,uuid,text,text,text,text,text,text,uuid,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.cryptogram_finish_task_pull(uuid,uuid,text,text,text,text,text,text,uuid,timestamptz) TO service_role;

-- Pending menu recheck under the same owner advisory lock as game actions.
-- Never add a generated option to an unlocked, abandoned or won entitlement.
CREATE FUNCTION bee.task_pull_active(p_owner uuid,p_game text,p_instance text,p_slots integer[])
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT CASE p_game
 WHEN 'nonogram' THEN EXISTS(SELECT 1 FROM bee.nonogram_progress WHERE owner_id=p_owner AND pending_instance::text=p_instance)
 WHEN 'pixel-paint' THEN EXISTS(SELECT 1 FROM bee.pixel_paint_progress WHERE owner_id=p_owner AND pending_id::text=p_instance AND stuck IS NOT NULL)
 WHEN 'gem-vault' THEN EXISTS(SELECT 1 FROM bee.gem_vault_catalog g
  LEFT JOIN bee.gem_vault_receipts r ON r.owner_id=g.owner_id AND r.level_id=g.level_id
  WHERE g.owner_id=p_owner AND g.level_id=p_instance AND g.attempt IS NOT NULL AND r.won_at IS NULL
   AND (r.boosted_at IS NULL OR (g.grade IN ('Diabolical','Nefarious') AND r.second_boosted_at IS NULL AND p_slots <@ ARRAY[2,5,6])))
 ELSE false END
$$;
REVOKE ALL ON FUNCTION bee.task_pull_active(uuid,text,text,integer[]) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.task_pull_begin(p_owner uuid,p_game text,p_instance text,p_version integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE b bee.play_task_batches; candidates jsonb; history jsonb; offers jsonb;
BEGIN
 PERFORM bee.play_exchange_lock(p_owner);
 SELECT * INTO b FROM bee.play_task_batches WHERE owner_id=p_owner AND game_key=p_game AND instance_id=p_instance FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 offers:=bee.play_task_offers_for(p_owner,p_game,p_instance);
 IF b.menu_version IS DISTINCT FROM p_version OR b.pull_slots IS NULL OR b.pull_started_at IS NOT NULL
  OR cardinality(b.pull_slots)=0 OR NOT bee.task_pull_active(p_owner,p_game,p_instance,b.pull_slots) THEN
  RETURN jsonb_build_object('menu_version',b.menu_version,'task_offers',offers,'reserved',false);
 END IF;
 -- Reserve before contacting the model. A retry cannot spend another AI
 -- call on this version; on failure, ordinary choices are still usable.
 UPDATE bee.play_task_batches SET pull_started_at=clock_timestamp()
 WHERE owner_id=p_owner AND game_key=p_game AND instance_id=p_instance;
 SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) INTO candidates FROM
 (SELECT c.* FROM bee.task_pull_candidates(p_owner,b.location_pref,'boost','generated') c
  WHERE length(c.title) BETWEEN 4 AND 60 AND c.title ~ '^[[:alpha:][:digit:] .,''!?()&/-]+$'
   AND NOT EXISTS(SELECT 1 FROM bee.play_task_offers o WHERE o.owner_id=p_owner AND o.game_key=p_game AND o.instance_id=p_instance
    AND ((o.source=c.source AND o.source_id=c.source_id) OR bee.play_task_title_key(o.title)=bee.play_task_title_key(c.title)))
  ORDER BY c.priority,random() LIMIT 150) x;
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC),'[]'::jsonb) INTO history FROM
 (SELECT title,detail,offered_at created_at FROM bee.play_task_offers WHERE owner_id=p_owner AND detail IS NOT NULL
  AND offered_at>now()-interval '14 days' ORDER BY offered_at DESC LIMIT 24) x;
 RETURN jsonb_build_object('reserved',true,'menu_version',b.menu_version,'task_offers',offers,'slots',b.pull_slots,
 'location',b.location_pref,'candidates',candidates,'history',history);
END;
$$;
CREATE FUNCTION public.task_pull_finish(p_owner uuid,p_game text,p_instance text,p_version integer,p_items jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE b bee.play_task_batches; item jsonb; c record; v_title text; v_detail text; v_category text; v_size text;
 v_source text; v_id uuid; v_updated timestamptz; v_slot integer; idx integer:=0; valid boolean:=true;
 v_new jsonb:='[]'::jsonb; v_titles text[]:='{}'; v_sources uuid[]:='{}'; result jsonb;
BEGIN
 PERFORM bee.play_exchange_lock(p_owner);
 SELECT * INTO b FROM bee.play_task_batches WHERE owner_id=p_owner AND game_key=p_game AND instance_id=p_instance FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 IF b.menu_version=p_version AND b.pull_started_at IS NOT NULL AND b.pull_slots IS NOT NULL
   AND bee.task_pull_active(p_owner,p_game,p_instance,b.pull_slots) THEN
  -- Clear the generation attempt even when the upstream failed. Preserve the
  -- original ordinary offers; no charge and no automatic replacement retry.
  UPDATE bee.play_task_batches SET pull_slots=NULL WHERE owner_id=p_owner AND game_key=p_game AND instance_id=p_instance;
  IF jsonb_typeof(p_items) IS DISTINCT FROM 'array' THEN valid:=false;
  ELSIF jsonb_array_length(p_items)<>cardinality(b.pull_slots) THEN valid:=false;
  END IF;
  IF valid THEN
   FOR item IN SELECT value FROM jsonb_array_elements(p_items) LOOP
    idx:=idx+1; v_slot:=b.pull_slots[idx];
    IF item='null'::jsonb THEN CONTINUE; END IF;
    v_title:=btrim(item->>'title'); v_detail:=btrim(item->>'detail');
    v_category:=item->>'category'; v_size:=item->>'difficulty'; v_source:=coalesce(item->>'source','generated'); v_updated:=NULL;
    IF v_title IS NULL OR length(v_title) NOT BETWEEN 4 AND 60 OR v_title !~ '^[[:alpha:][:digit:] .,''!?()&/-]+$'
      OR v_detail IS NULL OR length(v_detail) NOT BETWEEN 1 AND 240 OR v_category IS NULL
      OR length(btrim(v_category)) NOT BETWEEN 1 AND 120
      OR v_size IS NULL OR v_size NOT IN ('tiny','medium') OR v_source NOT IN ('task','possibility','generated')
      OR bee.play_task_title_key(v_title)=ANY(v_titles)
      OR EXISTS(SELECT 1 FROM bee.play_task_offers o WHERE o.owner_id=p_owner AND o.game_key=p_game AND o.instance_id=p_instance
       AND (bee.play_task_title_key(o.title)=bee.play_task_title_key(v_title) OR (o.slot=v_slot AND o.completed_task_id IS NOT NULL)))
      THEN valid:=false;EXIT; END IF;
    IF v_source='generated' THEN
     IF item->>'source_id' IS NOT NULL OR NOT bee.play_task_location_matches(b.location_pref,NULL,v_title||' '||v_detail)
       OR EXISTS(SELECT 1 FROM public.tasks WHERE owner_id=p_owner AND bee.play_task_title_key(title)=bee.play_task_title_key(v_title)
        AND (status='open' OR (status='completed' AND (completed_at AT TIME ZONE 'America/New_York')::date=(now() AT TIME ZONE 'America/New_York')::date)))
       THEN valid:=false;EXIT; END IF;
     v_id:=gen_random_uuid();
    ELSE
     IF coalesce(item->>'source_id','') !~ '^[0-9a-fA-F-]{36}$' THEN valid:=false;EXIT; END IF;
     v_id:=(item->>'source_id')::uuid;
     SELECT * INTO c FROM bee.task_pull_candidates(p_owner,b.location_pref,'boost','generated') x
      WHERE x.source=v_source AND x.source_id=v_id AND x.title=v_title AND x.difficulty=v_size;
     IF NOT FOUND OR v_id=ANY(v_sources) OR c.source_updated_at IS DISTINCT FROM (item->>'source_updated_at')::timestamptz
       OR EXISTS(SELECT 1 FROM bee.play_task_offers o WHERE o.owner_id=p_owner AND o.game_key=p_game AND o.instance_id=p_instance AND o.source=v_source AND o.source_id=v_id)
      THEN valid:=false;EXIT; END IF;
     v_updated:=c.source_updated_at;
    END IF;
    v_titles:=array_append(v_titles,bee.play_task_title_key(v_title));v_sources:=array_append(v_sources,v_id);
    v_new:=v_new||jsonb_build_array(jsonb_build_object('slot',v_slot,'title',v_title,'detail',v_detail,'category',v_category,
     'difficulty',v_size,'source',v_source,'source_id',v_id,'source_updated_at',v_updated));
   END LOOP;
  END IF;
  IF valid AND jsonb_array_length(v_new)>0 THEN
   -- All rows validated before changing any of the offers. Version bump
   -- ensures another device can never redeem a substituted slot by accident.
   FOR item IN SELECT value FROM jsonb_array_elements(v_new) LOOP
    INSERT INTO bee.play_task_offers(owner_id,game_key,instance_id,slot,source,source_id,title,difficulty,detail,category,source_updated_at)
    VALUES(p_owner,p_game,p_instance,(item->>'slot')::smallint,item->>'source',(item->>'source_id')::uuid,item->>'title',
     item->>'difficulty',item->>'detail',item->>'category',(item->>'source_updated_at')::timestamptz)
    ON CONFLICT(owner_id,game_key,instance_id,slot) DO UPDATE SET source=excluded.source,source_id=excluded.source_id,
     title=excluded.title,difficulty=excluded.difficulty,detail=excluded.detail,category=excluded.category,
     source_updated_at=excluded.source_updated_at,offered_at=clock_timestamp();
   END LOOP;
   UPDATE bee.play_task_batches SET menu_version=menu_version+1 WHERE owner_id=p_owner AND game_key=p_game AND instance_id=p_instance RETURNING menu_version INTO b.menu_version;
  END IF;
 END IF;
 RETURN jsonb_build_object('menu_version',b.menu_version,'task_offers',bee.play_task_offers_for(p_owner,p_game,p_instance));
END;
$$;
REVOKE ALL ON FUNCTION public.task_pull_begin(uuid,text,text,integer),public.task_pull_finish(uuid,text,text,integer,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.task_pull_begin(uuid,text,text,integer),public.task_pull_finish(uuid,text,text,integer,jsonb) TO service_role;
