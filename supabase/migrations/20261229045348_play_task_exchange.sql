-- Shared private Play task exchange. Move the existing offer table in place;
-- do not recreate tasks, reissue offers, or modify any historic game receipts.
-- Fail fast rather than race an interactive draw/redemption during backfill.
LOCK TABLE bee.gem_vault_catalog,bee.gem_vault_task_offers IN ACCESS EXCLUSIVE MODE NOWAIT;
CREATE TABLE bee.play_task_batches (
 owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 game_key text NOT NULL CHECK(game_key ~ '^[a-z][a-z0-9-]{0,63}$'),
 instance_id text NOT NULL CHECK(length(instance_id) BETWEEN 1 AND 128),
 location_pref text NOT NULL CHECK(location_pref IN ('Florence','Williamsburg','Anywhere')),
 offer_limit smallint NOT NULL CHECK(offer_limit BETWEEN 1 AND 16),
 created_at timestamptz NOT NULL DEFAULT now(),
 -- Preserve the original cascade for Gem Vault. Other games validate their
 -- own instances in their trusted, game-specific transaction adapters.
 vault_level_id text GENERATED ALWAYS AS (CASE WHEN game_key='gem-vault' THEN instance_id END) STORED
  REFERENCES bee.gem_vault_catalog(level_id) ON DELETE CASCADE,
 PRIMARY KEY(owner_id,game_key,instance_id)
);
CREATE INDEX play_task_batches_vault_idx ON bee.play_task_batches(vault_level_id) WHERE vault_level_id IS NOT NULL;
ALTER TABLE bee.play_task_batches ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON bee.play_task_batches FROM PUBLIC,anon,authenticated,service_role;

-- Includes empty pools, so a previous draw cannot silently reroll after migration.
INSERT INTO bee.play_task_batches(owner_id,game_key,instance_id,location_pref,offer_limit)
SELECT owner_id,'gem-vault',level_id,task_location_pref,
 CASE WHEN grade IN ('Diabolical','Nefarious') THEN 2 ELSE 1 END
FROM bee.gem_vault_catalog WHERE task_location_pref IS NOT NULL;
COMMENT ON COLUMN bee.gem_vault_catalog.task_location_pref IS 'Historical pre-exchange draw marker. New location snapshots are stored in bee.play_task_batches.';

ALTER TABLE bee.gem_vault_task_offers RENAME TO play_task_offers;
ALTER TABLE bee.play_task_offers RENAME COLUMN level_id TO instance_id;
ALTER TABLE bee.play_task_offers ADD COLUMN game_key text NOT NULL DEFAULT 'gem-vault';
ALTER TABLE bee.play_task_offers
 DROP CONSTRAINT gem_vault_task_offers_level_id_fkey,
 DROP CONSTRAINT gem_vault_task_offers_pkey,
 DROP CONSTRAINT gem_vault_task_offers_slot_check,
 ADD CONSTRAINT play_task_offers_pkey PRIMARY KEY(owner_id,game_key,instance_id,slot),
 ADD CONSTRAINT play_task_offers_batch_fkey FOREIGN KEY(owner_id,game_key,instance_id)
  REFERENCES bee.play_task_batches(owner_id,game_key,instance_id) ON DELETE CASCADE,
 ADD CONSTRAINT play_task_offers_slot_check CHECK(slot BETWEEN 1 AND 16);
