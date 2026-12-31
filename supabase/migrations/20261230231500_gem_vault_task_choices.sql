-- Explicit, paid redraw of a pending benefit's menu. Preserve any completed
-- task links and the initial location snapshot. Legacy selections are valid
-- only until the first reroll; every later selection needs the menu version.
ALTER TABLE bee.play_task_batches ADD COLUMN menu_version integer NOT NULL DEFAULT 0 CHECK(menu_version>=0);

CREATE FUNCTION bee.play_task_menu_version(p_owner uuid,p_game text,p_instance text)
RETURNS integer LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT coalesce((SELECT menu_version FROM bee.play_task_batches
  WHERE owner_id=p_owner AND game_key=p_game AND instance_id=p_instance),0);
$$;

CREATE FUNCTION bee.play_task_require_menu_version(p_owner uuid,p_game text,p_instance text,p_expected_version integer)
RETURNS void LANGUAGE plpgsql SET search_path='' AS $$
DECLARE v_version integer;
BEGIN
 PERFORM bee.play_exchange_lock(p_owner);
 v_version:=bee.play_task_menu_version(p_owner,p_game,p_instance);
 IF (p_expected_version IS NULL AND v_version<>0) OR (p_expected_version IS NOT NULL AND p_expected_version<>v_version) THEN
  RAISE EXCEPTION 'Task menu changed; refresh the game before confirming a task' USING ERRCODE='22023';
 END IF;
END;
$$;

CREATE FUNCTION bee.play_task_reroll(p_owner uuid,p_game text,p_instance text,p_slots integer[],p_request uuid,p_expected_version integer,p_expected_cost integer)
RETURNS jsonb LANGUAGE plpgsql SET search_path='' AS $$
DECLARE v_batch bee.play_task_batches%ROWTYPE; v_reason text; v_new jsonb; v_keep jsonb;
 v_count integer; v_cost constant integer:=10; v_version integer;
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
 IF EXISTS(SELECT 1 FROM public.reward_ledger WHERE owner_id=p_owner AND reason=v_reason AND coins_delta=-v_cost) THEN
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
 WITH distinct_titles AS (
  SELECT DISTINCT ON (bee.play_task_title_key(c.title)) c.source,c.source_id,c.title,c.difficulty
  FROM bee.play_task_candidates(p_owner,v_batch.location_pref,'boost') c
  WHERE NOT EXISTS(SELECT 1 FROM bee.play_task_offers o WHERE o.owner_id=p_owner AND o.game_key=p_game
   AND o.instance_id=p_instance AND (bee.play_task_title_key(o.title)=bee.play_task_title_key(c.title) OR (o.source=c.source AND o.source_id=c.source_id)))
  ORDER BY bee.play_task_title_key(c.title),c.priority,random()
 ), picked AS (SELECT *,now() offered_at FROM distinct_titles ORDER BY random() LIMIT cardinality(p_slots))
 SELECT coalesce(jsonb_agg(to_jsonb(p)),'[]'::jsonb) INTO v_new FROM picked p;
 v_count:=jsonb_array_length(v_new);
 IF v_count=0 THEN RAISE EXCEPTION 'No new eligible tasks; no coins spent'; END IF;
 -- A short pool may have fewer than three fresh choices. Fill remaining
 -- positions with still eligible old choices, retaining original offer time.
 WITH kept AS (
  SELECT o.source,o.source_id,o.title,o.difficulty,o.offered_at
  FROM bee.play_task_offers o
  WHERE o.owner_id=p_owner AND o.game_key=p_game AND o.instance_id=p_instance AND o.slot=ANY(p_slots)
   AND EXISTS(SELECT 1 FROM bee.play_task_candidates(p_owner,v_batch.location_pref,'boost') c
    WHERE c.source=o.source AND c.source_id=o.source_id AND c.title=o.title AND c.difficulty=o.difficulty)
  ORDER BY o.slot LIMIT cardinality(p_slots)-v_count
 ) SELECT coalesce(jsonb_agg(to_jsonb(k)),'[]'::jsonb) INTO v_keep FROM kept k;
 PERFORM bee.play_spend_coins(p_owner,v_cost,v_reason,p_expected_cost);
 DELETE FROM bee.play_task_offers WHERE owner_id=p_owner AND game_key=p_game AND instance_id=p_instance AND slot=ANY(p_slots) AND completed_task_id IS NULL;
 INSERT INTO bee.play_task_offers(owner_id,game_key,instance_id,slot,source,source_id,title,difficulty,offered_at)
 SELECT p_owner,p_game,p_instance,p_slots[e.ordinal::integer],e.value->>'source',(e.value->>'source_id')::uuid,
  e.value->>'title',e.value->>'difficulty',(e.value->>'offered_at')::timestamptz
 FROM jsonb_array_elements(v_new||v_keep) WITH ORDINALITY e(value,ordinal);
 UPDATE bee.play_task_batches SET menu_version=menu_version+1,offer_limit=greatest(offer_limit,(SELECT max(x) FROM unnest(p_slots) x))
 WHERE owner_id=p_owner AND game_key=p_game AND instance_id=p_instance RETURNING menu_version INTO v_version;
 RETURN jsonb_build_object('menu_version',v_version,'task_offers',bee.play_task_offers_for(p_owner,p_game,p_instance),'reroll_charged',true,'reroll_cost',v_cost);
