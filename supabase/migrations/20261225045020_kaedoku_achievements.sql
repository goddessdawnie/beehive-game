-- Stable append-only Kaedoku puzzle IDs; server owns the eligible catalog and reward amount.
CREATE TABLE bee.kaedoku_reward_catalog (
 puzzle_id text PRIMARY KEY, solution integer[] NOT NULL, coins integer NOT NULL CHECK (coins IN (2,5))
);
ALTER TABLE bee.kaedoku_reward_catalog ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON bee.kaedoku_reward_catalog FROM PUBLIC,anon,authenticated;
INSERT INTO bee.kaedoku_reward_catalog(puzzle_id,solution,coins) VALUES
 ('5:33',ARRAY[1,9,12,15,23],2),
 ('5:64',ARRAY[3,6,14,17,20],2),
 ('5:65',ARRAY[1,9,12,15,23],2),
 ('5:66',ARRAY[1,9,12,15,23],2),
 ('5:67',ARRAY[1,9,12,15,23],2),
 ('5:68',ARRAY[1,9,12,15,23],2),
 ('5:69',ARRAY[1,9,12,15,23],2),
 ('5:70',ARRAY[1,9,12,15,23],2),
 ('5:71',ARRAY[1,9,12,15,23],2),
 ('5:72',ARRAY[1,9,12,15,23],2),
 ('5:73',ARRAY[1,9,12,15,23],5),
 ('5:74',ARRAY[0,7,14,16,23],5),
 ('5:75',ARRAY[1,9,12,15,23],5),
 ('5:76',ARRAY[1,9,12,15,23],5),
 ('7:4',ARRAY[0,12,15,24,34,39,44],2),
 ('7:15',ARRAY[5,10,14,23,34,39,43],2),
 ('7:22',ARRAY[4,13,17,22,33,37,42],2),
 ('7:34',ARRAY[6,10,19,21,30,39,43],2),
 ('7:36',ARRAY[6,9,19,22,31,35,46],2),
 ('7:46',ARRAY[3,7,16,25,34,36,47],2),
 ('7:55',ARRAY[5,7,16,25,34,38,43],2),
 ('7:64',ARRAY[5,7,16,25,34,38,43],2),
 ('7:65',ARRAY[5,10,14,23,34,39,43],2),
 ('7:66',ARRAY[3,8,18,21,33,37,48],2),
 ('7:68',ARRAY[3,7,16,25,34,36,47],5),
 ('7:69',ARRAY[3,7,16,25,34,36,47],5),
 ('7:70',ARRAY[5,10,14,23,34,39,43],5),
 ('7:71',ARRAY[5,10,14,23,34,39,43],5),
 ('9:3',ARRAY[6,12,19,35,36,47,58,70,77],2),
 ('9:5',ARRAY[0,12,19,31,38,52,59,71,78],2),
 ('9:7',ARRAY[4,17,23,30,42,46,61,63,74],2),
 ('9:9',ARRAY[5,16,22,33,44,46,57,63,74],2),
 ('9:20',ARRAY[8,9,25,30,42,49,56,68,73],2),
 ('9:28',ARRAY[1,12,18,31,44,51,56,70,77],2),
 ('9:32',ARRAY[0,12,19,31,38,52,59,71,78],2),
 ('9:33',ARRAY[0,12,19,31,38,52,59,71,78],2),
 ('9:34',ARRAY[4,17,23,30,42,46,61,63,74],2),
 ('9:35',ARRAY[6,12,19,35,36,47,58,70,77],2),
 ('9:36',ARRAY[6,12,19,35,36,47,58,70,77],2),
 ('9:37',ARRAY[8,15,21,34,41,46,58,63,74],2),
 ('9:38',ARRAY[0,12,19,31,38,52,59,71,78],2),
 ('9:39',ARRAY[4,17,23,30,42,46,61,63,74],2),
 ('9:40',ARRAY[0,12,19,31,38,52,59,71,78],2),
 ('9:41',ARRAY[6,12,19,35,38,45,58,70,77],2),
 ('9:42',ARRAY[5,16,22,33,44,46,57,63,74],2),
 ('9:43',ARRAY[0,12,19,31,38,52,59,71,78],2),
 ('9:44',ARRAY[0,12,19,31,38,52,59,71,78],2),
 ('9:45',ARRAY[6,12,19,35,36,47,58,70,77],2),
 ('9:46',ARRAY[8,9,25,30,42,49,56,68,73],2),
 ('9:47',ARRAY[6,12,19,35,36,47,58,70,77],2),
 ('9:48',ARRAY[8,9,25,30,42,49,56,68,73],2),
 ('9:49',ARRAY[6,12,19,35,38,45,58,70,77],2),
 ('9:50',ARRAY[0,12,19,31,38,52,59,71,78],2),
 ('9:51',ARRAY[0,12,19,31,38,52,59,71,78],2),
 ('9:52',ARRAY[6,12,19,35,36,47,58,70,77],2),
 ('9:53',ARRAY[0,12,19,31,38,52,59,71,78],2),
 ('9:54',ARRAY[6,12,19,35,36,47,58,70,77],2),
 ('9:55',ARRAY[0,12,19,31,38,52,59,71,78],2),
 ('9:56',ARRAY[6,12,19,35,38,45,58,70,77],5),
 ('9:58',ARRAY[6,12,19,35,36,47,58,70,77],5),
 ('9:61',ARRAY[6,12,19,35,36,47,58,70,77],5),
 ('9:64',ARRAY[6,12,19,35,36,47,58,70,77],5),
 ('9:65',ARRAY[6,12,19,35,38,45,58,70,77],5),
 ('9:66',ARRAY[6,12,19,35,36,47,58,70,77],5),
 ('9:68',ARRAY[6,12,19,35,36,47,58,70,77],5),
 ('9:69',ARRAY[6,12,19,35,38,45,58,70,77],5),
 ('9:70',ARRAY[6,12,26,27,40,47,61,64,77],5),
 ('9:74',ARRAY[6,12,19,35,36,47,58,70,77],5),
 ('9:75',ARRAY[0,12,19,31,38,52,59,71,78],5),
 ('9:77',ARRAY[6,12,19,35,36,47,58,70,77],5),
 ('9:78',ARRAY[6,12,19,35,36,47,58,70,77],5),
 ('9:79',ARRAY[6,12,19,35,38,45,58,70,77],5),
 ('9:80',ARRAY[0,12,19,31,38,52,59,71,78],5),
 ('9:81',ARRAY[6,12,19,35,36,47,58,70,77],5);
