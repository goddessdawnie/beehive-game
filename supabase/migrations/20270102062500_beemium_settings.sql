-- Singleton administrative balance settings. No client write grant.
CREATE TABLE bee.beemium_settings (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 skip_cost integer NOT NULL DEFAULT 50 CHECK(skip_cost BETWEEN 1 AND 10000),
 reroll_cost integer NOT NULL DEFAULT 10 CHECK(reroll_cost BETWEEN 1 AND 10000),
 generated_percent integer NOT NULL DEFAULT 30 CHECK(generated_percent BETWEEN 0 AND 100),
 menu_size integer NOT NULL DEFAULT 3 CHECK(menu_size BETWEEN 1 AND 8),
 overdue_weight numeric NOT NULL DEFAULT 3 CHECK(overdue_weight BETWEEN 0.1 AND 100),
 anytime_weight numeric NOT NULL DEFAULT 1.5 CHECK(anytime_weight BETWEEN 0.1 AND 100),
 quote_quest_percent integer NOT NULL DEFAULT 12 CHECK(quote_quest_percent BETWEEN 0 AND 100)
);
INSERT INTO bee.beemium_settings DEFAULT VALUES;
ALTER TABLE bee.beemium_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON bee.beemium_settings FROM PUBLIC,anon,authenticated,service_role;
-- Read one validated row in the statement snapshot; all trusted receipts quote
-- the real price and old already-completed purchases remain idempotent.
CREATE FUNCTION bee.beemium_config() RETURNS bee.beemium_settings
LANGUAGE sql STABLE SET search_path='' AS $$ SELECT * FROM bee.beemium_settings WHERE singleton $$;
REVOKE ALL ON FUNCTION bee.beemium_config() FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.beemium_policy() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required' USING ERRCODE='28000'; END IF;
 PERFORM bee.check_owner(auth.uid());
 RETURN to_jsonb(bee.beemium_config())-'singleton';
END $$;
REVOKE ALL ON FUNCTION public.beemium_policy() FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.beemium_policy() TO authenticated;
-- Existing batch size, not the currently configured size: a settings change
-- never changes the slots or meaning of a displayed menu.
CREATE FUNCTION bee.play_task_batch_limit(p_owner uuid,p_game text,p_instance text) RETURNS integer
LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT offer_limit::integer FROM bee.play_task_batches WHERE owner_id=p_owner AND game_key=p_game AND instance_id=p_instance
$$;
CREATE FUNCTION bee.play_task_menu_slots(p_owner uuid,p_game text,p_instance text,p_two boolean DEFAULT false,p_second boolean DEFAULT false)
RETURNS integer[] LANGUAGE sql STABLE SET search_path='' AS $$
 WITH n AS (SELECT coalesce(bee.play_task_batch_limit(p_owner,p_game,p_instance),CASE WHEN p_two THEN 6 ELSE 3 END) total)
 SELECT CASE WHEN NOT p_two THEN ARRAY(SELECT generate_series(1,total))
 WHEN total=2 THEN CASE WHEN p_second THEN ARRAY[2] ELSE ARRAY[1] END
 WHEN total=4 THEN CASE WHEN p_second THEN ARRAY[2,4] ELSE ARRAY[1,3] END
 WHEN p_second THEN ARRAY[2,5,6]||ARRAY(SELECT generate_series(8,total,2))
 ELSE ARRAY[1,3,4]||ARRAY(SELECT generate_series(7,total,2)) END FROM n
$$;
REVOKE ALL ON FUNCTION bee.play_task_batch_limit(uuid,text,text),bee.play_task_menu_slots(uuid,text,text,boolean,boolean) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION bee.play_task_boost_weight(p_source text,p_due_at timestamptz,p_planned_on date,p_now timestamptz)
RETURNS double precision LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT CASE WHEN p_source='task' AND p_due_at<p_now THEN (bee.beemium_config()).overdue_weight
  WHEN p_source='task' AND p_due_at IS NULL
   AND p_planned_on IS DISTINCT FROM (p_now AT TIME ZONE 'America/New_York')::date THEN (bee.beemium_config()).anytime_weight
  ELSE 1.0 END::double precision
$$;

CREATE OR REPLACE FUNCTION bee.task_pull_slots(p_mode text,p_slots integer[]) RETURNS integer[]
LANGUAGE sql VOLATILE SET search_path='' AS $$
 SELECT coalesce(array_agg(s ORDER BY s),'{}'::integer[]) FROM unnest(p_slots) s
 WHERE p_mode='generated' OR (p_mode='mixed' AND random()<(bee.beemium_config()).generated_percent/100.0)
$$;

