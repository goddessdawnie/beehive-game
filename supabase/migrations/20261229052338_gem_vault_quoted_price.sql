-- One authoritative price, and no surprise debits from an old browser
-- that still displays five coins. Existing receipts and task unlocks are
-- unchanged. All new purchases must explicitly confirm the current quote.
CREATE FUNCTION bee.play_spend_coins(p_owner uuid,p_cost integer,p_reason text,p_expected_cost integer)
RETURNS void LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF p_cost IS DISTINCT FROM p_expected_cost THEN
  RAISE EXCEPTION 'Coin price changed; refresh the game before purchasing' USING ERRCODE='22023';
 END IF;
 PERFORM bee.play_spend_coins(p_owner,p_cost,p_reason);
END;
$$;
REVOKE ALL ON FUNCTION bee.play_spend_coins(uuid,integer,text,integer) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION bee.gem_vault(p_action text,p_level_id text,p_moves jsonb,p_expected_cost integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
 v_owner uuid:=auth.uid(); v_board jsonb; v_grade text; v_reward smallint; v_receipt bee.gem_vault_receipts%ROWTYPE;
 v_coin_cost constant integer:=50;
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
 RETURN jsonb_build_object('balance',v_balance,'coin_cost',v_coin_cost,'won',v_won,'boosted',v_boosted,'second_boosted',v_second,'rewards',v_rewards,'awarded',v_awarded,'charged',v_charged,'task_redeemed',v_task IS NOT NULL,'task_offers',bee.play_task_offers_for(v_owner,'gem-vault',p_level_id));
END;
$$;
REVOKE ALL ON FUNCTION bee.gem_vault(text,text,jsonb,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION bee.gem_vault(text,text,jsonb,integer) TO authenticated;

-- Keep the original three-argument endpoint usable by older clients for
-- status, free wins, task unlocks and harmless retries of paid receipts.
CREATE OR REPLACE FUNCTION bee.gem_vault(p_action text,p_level_id text,p_moves jsonb)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 SELECT bee.gem_vault(p_action,p_level_id,p_moves,NULL::integer);
$$;
CREATE FUNCTION public.gem_vault(p_action text,p_level_id text,p_moves jsonb,p_expected_cost integer)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
 SELECT bee.gem_vault(p_action,p_level_id,p_moves,p_expected_cost);
$$;
REVOKE ALL ON FUNCTION public.gem_vault(text,text,jsonb,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.gem_vault(text,text,jsonb,integer) TO authenticated;
