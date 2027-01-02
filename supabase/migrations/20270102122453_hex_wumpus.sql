-- Register source-installed Hex Wumpus without touching current preferences or economy.
ALTER TABLE public.beehive_games DROP CONSTRAINT beehive_games_game_key_check;
ALTER TABLE public.beehive_games ADD CONSTRAINT beehive_games_game_key_check CHECK(game_key IN ('three','wordle','sudoku','wumpus','2048','kaedoku','gem-vault','cryptogram','nonogram','pixel-paint','acrostic','hex-wumpus'));
DO $$
DECLARE sig regprocedure:=coalesce(to_regprocedure('bee.read_core_20261117(uuid,text,text,uuid,integer,integer)'),to_regprocedure('bee.read(uuid,text,text,uuid,integer,integer)'));
 definition text; old text:='array[''three'',''wordle'',''sudoku'',''wumpus'',''2048'',''kaedoku'',''gem-vault'',''cryptogram'',''nonogram'',''pixel-paint'',''acrostic'']';
 new text:='array[''three'',''wordle'',''sudoku'',''wumpus'',''2048'',''kaedoku'',''gem-vault'',''cryptogram'',''nonogram'',''pixel-paint'',''acrostic'',''hex-wumpus'']';
BEGIN
 definition:=pg_get_functiondef(sig);
 IF length(definition)-length(replace(definition,old,''))<>length(old) THEN RAISE EXCEPTION 'Unexpected game registry definition'; END IF;
 EXECUTE replace(definition,old,new);
END
$$;

-- Extend the shared reservation engine; retain existing owner-scoped receipts.
CREATE OR REPLACE FUNCTION bee.play_task_reserve(p_owner uuid,p_game text,p_instance text,p_pref text,p_count integer)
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
  SELECT p_owner,p_game,p_instance,p.draw_order::smallint,p.source,p.source_id,p.title,p.difficulty
  FROM bee.play_task_pick_boost(p_owner,p_pref,p_count,NULL,NULL) p;
  IF p_game IN ('gem-vault','nonogram','pixel-paint','kaedoku','wordle-helper','hex-wumpus') THEN
   UPDATE bee.play_task_batches SET pull_slots=bee.task_pull_slots('mixed',ARRAY(SELECT generate_series(1,p_count)))
   WHERE owner_id=p_owner AND game_key=p_game AND instance_id=p_instance;
  END IF;
 END IF;
 RETURN bee.play_task_offers_for(p_owner,p_game,p_instance);
END;
$$;
CREATE OR REPLACE FUNCTION bee.task_pull_active(p_owner uuid,p_game text,p_instance text,p_slots integer[])
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT CASE p_game
 WHEN 'hex-wumpus' THEN EXISTS(SELECT 1 FROM bee.play_task_batches WHERE owner_id=p_owner AND game_key='hex-wumpus' AND instance_id=p_instance AND assistance_granted_at IS NULL)
 WHEN 'wordle-helper' THEN EXISTS(SELECT 1 FROM bee.play_task_batches WHERE owner_id=p_owner AND game_key='wordle-helper' AND instance_id=p_instance AND assistance_granted_at IS NULL)
 WHEN 'kaedoku' THEN EXISTS(SELECT 1 FROM bee.play_task_batches WHERE owner_id=p_owner AND game_key='kaedoku' AND instance_id=p_instance AND assistance_granted_at IS NULL)
 WHEN 'nonogram' THEN EXISTS(SELECT 1 FROM bee.nonogram_progress WHERE owner_id=p_owner AND pending_instance::text=p_instance)
 WHEN 'pixel-paint' THEN EXISTS(SELECT 1 FROM bee.pixel_paint_progress WHERE owner_id=p_owner AND pending_id::text=p_instance AND stuck IS NOT NULL)
 WHEN 'gem-vault' THEN EXISTS(SELECT 1 FROM bee.gem_vault_catalog g
  LEFT JOIN bee.gem_vault_receipts r ON r.owner_id=g.owner_id AND r.level_id=g.level_id
  WHERE g.owner_id=p_owner AND g.level_id=p_instance AND g.attempt IS NOT NULL AND r.won_at IS NULL
   AND (r.boosted_at IS NULL OR (g.grade IN ('Diabolical','Nefarious') AND r.second_boosted_at IS NULL AND p_slots <@ bee.play_task_menu_slots(p_owner,'gem-vault',p_instance,true,true))))
 ELSE false END
$$;


