-- Add a second, separately idempotent purchase and record the actual win award.
ALTER TABLE bee.gem_vault_receipts
 ADD COLUMN second_boosted_at timestamptz,
 ADD COLUMN win_coins smallint,
 ADD CONSTRAINT second_boost_requires_first CHECK(second_boosted_at IS NULL OR boosted_at IS NOT NULL),
 ADD CONSTRAINT valid_vault_reward CHECK(win_coins IS NULL OR (won_at IS NOT NULL AND win_coins IN (1,2,5)));

CREATE OR REPLACE FUNCTION bee.gem_vault(p_action text,p_level_id text,p_moves jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
 v_owner uuid:=auth.uid(); v_board jsonb; v_grade text; v_reward smallint; v_receipt bee.gem_vault_receipts%ROWTYPE;
 v_care bigint; v_balance bigint; v_awarded boolean:=false; v_charged boolean:=false;
 v_won jsonb; v_boosted jsonb; v_second jsonb; v_rewards jsonb;
BEGIN
 IF v_owner IS NULL THEN RAISE EXCEPTION 'Sign in required' USING ERRCODE='28000'; END IF;
 IF p_action IS NULL OR p_action NOT IN ('status','buy','buy2','claim') THEN RAISE EXCEPTION 'Unknown vault action' USING ERRCODE='22023'; END IF;
 IF p_action<>'status' THEN
  SELECT board,coalesce(grade,CASE WHEN level_id BETWEEN 'vault-031' AND 'vault-038' THEN 'Fiendish' ELSE 'Other' END) INTO v_board,v_grade FROM bee.gem_vault_catalog WHERE level_id=p_level_id AND (owner_id IS NULL OR (owner_id=v_owner AND attempt IS NOT NULL));
  IF NOT FOUND THEN RAISE EXCEPTION 'Unknown vault' USING ERRCODE='22023'; END IF;
  -- Existing Treasury purchases and Kae care take this exact owner pet row
  -- lock before checking the shared ledger. Serialize all vault spending
  -- with those operations and with retried/parallel vault requests.
  SELECT coalesce(care_points,0) INTO v_care FROM public.pet_state WHERE owner_id=v_owner FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Kae is unavailable'; END IF;
  SELECT * INTO v_receipt FROM bee.gem_vault_receipts WHERE owner_id=v_owner AND level_id=p_level_id;
  IF p_action='buy2' AND (v_grade<>'Diabolical' OR v_receipt.boosted_at IS NULL) THEN
   RAISE EXCEPTION 'A second extra compartment requires Diabolical and the first purchase' USING ERRCODE='22023';
  END IF;
  IF (p_action='buy' AND v_receipt.boosted_at IS NULL) OR (p_action='buy2' AND v_receipt.second_boosted_at IS NULL) THEN
   IF v_receipt.won_at IS NOT NULL THEN RAISE EXCEPTION 'This vault is already complete'; END IF;
   SELECT coalesce(sum(coins_delta),0)-v_care*5 INTO v_balance FROM public.reward_ledger WHERE owner_id=v_owner;
   IF v_balance<5 THEN RAISE EXCEPTION 'Not enough coins'; END IF;
   IF p_action='buy' THEN
    INSERT INTO bee.gem_vault_receipts(owner_id,level_id,boosted_at) VALUES(v_owner,p_level_id,now())
    ON CONFLICT(owner_id,level_id) DO UPDATE SET boosted_at=excluded.boosted_at;
   INSERT INTO public.reward_ledger(owner_id,coins_delta,reason) VALUES(v_owner,-5,'gem_vault_space:'||p_level_id);
   ELSE
    UPDATE bee.gem_vault_receipts SET second_boosted_at=now() WHERE owner_id=v_owner AND level_id=p_level_id;
    INSERT INTO public.reward_ledger(owner_id,coins_delta,reason) VALUES(v_owner,-5,'gem_vault_space2:'||p_level_id);
   END IF;
   v_charged:=true;
  ELSIF p_action='claim' AND v_receipt.won_at IS NULL THEN
   IF NOT bee.gem_vault_proof(CASE WHEN v_receipt.second_boosted_at IS NOT NULL THEN v_board||'[[]]'::jsonb ELSE v_board END,p_moves,v_receipt.boosted_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Not a valid completed vault' USING ERRCODE='22023';
   END IF;
   v_reward:=CASE WHEN v_receipt.boosted_at IS NOT NULL THEN 1 WHEN v_grade='Fiendish' THEN 2 WHEN v_grade='Diabolical' THEN 5 ELSE 1 END;
   INSERT INTO bee.gem_vault_receipts(owner_id,level_id,won_at,win_coins) VALUES(v_owner,p_level_id,now(),v_reward)
    ON CONFLICT(owner_id,level_id) DO UPDATE SET won_at=excluded.won_at,win_coins=excluded.win_coins;
   INSERT INTO public.reward_ledger(owner_id,coins_delta,reason) VALUES(v_owner,v_reward,'gem_vault_win:'||p_level_id);
   v_awarded:=true;
  END IF;
 END IF;
 SELECT coalesce(care_points,0) INTO v_care FROM public.pet_state WHERE owner_id=v_owner;
 SELECT coalesce(sum(coins_delta),0)-coalesce(v_care,0)*5 INTO v_balance FROM public.reward_ledger WHERE owner_id=v_owner;
 SELECT coalesce(jsonb_agg(level_id ORDER BY level_id) FILTER(WHERE won_at IS NOT NULL),'[]'::jsonb),
        coalesce(jsonb_agg(level_id ORDER BY level_id) FILTER(WHERE boosted_at IS NOT NULL),'[]'::jsonb),
        coalesce(jsonb_agg(level_id ORDER BY level_id) FILTER(WHERE second_boosted_at IS NOT NULL),'[]'::jsonb),
        coalesce(jsonb_object_agg(level_id,coalesce(win_coins,1)) FILTER(WHERE won_at IS NOT NULL),'{}'::jsonb)
 INTO v_won,v_boosted,v_second,v_rewards FROM bee.gem_vault_receipts WHERE owner_id=v_owner AND (level_id LIKE 'vault-%' OR level_id=p_level_id);
 RETURN jsonb_build_object('balance',v_balance,'won',v_won,'boosted',v_boosted,'second_boosted',v_second,'rewards',v_rewards,'awarded',v_awarded,'charged',v_charged);
END;
$$;
REVOKE ALL ON FUNCTION bee.gem_vault(text,text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION bee.gem_vault(text,text,jsonb) TO authenticated;

