-- Only the authenticated Edge validator may register and claim a generated layout.
-- Existing static puzzle rewards and receipts remain unchanged.
CREATE OR REPLACE FUNCTION public.claim_generated_kaedoku(p_owner uuid,p_id text,p_solution integer[],p_coins integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
 v_catalog bee.kaedoku_reward_catalog%ROWTYPE;
 v_added boolean;
BEGIN
 IF p_owner IS NULL OR p_id IS NULL OR p_id !~ '^g1:(5:[0-4]{25}|7:[0-6]{49}|9:[0-8]{81}|11:[0-9a]{121})$'
    OR p_coins NOT IN (2,5) OR p_coins IS NULL OR p_solution IS NULL
    OR cardinality(p_solution) <> split_part(p_id,':',2)::integer THEN
  RAISE EXCEPTION 'Invalid generated achievement' USING ERRCODE='22023';
 END IF;
 INSERT INTO bee.kaedoku_reward_catalog(puzzle_id,solution,coins)
 VALUES(p_id,p_solution,p_coins) ON CONFLICT(puzzle_id) DO NOTHING;
 SELECT * INTO v_catalog FROM bee.kaedoku_reward_catalog WHERE puzzle_id=p_id;
 IF v_catalog.solution IS DISTINCT FROM p_solution OR v_catalog.coins IS DISTINCT FROM p_coins THEN
  RAISE EXCEPTION 'Generated achievement does not match catalog' USING ERRCODE='22023';
 END IF;
 INSERT INTO bee.kaedoku_reward_receipts(owner_id,puzzle_id,coins)
 VALUES(p_owner,p_id,v_catalog.coins) ON CONFLICT(owner_id,puzzle_id) DO NOTHING;
 v_added:=FOUND;
 IF v_added THEN
  INSERT INTO public.reward_ledger(owner_id,coins_delta,reason)
  VALUES(p_owner,v_catalog.coins,'kaedoku_achievement:'||p_id);
 END IF;
 RETURN jsonb_build_object('coins',v_catalog.coins,'awarded',v_added);
END;
$$;
REVOKE ALL ON FUNCTION public.claim_generated_kaedoku(uuid,text,integer[],integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_generated_kaedoku(uuid,text,integer[],integer) TO service_role;
