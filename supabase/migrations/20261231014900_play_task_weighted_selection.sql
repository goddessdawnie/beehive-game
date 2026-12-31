-- Dawn: favor overdue tasks strongly and Anytime tasks mildly, but keep
-- every eligible choice possible. Applies to boost menus (including new
-- nonograms and extra Vault slots), not the cryptogram quest generator.
-- The migration changes selection functions only: no persisted offers,
-- receipts, tasks, reward ledger entries, or eligibility are modified.
CREATE FUNCTION bee.play_task_boost_weight(p_source text,p_due_at timestamptz,p_planned_on date,p_now timestamptz)
RETURNS double precision LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT CASE WHEN p_source='task' AND p_due_at<p_now THEN 3.0
  WHEN p_source='task' AND p_due_at IS NULL
   AND p_planned_on IS DISTINCT FROM (p_now AT TIME ZONE 'America/New_York')::date THEN 1.5
  ELSE 1.0 END::double precision
$$;

-- Only trusted boost adapters use this picker. Call the existing candidate
-- function unchanged and preserve its title deduplication (real task before
-- Possibility, random tie-break). On reroll exclude all currently offered
-- titles/sources in this instance, exactly as before. A random exponential
-- score with rate equal to weight gives weighted sampling without replacement:
-- smallest score wins, and all positive-weight candidates can still appear.
-- Materialize scores once, with explicit rank for stable slot assignment.
CREATE FUNCTION bee.play_task_pick_boost(p_owner uuid,p_pref text,p_count integer,p_exclude_game text,p_exclude_instance text)
RETURNS TABLE(source text,source_id uuid,title text,difficulty text,draw_order bigint)
LANGUAGE sql VOLATILE SET search_path='' AS $$
 WITH distinct_titles AS MATERIALIZED (
  SELECT DISTINCT ON (bee.play_task_title_key(c.title)) c.source,c.source_id,c.title,c.difficulty,
   bee.play_task_boost_weight(c.source,t.due_at,t.planned_on,now()) weight
  FROM bee.play_task_candidates(p_owner,p_pref,'boost') c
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
REVOKE ALL ON FUNCTION bee.play_task_boost_weight(text,timestamptz,date,timestamptz),
 bee.play_task_pick_boost(uuid,text,integer,text,text) FROM PUBLIC,anon,authenticated,service_role;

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
   AND EXISTS(SELECT 1 FROM bee.play_task_candidates(p_owner,v_batch.location_pref,'boost') c
    WHERE c.source=o.source AND c.source_id=o.source_id AND c.title=o.title AND c.difficulty=o.difficulty)
  ORDER BY o.slot LIMIT cardinality(p_slots)-v_count
 ) SELECT coalesce(jsonb_agg(to_jsonb(k)),'[]'::jsonb) INTO v_keep FROM kept k;
 PERFORM bee.play_spend_coins(p_owner,v_cost,v_reason,p_expected_cost);
 DELETE FROM bee.play_task_offers WHERE owner_id=p_owner AND game_key=p_game AND instance_id=p_instance AND slot=ANY(p_slots) AND completed_task_id IS NULL;
 INSERT INTO bee.play_task_offers(owner_id,game_key,instance_id,slot,source,source_id,title,difficulty,offered_at)
 SELECT p_owner,p_game,p_instance,p_slots[e.ordinal::integer],e.value->>'source',(e.value->>'source_id')::uuid,
  e.value->>'title',e.value->>'difficulty',(e.value->>'offered_at')::timestamptz
 FROM jsonb_array_elements(v_new||v_keep) WITH ORDINALITY e(value,ordinal);
 UPDATE bee.play_task_batches SET menu_version=menu_version+1,offer_limit=greatest(offer_limit,(SELECT max(x) FROM unnest(p_slots) x))
 WHERE owner_id=p_owner AND game_key=p_game AND instance_id=p_instance RETURNING menu_version INTO v_version;
 RETURN jsonb_build_object('menu_version',v_version,'task_offers',bee.play_task_offers_for(p_owner,p_game,p_instance),'reroll_charged',true,'reroll_cost',v_cost);
END;
$$;
