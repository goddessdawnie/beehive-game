-- Add generated cryptogram quests without changing existing issued messages,
-- receipts, reward history, Three Things rows, or ordinary task APIs.
ALTER TABLE bee.cryptogram_issues
 ADD COLUMN generated boolean NOT NULL DEFAULT false,
 ADD COLUMN task_detail text,
 ADD COLUMN task_category text,
 ADD COLUMN task_difficulty text;
ALTER TABLE bee.cryptogram_issues DROP CONSTRAINT cryptogram_issues_check,
 DROP CONSTRAINT cryptogram_issues_check1,
 ADD CONSTRAINT cryptogram_issues_source_check CHECK(
  (NOT generated AND task_detail IS NULL AND task_category IS NULL AND task_difficulty IS NULL AND
   ((kind='personal' AND task_title IS NULL AND num_nonnulls(task_id,activity_id)=0) OR
    (kind='task' AND task_title IS NOT NULL AND num_nonnulls(task_id,activity_id)=1)))
  OR
  (generated AND kind='task' AND num_nonnulls(task_id,activity_id)=0 AND
   ((answer_hash IS NULL AND task_title IS NULL AND task_detail IS NULL AND task_category IS NULL AND task_difficulty IS NULL)
    OR (answer_hash IS NOT NULL AND task_title IS NOT NULL AND task_detail IS NOT NULL
     AND task_category IS NOT NULL AND task_difficulty IS NOT NULL
     AND task_category IN ('cleaning','household','curiosity','creative','movement','play','life_admin','other')
     AND task_difficulty IN ('tiny','medium'))))
 );

