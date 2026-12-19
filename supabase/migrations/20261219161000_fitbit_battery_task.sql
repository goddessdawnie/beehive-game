begin;

create table bee.fitbit_battery_state (
  owner_id uuid primary key,
  last_sync_at timestamptz not null,
  last_level integer not null check (last_level between 0 and 100),
  reminded boolean not null
);
alter table bee.fitbit_battery_state enable row level security;
revoke all on bee.fitbit_battery_state from public, anon, authenticated, service_role;

create function public.beehive_record_fitbit_battery(
  p_owner uuid, p_level integer, p_synced_at timestamptz
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  previous bee.fitbit_battery_state%rowtype;
  reminded boolean;
  outcome text;
begin
  perform bee.check_owner(p_owner);
  if p_level is null or p_level not between 0 and 100 or p_synced_at is null
      or p_synced_at < now() - interval '4 hours'
      or p_synced_at > now() + interval '5 minutes' then
    return 'unusable_reading';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('bee:' || p_owner::text,0));
  select * into previous from bee.fitbit_battery_state where owner_id = p_owner;
  if previous.last_sync_at >= p_synced_at then
    return 'already_seen';
  end if;

  reminded := coalesce(previous.reminded, false);
  outcome := 'no_task_needed';
  if p_level >= 20 then
    reminded := false;
  elsif p_level < 10 and not reminded then
    if exists (
      select 1 from public.tasks
      where owner_id = p_owner and status = 'open' and lower(btrim(title)) = 'charge fitbit'
    ) then
      outcome := 'task_already_open';
    else
      perform bee.command(p_owner, pg_catalog.gen_random_uuid(), 'task.create',
        pg_catalog.jsonb_build_object(
          'title', 'Charge Fitbit',
          'difficulty', 'tiny',
          'reward_coins', 0,
          'planned_on', (now() at time zone 'America/New_York')::date,
          'instructions', pg_catalog.format('Last synced battery: %s%%.',p_level)
        ));
      outcome := 'task_created';
    end if;
    reminded := true;
  end if;

  insert into bee.fitbit_battery_state(owner_id,last_sync_at,last_level,reminded)
    values(p_owner,p_synced_at,p_level,reminded)
  on conflict(owner_id) do update
    set last_sync_at=excluded.last_sync_at, last_level=excluded.last_level, reminded=excluded.reminded;
  return outcome;
end;
$$;
revoke all on function public.beehive_record_fitbit_battery(uuid,integer,timestamptz) from public, anon, authenticated;
grant execute on function public.beehive_record_fitbit_battery(uuid,integer,timestamptz) to service_role;

commit;