END;
$$;
REVOKE ALL ON FUNCTION bee.play_task_menu_version(uuid,text,text),bee.play_task_require_menu_version(uuid,text,text,integer),
 bee.play_task_reroll(uuid,text,text,integer[],uuid,integer,integer) FROM PUBLIC,anon,authenticated,service_role;

-- Three choices per newly issued Gem Vault entitlement, with no changes to
-- existing immutable offer batches or receipts. The new public overload is
-- game-specific and validates the selected slot against the entitlement.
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
  v_offers:=bee.play_task_reserve(v_owner,'gem-vault',v_id,p_location,CASE WHEN p_grade IN ('Diabolical','Nefarious') THEN 6 ELSE 3 END);
 ELSE v_offers:=bee.play_task_offers_for(v_owner,'gem-vault',v_id);
 END IF;
 RETURN v_draw||jsonb_build_object('task_offers',v_offers,'menu_version',bee.play_task_menu_version(v_owner,'gem-vault',v_id),'reroll_cost',10);
END;
$$;

CREATE FUNCTION bee.gem_vault(p_action text,p_level_id text,p_moves jsonb,p_expected_cost integer,p_offer_slot integer,p_menu_version integer,p_reroll_request uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
 v_owner uuid:=auth.uid(); v_board jsonb; v_grade text; v_reward smallint; v_receipt bee.gem_vault_receipts%ROWTYPE;
 v_coin_cost constant integer:=50;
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
   v_reroll_slots:=CASE WHEN v_receipt.boosted_at IS NOT NULL THEN ARRAY[2,5,6]
    WHEN v_grade IN ('Diabolical','Nefarious') THEN ARRAY[1,3,4] ELSE ARRAY[1,2,3] END;
   v_reroll:=bee.play_task_reroll(v_owner,'gem-vault',p_level_id,v_reroll_slots,p_reroll_request,p_menu_version,p_expected_cost);
  ELSIF (p_action IN ('buy','task1') AND v_receipt.boosted_at IS NULL) OR (p_action IN ('buy2','task2') AND v_receipt.second_boosted_at IS NULL) THEN
   IF v_receipt.won_at IS NOT NULL THEN RAISE EXCEPTION 'This vault is already complete'; END IF;
   IF p_action IN ('task1','task2') THEN
    -- Legacy task1/task2 map to slots 1/2. Additional candidate slots
    -- are distinct per entitlement. The reserved offer must still exist.
    v_offer_slot:=coalesce(p_offer_slot,CASE p_action WHEN 'task1' THEN 1 ELSE 2 END);
    IF NOT coalesce(CASE WHEN p_action='task2' THEN v_offer_slot IN (2,5,6)
      WHEN v_grade IN ('Diabolical','Nefarious') THEN v_offer_slot IN (1,3,4)
      ELSE v_offer_slot IN (1,2,3) END,false) THEN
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
 RETURN jsonb_build_object('balance',v_balance,'coin_cost',v_coin_cost,'won',v_won,'boosted',v_boosted,'second_boosted',v_second,'rewards',v_rewards,'awarded',v_awarded,'charged',v_charged,'task_redeemed',v_task IS NOT NULL,'task_offers',bee.play_task_offers_for(v_owner,'gem-vault',p_level_id),'menu_version',bee.play_task_menu_version(v_owner,'gem-vault',p_level_id),'reroll_cost',10,'reroll_charged',coalesce((v_reroll->>'reroll_charged')::boolean,false));
END;
$$;
REVOKE ALL ON FUNCTION bee.gem_vault(text,text,jsonb,integer,integer,integer,uuid) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION bee.gem_vault(text,text,jsonb,integer,integer,integer,uuid) TO authenticated;

-- Old clients can still buy, claim and restore receipts. A stale, unredeemed
-- task confirmation from a legacy app is rejected once the displayed menu is
-- rerolled; it cannot silently complete a substituted task.
CREATE OR REPLACE FUNCTION bee.gem_vault(p_action text,p_level_id text,p_moves jsonb,p_expected_cost integer)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 SELECT bee.gem_vault(p_action,p_level_id,p_moves,p_expected_cost,NULL::integer,NULL::integer,NULL::uuid);
$$;
CREATE FUNCTION public.gem_vault(p_action text,p_level_id text,p_moves jsonb,p_expected_cost integer,p_offer_slot integer,p_menu_version integer,p_reroll_request uuid)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
 SELECT bee.gem_vault(p_action,p_level_id,p_moves,p_expected_cost,p_offer_slot,p_menu_version,p_reroll_request);
$$;
REVOKE ALL ON FUNCTION public.gem_vault(text,text,jsonb,integer,integer,integer,uuid) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.gem_vault(text,text,jsonb,integer,integer,integer,uuid) TO authenticated;