-- Same existing owner advisory lock and model budget. Count failed attempts,
-- reserve before the paid call, and reuse the existing private issue table.
CREATE FUNCTION public.cryptogram_reserve_creative(p_owner uuid,p_id uuid,p_seed bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE history jsonb;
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
 RETURN jsonb_build_object('reserved',true,'history',history);
END;
$$;

CREATE FUNCTION public.cryptogram_finish_creative(p_owner uuid,p_id uuid,p_hash text,p_title text,p_detail text,p_category text,p_difficulty text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE today date:=(now() AT TIME ZONE 'America/New_York')::date; title_key text:=lower(regexp_replace(btrim(p_title),'[[:space:]]+',' ','g'));
BEGIN
 IF p_owner IS NULL OR p_id IS NULL OR p_hash IS NULL OR p_hash !~ '^[0-9a-f]{64}$' OR p_title IS NULL
 OR length(p_title) NOT BETWEEN 4 AND 60 OR p_title !~ '^[[:alpha:][:digit:] .,''!?()&/-]+$'
 OR p_detail IS NULL OR length(p_detail) NOT BETWEEN 1 AND 240
 OR p_category IS NULL OR p_category NOT IN ('cleaning','household','curiosity','creative','movement','play','life_admin','other')
 OR p_difficulty IS NULL OR p_difficulty NOT IN ('tiny','medium') THEN RAISE EXCEPTION 'Invalid generated quest'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('bee:'||p_owner::text,0));
 IF EXISTS(SELECT 1 FROM public.tasks WHERE owner_id=p_owner AND lower(regexp_replace(btrim(title),'[[:space:]]+',' ','g'))=title_key
  AND (status='open' OR (status='completed' AND (completed_at AT TIME ZONE 'America/New_York')::date=today)))
 OR EXISTS(SELECT 1 FROM bee.cryptogram_issues WHERE owner_id=p_owner AND puzzle_id<>p_id AND task_title IS NOT NULL AND created_at>now()-interval '14 days'
  AND lower(regexp_replace(btrim(task_title),'[[:space:]]+',' ','g'))=title_key) THEN RETURN false; END IF;
 UPDATE bee.cryptogram_issues SET answer_hash=p_hash,task_title=p_title,task_detail=p_detail,task_category=p_category,task_difficulty=p_difficulty
 WHERE owner_id=p_owner AND puzzle_id=p_id AND generated AND answer_hash IS NULL;
 RETURN FOUND;
END;
$$;

-- Service-only action-time semantic duplicate check. SQL action still locks
-- and rechecks the exact title, status, scheduling and one-time receipt.
CREATE FUNCTION public.cryptogram_quest_check(p_owner uuid,p_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE i bee.cryptogram_issues; rows jsonb; n integer; today date:=(now() AT TIME ZONE 'America/New_York')::date;
BEGIN
 SELECT x.* INTO i FROM bee.cryptogram_issues x JOIN bee.cryptogram_receipts r ON r.owner_id=x.owner_id AND r.puzzle_id=x.puzzle_id
 WHERE x.owner_id=p_owner AND x.puzzle_id=p_id AND x.generated AND x.answer_hash=r.answer_hash AND r.action IS NULL;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]'::jsonb),count(*)::int INTO rows,n FROM
 (SELECT title FROM public.tasks WHERE owner_id=p_owner AND
  (status='open' OR (status='completed' AND (completed_at AT TIME ZONE 'America/New_York')::date=today))
  ORDER BY id LIMIT 151) q;
 RETURN jsonb_build_object('title',i.task_title,'tasks',rows,'partial',n>150);
END;
$$;

CREATE OR REPLACE FUNCTION public.cryptogram_reserve(p_owner uuid,p_id uuid,p_seed bigint,p_kind text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE t public.tasks; a public.activity_catalog; today date:=(now() AT TIME ZONE 'America/New_York')::date;
BEGIN
 IF p_owner IS NULL OR p_id IS NULL OR p_seed IS NULL OR NOT p_seed BETWEEN 0 AND 4294967295 OR p_kind IS NULL OR p_kind NOT IN ('task','personal') THEN RAISE EXCEPTION 'Invalid draw'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('bee:'||p_owner::text,0));
 IF EXISTS(SELECT 1 FROM bee.cryptogram_issues WHERE owner_id=p_owner AND puzzle_id=p_id) THEN RETURN NULL; END IF;
 -- Reserve before the upstream call, including failed calls, to bound costs
 -- and prevent retries from generating multiple paid responses.
 IF p_kind='personal' THEN
  IF (SELECT count(*) FROM bee.cryptogram_issues WHERE owner_id=p_owner AND (kind='personal' OR generated) AND created_at>now()-interval '1 hour')>=12
  OR (SELECT count(*) FROM bee.cryptogram_issues WHERE owner_id=p_owner AND (kind='personal' OR generated) AND created_at>now()-interval '24 hours')>=40 THEN RETURN NULL; END IF;
  INSERT INTO bee.cryptogram_issues(owner_id,puzzle_id,kind,seed) VALUES(p_owner,p_id,p_kind,p_seed);
  RETURN jsonb_build_object('reserved',true);
 END IF;
 -- Prefer an actual small, undated open task. No future task or appointment
 -- is moved or completed as the side effect of decoding a game message.
 SELECT * INTO t FROM public.tasks x
 WHERE x.owner_id=p_owner AND x.status='open' AND x.difficulty IN ('tiny','medium')
 AND x.due_at IS NULL AND x.recurrence_rule IS NULL AND (x.planned_on IS NULL OR x.planned_on<=today)
 AND length(x.title) BETWEEN 4 AND 60 AND x.title ~ '^[[:alpha:][:digit:] .,''!?()&/-]+$'
 AND NOT EXISTS(SELECT 1 FROM bee.cryptogram_issues i WHERE i.owner_id=p_owner AND i.task_id=x.id AND i.created_at>now()-interval '7 days')
 ORDER BY hashtextextended(x.id::text,p_seed) LIMIT 1;
 IF FOUND THEN
  INSERT INTO bee.cryptogram_issues(owner_id,puzzle_id,kind,seed,task_id,task_title,source_updated_at) VALUES(p_owner,p_id,p_kind,p_seed,t.id,t.title,t.updated_at);
  RETURN jsonb_build_object('reserved',true,'title',t.title);
 END IF;
 -- Reusable, explicitly small cleaning possibilities are a real source of
 -- suggestions, not invented AI chores. Avoid other properties and matches
 -- to existing open/future or already-completed-today tasks.
 SELECT * INTO a FROM public.activity_catalog x WHERE x.owner_id=p_owner AND x.active
 AND x.category='cleaning' AND x.suggested_difficulty='tiny' AND (x.property IS NULL OR x.property='Both')
 AND length(x.title) BETWEEN 4 AND 60 AND x.title ~ '^[[:alpha:][:digit:] .,''!?()&/-]+$'
 AND NOT EXISTS(SELECT 1 FROM public.tasks q WHERE q.owner_id=p_owner AND
 (q.activity_id=x.id OR lower(btrim(q.title))=lower(btrim(x.title))) AND (q.status='open' OR (q.status='completed' AND (q.completed_at AT TIME ZONE 'America/New_York')::date=today)))
 AND NOT EXISTS(SELECT 1 FROM bee.cryptogram_issues i WHERE i.owner_id=p_owner AND i.activity_id=x.id AND i.created_at>now()-interval '7 days')
 ORDER BY hashtextextended(x.id::text,p_seed) LIMIT 1;
 IF NOT FOUND THEN RETURN NULL; END IF;
 INSERT INTO bee.cryptogram_issues(owner_id,puzzle_id,kind,seed,activity_id,task_title,source_updated_at) VALUES(p_owner,p_id,p_kind,p_seed,a.id,a.title,a.updated_at);
 RETURN jsonb_build_object('reserved',true,'title',a.title);
END;
$$;
CREATE OR REPLACE FUNCTION public.cryptogram_finish_issue(p_owner uuid,p_id uuid,p_hash text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF p_hash IS NULL OR p_hash !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'Invalid message hash'; END IF;
 UPDATE bee.cryptogram_issues SET answer_hash=p_hash WHERE owner_id=p_owner AND puzzle_id=p_id AND answer_hash IS NULL AND NOT generated;
 RETURN FOUND;
END;
$$;
CREATE OR REPLACE FUNCTION public.cryptogram_claim(p_owner uuid,p_id uuid,p_seed bigint,p_hash text,p_dynamic boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE i bee.cryptogram_issues; r bee.cryptogram_receipts; n integer; awarded boolean:=false;
BEGIN
 IF p_owner IS NULL OR p_id IS NULL OR p_hash IS NULL OR p_hash !~ '^[0-9a-f]{64}$' OR p_dynamic IS NULL OR p_seed IS NULL OR NOT p_seed BETWEEN 0 AND 4294967295 THEN RAISE EXCEPTION 'Invalid claim'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('bee:'||p_owner::text,0));
 SELECT * INTO i FROM bee.cryptogram_issues WHERE owner_id=p_owner AND puzzle_id=p_id;
 IF p_dynamic THEN
  IF NOT FOUND OR i.answer_hash IS DISTINCT FROM p_hash OR i.seed IS DISTINCT FROM p_seed THEN RAISE EXCEPTION 'Message does not match issued puzzle'; END IF;
 ELSIF FOUND THEN RAISE EXCEPTION 'Message is not local'; END IF;
 SELECT * INTO r FROM bee.cryptogram_receipts WHERE owner_id=p_owner AND puzzle_id=p_id;
 IF FOUND THEN
  IF r.answer_hash IS DISTINCT FROM p_hash THEN RAISE EXCEPTION 'Puzzle ID reused'; END IF;
 ELSE
  n:=CASE WHEN EXISTS(SELECT 1 FROM bee.cryptogram_receipts WHERE owner_id=p_owner AND answer_hash=p_hash AND coins=1) THEN 0 ELSE 1 END;
  INSERT INTO bee.cryptogram_receipts(owner_id,puzzle_id,answer_hash,coins) VALUES(p_owner,p_id,p_hash,n) RETURNING * INTO r;
  IF n=1 THEN
   INSERT INTO public.reward_ledger(owner_id,coins_delta,reason) VALUES(p_owner,1,'cryptogram:'||p_id::text);
   awarded:=true;
  END IF;
 END IF;
 RETURN jsonb_build_object('coins',r.coins,'awarded',awarded,'task_title',i.task_title) || CASE WHEN i.generated THEN jsonb_build_object('task_detail',i.task_detail) ELSE '{}'::jsonb END;
END;
$$;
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
  IF i.generated THEN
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
   IF NOT FOUND OR a.title IS DISTINCT FROM i.task_title OR a.suggested_difficulty IS DISTINCT FROM 'tiny' OR a.updated_at IS DISTINCT FROM i.source_updated_at THEN choice:='unavailable';
   ELSE
    SELECT * INTO t FROM public.tasks x WHERE x.owner_id=p_owner AND
     (x.activity_id=a.id OR lower(btrim(x.title))=lower(btrim(a.title))) AND
     (x.status='open' OR (x.status='completed' AND (x.completed_at AT TIME ZONE 'America/New_York')::date=today))
     ORDER BY (x.status='open') DESC,x.created_at DESC,x.id LIMIT 1 FOR UPDATE;
    IF NOT FOUND THEN
     INSERT INTO public.tasks(owner_id,title,status,difficulty,reward_coins,instructions,task_origin,activity_id,task_category,task_location)
     VALUES(p_owner,a.title,'open','tiny',bee.reward('tiny'),a.notes,'kae',a.id,a.category,nullif(array_to_string(a.locations,', '),''))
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
REVOKE ALL ON FUNCTION public.cryptogram_reserve_creative(uuid,uuid,bigint),
 public.cryptogram_finish_creative(uuid,uuid,text,text,text,text,text),public.cryptogram_quest_check(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.cryptogram_reserve_creative(uuid,uuid,bigint),
 public.cryptogram_finish_creative(uuid,uuid,text,text,text,text,text),public.cryptogram_quest_check(uuid,uuid) TO service_role;
