-- One current answer per owner. Do not backfill or delete historical Wordle rows.
create table public.wordle_latest_answer (
  owner_id uuid primary key references auth.users (id) on delete cascade,
  puzzle_date date not null,
  answer text not null check (answer ~ '^[A-Z]{5}$')
);

alter table public.wordle_latest_answer enable row level security;
revoke all on public.wordle_latest_answer from public, anon, authenticated;
grant select, insert, update (puzzle_date, answer) on public.wordle_latest_answer to authenticated;
grant select, insert, update on public.wordle_latest_answer to service_role;

create policy wordle_latest_read_own on public.wordle_latest_answer
  for select to authenticated using (owner_id = (select auth.uid()));
create policy wordle_latest_insert_own on public.wordle_latest_answer
  for insert to authenticated with check (owner_id = (select auth.uid()));
create policy wordle_latest_update_own on public.wordle_latest_answer
  for update to authenticated using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create function public.save_wordle_latest_answer(p_date date, p_answer text)
returns boolean
language plpgsql security invoker set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  if p_date is null or p_date > (now() at time zone 'America/New_York')::date
    or p_answer is null or p_answer !~ '^[A-Z]{5}$' then
    raise exception 'Invalid Wordle date or answer' using errcode = '22023';
  end if;

  insert into public.wordle_latest_answer as existing (owner_id, puzzle_date, answer)
  values (auth.uid(), p_date, p_answer)
  on conflict (owner_id) do update set puzzle_date = excluded.puzzle_date, answer = excluded.answer
  where existing.puzzle_date <= excluded.puzzle_date;
  return found;
end;
$$;

revoke all on function public.save_wordle_latest_answer(date,text) from public, anon, authenticated;
grant execute on function public.save_wordle_latest_answer(date,text) to authenticated;
