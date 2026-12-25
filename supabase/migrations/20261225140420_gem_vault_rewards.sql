-- Private, append-only original puzzle catalog; one win and one optional
-- extra compartment per owner/level. Existing reward ledger is authoritative.
CREATE TABLE bee.gem_vault_catalog (
 level_id text PRIMARY KEY, board jsonb NOT NULL
);
ALTER TABLE bee.gem_vault_catalog ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON bee.gem_vault_catalog FROM PUBLIC,anon,authenticated;
INSERT INTO bee.gem_vault_catalog(level_id,board) VALUES
 ('vault-001','[[1,1,3,3],[2,2,0,0],[2,2,1,1],[3,3,0,0],[],[]]'::jsonb),
 ('vault-002','[[0,0,3,3],[2,2,1,1],[2,2,1,1],[3,3,0,0],[],[]]'::jsonb),
 ('vault-003','[[0,0,1,1],[3,3,1,1],[0,0,2,2],[3,3,2,2],[],[]]'::jsonb),
 ('vault-004','[[0,0,3,3],[1,1,2,2],[0,0,1,1],[3,3,2,2],[],[]]'::jsonb),
 ('vault-005','[[3,3,0,0],[2,2,1,1],[0,0,3,3],[1,1,2,2],[],[]]'::jsonb),
 ('vault-006','[[3,3,1,1],[0,0,3,3],[1,1,2,2],[2,2,0,0],[],[]]'::jsonb),
 ('vault-007','[[0,4,0,3],[1,1,2,1],[3,2,1,3],[2,2,0,3],[4,4,4,0],[],[]]'::jsonb),
 ('vault-008','[[1,1,2,0],[2,3,0,3],[0,0,4,3],[1,2,4,4],[2,3,1,4],[],[]]'::jsonb),
 ('vault-009','[[3,1,0,0],[3,4,4,2],[2,1,3,0],[4,0,1,1],[2,4,3,2],[],[]]'::jsonb),
 ('vault-010','[[4,2,0,3],[3,2,0,1],[0,4,1,1],[0,1,2,2],[4,3,4,3],[],[]]'::jsonb),
 ('vault-011','[[0,1,1,0],[2,2,4,4],[0,3,1,2],[1,3,2,0],[4,3,4,3],[],[]]'::jsonb),
 ('vault-012','[[1,3,2,4],[2,0,3,0],[4,4,1,1],[0,3,4,2],[0,1,2,3],[],[]]'::jsonb),
 ('vault-013','[[4,3,2,0],[3,1,2,0],[1,4,2,0],[1,1,3,2],[3,4,4,0],[],[]]'::jsonb),
 ('vault-014','[[1,0,4,3],[3,0,1,2],[1,4,0,1],[2,4,3,2],[0,4,2,3],[],[]]'::jsonb),
 ('vault-015','[[2,0,4,1],[4,0,1,0],[3,2,4,2],[4,2,3,3],[3,0,1,1],[],[]]'::jsonb),
 ('vault-016','[[0,2,4,2],[3,1,0,4],[2,2,3,1],[3,1,0,4],[0,4,3,1],[],[]]'::jsonb),
 ('vault-017','[[4,4,2,4],[0,1,1,0],[0,3,4,1],[3,1,3,2],[2,0,3,2],[],[]]'::jsonb),
 ('vault-018','[[2,3,3,0],[0,0,3,1],[4,3,4,2],[2,2,4,1],[1,4,1,0],[],[]]'::jsonb),
 ('vault-019','[[1,4,1,3],[5,0,5,5],[2,0,2,2],[3,5,1,2],[4,1,3,3],[4,4,0,0],[],[]]'::jsonb),
 ('vault-020','[[4,3,5,4],[0,2,1,5],[3,0,1,3],[4,1,0,5],[2,4,2,3],[0,1,2,5],[],[]]'::jsonb),
 ('vault-021','[[4,0,0,3],[5,1,1,3],[5,5,3,2],[2,3,4,5],[4,2,0,4],[1,0,1,2],[],[]]'::jsonb),
 ('vault-022','[[5,5,5,0],[3,4,2,2],[4,4,1,3],[2,1,1,0],[2,0,3,3],[5,1,4,0],[],[]]'::jsonb),
 ('vault-023','[[5,1,5,3],[3,2,5,2],[4,2,3,0],[0,4,0,1],[1,1,5,4],[4,3,2,0],[],[]]'::jsonb),
 ('vault-024','[[1,5,3,0],[5,5,0,1],[5,3,1,3],[4,4,2,2],[0,4,2,4],[0,3,1,2],[],[]]'::jsonb),
 ('vault-025','[[1,2,1,4],[2,4,0,4],[3,5,2,5],[3,5,1,0],[5,0,1,4],[2,0,3,3],[],[]]'::jsonb),
 ('vault-026','[[0,3,3,3],[5,4,1,4],[5,2,5,4],[2,2,0,1],[3,0,5,1],[4,1,0,2],[],[]]'::jsonb),
 ('vault-027','[[4,5,0,1],[3,1,0,4],[1,3,2,4],[5,0,4,5],[2,3,1,2],[2,0,5,3],[],[]]'::jsonb),
 ('vault-028','[[4,3,0,2],[0,0,4,1],[5,3,2,1],[4,1,5,2],[1,4,3,3],[0,5,5,2],[],[]]'::jsonb),
 ('vault-029','[[4,3,3,2],[2,5,5,0],[0,5,2,1],[0,1,3,0],[1,3,4,4],[1,2,4,5],[],[]]'::jsonb),
 ('vault-030','[[4,5,4,0],[1,2,4,3],[1,0,5,2],[4,5,2,3],[0,3,2,0],[1,1,3,5],[],[]]'::jsonb),
 ('vault-031','[[4,3,0,2],[1,0,1,5],[5,5,3,2],[4,1,1,2],[3,2,5,4],[3,0,4,0],[]]'::jsonb),
 ('vault-032','[[3,0,5,4],[4,2,3,1],[4,1,1,1],[2,0,2,3],[5,3,0,5],[0,4,2,5],[]]'::jsonb),
 ('vault-033','[[0,2,1,5],[1,2,0,4],[4,4,4,3],[1,3,5,3],[5,0,5,2],[0,1,2,3],[]]'::jsonb),
 ('vault-034','[[5,4,5,5],[1,2,1,0],[3,3,4,2],[4,3,1,0],[0,0,2,2],[5,1,3,4],[]]'::jsonb),
 ('vault-035','[[0,0,5,4],[4,0,3,2],[1,4,3,4],[3,1,1,5],[3,2,2,5],[2,5,0,1],[]]'::jsonb),
 ('vault-036','[[5,0,4,4],[1,3,1,2],[1,2,4,0],[3,5,3,5],[0,2,4,2],[5,1,0,3],[]]'::jsonb),
 ('vault-037','[[1,2,3,1],[3,5,1,5],[2,3,5,4],[4,5,2,4],[0,1,0,3],[2,4,0,0],[]]'::jsonb),
 ('vault-038','[[1,4,4,0],[0,1,1,3],[3,0,3,1],[4,4,2,2],[2,5,0,3],[5,2,5,5],[]]'::jsonb);
