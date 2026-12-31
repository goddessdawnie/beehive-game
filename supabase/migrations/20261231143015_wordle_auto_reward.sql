-- Retire manual Play claims; keep every historical ledger/claim row.
-- Only an authenticated user's explicit completed-word save awards coins.
-- The Bee's administrative latest-answer upsert remains unaltered and reward-free.
drop function public.claim_daily_game(text);
drop function public.play_claims_today();

comment on table public.daily_game_claims is 'Historical manual Play claims only; no active claim write path.';
comment on table public.daily_reward_games is 'Historical eligible manual Play games, retained for old claim references only.';

create unique index reward_once_per_wordle_date
 on public.reward_ledger(owner_id,reason)
 where reason like 'wordle_completion:%';

-- Existing direct task undo semantics are unaffected. Browser clients cannot
-- erase a Wordle or historical manual game reward to reclaim it.
create policy rewards_preserve_wordle_and_manual_game_claims on public.reward_ledger
 as restrictive for delete to authenticated
 using (reason not like 'wordle_completion:%' and reason not like 'game_daily:%');

create function public.save_wordle_completion(p_date date,p_answer text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
 v_owner uuid := auth.uid();
 v_reason text;
 v_legacy text;
 v_awarded boolean := false;
begin
 if v_owner is null then raise exception 'Sign in required'; end if;
 if p_date is null or p_date > (now() at time zone 'America/New_York')::date
   or p_answer is null or p_answer !~ '^[A-Z]{5}$' then
   raise exception 'Invalid Wordle date or answer' using errcode='22023';
 end if;
 -- Same lock namespace as the retired claim function protects an in-flight
 -- old-client claim during rollout, as well as simultaneous completion saves.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('beehive-play-claims:'||v_owner::text,0));
 insert into public.wordle_latest_answer as existing(owner_id,puzzle_date,answer)
 values(v_owner,p_date,p_answer)
 on conflict(owner_id) do update set puzzle_date=excluded.puzzle_date,answer=excluded.answer
 where existing.puzzle_date<=excluded.puzzle_date;
 if not found then return jsonb_build_object('saved',false,'coins',0,'credited',false); end if;

 v_reason:='wordle_completion:'||p_date::text;
 v_legacy:='game_daily:wordle:'||p_date::text;
 -- Earlier manual claims used either the exact day or a numbered claim suffix.
 -- Do not pay a new reward for a puzzle date already credited under either form.
 if not exists(select 1 from public.reward_ledger r where r.owner_id=v_owner
   and r.coins_delta=2 and (r.reason=v_legacy or r.reason like v_legacy||':claim-%')) then
  insert into public.reward_ledger(owner_id,coins_delta,reason)
  values(v_owner,2,v_reason)
  on conflict(owner_id,reason) where reason like 'wordle_completion:%' do nothing;
  v_awarded:=found;
 end if;
 return jsonb_build_object('saved',true,'coins',case when v_awarded then 2 else 0 end,'credited',true);
end;
$$;
revoke all on function public.save_wordle_completion(date,text) from public,anon,authenticated,service_role;
grant execute on function public.save_wordle_completion(date,text) to authenticated;

-- Older cached screens can still explicitly save a completed word with the
-- boolean return contract; the new UI uses the richer automatic reward receipt.
create or replace function public.save_wordle_latest_answer(p_date date,p_answer text)
returns boolean language sql security invoker set search_path = '' as $$
 select (public.save_wordle_completion(p_date,p_answer)->>'saved')::boolean;
$$;
revoke all on function public.save_wordle_latest_answer(date,text) from public,anon,authenticated,service_role;
grant execute on function public.save_wordle_latest_answer(date,text) to authenticated;