CREATE FUNCTION bee.play_entitlement(p_game text,p_action text,p_instance text,p_location text DEFAULT NULL,
 p_offer_slot integer DEFAULT NULL,p_expected_cost integer DEFAULT NULL,p_menu_version integer DEFAULT NULL,p_reroll_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SET search_path='' AS $$
DECLARE o uuid:=auth.uid(); b bee.play_task_batches%ROWTYPE; cost integer:=(bee.beemium_config()).skip_cost;
 reroll_cost integer:=(bee.beemium_config()).reroll_cost; task_id uuid; charged boolean:=false; reroll jsonb; balance bigint;
BEGIN
 IF o IS NULL THEN RAISE EXCEPTION 'Sign in required' USING ERRCODE='28000'; END IF;
 IF p_action IS NULL OR p_action NOT IN ('prepare','task','buy','reroll')
  OR p_game IS NULL OR p_game NOT IN ('wordle-helper','hex-wumpus') OR p_instance IS NULL
  OR NOT (CASE p_game WHEN 'wordle-helper' THEN p_instance ~ '^lookup:[0-9a-f]{64}$' WHEN 'hex-wumpus' THEN p_instance ~ '^rescue:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:[1-9][0-9]{0,8}$' ELSE false END)
 THEN RAISE EXCEPTION 'Invalid Play entitlement request'; END IF;
 PERFORM bee.play_exchange_lock(o);
 PERFORM 1 FROM public.pet_state WHERE owner_id=o FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Kae is unavailable'; END IF;
 SELECT * INTO b FROM bee.play_task_batches WHERE owner_id=o AND game_key=p_game AND instance_id=p_instance FOR UPDATE;
 IF p_action='prepare' AND b.owner_id IS NULL THEN
  -- Abandoned unpaid choices have no earned reward or receipt; recycle them.
  DELETE FROM bee.play_task_batches m WHERE m.owner_id=o AND m.game_key=p_game
   AND m.assistance_granted_at IS NULL AND m.created_at<now()-interval '1 day';
  PERFORM bee.play_task_reserve(o,p_game,p_instance,p_location,(bee.beemium_config()).menu_size);
  SELECT * INTO b FROM bee.play_task_batches WHERE owner_id=o AND game_key=p_game AND instance_id=p_instance FOR UPDATE;
 END IF;
 IF b.owner_id IS NULL THEN RAISE EXCEPTION 'Prepare Play entitlement first'; END IF;
 IF b.assistance_granted_at IS NULL THEN
  IF p_action='task' THEN
   PERFORM bee.play_task_require_menu_version(o,p_game,p_instance,p_menu_version);
   task_id:=bee.play_task_redeem(o,p_game,p_instance,p_offer_slot);
  ELSIF p_action='buy' THEN
   PERFORM bee.play_spend_coins(o,cost,(CASE p_game WHEN 'wordle-helper' THEN 'wordle_helper:' ELSE 'hex_wumpus_rescue:' END)||p_instance,p_expected_cost);
   charged:=true;
  ELSIF p_action='reroll' THEN
   reroll:=bee.play_task_reroll(o,p_game,p_instance,bee.play_task_menu_slots(o,p_game,p_instance),p_reroll_id,p_menu_version,p_expected_cost);
  END IF;
  IF p_action IN ('task','buy') THEN
   UPDATE bee.play_task_batches SET assistance_granted_at=clock_timestamp(),pull_slots=NULL
    WHERE owner_id=o AND game_key=p_game AND instance_id=p_instance;
   DELETE FROM bee.play_task_offers WHERE owner_id=o AND game_key=p_game AND instance_id=p_instance AND completed_task_id IS NULL;
  END IF;
 END IF;
 SELECT * INTO b FROM bee.play_task_batches WHERE owner_id=o AND game_key=p_game AND instance_id=p_instance;
 balance:=bee.play_coin_balance(o);
 RETURN jsonb_build_object('instance',p_instance,'granted',b.assistance_granted_at IS NOT NULL,'charged',charged,'task_redeemed',task_id IS NOT NULL,
  'menu_version',b.menu_version,'task_offers',bee.play_task_offers_for(o,p_game,p_instance),
  'coin_cost',cost,'reroll_cost',reroll_cost,'balance',balance,'reroll_charged',coalesce((reroll->>'reroll_charged')::boolean,false));
END;
$$;



REVOKE ALL ON FUNCTION bee.play_entitlement(text,text,text,text,integer,integer,integer,uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.wordle_helper_exchange(p_action text,p_instance text,p_location text DEFAULT NULL,
 p_offer_slot integer DEFAULT NULL,p_expected_cost integer DEFAULT NULL,p_menu_version integer DEFAULT NULL,p_reroll_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 SELECT bee.play_entitlement('wordle-helper',p_action,p_instance,p_location,p_offer_slot,p_expected_cost,p_menu_version,p_reroll_id)
$$;
REVOKE ALL ON FUNCTION public.wordle_helper_exchange(text,text,text,integer,integer,integer,uuid) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.wordle_helper_exchange(text,text,text,integer,integer,integer,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.hex_wumpus_rescue(p_action text,p_instance text,p_location text DEFAULT NULL,
 p_offer_slot integer DEFAULT NULL,p_expected_cost integer DEFAULT NULL,p_menu_version integer DEFAULT NULL,p_reroll_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 SELECT bee.play_entitlement('hex-wumpus',p_action,p_instance,p_location,p_offer_slot,p_expected_cost,p_menu_version,p_reroll_id)
$$;
REVOKE ALL ON FUNCTION public.hex_wumpus_rescue(text,text,text,integer,integer,integer,uuid) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.hex_wumpus_rescue(text,text,text,integer,integer,integer,uuid) TO authenticated;