CREATE OR REPLACE FUNCTION bee.play_task_reroll(p_owner uuid,p_game text,p_instance text,p_slots integer[],p_request uuid,p_expected_version integer,p_expected_cost integer)
RETURNS jsonb LANGUAGE plpgsql SET search_path='' AS $$
DECLARE v_batch bee.play_task_batches%ROWTYPE; v_reason text; v_new jsonb; v_keep jsonb;
 v_count integer; v_cost integer:=(bee.beemium_config()).reroll_cost; v_version integer;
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
 IF EXISTS(SELECT 1 FROM public.reward_ledger WHERE owner_id=p_owner AND reason=v_reason AND coins_delta<0) THEN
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
   AND EXISTS(SELECT 1 FROM bee.task_pull_candidates(p_owner,v_batch.location_pref,'boost','existing') c
    WHERE c.source=o.source AND c.source_id=o.source_id AND c.title=o.title AND c.difficulty=o.difficulty)
  ORDER BY o.slot LIMIT cardinality(p_slots)-v_count
 ) SELECT coalesce(jsonb_agg(to_jsonb(k)),'[]'::jsonb) INTO v_keep FROM kept k;
 PERFORM bee.play_spend_coins(p_owner,v_cost,v_reason,p_expected_cost);
 DELETE FROM bee.play_task_offers WHERE owner_id=p_owner AND game_key=p_game AND instance_id=p_instance AND slot=ANY(p_slots) AND completed_task_id IS NULL;
 INSERT INTO bee.play_task_offers(owner_id,game_key,instance_id,slot,source,source_id,title,difficulty,offered_at)
 SELECT p_owner,p_game,p_instance,p_slots[e.ordinal::integer],e.value->>'source',(e.value->>'source_id')::uuid,
  e.value->>'title',e.value->>'difficulty',(e.value->>'offered_at')::timestamptz
 FROM jsonb_array_elements(v_new||v_keep) WITH ORDINALITY e(value,ordinal);
 UPDATE bee.play_task_batches SET menu_version=menu_version+1,pull_slots=bee.task_pull_slots('mixed',p_slots),pull_started_at=NULL,offer_limit=greatest(offer_limit,(SELECT max(x) FROM unnest(p_slots) x))
 WHERE owner_id=p_owner AND game_key=p_game AND instance_id=p_instance RETURNING menu_version INTO v_version;
 RETURN jsonb_build_object('menu_version',v_version,'task_offers',bee.play_task_offers_for(p_owner,p_game,p_instance),'reroll_charged',true,'reroll_cost',v_cost);
END;
$$;