CREATE TABLE bee.kaedoku_reward_receipts (
 owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 puzzle_id text NOT NULL REFERENCES bee.kaedoku_reward_catalog(puzzle_id),
 coins integer NOT NULL CHECK(coins IN (2,5)),
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(owner_id,puzzle_id)
);
ALTER TABLE bee.kaedoku_reward_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON bee.kaedoku_reward_receipts FROM PUBLIC,anon,authenticated;

CREATE FUNCTION bee.claim_kaedoku_achievement(p_puzzle_id text,p_solution integer[])
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
 v_owner uuid:=auth.uid();
 v_catalog bee.kaedoku_reward_catalog%ROWTYPE;
 v_added boolean;
BEGIN
 IF v_owner IS NULL THEN RAISE EXCEPTION 'Sign in required' USING ERRCODE='28000'; END IF;
 SELECT * INTO v_catalog FROM bee.kaedoku_reward_catalog WHERE puzzle_id=p_puzzle_id;
 IF NOT FOUND OR p_solution IS DISTINCT FROM v_catalog.solution THEN
  RAISE EXCEPTION 'Not a valid achievement solution' USING ERRCODE='22023';
 END IF;
 INSERT INTO bee.kaedoku_reward_receipts(owner_id,puzzle_id,coins)
 VALUES(v_owner,p_puzzle_id,v_catalog.coins) ON CONFLICT(owner_id,puzzle_id) DO NOTHING;
 v_added:=FOUND;
 IF v_added THEN
  INSERT INTO public.reward_ledger(owner_id,coins_delta,reason)
  VALUES(v_owner,v_catalog.coins,'kaedoku_achievement:'||p_puzzle_id);
 END IF;
 RETURN jsonb_build_object('coins',v_catalog.coins,'awarded',v_added);
END;
$$;
REVOKE ALL ON FUNCTION bee.claim_kaedoku_achievement(text,integer[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION bee.claim_kaedoku_achievement(text,integer[]) TO authenticated;

CREATE FUNCTION public.claim_kaedoku_achievement(p_puzzle_id text,p_solution integer[])
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
 SELECT bee.claim_kaedoku_achievement(p_puzzle_id,p_solution);
$$;
REVOKE ALL ON FUNCTION public.claim_kaedoku_achievement(text,integer[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.claim_kaedoku_achievement(text,integer[]) TO authenticated;
