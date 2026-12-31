-- Register source-installed Acrostic without touching current preferences or economy.
ALTER TABLE public.beehive_games DROP CONSTRAINT beehive_games_game_key_check;
ALTER TABLE public.beehive_games ADD CONSTRAINT beehive_games_game_key_check CHECK(game_key IN ('three','wordle','sudoku','wumpus','2048','kaedoku','gem-vault','cryptogram','nonogram','pixel-paint','acrostic'));
DO $$
DECLARE sig regprocedure:=coalesce(to_regprocedure('bee.read_core_20261117(uuid,text,text,uuid,integer,integer)'),to_regprocedure('bee.read(uuid,text,text,uuid,integer,integer)'));
 definition text; old text:='array[''three'',''wordle'',''sudoku'',''wumpus'',''2048'',''kaedoku'',''gem-vault'',''cryptogram'',''nonogram'',''pixel-paint'']';
 new text:='array[''three'',''wordle'',''sudoku'',''wumpus'',''2048'',''kaedoku'',''gem-vault'',''cryptogram'',''nonogram'',''pixel-paint'',''acrostic'']';
BEGIN
 definition:=pg_get_functiondef(sig);
 IF length(definition)-length(replace(definition,old,''))<>length(old) THEN RAISE EXCEPTION 'Unexpected game registry definition'; END IF;
 EXECUTE replace(definition,old,new);
END
$$;
