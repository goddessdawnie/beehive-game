-- Preserve all issued boards and receipts. New reservations draw their
-- own immutable veil (0 clear, 1 partial, 2 fully concealed below the top).
ALTER TABLE bee.gem_vault_catalog
 ADD COLUMN veil smallint NOT NULL DEFAULT 0,
 ADD CONSTRAINT gem_vault_veil CHECK (veil BETWEEN 0 AND 2 AND (veil=0 OR (owner_id IS NOT NULL AND grade IN ('Tricky','Fiendish','Diabolical','Nefarious')))),
 DROP CONSTRAINT gem_vault_generated_shape,
 ADD CONSTRAINT gem_vault_generated_shape CHECK (
  (owner_id IS NULL AND grade IS NULL AND seed IS NULL AND attempt IS NULL)
  OR (owner_id IS NOT NULL AND level_id LIKE 'draw-%' AND grade IN ('Gentle','Classic','Tricky','Fiendish','Diabolical','Nefarious')
      AND seed BETWEEN 0 AND 4294967295 AND ((attempt IS NULL AND board='[]'::jsonb)
        OR (attempt BETWEEN 0 AND 4095 AND board<>'[]'::jsonb)))
 );

-- Version 1 remains immutable; v2 extends only the new difficulty.
CREATE FUNCTION bee.gem_vault_candidate_v2(p_seed bigint,p_grade text,p_attempt integer)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SECURITY INVOKER SET search_path='' AS $$
DECLARE
 v_colors integer; v_empty integer; v_copies integer; v_offset integer; v_state bigint;
 v_tokens integer[]; v_gems integer[]:='{}'; v_swap integer; v_j integer; v_i integer;
 v_item integer; v_board jsonb:='[]'::jsonb;
BEGIN
 IF p_grade IS DISTINCT FROM 'Nefarious' THEN
  RETURN bee.gem_vault_candidate_v1(p_seed,p_grade,p_attempt);
 END IF;
 IF p_seed IS NULL OR p_seed<0 OR p_seed>4294967295 OR p_attempt IS NULL OR p_attempt NOT BETWEEN 0 AND 4095
    OR p_grade IS NULL THEN RETURN NULL; END IF;
 v_colors:=10+mod(p_seed,3);
 v_empty:=2;
 v_copies:=4;
 v_offset:=mod(p_seed+p_attempt,12);
 SELECT array_agg(mod((i/v_copies)+v_offset,12) ORDER BY i) INTO v_tokens FROM generate_series(0,v_colors*v_copies-1) i;
 v_state:=mod(p_seed+p_attempt::bigint*2654435761,4294967296);
 FOR v_i IN REVERSE array_length(v_tokens,1)..2 LOOP
  v_state:=mod(v_state*1664525+1013904223,4294967296);
  v_j:=1+(v_state*v_i)/4294967296;
  v_swap:=v_tokens[v_i]; v_tokens[v_i]:=v_tokens[v_j];v_tokens[v_j]:=v_swap;
 END LOOP;
 FOREACH v_item IN ARRAY v_tokens LOOP
  v_gems:=array_append(v_gems,v_item);
  IF v_copies=2 THEN v_gems:=array_append(v_gems,v_item); END IF;
 END LOOP;
 FOR v_i IN 0..v_colors-1 LOOP
  v_board:=v_board||jsonb_build_array(to_jsonb(v_gems[v_i*4+1:v_i*4+4]));
 END LOOP;
 FOR v_i IN 1..v_empty LOOP v_board:=v_board||'[[]]'::jsonb; END LOOP;
 RETURN v_board;
END;
$$;
REVOKE ALL ON FUNCTION bee.gem_vault_candidate_v2(bigint,text,integer) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION bee.gem_vault_draw(p_id uuid,p_grade text,p_attempt integer,p_moves jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
 v_owner uuid:=auth.uid(); v_id text:='draw-'||p_id::text; v_row bee.gem_vault_catalog%ROWTYPE;
 v_board jsonb; v_min integer;
BEGIN
 IF v_owner IS NULL THEN RAISE EXCEPTION 'Sign in required' USING ERRCODE='28000'; END IF;
 IF p_id IS NULL OR p_grade IS NULL OR p_grade NOT IN ('Gentle','Classic','Tricky','Fiendish','Diabolical','Nefarious') THEN
  RAISE EXCEPTION 'Invalid vault draw' USING ERRCODE='22023';
 END IF;
 IF p_attempt IS NULL THEN
  INSERT INTO bee.gem_vault_catalog(level_id,board,owner_id,grade,seed,veil)
   VALUES(v_id,'[]',v_owner,p_grade,floor(random()*4294967296)::bigint,CASE WHEN p_grade IN ('Tricky','Fiendish','Diabolical','Nefarious') THEN floor(random()*3)::smallint ELSE 0 END) ON CONFLICT(level_id) DO NOTHING;
 END IF;
 SELECT * INTO v_row FROM bee.gem_vault_catalog WHERE level_id=v_id AND owner_id=v_owner FOR UPDATE;
 IF NOT FOUND OR v_row.grade<>p_grade THEN RAISE EXCEPTION 'Unknown vault draw' USING ERRCODE='22023'; END IF;
 IF v_row.attempt IS NULL AND p_attempt IS NOT NULL THEN
  v_board:=bee.gem_vault_candidate_v2(v_row.seed,p_grade,p_attempt);
  v_min:=CASE p_grade WHEN 'Gentle' THEN 4 WHEN 'Classic' THEN 8 WHEN 'Tricky' THEN 13 WHEN 'Fiendish' THEN 14 WHEN 'Nefarious' THEN 30 ELSE 15 END;
  IF v_board IS NULL OR jsonb_typeof(p_moves) IS DISTINCT FROM 'array' THEN
   RAISE EXCEPTION 'Invalid vault candidate' USING ERRCODE='22023';
  END IF;
  IF jsonb_array_length(p_moves) NOT BETWEEN v_min AND 85
   OR EXISTS(SELECT 1 FROM jsonb_array_elements(v_board) s WHERE jsonb_array_length(s.value)=4 AND NOT EXISTS(
    SELECT 1 FROM jsonb_array_elements(s.value) g WHERE g.value<>s.value->0))
   OR NOT bee.gem_vault_proof(v_board,p_moves,false) THEN
   RAISE EXCEPTION 'Vault candidate has no verified free solution' USING ERRCODE='22023';
  END IF;
  UPDATE bee.gem_vault_catalog SET board=v_board,attempt=p_attempt WHERE level_id=v_id RETURNING * INTO v_row;
 END IF;
 RETURN jsonb_build_object('id',v_id,'grade',v_row.grade,'seed',v_row.seed,
   'board',CASE WHEN v_row.attempt IS NULL THEN NULL ELSE v_row.board END,'attempt',v_row.attempt,'veil',v_row.veil);
END;
$$;
REVOKE ALL ON FUNCTION bee.gem_vault_draw(uuid,text,integer,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION bee.gem_vault_draw(uuid,text,integer,jsonb) TO authenticated;

-- Same rewards and two-slot entitlement on the new top difficulty.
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
  IF p_action='buy2' AND (v_grade NOT IN ('Diabolical','Nefarious') OR v_receipt.boosted_at IS NULL) THEN
   RAISE EXCEPTION 'A second extra compartment requires Diabolical or Nefarious and the first purchase' USING ERRCODE='22023';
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
   v_reward:=CASE WHEN v_receipt.boosted_at IS NOT NULL THEN 1 WHEN v_grade='Fiendish' THEN 2 WHEN v_grade IN ('Diabolical','Nefarious') THEN 5 ELSE 1 END;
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

