-- The home-screen widget never changes existing notes, including on duplicate taps.
create or replace function public.beehive_widget_complete(p_task_id uuid)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  owner uuid := auth.uid();
  current_status text;
begin
  if owner is null then
    raise exception 'Authentication required';
  end if;
  select status into current_status
  from public.tasks
  where id = p_task_id and owner_id = owner
  for update;
  if not found then
    raise exception 'Task not found';
  end if;
  if current_status = 'completed' then return current_status; end if;
  if current_status <> 'open' then return current_status; end if;
  perform public.set_task_status(p_task_id, 'completed');
  return 'completed';
end;
$$;
revoke all on function public.beehive_widget_complete(uuid) from public, anon;
grant execute on function public.beehive_widget_complete(uuid) to authenticated;