CREATE OR REPLACE FUNCTION bee.gem_vault_draw_with_tasks(p_id uuid,p_grade text,p_attempt integer,p_moves jsonb,p_location text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_owner uuid:=auth.uid(); v_draw jsonb; v_id text; v_offers jsonb;
BEGIN
 IF v_owner IS NULL THEN RAISE EXCEPTION 'Sign in required' USING ERRCODE='28000'; END IF;
 IF p_location IS NULL OR p_location NOT IN ('Florence','Williamsburg','Anywhere') THEN RAISE EXCEPTION 'Invalid Play task location'; END IF;
 -- A draw retry must return one coherent menu/version pair even while a
 -- different device attempts a reroll of the same saved vault.
 PERFORM bee.play_exchange_lock(v_owner);
 v_draw:=bee.gem_vault_draw(p_id,p_grade,p_attempt,p_moves);
 v_id:=v_draw->>'id';
 IF v_draw->>'board' IS NOT NULL THEN
  v_offers:=bee.play_task_reserve(v_owner,'gem-vault',v_id,p_location,(bee.beemium_config()).menu_size * CASE WHEN p_grade IN ('Diabolical','Nefarious') THEN 2 ELSE 1 END);
 ELSE v_offers:=bee.play_task_offers_for(v_owner,'gem-vault',v_id);
 END IF;
 RETURN v_draw||jsonb_build_object('task_offers',v_offers,'menu_version',bee.play_task_menu_version(v_owner,'gem-vault',v_id),'reroll_cost',(bee.beemium_config()).reroll_cost,'offer_limit',bee.play_task_batch_limit(v_owner,'gem-vault',v_id));
END;
$$;

CREATE OR REPLACE FUNCTION bee.gem_vault(p_action text,p_level_id text,p_moves jsonb,p_expected_cost integer,p_offer_slot integer,p_menu_version integer,p_reroll_request uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
 v_owner uuid:=auth.uid(); v_board jsonb; v_grade text; v_reward smallint; v_receipt bee.gem_vault_receipts%ROWTYPE;
 v_coin_cost integer:=(bee.beemium_config()).skip_cost;
 v_balance bigint; v_awarded boolean:=false; v_charged boolean:=false;
 v_task uuid; v_offer_slot integer; v_reroll jsonb; v_reroll_slots integer[]; v_won jsonb; v_boosted jsonb; v_second jsonb; v_rewards jsonb;
BEGIN
 IF v_owner IS NULL THEN RAISE EXCEPTION 'Sign in required' USING ERRCODE='28000'; END IF;
 IF p_action IS NULL OR p_action NOT IN ('status','buy','buy2','task1','task2','claim','reroll') THEN RAISE EXCEPTION 'Unknown vault action' USING ERRCODE='22023'; END IF;
 IF p_offer_slot IS NOT NULL AND p_action NOT IN ('task1','task2') THEN RAISE EXCEPTION 'Unexpected task choice' USING ERRCODE='22023'; END IF;
 IF p_action<>'status' THEN
  SELECT board,coalesce(grade,CASE WHEN level_id BETWEEN 'vault-031' AND 'vault-038' THEN 'Fiendish' ELSE 'Other' END) INTO v_board,v_grade FROM bee.gem_vault_catalog WHERE level_id=p_level_id AND (owner_id IS NULL OR (owner_id=v_owner AND attempt IS NOT NULL));
  IF NOT FOUND THEN RAISE EXCEPTION 'Unknown vault' USING ERRCODE='22023'; END IF;
  IF p_action IN ('task1','task2','reroll') THEN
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
  IF p_action='reroll' THEN
   IF v_receipt.won_at IS NOT NULL OR (v_receipt.boosted_at IS NOT NULL AND (v_grade NOT IN ('Diabolical','Nefarious') OR v_receipt.second_boosted_at IS NOT NULL)) THEN
    RAISE EXCEPTION 'No extra compartment remains to unlock';
   END IF;
   v_reroll_slots:=bee.play_task_menu_slots(v_owner,'gem-vault',p_level_id,v_grade IN ('Diabolical','Nefarious'),v_receipt.boosted_at IS NOT NULL);
   v_reroll:=bee.play_task_reroll(v_owner,'gem-vault',p_level_id,v_reroll_slots,p_reroll_request,p_menu_version,p_expected_cost);
  ELSIF (p_action IN ('buy','task1') AND v_receipt.boosted_at IS NULL) OR (p_action IN ('buy2','task2') AND v_receipt.second_boosted_at IS NULL) THEN
   IF v_receipt.won_at IS NOT NULL THEN RAISE EXCEPTION 'This vault is already complete'; END IF;
   IF p_action IN ('task1','task2') THEN
    -- Legacy task1/task2 map to slots 1/2. Additional candidate slots
    -- are distinct per entitlement. The reserved offer must still exist.
    v_offer_slot:=coalesce(p_offer_slot,CASE p_action WHEN 'task1' THEN 1 ELSE 2 END);
    IF NOT coalesce(v_offer_slot=ANY(bee.play_task_menu_slots(v_owner,'gem-vault',p_level_id,v_grade IN ('Diabolical','Nefarious'),p_action='task2')),false) THEN
     RAISE EXCEPTION 'Task choice is not offered for this extra compartment' USING ERRCODE='22023';
    END IF;
    PERFORM bee.play_task_require_menu_version(v_owner,'gem-vault',p_level_id,p_menu_version);
    v_task:=bee.play_task_redeem(v_owner,'gem-vault',p_level_id,v_offer_slot);
   ELSE
    PERFORM bee.play_spend_coins(v_owner,v_coin_cost,(CASE p_action WHEN 'buy' THEN 'gem_vault_space:' ELSE 'gem_vault_space2:' END)||p_level_id,p_expected_cost);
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
 RETURN jsonb_build_object('balance',v_balance,'coin_cost',v_coin_cost,'won',v_won,'boosted',v_boosted,'second_boosted',v_second,'rewards',v_rewards,'awarded',v_awarded,'charged',v_charged,'task_redeemed',v_task IS NOT NULL,'task_offers',bee.play_task_offers_for(v_owner,'gem-vault',p_level_id),'menu_version',bee.play_task_menu_version(v_owner,'gem-vault',p_level_id),'reroll_cost',(bee.beemium_config()).reroll_cost,'offer_limit',bee.play_task_batch_limit(v_owner,'gem-vault',p_level_id),'reroll_charged',coalesce((v_reroll->>'reroll_charged')::boolean,false));
END;
$$;

CREATE OR REPLACE FUNCTION bee.nonogram(p_action text,p_instance uuid,p_location text,p_offer_slot integer,p_expected_cost integer,p_marks text,p_menu_version integer,p_reroll_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
 v_owner uuid:=auth.uid(); v_state bee.nonogram_progress%ROWTYPE;
 v_catalog bee.nonogram_catalog%ROWTYPE; v_next text; v_pending uuid;
 v_cost integer:=(bee.beemium_config()).skip_cost; v_task uuid; v_awarded boolean:=false;
 v_charged boolean:=false; v_reroll jsonb;
BEGIN
 IF v_owner IS NULL THEN RAISE EXCEPTION 'Sign in required' USING ERRCODE='28000'; END IF;
 IF p_action IS NULL OR p_action NOT IN ('status','prepare','task','buy','claim','reroll') THEN
  RAISE EXCEPTION 'Unknown nonogram action' USING ERRCODE='22023';
 END IF;
 IF p_action<>'status' THEN
  -- Shared owner transaction lock first, then the same pet lock used by
  -- Treasury. A failed completion/debit never changes the current picture.
  PERFORM bee.play_exchange_lock(v_owner);
  PERFORM 1 FROM public.pet_state WHERE owner_id=v_owner FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Kae is unavailable'; END IF;
 END IF;
 SELECT * INTO v_state FROM bee.nonogram_progress WHERE owner_id=v_owner;
 IF p_action='prepare' THEN
  IF p_location IS NULL OR p_location NOT IN ('Florence','Williamsburg','Anywhere') THEN
   RAISE EXCEPTION 'Invalid Play task location' USING ERRCODE='22023';
  END IF;
  IF v_state.owner_id IS NULL THEN
   IF p_instance IS NOT NULL THEN RAISE EXCEPTION 'Refresh your nonogram first'; END IF;
   v_next:=bee.nonogram_next_picture(v_owner);
   IF v_next IS NULL THEN RAISE EXCEPTION 'New pictures are being gathered. Try again shortly.'; END IF;
   INSERT INTO bee.nonogram_progress(owner_id,current_instance,picture_id)
    VALUES(v_owner,gen_random_uuid(),v_next) RETURNING * INTO v_state;
   INSERT INTO bee.nonogram_seen(owner_id,picture_id,last_seen) VALUES(v_owner,v_next,1);
  ELSIF p_instance IS NOT DISTINCT FROM v_state.current_instance AND v_state.pending_instance IS NULL THEN
   IF bee.nonogram_next_picture(v_owner) IS NULL THEN RAISE EXCEPTION 'New pictures are being gathered. Try again shortly.'; END IF;
   v_pending:=gen_random_uuid();
   UPDATE bee.nonogram_progress SET pending_instance=v_pending WHERE owner_id=v_owner RETURNING * INTO v_state;
   PERFORM bee.play_task_reserve(v_owner,'nonogram',v_pending::text,p_location,(bee.beemium_config()).menu_size);
  END IF;
 ELSIF p_action IN ('task','buy') THEN
  IF v_state.owner_id IS NULL OR p_instance IS NULL THEN RAISE EXCEPTION 'Prepare a picture first'; END IF;
  -- Current instance is a successful lost-response retry, not a new charge.
  IF p_instance IS DISTINCT FROM v_state.current_instance THEN
   IF p_instance IS DISTINCT FROM v_state.pending_instance THEN RAISE EXCEPTION 'This picture request is no longer current'; END IF;
   v_next:=bee.nonogram_next_picture(v_owner);
   IF v_next IS NULL THEN RAISE EXCEPTION 'New pictures are being gathered. Try again shortly.'; END IF;
   IF p_action='task' THEN
    PERFORM bee.play_task_require_menu_version(v_owner,'nonogram',p_instance::text,p_menu_version);
    v_task:=bee.play_task_redeem(v_owner,'nonogram',p_instance::text,p_offer_slot);
   ELSE
    PERFORM bee.play_spend_coins(v_owner,v_cost,'nonogram_picture:'||p_instance::text,p_expected_cost);
    v_charged:=true;
   END IF;
   UPDATE bee.nonogram_progress SET current_instance=p_instance,picture_id=v_next,
    solved=false,pending_instance=NULL,sequence=sequence+1 WHERE owner_id=v_owner RETURNING * INTO v_state;
   INSERT INTO bee.nonogram_seen(owner_id,picture_id,last_seen) VALUES(v_owner,v_next,v_state.sequence)
    ON CONFLICT(owner_id,picture_id) DO UPDATE SET last_seen=excluded.last_seen;
   -- Keep redeemed task linkage permanently for cross-game one-use
   -- protection; remove only unused offers and empty/coin-funded batches.
   DELETE FROM bee.play_task_offers WHERE owner_id=v_owner AND game_key='nonogram'
    AND instance_id=p_instance::text AND completed_task_id IS NULL;
   DELETE FROM bee.play_task_batches WHERE owner_id=v_owner AND game_key='nonogram'
    AND instance_id=p_instance::text AND NOT EXISTS(SELECT 1 FROM bee.play_task_offers o
     WHERE o.owner_id=v_owner AND o.game_key='nonogram' AND o.instance_id=p_instance::text);
  END IF;
 ELSIF p_action='reroll' THEN
  IF v_state.owner_id IS NULL OR p_instance IS NULL OR p_instance IS DISTINCT FROM v_state.pending_instance THEN
   RAISE EXCEPTION 'This picture request is no longer current';
  END IF;
  v_reroll:=bee.play_task_reroll(v_owner,'nonogram',p_instance::text,bee.play_task_menu_slots(v_owner,'nonogram',p_instance::text),p_reroll_id,p_menu_version,p_expected_cost);
 ELSIF p_action='claim' THEN
  IF v_state.owner_id IS NULL OR p_instance IS NULL OR p_instance IS DISTINCT FROM v_state.current_instance THEN
   RAISE EXCEPTION 'This picture is no longer current';
  END IF;
  IF NOT v_state.solved THEN
   SELECT * INTO v_catalog FROM bee.nonogram_catalog WHERE picture_id=v_state.picture_id;
   IF p_marks IS DISTINCT FROM v_catalog.mask THEN RAISE EXCEPTION 'Not a completed nonogram' USING ERRCODE='22023'; END IF;
   UPDATE bee.nonogram_seen SET solved_at=now() WHERE owner_id=v_owner AND picture_id=v_state.picture_id AND solved_at IS NULL;
   IF FOUND THEN
    INSERT INTO public.reward_ledger(owner_id,coins_delta,reason) VALUES(v_owner,1,'nonogram_win:'||v_state.picture_id);
    v_awarded:=true;
   END IF;
   UPDATE bee.nonogram_progress SET solved=true WHERE owner_id=v_owner RETURNING * INTO v_state;
  END IF;
 END IF;
 SELECT * INTO v_catalog FROM bee.nonogram_catalog WHERE picture_id=v_state.picture_id;
 RETURN jsonb_build_object(
  'instance_id',v_state.current_instance,'picture_id',v_state.picture_id,'category',v_catalog.category,
  'solved',coalesce(v_state.solved,false),'pending_id',v_state.pending_instance,
  'task_offers',CASE WHEN v_state.pending_instance IS NULL THEN '[]'::jsonb
   ELSE bee.play_task_offers_for(v_owner,'nonogram',v_state.pending_instance::text) END,
  'balance',bee.play_coin_balance(v_owner),'coin_cost',v_cost,
  'menu_version',CASE WHEN v_state.pending_instance IS NULL THEN 0 ELSE bee.play_task_menu_version(v_owner,'nonogram',v_state.pending_instance::text) END,
  'reroll_cost',(bee.beemium_config()).reroll_cost,'reroll_charged',coalesce((v_reroll->>'reroll_charged')::boolean,false),
  'awarded',v_awarded,'charged',v_charged,'task_redeemed',v_task IS NOT NULL,
  'seen_count',(SELECT count(*) FROM bee.nonogram_seen WHERE owner_id=v_owner),
  'catalog_count',(SELECT count(*) FROM bee.nonogram_catalog)
 );
END;
$$;

CREATE OR REPLACE FUNCTION bee.pixel_paint(p_action text,p_instance uuid,p_version bigint,p_size integer,p_bucket integer,p_target integer,p_location text,p_offer_slot integer,p_expected_cost integer,p_menu_version integer,p_reroll_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE o uuid:=auth.uid(); s bee.pixel_paint_progress%ROWTYPE; g jsonb; picture text; init jsonb; seed uuid; f boolean[]; c integer[];
 item jsonb; source text; col integer; pos integer; ii integer; pixels integer[]; remaining integer; k integer; j integer;
 partner jsonb; partner_col integer; pair_items jsonb; moved jsonb; target integer; leftovers jsonb; art integer[]; h integer; links boolean; next_width integer;
 paid boolean:=false; awarded boolean:=false; taskid uuid; rr jsonb; pending uuid; menu uuid;
BEGIN
 IF o IS NULL THEN RAISE EXCEPTION 'Sign in required' USING ERRCODE='28000'; END IF;
 IF p_action IS NULL OR p_action NOT IN ('status','new','pour','park','restart','prepare','task','buy','reroll') THEN RAISE EXCEPTION 'Unknown paint action'; END IF;
 IF p_action<>'status' THEN
  PERFORM bee.play_exchange_lock(o);
  PERFORM 1 FROM public.pet_state WHERE owner_id=o FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Kae is unavailable'; END IF;
 END IF;
 SELECT * INTO s FROM bee.pixel_paint_progress WHERE owner_id=o;
 -- Version guards make interrupted/repeated requests harmless. A stale
 -- confirmation returns current authoritative state, never another charge.
 IF p_action='new' AND ((s.owner_id IS NULL AND p_instance IS NULL) OR (s.solved AND p_instance=s.instance_id AND p_version=s.version)) THEN
  IF p_size IS NULL OR p_size NOT IN (16,32) THEN RAISE EXCEPTION 'Choose a board size'; END IF;
  -- Score a bounded seeded shortlist; keep special first Kae art and never
  -- deprive other games of a picture. All unseen pictures remain eligible.
  WITH candidates AS MATERIALIZED(
   SELECT l.picture_id,l.grid FROM bee.picture_grid_library l
   WHERE (l.grid->>'width',l.grid->>'height') IN (('16','16'),('32','32'),('24','32'),('12','16'))
    AND NOT EXISTS(SELECT 1 FROM bee.pixel_paint_seen v WHERE v.owner_id=o AND v.picture_id=l.picture_id)
   ORDER BY (l.picture_id<>'beehive-kae-portrait-v1'),((l.grid->>'width')::int>=(l.grid->>'height')::int),md5(o::text||':'||l.picture_id),l.picture_id LIMIT 8
  )
  SELECT l.picture_id,l.grid INTO picture,g FROM candidates l
  ORDER BY (l.picture_id<>'beehive-kae-portrait-v1'),((l.grid->>'width')::int>=(l.grid->>'height')::int),bee.pixel_paint_quality(l.grid,p_size) DESC,l.picture_id LIMIT 1;
  IF picture IS NULL THEN RAISE EXCEPTION 'Gathering more pictures. Try again in a moment.'; END IF;
  -- First three pictures teach the normal game; then linked boards recur,
  -- interspersed with a simpler picture every fourth level.
  SELECT count(*)>=3 AND (s.art_colors IS NULL OR (count(*)+1)%4<>0) INTO links FROM bee.pixel_paint_seen WHERE owner_id=o;
  seed:=gen_random_uuid();init:=bee.pixel_paint_generate_v3(g,p_size,seed::text,links);
  SELECT array_agg(v::integer ORDER BY ord) INTO c FROM jsonb_array_elements_text(init->'colors') WITH ORDINALITY a(v,ord);
  SELECT array_agg(v::integer ORDER BY ord) INTO art FROM jsonb_array_elements_text(init->'art_colors') WITH ORDINALITY a(v,ord);
  next_width:=(init->>'width')::int;f:=array_fill(false,ARRAY[cardinality(c)]);
  INSERT INTO bee.pixel_paint_progress(owner_id,instance_id,picture_id,width,colors,art_colors,filled,initial_supply,supply)
  VALUES(o,seed,picture,next_width,c,art,f,init->'supply',init->'supply')
  ON CONFLICT(owner_id) DO UPDATE SET instance_id=excluded.instance_id,picture_id=excluded.picture_id,width=excluded.width,
   colors=excluded.colors,art_colors=excluded.art_colors,filled=excluded.filled,initial_supply=excluded.initial_supply,supply=excluded.supply,
   tray='[]',overflow='[]',stuck=NULL,pending_id=NULL,version=0,solved=false RETURNING * INTO s;
  INSERT INTO bee.pixel_paint_seen(owner_id,picture_id) VALUES(o,picture);
 ELSIF s.owner_id IS NOT NULL AND NOT s.solved AND p_instance=s.instance_id AND p_version=s.version THEN
  IF p_action IN ('pour','park') THEN
   IF s.stuck IS NOT NULL THEN RAISE EXCEPTION 'Resolve the overflow or restart first'; END IF;
   -- Locate only a currently exposed supply head or an existing tray item.
   FOR j IN 0..3 LOOP
    IF (s.supply->j->0->>'id')::integer=p_bucket THEN item:=s.supply->j->0;source:='supply';col:=j;EXIT; END IF;
   END LOOP;
   IF item IS NULL THEN
    SELECT a.v,(a.ord-1)::integer INTO item,pos FROM jsonb_array_elements(s.tray) WITH ORDINALITY a(v,ord) WHERE (a.v->>'id')::integer=p_bucket;
    IF item IS NOT NULL THEN source:='tray'; ELSE
     SELECT a.v,(a.ord-1)::integer INTO item,pos FROM jsonb_array_elements(s.overflow) WITH ORDINALITY a(v,ord) WHERE (a.v->>'id')::integer=p_bucket;
     IF item IS NOT NULL THEN source:='overflow'; END IF;
    END IF;
   END IF;
   IF item IS NULL THEN RAISE EXCEPTION 'That paint is not available'; END IF;
   IF p_action='park' AND source<>'supply' THEN RAISE EXCEPTION 'Only new paint can be parked'; END IF;
   -- A linked supply head is only selectable when its partner is ALSO
   -- exposed. Resolve the two in stable ID order irrespective of which was
   -- touched. One RPC/revision; remnants lose their links immediately.
   IF source='supply' AND item ? 'partner' THEN
    FOR j IN 0..3 LOOP
     IF (s.supply->j->0->>'id')::int=(item->>'partner')::int THEN partner:=s.supply->j->0;partner_col:=j;EXIT;END IF;
    END LOOP;
    IF partner IS NULL OR partner_col=col OR (partner->>'partner')::int<>(item->>'id')::int THEN RAISE EXCEPTION 'Unbury the linked partner first';END IF;
    IF p_action='pour' AND (p_target IS NULL OR p_target NOT BETWEEN 1 AND cardinality(s.colors)) THEN RAISE EXCEPTION 'Choose a drop on the picture';END IF;
    pair_items:=CASE WHEN (item->>'id')::int<(partner->>'id')::int THEN jsonb_build_array(item,partner) ELSE jsonb_build_array(partner,item) END;
    s.supply:=jsonb_set(s.supply,ARRAY[col::text],(s.supply->col)-0);
    s.supply:=jsonb_set(s.supply,ARRAY[partner_col::text],(s.supply->partner_col)-0);
    leftovers:='[]';
    FOR moved IN SELECT v FROM jsonb_array_elements(pair_items) a(v) LOOP
     remaining:=(moved->>'amount')::int;
     IF p_action='pour' THEN
      target:=bee.pixel_paint_nearest(s.colors,s.filled,s.width,(moved->>'color')::int,p_target);
      IF target IS NOT NULL THEN
       pixels:=bee.pixel_paint_spread(s.colors,s.filled,s.width,target,remaining);
       FOREACH k IN ARRAY pixels LOOP s.filled[k]:=true;END LOOP;
       remaining:=remaining-cardinality(pixels);
      END IF;
     END IF;
     IF remaining>0 THEN
      moved:=jsonb_set(moved-'hidden'-'link'-'partner','{amount}',to_jsonb(remaining));
      IF jsonb_array_length(s.tray)<5 THEN s.tray:=s.tray||jsonb_build_array(moved);
      ELSE leftovers:=leftovers||jsonb_build_array(moved);END IF;
     END IF;
    END LOOP;
    -- One incident/rescue holds all actual remnants from this combined move.
    IF jsonb_array_length(leftovers)>0 THEN
     s.stuck:=leftovers->0;
     IF jsonb_array_length(leftovers)>1 THEN s.stuck:=s.stuck||jsonb_build_object('additional',leftovers-0);END IF;
    END IF;
   ELSE
    remaining:=(item->>'amount')::integer;
    IF p_action='pour' THEN
     IF p_target IS NULL OR p_target NOT BETWEEN 1 AND cardinality(s.colors) OR s.colors[p_target]<>(item->>'color')::integer THEN RAISE EXCEPTION 'Choose an exposed matching square'; END IF;
     pixels:=bee.pixel_paint_spread(s.colors,s.filled,s.width,p_target,remaining);
     IF cardinality(pixels)=0 THEN RAISE EXCEPTION 'Choose an exposed matching square'; END IF;
     FOREACH k IN ARRAY pixels LOOP s.filled[k]:=true; END LOOP;
     remaining:=remaining-cardinality(pixels);
    END IF;
    item:=jsonb_set(item-'hidden'-'link'-'partner','{amount}',to_jsonb(remaining));
    IF source='supply' THEN
     s.supply:=jsonb_set(s.supply,ARRAY[col::text],(s.supply->col)-0);
     IF remaining>0 THEN
      IF jsonb_array_length(s.tray)<5 THEN s.tray:=s.tray||jsonb_build_array(item); ELSE s.stuck:=item; END IF;
     END IF;
    ELSIF source='tray' THEN
     IF remaining=0 THEN s.tray:=s.tray-pos; ELSE s.tray:=jsonb_set(s.tray,ARRAY[pos::text],item); END IF;
    ELSE
     IF remaining=0 THEN s.overflow:=s.overflow-pos; ELSE s.overflow:=jsonb_set(s.overflow,ARRAY[pos::text],item); END IF;
    END IF;
   END IF;
   s.solved:=NOT (false=ANY(s.filled));
   IF s.solved THEN
    UPDATE bee.pixel_paint_seen SET solved=true WHERE owner_id=o AND picture_id=s.picture_id AND NOT solved;
    IF FOUND THEN INSERT INTO public.reward_ledger(owner_id,coins_delta,reason) VALUES(o,1,'pixel_paint_win:'||s.picture_id); awarded:=true; END IF;
   END IF;
   UPDATE bee.pixel_paint_progress SET filled=s.filled,supply=s.supply,tray=s.tray,overflow=s.overflow,stuck=s.stuck,
    solved=s.solved,version=version+1 WHERE owner_id=o RETURNING * INTO s;
  ELSIF p_action='restart' THEN
   pending:=s.pending_id;
   -- Upgrade older rules only on explicit free restart, never on refresh.
   IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(s.initial_supply) a(v) CROSS JOIN LATERAL jsonb_array_elements(a.v) b(v) WHERE b.v->>'rules'='3') THEN
    SELECT grid INTO g FROM bee.picture_grid_library WHERE picture_id=s.picture_id;
    SELECT count(*)>=4 INTO links FROM bee.pixel_paint_seen WHERE owner_id=o;
    h:=cardinality(s.colors)/s.width;
    init:=bee.pixel_paint_generate_v3(g,h,s.instance_id::text,links);
    SELECT array_agg(v::int ORDER BY ord) INTO s.colors FROM jsonb_array_elements_text(init->'colors') WITH ORDINALITY a(v,ord);
    SELECT array_agg(v::int ORDER BY ord) INTO s.art_colors FROM jsonb_array_elements_text(init->'art_colors') WITH ORDINALITY a(v,ord);
    s.width:=(init->>'width')::int;s.initial_supply:=init->'supply';
   END IF;
   UPDATE bee.pixel_paint_progress SET width=s.width,colors=s.colors,art_colors=s.art_colors,filled=array_fill(false,ARRAY[cardinality(s.colors)]),initial_supply=s.initial_supply,supply=s.initial_supply,tray='[]',overflow='[]',
    stuck=NULL,pending_id=NULL,version=version+1 WHERE owner_id=o RETURNING * INTO s;
  ELSIF p_action='prepare' AND s.stuck IS NOT NULL AND s.pending_id IS NULL THEN
   IF p_location IS NULL OR p_location NOT IN ('Florence','Williamsburg','Anywhere') THEN RAISE EXCEPTION 'Invalid task location'; END IF;
   menu:=gen_random_uuid();
   PERFORM bee.play_task_reserve(o,'pixel-paint',menu::text,p_location,(bee.beemium_config()).menu_size);
   UPDATE bee.pixel_paint_progress SET pending_id=menu,version=version+1 WHERE owner_id=o RETURNING * INTO s;
  ELSIF p_action IN ('task','buy','reroll') THEN
   IF s.stuck IS NULL OR s.pending_id IS NULL THEN RAISE EXCEPTION 'No overflow rescue is pending'; END IF;
   IF p_action='reroll' THEN
    rr:=bee.play_task_reroll(o,'pixel-paint',s.pending_id::text,bee.play_task_menu_slots(o,'pixel-paint',s.pending_id::text),p_reroll_id,p_menu_version,p_expected_cost);
   ELSE
    pending:=s.pending_id;
    IF p_action='task' THEN
     PERFORM bee.play_task_require_menu_version(o,'pixel-paint',pending::text,p_menu_version);
     taskid:=bee.play_task_redeem(o,'pixel-paint',pending::text,p_offer_slot);
    ELSE
     PERFORM bee.play_spend_coins(o,(bee.beemium_config()).skip_cost,'pixel_paint_rescue:'||pending::text,p_expected_cost);paid:=true;
    END IF;
    UPDATE bee.pixel_paint_progress SET overflow=overflow||jsonb_build_array(stuck-'additional')||coalesce(stuck->'additional','[]'::jsonb),stuck=NULL,pending_id=NULL,
     version=version+1 WHERE owner_id=o RETURNING * INTO s;
   END IF;
  END IF;
 END IF;
 IF pending IS NOT NULL THEN
  DELETE FROM bee.play_task_offers WHERE owner_id=o AND game_key='pixel-paint' AND instance_id=pending::text AND completed_task_id IS NULL;
  DELETE FROM bee.play_task_batches WHERE owner_id=o AND game_key='pixel-paint' AND instance_id=pending::text AND NOT EXISTS(
    SELECT 1 FROM bee.play_task_offers WHERE owner_id=o AND game_key='pixel-paint' AND instance_id=pending::text);
 END IF;
 SELECT grid INTO g FROM bee.picture_grid_library WHERE picture_id=s.picture_id;
 RETURN jsonb_build_object('instance_id',s.instance_id,'version',coalesce(s.version,0),'picture_id',s.picture_id,'picture_grid',g,
  'width',s.width,'height',cardinality(s.colors)/s.width,'colors',to_jsonb(s.colors),'art_colors',to_jsonb(coalesce(s.art_colors,s.colors)),'filled',to_jsonb(s.filled),'solved',coalesce(s.solved,false),'stuck',s.stuck,'tray',s.tray,'overflow',s.overflow,
  'columns',CASE WHEN s.owner_id IS NULL THEN NULL ELSE (SELECT jsonb_agg(bee.pixel_paint_column_view(s.supply->n) ORDER BY n) FROM generate_series(0,3)n) END,
  'pending_id',s.pending_id,'task_offers',CASE WHEN s.pending_id IS NULL THEN '[]'::jsonb ELSE bee.play_task_offers_for(o,'pixel-paint',s.pending_id::text) END,
  'menu_version',CASE WHEN s.pending_id IS NULL THEN 0 ELSE bee.play_task_menu_version(o,'pixel-paint',s.pending_id::text) END,
  'coin_cost',(bee.beemium_config()).skip_cost,'reroll_cost',(bee.beemium_config()).reroll_cost,'balance',bee.play_coin_balance(o),'charged',paid,'awarded',awarded,'task_redeemed',taskid IS NOT NULL,
  'reroll_charged',coalesce((rr->>'reroll_charged')::boolean,false),'seen_count',(SELECT count(*) FROM bee.pixel_paint_seen WHERE owner_id=o),
  'catalog_count',(SELECT count(*) FROM bee.picture_grid_library WHERE (grid->>'width',grid->>'height') IN (('16','16'),('32','32'),('24','32'),('12','16'))));
END
$$;

CREATE OR REPLACE FUNCTION public.kaedoku_assistance(p_action text,p_instance text,p_location text DEFAULT NULL,
 p_offer_slot integer DEFAULT NULL,p_expected_cost integer DEFAULT NULL,p_menu_version integer DEFAULT NULL,p_reroll_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE o uuid:=auth.uid(); b bee.play_task_batches%ROWTYPE; cost integer:=(bee.beemium_config()).skip_cost;
 reroll_cost integer:=(bee.beemium_config()).reroll_cost; task_id uuid; charged boolean:=false; reroll jsonb; balance bigint;
BEGIN
 IF o IS NULL THEN RAISE EXCEPTION 'Sign in required' USING ERRCODE='28000'; END IF;
 IF p_action IS NULL OR p_action NOT IN ('prepare','task','buy','reroll')
  OR p_instance IS NULL OR p_instance !~ '^(hint|possibility):[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
 THEN RAISE EXCEPTION 'Invalid Kaedoku assistance request'; END IF;
 PERFORM bee.play_exchange_lock(o);
 PERFORM 1 FROM public.pet_state WHERE owner_id=o FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Kae is unavailable'; END IF;
 SELECT * INTO b FROM bee.play_task_batches WHERE owner_id=o AND game_key='kaedoku' AND instance_id=p_instance FOR UPDATE;
 IF p_action='prepare' AND b.owner_id IS NULL THEN
  -- Abandoned unpaid choices have no earned reward or receipt; recycle them.
  DELETE FROM bee.play_task_batches m WHERE m.owner_id=o AND m.game_key='kaedoku'
   AND m.assistance_granted_at IS NULL AND m.created_at<now()-interval '1 day';
  PERFORM bee.play_task_reserve(o,'kaedoku',p_instance,p_location,(bee.beemium_config()).menu_size);
  SELECT * INTO b FROM bee.play_task_batches WHERE owner_id=o AND game_key='kaedoku' AND instance_id=p_instance FOR UPDATE;
 END IF;
 IF b.owner_id IS NULL THEN RAISE EXCEPTION 'Prepare assistance first'; END IF;
 IF b.assistance_granted_at IS NULL THEN
  IF p_action='task' THEN
   PERFORM bee.play_task_require_menu_version(o,'kaedoku',p_instance,p_menu_version);
   task_id:=bee.play_task_redeem(o,'kaedoku',p_instance,p_offer_slot);
  ELSIF p_action='buy' THEN
   PERFORM bee.play_spend_coins(o,cost,'kaedoku_assistance:'||p_instance,p_expected_cost);
   charged:=true;
  ELSIF p_action='reroll' THEN
   reroll:=bee.play_task_reroll(o,'kaedoku',p_instance,bee.play_task_menu_slots(o,'kaedoku',p_instance),p_reroll_id,p_menu_version,p_expected_cost);
  END IF;
  IF p_action IN ('task','buy') THEN
   UPDATE bee.play_task_batches SET assistance_granted_at=clock_timestamp(),pull_slots=NULL
    WHERE owner_id=o AND game_key='kaedoku' AND instance_id=p_instance;
   DELETE FROM bee.play_task_offers WHERE owner_id=o AND game_key='kaedoku' AND instance_id=p_instance AND completed_task_id IS NULL;
  END IF;
 END IF;
 SELECT * INTO b FROM bee.play_task_batches WHERE owner_id=o AND game_key='kaedoku' AND instance_id=p_instance;
 balance:=bee.play_coin_balance(o);
 RETURN jsonb_build_object('instance',p_instance,'granted',b.assistance_granted_at IS NOT NULL,'charged',charged,'task_redeemed',task_id IS NOT NULL,
  'menu_version',b.menu_version,'task_offers',bee.play_task_offers_for(o,'kaedoku',p_instance),
  'coin_cost',cost,'reroll_cost',reroll_cost,'balance',balance,'reroll_charged',coalesce((reroll->>'reroll_charged')::boolean,false));
END;
$$;

CREATE OR REPLACE FUNCTION bee.task_pull_active(p_owner uuid,p_game text,p_instance text,p_slots integer[])
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT CASE p_game
 WHEN 'kaedoku' THEN EXISTS(SELECT 1 FROM bee.play_task_batches WHERE owner_id=p_owner AND game_key='kaedoku' AND instance_id=p_instance AND assistance_granted_at IS NULL)
 WHEN 'nonogram' THEN EXISTS(SELECT 1 FROM bee.nonogram_progress WHERE owner_id=p_owner AND pending_instance::text=p_instance)
 WHEN 'pixel-paint' THEN EXISTS(SELECT 1 FROM bee.pixel_paint_progress WHERE owner_id=p_owner AND pending_id::text=p_instance AND stuck IS NOT NULL)
 WHEN 'gem-vault' THEN EXISTS(SELECT 1 FROM bee.gem_vault_catalog g
  LEFT JOIN bee.gem_vault_receipts r ON r.owner_id=g.owner_id AND r.level_id=g.level_id
  WHERE g.owner_id=p_owner AND g.level_id=p_instance AND g.attempt IS NOT NULL AND r.won_at IS NULL
   AND (r.boosted_at IS NULL OR (g.grade IN ('Diabolical','Nefarious') AND r.second_boosted_at IS NULL AND p_slots <@ bee.play_task_menu_slots(p_owner,'gem-vault',p_instance,true,true))))
 ELSE false END
$$;
