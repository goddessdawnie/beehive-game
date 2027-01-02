-- Use one eligibility gate for new direct/linked offers, rerolls and redemption.
-- Keep ordinary same-day tasks, recurrence rows, existing receipts and quote policy intact.
CREATE OR REPLACE FUNCTION bee.play_task_available(t public.tasks,p_pref text,p_policy text)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT t.status='open' AND t.difficulty IN ('tiny','medium')
  AND (t.planned_on IS NULL OR t.planned_on<=(now() AT TIME ZONE 'America/New_York')::date)
  AND CASE p_policy WHEN 'cryptogram' THEN t.due_at IS NULL AND t.recurrence_rule IS NULL
   WHEN 'boost' THEN
    (t.due_at IS NULL OR (t.due_at AT TIME ZONE 'America/New_York')::date<=(now() AT TIME ZONE 'America/New_York')::date)
    -- A recurring task with a due timestamp is scheduled, not merely dated.
    AND (t.recurrence_rule IS NULL OR t.due_at IS NULL OR t.due_at<now())
    AND bee.play_task_location_matches(p_pref,(SELECT a.property FROM public.activity_catalog a WHERE a.id=t.activity_id AND a.owner_id=t.owner_id),t.task_location)
    AND NOT EXISTS(SELECT 1 FROM bee.play_task_offers o WHERE o.owner_id=t.owner_id AND o.completed_task_id=t.id)
   ELSE false END
$$;