ALTER TABLE bee.play_task_offers ALTER COLUMN game_key DROP DEFAULT;
ALTER TABLE bee.play_task_offers RENAME CONSTRAINT gem_vault_task_offers_owner_id_completed_task_id_key TO play_task_offers_one_completion;
-- The previous unique (owner_id, completed_task_id) now protects every boost
-- game, not merely vaults. Original rows, timestamps and completion IDs survive.
REVOKE ALL ON bee.play_task_offers FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION bee.play_task_location_matches(p_pref text,p_property text,p_location text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT p_pref='Anywhere' OR (
   (p_property IS NULL OR p_property IN ('Both',p_pref)) AND
   (coalesce(p_location,'') !~* '\m(Florence|Williamsburg)\M'
     OR (p_pref='Florence' AND p_location ~* '\mFlorence\M')
     OR (p_pref='Williamsburg' AND p_location ~* '\mWilliamsburg\M')))
$$;
CREATE FUNCTION bee.play_task_possibility_size(a public.activity_catalog)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT coalesce(a.suggested_difficulty,(
  SELECT size FROM (VALUES ('tiny',a.rating_tiny,1),('medium',a.rating_medium,2),
    ('large',a.rating_large,3),('ugh',a.rating_ugh,4)) r(size,rating,priority)
  WHERE rating>0 ORDER BY rating DESC,priority LIMIT 1))
$$;
CREATE FUNCTION bee.play_task_title_key(p_title text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT lower(btrim(p_title))
$$;
CREATE FUNCTION bee.play_task_available(t public.tasks,p_pref text,p_policy text)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT t.status='open' AND t.difficulty IN ('tiny','medium')
  AND (t.planned_on IS NULL OR t.planned_on<=(now() AT TIME ZONE 'America/New_York')::date)
  AND CASE p_policy WHEN 'cryptogram' THEN t.due_at IS NULL AND t.recurrence_rule IS NULL
   WHEN 'boost' THEN
    (t.due_at IS NULL OR (t.due_at AT TIME ZONE 'America/New_York')::date<=(now() AT TIME ZONE 'America/New_York')::date)
    AND bee.play_task_location_matches(p_pref,(SELECT a.property FROM public.activity_catalog a WHERE a.id=t.activity_id AND a.owner_id=t.owner_id),t.task_location)
    AND NOT EXISTS(SELECT 1 FROM bee.play_task_offers o WHERE o.owner_id=t.owner_id AND o.completed_task_id=t.id)
   ELSE false END
$$;

-- Shared candidate pool, not a single universal gameplay policy. Cryptograms
-- retain their original stricter title/deadline/recurrence/catalog rules, while
-- boosts respect the selected property and allow actionable dated tasks.
-- Selection order/cooldowns remain the responsibility of the calling game.
CREATE FUNCTION bee.play_task_candidates(p_owner uuid,p_pref text,p_policy text)
RETURNS TABLE(source text,source_id uuid,title text,difficulty text,source_updated_at timestamptz,priority integer)
LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT 'task',t.id,t.title,t.difficulty,t.updated_at,1
 FROM public.tasks t WHERE t.owner_id=p_owner AND bee.play_task_available(t,p_pref,p_policy)
  AND (p_policy<>'cryptogram' OR (length(t.title) BETWEEN 4 AND 60 AND t.title ~ '^[[:alpha:][:digit:] .,''!?()&/-]+$'))
 UNION ALL
 SELECT 'possibility',a.id,a.title,bee.play_task_possibility_size(a),a.updated_at,2
 FROM public.activity_catalog a WHERE a.owner_id=p_owner AND a.active
  AND CASE p_policy WHEN 'cryptogram' THEN
   a.category='cleaning' AND a.suggested_difficulty='tiny' AND (a.property IS NULL OR a.property='Both')
   AND length(a.title) BETWEEN 4 AND 60 AND a.title ~ '^[[:alpha:][:digit:] .,''!?()&/-]+$'
   WHEN 'boost' THEN bee.play_task_possibility_size(a) IN ('tiny','medium')
    AND bee.play_task_location_matches(p_pref,a.property,array_to_string(a.locations,', '))
   ELSE false END
  AND NOT EXISTS(SELECT 1 FROM public.tasks t WHERE t.owner_id=p_owner
    AND (t.activity_id=a.id OR bee.play_task_title_key(t.title)=bee.play_task_title_key(a.title))
    AND (t.status='open' OR (t.status='completed' AND (t.completed_at AT TIME ZONE 'America/New_York')::date=(now() AT TIME ZONE 'America/New_York')::date)))
$$;
CREATE FUNCTION bee.play_task_offers_for(p_owner uuid,p_game text,p_instance text)
RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('slot',slot,'title',title,'difficulty',difficulty) ORDER BY slot),'[]'::jsonb)
 FROM bee.play_task_offers WHERE owner_id=p_owner AND game_key=p_game AND instance_id=p_instance
$$;

-- Trusted adapter calls this only after verifying its game instance. Immutable
-- per-instance marker handles empty pools, retries and changing locations.
CREATE FUNCTION bee.play_task_reserve(p_owner uuid,p_game text,p_instance text,p_pref text,p_count integer)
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
  WITH distinct_titles AS (
   SELECT DISTINCT ON (bee.play_task_title_key(c.title)) c.source,c.source_id,c.title,c.difficulty
   FROM bee.play_task_candidates(p_owner,p_pref,'boost') c
   ORDER BY bee.play_task_title_key(c.title),c.priority,random()
  ), picked AS (SELECT * FROM distinct_titles ORDER BY random() LIMIT p_count)
  SELECT p_owner,p_game,p_instance,row_number() OVER ()::smallint,source,source_id,title,difficulty FROM picked;
 END IF;
 RETURN bee.play_task_offers_for(p_owner,p_game,p_instance);
