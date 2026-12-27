-- Routine history retention is an administrative, explicitly opted-in policy.
-- Pass an owner and a private JSON object mapping approved series UUIDs to arrays
-- of exact routine titles. New/renamed series are preserved until reviewed.
-- Keep currency provenance and replay protection independently of task lifetime.
ALTER TABLE public.reward_ledger ADD COLUMN retired_task_id uuid;
ALTER TABLE public.reward_ledger ADD CONSTRAINT reward_ledger_one_task_reference
 CHECK (retired_task_id IS NULL OR task_id IS NULL);
CREATE UNIQUE INDEX reward_once_per_active_or_retired_task
 ON public.reward_ledger ((coalesce(task_id,retired_task_id)))
 WHERE reason='task_completed';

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
   bee.cryptogram_issues,bee.cryptogram_receipts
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
REVOKE ALL ON FUNCTION bee.prune_routine_recurring_history(uuid,jsonb,boolean)
 FROM PUBLIC,anon,authenticated,service_role;
