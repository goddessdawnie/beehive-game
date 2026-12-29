-- An optional real task can pay for a vault compartment. Snapshot offers at
-- registration; the same normal task completion transaction grants the space.
ALTER TABLE bee.gem_vault_catalog ADD COLUMN task_location_pref text
 CHECK(task_location_pref IN ('Florence','Williamsburg','Anywhere'));

CREATE TABLE bee.gem_vault_task_offers (
 owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 level_id text NOT NULL REFERENCES bee.gem_vault_catalog(level_id) ON DELETE CASCADE,
 slot smallint NOT NULL CHECK(slot IN (1,2)),
 source text NOT NULL CHECK(source IN ('task','possibility')),
 source_id uuid NOT NULL,
 title text NOT NULL,
 difficulty text NOT NULL CHECK(difficulty IN ('tiny','medium')),
 offered_at timestamptz NOT NULL DEFAULT now(),
 completed_task_id uuid,
 PRIMARY KEY(level_id,slot),
 UNIQUE(owner_id,completed_task_id)
);
ALTER TABLE bee.gem_vault_task_offers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON bee.gem_vault_task_offers FROM PUBLIC,anon,authenticated;

-- Task location is free-text (often a room); the linked activity property is
-- an independent restriction. Both/unassigned/room-only are usable at either.
CREATE FUNCTION bee.vault_location_matches(p_pref text,p_property text,p_location text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT p_pref='Anywhere' OR (
   (p_property IS NULL OR p_property IN ('Both',p_pref)) AND
   (coalesce(p_location,'') !~* '\m(Florence|Williamsburg)\M'
     OR (p_pref='Florence' AND p_location ~* '\mFlorence\M')
     OR (p_pref='Williamsburg' AND p_location ~* '\mWilliamsburg\M')))
$$;
CREATE FUNCTION bee.vault_possibility_size(a public.activity_catalog)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT coalesce(a.suggested_difficulty,(
  SELECT size FROM (VALUES ('tiny',a.rating_tiny,1),('medium',a.rating_medium,2),
    ('large',a.rating_large,3),('ugh',a.rating_ugh,4)) r(size,rating,priority)
  WHERE rating>0 ORDER BY rating DESC,priority LIMIT 1))
$$;
CREATE FUNCTION bee.vault_task_available(t public.tasks,p_pref text)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT t.status='open' AND t.difficulty IN ('tiny','medium')
  AND (t.due_at IS NULL OR (t.due_at AT TIME ZONE 'America/New_York')::date<=(now() AT TIME ZONE 'America/New_York')::date)
  AND (t.planned_on IS NULL OR t.planned_on<=(now() AT TIME ZONE 'America/New_York')::date)
  AND bee.vault_location_matches(p_pref,(SELECT a.property FROM public.activity_catalog a WHERE a.id=t.activity_id AND a.owner_id=t.owner_id),t.task_location)
  AND NOT EXISTS(SELECT 1 FROM bee.gem_vault_task_offers o WHERE o.owner_id=t.owner_id AND o.completed_task_id=t.id)
$$;
CREATE FUNCTION bee.vault_task_offers(p_owner uuid,p_id text)
RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('slot',slot,'title',title,'difficulty',difficulty) ORDER BY slot),'[]'::jsonb)
 FROM bee.gem_vault_task_offers WHERE owner_id=p_owner AND level_id=p_id
$$;