END;
$$;

-- Trusted adapter validates benefit and existing entitlement, acquires owner
-- advisory lock before the pet row/entitlement, then redeems in that same
-- transaction. No browser-callable arbitrary game, task or price parameters.
CREATE FUNCTION bee.play_exchange_lock(p_owner uuid) RETURNS void
LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 PERFORM bee.check_owner(p_owner);
 PERFORM pg_advisory_xact_lock(hashtextextended('bee:'||p_owner::text,0));
END;
$$;
CREATE FUNCTION bee.play_task_redeem(p_owner uuid,p_game text,p_instance text,p_slot integer)
RETURNS uuid LANGUAGE plpgsql SET search_path='' AS $$
DECLARE o bee.play_task_offers%ROWTYPE; t public.tasks%ROWTYPE; a public.activity_catalog%ROWTYPE;
 v_pref text; v_result jsonb;
BEGIN
 PERFORM bee.play_exchange_lock(p_owner);
 SELECT * INTO o FROM bee.play_task_offers WHERE owner_id=p_owner AND game_key=p_game AND instance_id=p_instance AND slot=p_slot FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'No task was offered for this unlock'; END IF;
 IF o.completed_task_id IS NOT NULL THEN RETURN o.completed_task_id; END IF;
 SELECT location_pref INTO v_pref FROM bee.play_task_batches WHERE owner_id=p_owner AND game_key=p_game AND instance_id=p_instance;
 IF o.source='task' THEN
  SELECT * INTO t FROM public.tasks WHERE owner_id=p_owner AND id=o.source_id FOR UPDATE;
 ELSE
  SELECT * INTO a FROM public.activity_catalog WHERE owner_id=p_owner AND id=o.source_id FOR SHARE;
  IF NOT FOUND OR NOT a.active OR a.title IS DISTINCT FROM o.title OR bee.play_task_possibility_size(a) IS DISTINCT FROM o.difficulty
    OR NOT bee.play_task_location_matches(v_pref,a.property,array_to_string(a.locations,', ')) THEN
    RAISE EXCEPTION 'Offered task is no longer available';
  END IF;
  SELECT * INTO t FROM public.tasks WHERE owner_id=p_owner
   AND (activity_id=a.id OR bee.play_task_title_key(title)=bee.play_task_title_key(a.title))
   AND (status='open' OR (status='completed' AND completed_at>=o.offered_at))
   ORDER BY (status='completed') DESC,created_at,id LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN
   v_result:=bee.command(p_owner,gen_random_uuid(),'possibility.activate',jsonb_build_object('activity_id',a.id,'difficulty',o.difficulty));
   SELECT * INTO t FROM public.tasks WHERE owner_id=p_owner AND id=(v_result->'result'->>'id')::uuid FOR UPDATE;
  END IF;
 END IF;
 IF t.id IS NULL OR t.title IS DISTINCT FROM o.title OR t.difficulty IS DISTINCT FROM o.difficulty
  OR NOT bee.play_task_location_matches(v_pref,(SELECT property FROM public.activity_catalog WHERE id=t.activity_id AND owner_id=p_owner),t.task_location)
  OR EXISTS(SELECT 1 FROM bee.play_task_offers WHERE owner_id=p_owner AND completed_task_id=t.id)
  OR NOT coalesce(bee.play_task_available(t,v_pref,'boost') OR (t.status='completed' AND t.completed_at>=o.offered_at),false) THEN
  RAISE EXCEPTION 'Offered task is no longer available';
 END IF;
 IF t.status='open' THEN t:=bee.complete_task_with_notes(p_owner,t.id,NULL); END IF;
 UPDATE bee.play_task_offers SET completed_task_id=t.id WHERE owner_id=p_owner AND game_key=p_game AND instance_id=p_instance AND slot=p_slot;
 RETURN t.id;
END;
$$;
CREATE FUNCTION bee.play_coin_balance(p_owner uuid)
RETURNS bigint LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT (SELECT coalesce(sum(coins_delta),0) FROM public.reward_ledger WHERE owner_id=p_owner)
  -coalesce((SELECT care_points::bigint FROM public.pet_state WHERE owner_id=p_owner),0)*5