CREATE TABLE bee.gem_vault_receipts (
 owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 level_id text NOT NULL REFERENCES bee.gem_vault_catalog(level_id),
 won_at timestamptz,
 boosted_at timestamptz,
 PRIMARY KEY(owner_id,level_id),
 CHECK(won_at IS NOT NULL OR boosted_at IS NOT NULL)
);
ALTER TABLE bee.gem_vault_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON bee.gem_vault_receipts FROM PUBLIC,anon,authenticated;

-- Verify the complete move history, not a browser-supplied score or solved
-- board. The extra compartment exists only if the owner actually bought it.
CREATE FUNCTION bee.gem_vault_proof(p_board jsonb,p_moves jsonb,p_boosted boolean)
RETURNS boolean LANGUAGE plpgsql IMMUTABLE SECURITY INVOKER SET search_path='' AS $$
DECLARE
 v_board jsonb:=p_board; v_move jsonb; v_from integer; v_to integer;
 v_src jsonb; v_dst jsonb; v_color jsonb; v_len integer; v_count integer; v_stack jsonb;
BEGIN
 IF jsonb_typeof(p_moves) IS DISTINCT FROM 'array' THEN RETURN false; END IF;
 IF jsonb_array_length(p_moves)>4096 THEN RETURN false; END IF;
 IF p_boosted THEN v_board:=v_board||'[[]]'::jsonb; END IF;
 FOR v_move IN SELECT value FROM jsonb_array_elements(p_moves) LOOP
  IF jsonb_typeof(v_move) IS DISTINCT FROM 'array' THEN RETURN false; END IF;
  IF jsonb_array_length(v_move)<>2 OR jsonb_typeof(v_move->0)<>'number' OR jsonb_typeof(v_move->1)<>'number'
    OR (v_move->>0)!~'^[0-9]{1,2}$' OR (v_move->>1)!~'^[0-9]{1,2}$' THEN RETURN false; END IF;
  v_from:=(v_move->>0)::integer; v_to:=(v_move->>1)::integer;
  IF v_from=v_to OR v_from>=jsonb_array_length(v_board) OR v_to>=jsonb_array_length(v_board) THEN RETURN false; END IF;
  v_src:=v_board->v_from; v_dst:=v_board->v_to; v_len:=jsonb_array_length(v_src);
  IF v_len=0 OR jsonb_array_length(v_dst)>=4 THEN RETURN false; END IF;
  v_color:=v_src->(v_len-1);
  IF v_len=4 AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(v_src) e WHERE e.value<>v_color) THEN RETURN false; END IF;
  IF jsonb_array_length(v_dst)>0 AND v_dst->(jsonb_array_length(v_dst)-1)<>v_color THEN RETURN false; END IF;
  v_count:=0;
  WHILE jsonb_array_length(v_src)>0 AND v_src->(jsonb_array_length(v_src)-1)=v_color AND jsonb_array_length(v_dst)<4 LOOP
   v_src:=v_src-(jsonb_array_length(v_src)-1); v_dst:=v_dst||jsonb_build_array(v_color); v_count:=v_count+1;
  END LOOP;
  IF v_count=0 THEN RETURN false; END IF;
  v_board:=jsonb_set(jsonb_set(v_board,ARRAY[v_from::text],v_src),ARRAY[v_to::text],v_dst);
 END LOOP;
 FOR v_stack IN SELECT value FROM jsonb_array_elements(v_board) LOOP
  IF jsonb_array_length(v_stack)=0 THEN CONTINUE; END IF;
  IF jsonb_array_length(v_stack)<>4 OR EXISTS(SELECT 1 FROM jsonb_array_elements(v_stack) e WHERE e.value<>v_stack->0) THEN RETURN false; END IF;
 END LOOP;
 RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION bee.gem_vault_proof(jsonb,jsonb,boolean) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION bee.gem_vault(p_action text,p_level_id text,p_moves jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
 v_owner uuid:=auth.uid(); v_board jsonb; v_receipt bee.gem_vault_receipts%ROWTYPE;
 v_care bigint; v_balance bigint; v_awarded boolean:=false; v_charged boolean:=false;
 v_won jsonb; v_boosted jsonb;
BEGIN
 IF v_owner IS NULL THEN RAISE EXCEPTION 'Sign in required' USING ERRCODE='28000'; END IF;
 IF p_action IS NULL OR p_action NOT IN ('status','buy','claim') THEN RAISE EXCEPTION 'Unknown vault action' USING ERRCODE='22023'; END IF;
 IF p_action<>'status' THEN
  SELECT board INTO v_board FROM bee.gem_vault_catalog WHERE level_id=p_level_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Unknown vault' USING ERRCODE='22023'; END IF;
  -- Existing Treasury purchases and Kae care take this exact owner pet row
  -- lock before checking the shared ledger. Serialize all vault spending
  -- with those operations and with retried/parallel vault requests.
  SELECT coalesce(care_points,0) INTO v_care FROM public.pet_state WHERE owner_id=v_owner FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Kae is unavailable'; END IF;
  SELECT * INTO v_receipt FROM bee.gem_vault_receipts WHERE owner_id=v_owner AND level_id=p_level_id;
  IF p_action='buy' AND v_receipt.boosted_at IS NULL THEN
   IF v_receipt.won_at IS NOT NULL THEN RAISE EXCEPTION 'This vault is already complete'; END IF;
   SELECT coalesce(sum(coins_delta),0)-v_care*5 INTO v_balance FROM public.reward_ledger WHERE owner_id=v_owner;
   IF v_balance<5 THEN RAISE EXCEPTION 'Not enough coins'; END IF;
   INSERT INTO bee.gem_vault_receipts(owner_id,level_id,boosted_at) VALUES(v_owner,p_level_id,now())
    ON CONFLICT(owner_id,level_id) DO UPDATE SET boosted_at=excluded.boosted_at;
   INSERT INTO public.reward_ledger(owner_id,coins_delta,reason) VALUES(v_owner,-5,'gem_vault_space:'||p_level_id);
   v_charged:=true;
  ELSIF p_action='claim' AND v_receipt.won_at IS NULL THEN
   IF NOT bee.gem_vault_proof(v_board,p_moves,v_receipt.boosted_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Not a valid completed vault' USING ERRCODE='22023';
   END IF;
   INSERT INTO bee.gem_vault_receipts(owner_id,level_id,won_at) VALUES(v_owner,p_level_id,now())
    ON CONFLICT(owner_id,level_id) DO UPDATE SET won_at=excluded.won_at;
   INSERT INTO public.reward_ledger(owner_id,coins_delta,reason) VALUES(v_owner,1,'gem_vault_win:'||p_level_id);
   v_awarded:=true;
  END IF;
 END IF;
 SELECT coalesce(care_points,0) INTO v_care FROM public.pet_state WHERE owner_id=v_owner;
 SELECT coalesce(sum(coins_delta),0)-coalesce(v_care,0)*5 INTO v_balance FROM public.reward_ledger WHERE owner_id=v_owner;
 SELECT coalesce(jsonb_agg(level_id ORDER BY level_id) FILTER(WHERE won_at IS NOT NULL),'[]'::jsonb),
        coalesce(jsonb_agg(level_id ORDER BY level_id) FILTER(WHERE boosted_at IS NOT NULL),'[]'::jsonb)
 INTO v_won,v_boosted FROM bee.gem_vault_receipts WHERE owner_id=v_owner;
 RETURN jsonb_build_object('balance',v_balance,'won',v_won,'boosted',v_boosted,'awarded',v_awarded,'charged',v_charged);
END;
$$;
REVOKE ALL ON FUNCTION bee.gem_vault(text,text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION bee.gem_vault(text,text,jsonb) TO authenticated;

CREATE FUNCTION public.gem_vault(p_action text,p_level_id text DEFAULT NULL,p_moves jsonb DEFAULT NULL)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
 SELECT bee.gem_vault(p_action,p_level_id,p_moves);
$$;
REVOKE ALL ON FUNCTION public.gem_vault(text,text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.gem_vault(text,text,jsonb) TO authenticated;