CREATE FUNCTION bee.gem_vault_draw_with_tasks(p_id uuid,p_grade text,p_attempt integer,p_moves jsonb,p_location text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_owner uuid:=auth.uid(); v_draw jsonb; v_id text; v_pref text;
BEGIN
 IF p_location IS NULL OR p_location NOT IN ('Florence','Williamsburg','Anywhere') THEN RAISE EXCEPTION 'Invalid Play task location'; END IF;
 v_draw:=bee.gem_vault_draw(p_id,p_grade,p_attempt,p_moves);
 v_id:=v_draw->>'id';
 -- Existing draw function already locks this catalog row. Even an empty pool
 -- is a permanent selection, not a reason to reroll on retry.
 IF v_draw->>'board' IS NOT NULL THEN
  UPDATE bee.gem_vault_catalog SET task_location_pref=p_location
   WHERE level_id=v_id AND owner_id=v_owner AND task_location_pref IS NULL RETURNING task_location_pref INTO v_pref;
  IF FOUND THEN
   INSERT INTO bee.gem_vault_task_offers(owner_id,level_id,slot,source,source_id,title,difficulty)
   WITH pool AS (
    SELECT 'task' source,t.id,t.title,t.difficulty,1 priority FROM public.tasks t
    WHERE t.owner_id=v_owner AND bee.vault_task_available(t,v_pref)
    UNION ALL
    SELECT 'possibility',a.id,a.title,bee.vault_possibility_size(a),2 FROM public.activity_catalog a
    WHERE a.owner_id=v_owner AND a.active
      AND bee.vault_possibility_size(a) IN ('tiny','medium')
      AND bee.vault_location_matches(v_pref,a.property,array_to_string(a.locations,', '))
      -- A live or already-done-today instance supersedes a generic possibility.
      AND NOT EXISTS(SELECT 1 FROM public.tasks t WHERE t.owner_id=v_owner
        AND (t.activity_id=a.id OR lower(btrim(t.title))=lower(btrim(a.title)))
        AND (t.status='open' OR (t.status='completed' AND (t.completed_at AT TIME ZONE 'America/New_York')::date=(now() AT TIME ZONE 'America/New_York')::date)))
   ), distinct_titles AS (
    SELECT DISTINCT ON (lower(btrim(title))) source,id,title,difficulty
    FROM pool ORDER BY lower(btrim(title)),priority,random()
   ), picked AS (
    SELECT * FROM distinct_titles ORDER BY random()
    LIMIT CASE WHEN p_grade IN ('Diabolical','Nefarious') THEN 2 ELSE 1 END
   )
   SELECT v_owner,v_id,row_number() OVER ()::smallint,source,id,title,difficulty FROM picked;
  END IF;
 END IF;
 RETURN v_draw||jsonb_build_object('task_offers',bee.vault_task_offers(v_owner,v_id));
END;
$$;
CREATE FUNCTION public.gem_vault_draw_with_tasks(p_id uuid,p_grade text,p_attempt integer,p_moves jsonb,p_location text)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
 SELECT bee.gem_vault_draw_with_tasks(p_id,p_grade,p_attempt,p_moves,p_location)
$$;

-- Only called inside the vault entitlement transaction. Never accepts a
-- client-supplied task id. Revalidate the fixed offer under row locks.
CREATE FUNCTION bee.vault_redeem_task(p_owner uuid,p_id text,p_slot smallint)
RETURNS uuid LANGUAGE plpgsql SET search_path='' AS $$
DECLARE o bee.gem_vault_task_offers%ROWTYPE; t public.tasks%ROWTYPE; a public.activity_catalog%ROWTYPE;
 v_pref text; v_result jsonb;
BEGIN
 SELECT * INTO o FROM bee.gem_vault_task_offers WHERE owner_id=p_owner AND level_id=p_id AND slot=p_slot FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'No task was offered for this compartment'; END IF;
 IF o.completed_task_id IS NOT NULL THEN RETURN o.completed_task_id; END IF;
 SELECT task_location_pref INTO v_pref FROM bee.gem_vault_catalog WHERE level_id=p_id AND owner_id=p_owner;
 IF o.source='task' THEN
  SELECT * INTO t FROM public.tasks WHERE owner_id=p_owner AND id=o.source_id FOR UPDATE;
 ELSE
  SELECT * INTO a FROM public.activity_catalog WHERE owner_id=p_owner AND id=o.source_id FOR SHARE;
  IF NOT FOUND OR NOT a.active OR a.title IS DISTINCT FROM o.title OR bee.vault_possibility_size(a) IS DISTINCT FROM o.difficulty
    OR NOT bee.vault_location_matches(v_pref,a.property,array_to_string(a.locations,', ')) THEN
    RAISE EXCEPTION 'Offered task is no longer available';
  END IF;
  -- Prefer an instance completed since this offer, else a current instance.
  -- Do not clone an existing, deferred, or scheduled open instance.
  SELECT * INTO t FROM public.tasks WHERE owner_id=p_owner
   AND (activity_id=a.id OR lower(btrim(title))=lower(btrim(a.title)))
   AND (status='open' OR (status='completed' AND completed_at>=o.offered_at))
   ORDER BY (status='completed') DESC,created_at,id LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN
   -- The established Bee activation path applies normal catalog defaults.
   v_result:=bee.command(p_owner,gen_random_uuid(),'possibility.activate',jsonb_build_object('activity_id',a.id,'difficulty',o.difficulty));
   SELECT * INTO t FROM public.tasks WHERE owner_id=p_owner AND id=(v_result->'result'->>'id')::uuid FOR UPDATE;
  END IF;
 END IF;
 IF t.id IS NULL OR t.title IS DISTINCT FROM o.title OR t.difficulty IS DISTINCT FROM o.difficulty
  OR NOT bee.vault_location_matches(v_pref,(SELECT property FROM public.activity_catalog WHERE id=t.activity_id AND owner_id=p_owner),t.task_location)
  OR EXISTS(SELECT 1 FROM bee.gem_vault_task_offers WHERE owner_id=p_owner AND completed_task_id=t.id)
  OR NOT coalesce(bee.vault_task_available(t,v_pref) OR (t.status='completed' AND t.completed_at>=o.offered_at),false) THEN
  RAISE EXCEPTION 'Offered task is no longer available';
 END IF;
 IF t.status='open' THEN
  t:=bee.complete_task_with_notes(p_owner,t.id,NULL);
 END IF;
 UPDATE bee.gem_vault_task_offers SET completed_task_id=t.id WHERE owner_id=p_owner AND level_id=p_id AND slot=p_slot;
 RETURN t.id;
END;
$$;
REVOKE ALL ON FUNCTION bee.vault_location_matches(text,text,text),bee.vault_possibility_size(public.activity_catalog),bee.vault_task_available(public.tasks,text),bee.vault_task_offers(uuid,text),bee.vault_redeem_task(uuid,text,smallint) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION bee.gem_vault_draw_with_tasks(uuid,text,integer,jsonb,text),public.gem_vault_draw_with_tasks(uuid,text,integer,jsonb,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION bee.gem_vault_draw_with_tasks(uuid,text,integer,jsonb,text),public.gem_vault_draw_with_tasks(uuid,text,integer,jsonb,text) TO authenticated;

-- Task unlocks share the existing entitlement/assisted-win receipt.
CREATE OR REPLACE FUNCTION bee.gem_vault(p_action text,p_level_id text,p_moves jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
 v_owner uuid:=auth.uid(); v_board jsonb; v_grade text; v_reward smallint; v_receipt bee.gem_vault_receipts%ROWTYPE;
 v_care bigint; v_balance bigint; v_awarded boolean:=false; v_charged boolean:=false;
 v_task uuid; v_won jsonb; v_boosted jsonb; v_second jsonb; v_rewards jsonb;
BEGIN
 IF v_owner IS NULL THEN RAISE EXCEPTION 'Sign in required' USING ERRCODE='28000'; END IF;
 IF p_action IS NULL OR p_action NOT IN ('status','buy','buy2','task1','task2','claim') THEN RAISE EXCEPTION 'Unknown vault action' USING ERRCODE='22023'; END IF;
 IF p_action<>'status' THEN
  SELECT board,coalesce(grade,CASE WHEN level_id BETWEEN 'vault-031' AND 'vault-038' THEN 'Fiendish' ELSE 'Other' END) INTO v_board,v_grade FROM bee.gem_vault_catalog WHERE level_id=p_level_id AND (owner_id IS NULL OR (owner_id=v_owner AND attempt IS NOT NULL));
  IF NOT FOUND THEN RAISE EXCEPTION 'Unknown vault' USING ERRCODE='22023'; END IF;
  IF p_action IN ('task1','task2') THEN
   PERFORM pg_advisory_xact_lock(hashtextextended('bee:'||v_owner::text,0));
  END IF;
  -- Existing Treasury purchases and Kae care take this exact owner pet row
  -- lock before checking the shared ledger. Serialize all vault spending
  -- with those operations and with retried/parallel vault requests.
  SELECT coalesce(care_points,0) INTO v_care FROM public.pet_state WHERE owner_id=v_owner FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Kae is unavailable'; END IF;
  SELECT * INTO v_receipt FROM bee.gem_vault_receipts WHERE owner_id=v_owner AND level_id=p_level_id;
  IF p_action IN ('buy2','task2') AND (v_grade NOT IN ('Diabolical','Nefarious') OR v_receipt.boosted_at IS NULL) THEN
   RAISE EXCEPTION 'A second extra compartment requires Diabolical or Nefarious and the first purchase' USING ERRCODE='22023';
  END IF;
  IF (p_action IN ('buy','task1') AND v_receipt.boosted_at IS NULL) OR (p_action IN ('buy2','task2') AND v_receipt.second_boosted_at IS NULL) THEN
   IF v_receipt.won_at IS NOT NULL THEN RAISE EXCEPTION 'This vault is already complete'; END IF;
   IF p_action IN ('task1','task2') THEN
    v_task:=bee.vault_redeem_task(v_owner,p_level_id,CASE p_action WHEN 'task1' THEN 1 ELSE 2 END::smallint);
   ELSE
    SELECT coalesce(sum(coins_delta),0)-v_care*5 INTO v_balance FROM public.reward_ledger WHERE owner_id=v_owner;
    IF v_balance<5 THEN RAISE EXCEPTION 'Not enough coins'; END IF;
    INSERT INTO public.reward_ledger(owner_id,coins_delta,reason) VALUES(v_owner,-5,
     (CASE p_action WHEN 'buy' THEN 'gem_vault_space:' ELSE 'gem_vault_space2:' END)||p_level_id);
    v_charged:=true;
   END IF;
   IF p_action IN ('buy','task1') THEN
    INSERT INTO bee.gem_vault_receipts(owner_id,level_id,boosted_at) VALUES(v_owner,p_level_id,now())
     ON CONFLICT(owner_id,level_id) DO UPDATE SET boosted_at=excluded.boosted_at;
   ELSE
    UPDATE bee.gem_vault_receipts SET second_boosted_at=now() WHERE owner_id=v_owner AND level_id=p_level_id;
   END IF;
  ELSIF p_action='claim' AND v_receipt.won_at IS NULL THEN
   IF NOT bee.gem_vault_proof(CASE WHEN v_receipt.second_boosted_at IS NOT NULL THEN v_board||'[[]]'::jsonb ELSE v_board END,p_moves,v_receipt.boosted_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Not a valid completed vault' USING ERRCODE='22023';
   END IF;
   v_reward:=CASE WHEN v_receipt.boosted_at IS NOT NULL THEN 1 WHEN v_grade='Fiendish' THEN 2 WHEN v_grade IN ('Diabolical','Nefarious') THEN 5 ELSE 1 END;
   INSERT INTO bee.gem_vault_receipts(owner_id,level_id,won_at,win_coins) VALUES(v_owner,p_level_id,now(),v_reward)
    ON CONFLICT(owner_id,level_id) DO UPDATE SET won_at=excluded.won_at,win_coins=excluded.win_coins;
   INSERT INTO public.reward_ledger(owner_id,coins_delta,reason) VALUES(v_owner,v_reward,'gem_vault_win:'||p_level_id);
   v_awarded:=true;
  END IF;
 END IF;
 SELECT coalesce(care_points,0) INTO v_care FROM public.pet_state WHERE owner_id=v_owner;
 SELECT coalesce(sum(coins_delta),0)-coalesce(v_care,0)*5 INTO v_balance FROM public.reward_ledger WHERE owner_id=v_owner;
 SELECT coalesce(jsonb_agg(level_id ORDER BY level_id) FILTER(WHERE won_at IS NOT NULL),'[]'::jsonb),
        coalesce(jsonb_agg(level_id ORDER BY level_id) FILTER(WHERE boosted_at IS NOT NULL),'[]'::jsonb),
        coalesce(jsonb_agg(level_id ORDER BY level_id) FILTER(WHERE second_boosted_at IS NOT NULL),'[]'::jsonb),
        coalesce(jsonb_object_agg(level_id,coalesce(win_coins,1)) FILTER(WHERE won_at IS NOT NULL),'{}'::jsonb)
 INTO v_won,v_boosted,v_second,v_rewards FROM bee.gem_vault_receipts WHERE owner_id=v_owner AND (level_id LIKE 'vault-%' OR level_id=p_level_id);
 RETURN jsonb_build_object('balance',v_balance,'won',v_won,'boosted',v_boosted,'second_boosted',v_second,'rewards',v_rewards,'awarded',v_awarded,'charged',v_charged,'task_redeemed',v_task IS NOT NULL,'task_offers',bee.vault_task_offers(v_owner,p_level_id));
END;
$$;
REVOKE ALL ON FUNCTION bee.gem_vault(text,text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION bee.gem_vault(text,text,jsonb) TO authenticated;


-- Preserve game-linked task history in the existing routine retention policy.
CREATE OR REPLACE FUNCTION bee.prune_routine_recurring_history(
 p_owner uuid,p_policy jsonb,p_dry_run boolean DEFAULT true
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE
 v_ids uuid[];
 v_widget_task_ids uuid[]:='{}'::uuid[];
 v_before jsonb;
 v_after jsonb;
 v_removed int:=0;
 v_ledger_count int:=0;
 v_detached int:=0;
BEGIN
 IF p_owner IS NULL OR p_policy IS NULL OR jsonb_typeof(p_policy)<>'object'
    OR p_dry_run IS NULL THEN
  RAISE EXCEPTION 'Explicit owner, routine policy and dry-run choice required';
 END IF;
 -- Avoid holding up interactive activity. A contended maintenance run can retry
 -- later without touching anything. All checks and effects are atomic.
 IF NOT p_dry_run THEN
  LOCK TABLE public.tasks,public.reward_ledger,public.activity_log,public.three_things,
   bee.cryptogram_issues,bee.cryptogram_receipts,bee.gem_vault_task_offers
   IN SHARE ROW EXCLUSIVE MODE NOWAIT;
  IF to_regclass('bee.widget_possibility_receipts') IS NOT NULL THEN
   EXECUTE 'LOCK TABLE bee.widget_possibility_receipts IN SHARE ROW EXCLUSIVE MODE NOWAIT';
  END IF;
 END IF;
 -- The optional Android widget pilot receipt store may not exist on clean
 -- installations. Protect its references whenever the store is installed.
 IF to_regclass('bee.widget_possibility_receipts') IS NOT NULL THEN
  EXECUTE 'SELECT coalesce(array_agg(DISTINCT task_id),ARRAY[]::uuid[]) FROM bee.widget_possibility_receipts WHERE task_id IS NOT NULL' INTO v_widget_task_ids;
 END IF;
 WITH ranked AS MATERIALIZED (
  SELECT t.*,
   row_number() OVER (PARTITION BY recurrence_series_id ORDER BY completed_at DESC NULLS LAST,due_at DESC,id) AS completion_rank,
   row_number() OVER (PARTITION BY recurrence_series_id ORDER BY due_at DESC,completed_at DESC NULLS LAST,id) AS due_rank
  FROM public.tasks t WHERE owner_id=p_owner AND status='completed'
   AND recurrence_rule IS NOT NULL AND recurrence_series_id IS NOT NULL
 )
 SELECT coalesce(array_agg(id),'{}'::uuid[]) INTO v_ids
 FROM (
  SELECT t.id FROM ranked t
  WHERE jsonb_typeof(p_policy->(t.recurrence_series_id::text))='array'
   AND (p_policy->(t.recurrence_series_id::text)) ? t.title
   AND t.completed_at < now()-interval '14 days'
   AND t.updated_at < now()-interval '14 days'
   AND t.due_at < now()-interval '14 days'
   AND nullif(btrim(t.completion_notes),'') IS NULL
   AND t.activity_id IS NULL
   -- Daily and sub-weekly routines keep at least their latest occurrence.
   -- Weekly and less frequent ones retain at least their most recent three.
   AND least(t.completion_rank,t.due_rank) > CASE WHEN
    t.recurrence_rule='daily' OR t.recurrence_rule ~ '^every:[1-6]:days$'
    THEN 1 ELSE 3 END
   AND NOT EXISTS(SELECT 1 FROM public.activity_log a WHERE a.task_id=t.id)
   AND NOT EXISTS(SELECT 1 FROM public.three_things a WHERE a.task_id=t.id)
   AND NOT (t.id=ANY(v_widget_task_ids))
   AND NOT EXISTS(SELECT 1 FROM bee.cryptogram_issues a WHERE a.task_id=t.id)
   AND NOT EXISTS(SELECT 1 FROM bee.cryptogram_receipts a WHERE a.task_id=t.id)
   AND NOT EXISTS(SELECT 1 FROM bee.gem_vault_task_offers o WHERE o.owner_id=p_owner AND o.completed_task_id=t.id)
   -- A task with any unconventional ledger linkage stays intact.
   AND NOT EXISTS(SELECT 1 FROM public.reward_ledger l WHERE l.task_id=t.id
    AND (l.owner_id IS DISTINCT FROM p_owner OR l.reason IS DISTINCT FROM 'task_completed'
     OR l.retired_task_id IS NOT NULL))
  ORDER BY t.completed_at,t.id LIMIT 250
 ) candidates;
 SELECT count(*)::int INTO v_ledger_count FROM public.reward_ledger
 WHERE owner_id=p_owner AND task_id=ANY(v_ids);
 SELECT jsonb_build_object('entries',count(*),
  'earned',coalesce(sum(coins_delta::bigint) FILTER (WHERE coins_delta>0),0),
  'spent',coalesce(-sum(coins_delta::bigint) FILTER (WHERE coins_delta<0),0))
 INTO v_before FROM public.reward_ledger WHERE owner_id=p_owner;
 IF NOT p_dry_run AND cardinality(v_ids)>0 THEN
  -- Preserve the original completion identity on the existing ledger row,
  -- without changing the amount, reason, date, ID, owner, or balance.
  UPDATE public.reward_ledger SET retired_task_id=task_id,task_id=NULL
  WHERE owner_id=p_owner AND task_id=ANY(v_ids);
  GET DIAGNOSTICS v_detached=ROW_COUNT;
  IF v_detached<>v_ledger_count THEN RAISE EXCEPTION 'Ledger link count changed'; END IF;
  DELETE FROM public.tasks WHERE owner_id=p_owner AND id=ANY(v_ids)
    AND status='completed';
  GET DIAGNOSTICS v_removed=ROW_COUNT;
  IF v_removed<>cardinality(v_ids) THEN RAISE EXCEPTION 'Task count changed'; END IF;
  IF (SELECT count(*) FROM public.reward_ledger WHERE owner_id=p_owner
   AND retired_task_id=ANY(v_ids) AND task_id IS NULL)<>v_ledger_count THEN
   RAISE EXCEPTION 'Retired reward provenance missing';
  END IF;
 END IF;
 SELECT jsonb_build_object('entries',count(*),
  'earned',coalesce(sum(coins_delta::bigint) FILTER (WHERE coins_delta>0),0),
  'spent',coalesce(-sum(coins_delta::bigint) FILTER (WHERE coins_delta<0),0))
 INTO v_after FROM public.reward_ledger WHERE owner_id=p_owner;
 IF NOT p_dry_run AND v_before IS DISTINCT FROM v_after THEN
  RAISE EXCEPTION 'Currency ledger changed; rolling back task retention';
 END IF;
 RETURN jsonb_build_object('dry_run',p_dry_run,'eligible',cardinality(v_ids),
  'removed',v_removed,'reward_links_preserved',v_ledger_count,
  'ledger_before',v_before,'ledger_after',v_after);
END;
$$;