$$;
CREATE FUNCTION bee.play_spend_coins(p_owner uuid,p_cost integer,p_reason text)
RETURNS void LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 PERFORM bee.check_owner(p_owner);
 IF p_cost IS NULL OR p_cost<=0 OR nullif(btrim(p_reason),'') IS NULL THEN RAISE EXCEPTION 'Invalid game price'; END IF;
 -- Same lock used by Treasury and Kae care; caller must also guard its
 -- game-specific entitlement before this helper (it is not an open debit RPC).
 PERFORM 1 FROM public.pet_state WHERE owner_id=p_owner FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Kae is unavailable'; END IF;
 IF bee.play_coin_balance(p_owner)<p_cost THEN RAISE EXCEPTION 'Not enough coins'; END IF;
 INSERT INTO public.reward_ledger(owner_id,coins_delta,reason) VALUES(p_owner,-p_cost,p_reason);
END;
$$;
REVOKE ALL ON FUNCTION bee.play_task_location_matches(text,text,text),bee.play_task_possibility_size(public.activity_catalog),
 bee.play_task_title_key(text),bee.play_task_available(public.tasks,text,text),bee.play_task_candidates(uuid,text,text),
 bee.play_task_offers_for(uuid,text,text),bee.play_task_reserve(uuid,text,text,text,integer),bee.play_exchange_lock(uuid),
 bee.play_task_redeem(uuid,text,text,integer),bee.play_coin_balance(uuid),bee.play_spend_coins(uuid,integer,text)
 FROM PUBLIC,anon,authenticated,service_role;

