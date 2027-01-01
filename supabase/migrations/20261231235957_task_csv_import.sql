-- A single owner-scoped atomic spreadsheet batch. No history, ledger, game
-- state or catalog ratings are writable. Explicit removal uses the ordinary
-- task cancellation/series stop and Possibility archive semantics.
create function public.apply_task_csv(
 p_owner uuid, p_kind text, p_changes jsonb
) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
 v_owner uuid := auth.uid();
 v_row jsonb;
 v_id uuid;
 v_action text;
 v_patch jsonb;
 v_expected timestamptz;
 v_task public.tasks%rowtype;
 v_catalog public.activity_catalog%rowtype;
 v_added int := 0;
 v_updated int := 0;
 v_removed int := 0;
 v_count int;
begin
 if v_owner is null or p_owner is distinct from v_owner then
  raise exception 'Account changed or authentication required' using errcode='42501';
 end if;
 if p_kind is null or p_kind not in ('tasks','possibilities') then raise exception 'Invalid spreadsheet type'; end if;
 if jsonb_typeof(p_changes) is distinct from 'array' then raise exception 'Invalid batch'; end if;
 if jsonb_array_length(p_changes) not between 1 and 500 then raise exception 'Batch must contain 1–500 changes'; end if;
 if (select count(distinct e->>'id') from jsonb_array_elements(p_changes) e) <> jsonb_array_length(p_changes) then
  raise exception 'Missing or duplicate row ID';
 end if;
 -- Deterministic lock order; a late conflict aborts the whole transaction.
 for v_row in select e from jsonb_array_elements(p_changes) e order by e->>'id' loop
  if jsonb_typeof(v_row) is distinct from 'object' or v_row - array['id','action','patch','expected_updated_at'] <> '{}'::jsonb then raise exception 'Unexpected batch key'; end if;
  v_id := (v_row->>'id')::uuid;
  v_action := v_row->>'action';
  v_expected := (v_row->>'expected_updated_at')::timestamptz;
  v_patch := v_row->'patch';
  if v_id is null or v_action is null or v_action not in ('add','update','delete')
    or jsonb_typeof(v_patch) is distinct from 'object'
    or (v_action='add') is distinct from (v_expected is null)
    or (v_action='delete' and v_patch<>'{}'::jsonb)
    or (v_action<>'delete' and v_patch='{}'::jsonb) then raise exception 'Invalid row action'; end if;
  if p_kind='tasks' then
   if v_patch - array['title','task_location','difficulty','task_category','instructions','reward_coins','due_at','planned_on','recurrence_rule'] <> '{}'::jsonb then raise exception 'Protected task field'; end if;
   if v_action='add' then
    v_task := null;
    v_task := jsonb_populate_record(v_task,v_patch);
   else
    select * into v_task from public.tasks where owner_id=v_owner and id=v_id for update;
    if not found or v_task.status<>'open' or v_task.updated_at is distinct from v_expected then
     raise exception 'Task changed or no longer available; export again' using errcode='40001';
    end if;
    if v_action='delete' then
     -- Protect anomalies (e.g. an old earned reward still attached to an open task).
     if exists(select 1 from public.reward_ledger where owner_id=v_owner and task_id=v_id and reason='task_completed') then raise exception 'This task has earned history; cancel it individually'; end if;
     if v_task.recurrence_rule is not null then
      perform public.stop_recurring_series(v_id);
     else
      perform public.set_task_status(v_id,'cancelled');
     end if;
     v_removed := v_removed+1;
     continue;
    end if;
    v_task := jsonb_populate_record(v_task,v_patch);
   end if;
   if v_task.title is null or btrim(v_task.title)='' or length(v_task.title)>250
    or length(v_task.task_location)>120 or length(v_task.task_category)>120 or length(v_task.instructions)>20000
    or v_task.reward_coins is null or v_task.reward_coins not between 0 and 999
    or (v_task.recurrence_rule is not null and (v_task.due_at is null or v_task.recurrence_rule !~ '^(daily|weekly|monthly:(0?[1-9]|[12][0-9]|3[01])|every:[1-9][0-9]{0,2}:(days|weeks))$'))
    then raise exception 'Invalid task values'; end if;
   if v_action='add' then
    insert into public.tasks(id,owner_id,title,task_location,difficulty,task_category,instructions,reward_coins,due_at,planned_on,recurrence_rule,recurrence_series_id,task_origin)
    values(v_id,v_owner,v_task.title,v_task.task_location,v_task.difficulty,v_task.task_category,v_task.instructions,v_task.reward_coins,v_task.due_at,v_task.planned_on,v_task.recurrence_rule,case when v_task.recurrence_rule is not null then gen_random_uuid() end,'user');
    v_added := v_added+1;
   else
    update public.tasks set title=v_task.title,task_location=v_task.task_location,difficulty=v_task.difficulty,task_category=v_task.task_category,instructions=v_task.instructions,reward_coins=v_task.reward_coins,due_at=v_task.due_at,planned_on=v_task.planned_on,recurrence_rule=v_task.recurrence_rule,
     recurrence_series_id=case when v_task.recurrence_rule is not null then coalesce(v_task.recurrence_series_id,gen_random_uuid()) end,updated_at=clock_timestamp()
     where owner_id=v_owner and id=v_id and status='open' and updated_at=v_expected;
    get diagnostics v_count=row_count;
    if v_count<>1 then raise exception 'Task changed; export again' using errcode='40001'; end if;
    v_updated := v_updated+1;
   end if;
  else
   if v_patch - array['title','property','locations','suggested_difficulty','category','notes','work_compatible'] <> '{}'::jsonb then raise exception 'Protected Possibility field'; end if;
   if v_action='add' then
    v_catalog := null;
    v_catalog := jsonb_populate_record(v_catalog,v_patch);
   else
    select * into v_catalog from public.activity_catalog where owner_id=v_owner and id=v_id for update;
    if not found or not v_catalog.active or v_catalog.updated_at is distinct from v_expected then
     raise exception 'Possibility changed or no longer available; export again' using errcode='40001';
    end if;
    if v_action='delete' then
     update public.activity_catalog set active=false,updated_at=clock_timestamp() where owner_id=v_owner and id=v_id;
     v_removed := v_removed+1;
     continue;
    end if;
    v_catalog := jsonb_populate_record(v_catalog,v_patch);
   end if;
   if v_catalog.title is null or btrim(v_catalog.title)='' or length(v_catalog.title)>250 or v_catalog.category is null or length(v_catalog.category)>120 or length(v_catalog.notes)>20000 or v_catalog.locations is null
    or cardinality(v_catalog.locations)>100 or exists(select 1 from unnest(v_catalog.locations) l where l is null or length(l)>250)
    then raise exception 'Invalid Possibility values'; end if;
   if v_action='add' then
    insert into public.activity_catalog(id,owner_id,title,property,locations,suggested_difficulty,category,notes,work_compatible,source_system)
    values(v_id,v_owner,v_catalog.title,v_catalog.property,v_catalog.locations,v_catalog.suggested_difficulty,v_catalog.category,v_catalog.notes,v_catalog.work_compatible,'beehive');
    v_added := v_added+1;
   else
    update public.activity_catalog set title=v_catalog.title,property=v_catalog.property,locations=v_catalog.locations,suggested_difficulty=v_catalog.suggested_difficulty,category=v_catalog.category,notes=v_catalog.notes,work_compatible=v_catalog.work_compatible,updated_at=clock_timestamp()
    where owner_id=v_owner and id=v_id and active and updated_at=v_expected;
    get diagnostics v_count=row_count;
    if v_count<>1 then raise exception 'Possibility changed; export again' using errcode='40001'; end if;
    v_updated := v_updated+1;
   end if;
  end if;
 end loop;
 return jsonb_build_object('added',v_added,'updated',v_updated,'removed',v_removed);
end;
$$;
revoke all on function public.apply_task_csv(uuid,text,jsonb) from public,anon,service_role;
grant execute on function public.apply_task_csv(uuid,text,jsonb) to authenticated;