-- Keep the deployed browser RPCs and response shape unchanged.
CREATE OR REPLACE FUNCTION bee.gem_vault_draw_with_tasks(p_id uuid,p_grade text,p_attempt integer,p_moves jsonb,p_location text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_owner uuid:=auth.uid(); v_draw jsonb; v_id text; v_offers jsonb;
BEGIN
 IF p_location IS NULL OR p_location NOT IN ('Florence','Williamsburg','Anywhere') THEN RAISE EXCEPTION 'Invalid Play task location'; END IF;
 v_draw:=bee.gem_vault_draw(p_id,p_grade,p_attempt,p_moves);
 v_id:=v_draw->>'id';
 IF v_draw->>'board' IS NOT NULL THEN
  v_offers:=bee.play_task_reserve(v_owner,'gem-vault',v_id,p_location,CASE WHEN p_grade IN ('Diabolical','Nefarious') THEN 2 ELSE 1 END);
 ELSE v_offers:=bee.play_task_offers_for(v_owner,'gem-vault',v_id);
 END IF;
 RETURN v_draw||jsonb_build_object('task_offers',v_offers);
END;
$$;

CREATE OR REPLACE FUNCTION bee.gem_vault(p_action text,p_level_id text,p_moves jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
 v_owner uuid:=auth.uid(); v_board jsonb; v_grade text; v_reward smallint; v_receipt bee.gem_vault_receipts%ROWTYPE;
 v_balance bigint; v_awarded boolean:=false; v_charged boolean:=false;
 v_task uuid; v_won jsonb; v_boosted jsonb; v_second jsonb; v_rewards jsonb;
BEGIN
 IF v_owner IS NULL THEN RAISE EXCEPTION 'Sign in required' USING ERRCODE='28000'; END IF;
 IF p_action IS NULL OR p_action NOT IN ('status','buy','buy2','task1','task2','claim') THEN RAISE EXCEPTION 'Unknown vault action' USING ERRCODE='22023'; END IF;
 IF p_action<>'status' THEN
  SELECT board,coalesce(grade,CASE WHEN level_id BETWEEN 'vault-031' AND 'vault-038' THEN 'Fiendish' ELSE 'Other' END) INTO v_board,v_grade FROM bee.gem_vault_catalog WHERE level_id=p_level_id AND (owner_id IS NULL OR (owner_id=v_owner AND attempt IS NOT NULL));
  IF NOT FOUND THEN RAISE EXCEPTION 'Unknown vault' USING ERRCODE='22023'; END IF;
  IF p_action IN ('task1','task2') THEN
   PERFORM bee.play_exchange_lock(v_owner);
  END IF;
  -- Existing Treasury purchases and Kae care take this exact owner pet row
  -- lock before checking the shared ledger. Serialize all vault spending
  -- with those operations and with retried/parallel vault requests.
  PERFORM 1 FROM public.pet_state WHERE owner_id=v_owner FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Kae is unavailable'; END IF;
  SELECT * INTO v_receipt FROM bee.gem_vault_receipts WHERE owner_id=v_owner AND level_id=p_level_id;
  IF p_action IN ('buy2','task2') AND (v_grade NOT IN ('Diabolical','Nefarious') OR v_receipt.boosted_at IS NULL) THEN
   RAISE EXCEPTION 'A second extra compartment requires Diabolical or Nefarious and the first purchase' USING ERRCODE='22023';
  END IF;
  IF (p_action IN ('buy','task1') AND v_receipt.boosted_at IS NULL) OR (p_action IN ('buy2','task2') AND v_receipt.second_boosted_at IS NULL) THEN
   IF v_receipt.won_at IS NOT NULL THEN RAISE EXCEPTION 'This vault is already complete'; END IF;
   IF p_action IN ('task1','task2') THEN
    v_task:=bee.play_task_redeem(v_owner,'gem-vault',p_level_id,CASE p_action WHEN 'task1' THEN 1 ELSE 2 END);
   ELSE
    PERFORM bee.play_spend_coins(v_owner,5,(CASE p_action WHEN 'buy' THEN 'gem_vault_space:' ELSE 'gem_vault_space2:' END)||p_level_id);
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
 v_balance:=bee.play_coin_balance(v_owner);
 SELECT coalesce(jsonb_agg(level_id ORDER BY level_id) FILTER(WHERE won_at IS NOT NULL),'[]'::jsonb),
        coalesce(jsonb_agg(level_id ORDER BY level_id) FILTER(WHERE boosted_at IS NOT NULL),'[]'::jsonb),
        coalesce(jsonb_agg(level_id ORDER BY level_id) FILTER(WHERE second_boosted_at IS NOT NULL),'[]'::jsonb),
        coalesce(jsonb_object_agg(level_id,coalesce(win_coins,1)) FILTER(WHERE won_at IS NOT NULL),'{}'::jsonb)
 INTO v_won,v_boosted,v_second,v_rewards FROM bee.gem_vault_receipts WHERE owner_id=v_owner AND (level_id LIKE 'vault-%' OR level_id=p_level_id);
 RETURN jsonb_build_object('balance',v_balance,'won',v_won,'boosted',v_boosted,'second_boosted',v_second,'rewards',v_rewards,'awarded',v_awarded,'charged',v_charged,'task_redeemed',v_task IS NOT NULL,'task_offers',bee.play_task_offers_for(v_owner,'gem-vault',p_level_id));
END;
$$;
REVOKE ALL ON FUNCTION bee.gem_vault(text,text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION bee.gem_vault(text,text,jsonb) TO authenticated;



-- Cryptograms use the same candidate pool, with their existing distinct policy.
CREATE OR REPLACE FUNCTION public.cryptogram_reserve(p_owner uuid,p_id uuid,p_seed bigint,p_kind text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE c record;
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
 -- Shared real-task pool; this game's priority/seed/history stay intact.
 SELECT x.* INTO c FROM bee.play_task_candidates(p_owner,'Anywhere','cryptogram') x
 WHERE NOT EXISTS(SELECT 1 FROM bee.cryptogram_issues i WHERE i.owner_id=p_owner AND i.created_at>now()-interval '7 days'
  AND ((x.source='task' AND i.task_id=x.source_id) OR (x.source='possibility' AND i.activity_id=x.source_id)))
 ORDER BY x.priority,hashtextextended(x.source_id::text,p_seed) LIMIT 1;
 IF NOT FOUND THEN RETURN NULL; END IF;
 INSERT INTO bee.cryptogram_issues(owner_id,puzzle_id,kind,seed,task_id,activity_id,task_title,source_updated_at)
 VALUES(p_owner,p_id,p_kind,p_seed,CASE WHEN c.source='task' THEN c.source_id END,
  CASE WHEN c.source='possibility' THEN c.source_id END,c.title,c.source_updated_at);
 RETURN jsonb_build_object('reserved',true,'title',c.title);
END;
$$;

-- Preserve retention protection across all games.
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
   bee.cryptogram_issues,bee.cryptogram_receipts,bee.play_task_offers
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
   AND NOT EXISTS(SELECT 1 FROM bee.play_task_offers o WHERE o.owner_id=p_owner AND o.completed_task_id=t.id)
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

-- No remaining callers of these vault-only implementations. Public game
-- RPCs are unchanged, including compatibility with already-loaded clients.
DROP FUNCTION bee.vault_redeem_task(uuid,text,smallint),bee.vault_task_offers(uuid,text),
 bee.vault_task_available(public.tasks,text),bee.vault_location_matches(text,text,text),
 bee.vault_possibility_size(public.activity_catalog);
