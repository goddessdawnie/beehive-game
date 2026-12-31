INSERT INTO bee.picture_grid_library(picture_id,category,grid) VALUES ('beehive-kae-portrait-v1','fantasy', $kae${"id":"beehive-kae-portrait-v1","title":"Kae’s portrait","category":"fantasy","tags":["dragon","Kae"],"source":{"collection":"Beehive original artwork","asset":"assets/kae_cutout.webp","prototype":"pixel-sort-prototype:js/mosaic-art.js"},"version":1,"width":32,"height":32,"palette":[null,"#271527","#442142","#64335b","#89507a","#b96f9f","#dc9fc5","#8b5c43","#dab04a","#ffe89b"],"paintBackground":"#b8ad9f","rows":["00000000000000000000000000000000","00000000000000000000000000000000","00000000000000000000000000000000","00000000000000000000000000000000","00000000000000000000000000000000","00000000000000000000000000000000","00000000000070000000000000000000","00000000000002225700000000000000","00000000007004422340000000000000","00000000000884222346000000000000","00000000000088223333000000000000","00000000000421233329500000000000","00000000033321188223400000000000","00000000005422227332300000000000","00000004333542222223500244000000","00000442123444133313700113400000","00004421122234211375403111230000","00044211133433121177442211233000","00043231211133112373144331322200","00033333332122113371122233333200","00434434421222233212111113443420","00354531111122222122221112333030","00302131111111244544433333332000","00001121233211444444432322132000","00002111111113454321111111122370","00000003333332522222222223344400","00000000000000300000000000000000","00000000000000000000000000000000","00000000000000000000000000000000","00000000000000000000000000000000","00000000000000000000000000000000","00000000000000000000000000000000"],"binaryNonogram":"unresolved"}$kae$::jsonb);

-- Pixel Paint keeps one authoritative active board and one seen row per picture.
-- Neither the hidden supply nor coin/quest mutations are browser-writable.
CREATE TABLE bee.pixel_paint_seen (
 owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 picture_id text NOT NULL REFERENCES bee.picture_grid_library(picture_id),
 solved boolean NOT NULL DEFAULT false,
 PRIMARY KEY(owner_id,picture_id)
);
CREATE TABLE bee.pixel_paint_progress (
 owner_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 instance_id uuid NOT NULL UNIQUE, picture_id text NOT NULL REFERENCES bee.picture_grid_library(picture_id),
 width integer NOT NULL CHECK(width IN (16,32)), colors integer[] NOT NULL,
 filled boolean[] NOT NULL, initial_supply jsonb NOT NULL, supply jsonb NOT NULL,
 tray jsonb NOT NULL DEFAULT '[]', overflow jsonb NOT NULL DEFAULT '[]',
 stuck jsonb, pending_id uuid, version bigint NOT NULL DEFAULT 0, solved boolean NOT NULL DEFAULT false,
 CHECK(cardinality(colors)=width*width AND cardinality(filled)=width*width),
 CHECK(jsonb_array_length(tray)<=5)
);
ALTER TABLE bee.pixel_paint_seen ENABLE ROW LEVEL SECURITY;
ALTER TABLE bee.pixel_paint_progress ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON bee.pixel_paint_seen,bee.pixel_paint_progress FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION bee.pixel_paint_neighbors(i integer,w integer) RETURNS integer[]
LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT array_remove(ARRAY[CASE WHEN i>w THEN i-w END,CASE WHEN i%w<>0 THEN i+1 END,
 CASE WHEN i<=w*(w-1) THEN i+w END,CASE WHEN (i-1)%w<>0 THEN i-1 END],NULL)
$$;
CREATE FUNCTION bee.pixel_paint_frontier(f boolean[],w integer,i integer) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT i BETWEEN 1 AND w*w AND NOT f[i] AND (i>w*(w-2) OR EXISTS(
 SELECT 1 FROM unnest(bee.pixel_paint_neighbors(i,w)) n WHERE f[n]))
$$;
-- Breadth-first expansion from the chosen square, never through a different
-- color or previously filled cell. Only the initial square must be exposed.
CREATE FUNCTION bee.pixel_paint_spread(c integer[],f boolean[],w integer,i integer,amount integer) RETURNS integer[]
LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE queue integer[]:=ARRAY[i]; visited boolean[]:=f; head integer:=1; k integer; dest integer; col integer:=c[i];
BEGIN
 IF amount<1 OR NOT coalesce(bee.pixel_paint_frontier(f,w,i),false) THEN RETURN '{}'::integer[]; END IF;
 visited[i]:=true;
 WHILE head<=cardinality(queue) AND cardinality(queue)<amount LOOP
  k:=queue[head]; head:=head+1;
  FOREACH dest IN ARRAY bee.pixel_paint_neighbors(k,w) LOOP
   IF NOT visited[dest] AND c[dest]=col THEN
    queue:=array_append(queue,dest); visited[dest]:=true;
    EXIT WHEN cardinality(queue)>=amount;
   END IF;
  END LOOP;
 END LOOP;
 RETURN queue;
END
$$;
CREATE FUNCTION bee.pixel_paint_number(seed text,n integer) RETURNS integer
LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT (('x'||substr(md5(seed),1,7))::bit(28)::integer % n)
$$;
-- Start with the valid path, assign its buckets to four independent columns.
-- Each column preserves the path's own order, so a free solution exists.
-- Different exposure decisions and surplus create the actual puzzle.
CREATE FUNCTION bee.pixel_paint_generate(grid jsonb,w integer,seed text) RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE c integer[]:='{}'; f boolean[]:=array_fill(false,ARRAY[w*w]); columns jsonb:='[[],[],[],[]]';
 sourcew integer:=(grid->>'width')::integer; x integer;y integer;i integer;k integer;steps integer:=0; remaining integer:=w*w;
 choices integer[]; target integer; pixels integer[]; amount integer; col integer; item jsonb;
 witness jsonb:='[]';
BEGIN
 IF w NOT IN (16,32) OR sourcew NOT IN (16,32) OR (grid->>'height')::integer<>sourcew THEN RAISE EXCEPTION 'Unsupported paint grid'; END IF;
 FOR y IN 0..w-1 LOOP FOR x IN 0..w-1 LOOP
  c:=array_append(c,strpos('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_',substr(grid->'rows'->>(y*sourcew/w),x*sourcew/w+1,1))-1);
 END LOOP; END LOOP;
 WHILE remaining>0 LOOP
  SELECT array_agg(n ORDER BY n) INTO choices FROM generate_series(1,w*w) n WHERE bee.pixel_paint_frontier(f,w,n);
  target:=choices[1+bee.pixel_paint_number(seed||':target:'||steps,cardinality(choices))];
  amount:=(CASE WHEN w=32 THEN 12 ELSE 3 END)+bee.pixel_paint_number(seed||':amount:'||steps,CASE WHEN w=32 THEN 61 ELSE 16 END);
  pixels:=bee.pixel_paint_spread(c,f,w,target,amount);
  steps:=steps+1; col:=bee.pixel_paint_number(seed||':column:'||steps,4);
  item:=jsonb_build_object('id',steps,'color',c[target],'amount',cardinality(pixels),'hidden',bee.pixel_paint_number(seed||':hidden:'||steps,5)<2);
  columns:=jsonb_set(columns,ARRAY[col::text],columns->col||jsonb_build_array(item));
  witness:=witness||jsonb_build_array(jsonb_build_object('id',steps,'target',target,'column',col));
  FOREACH k IN ARRAY pixels LOOP f[k]:=true; END LOOP;
  remaining:=remaining-cardinality(pixels);
 END LOOP;
 RETURN jsonb_build_object('colors',to_jsonb(c),'supply',columns,'witness',witness);
END
$$;
-- Head always visible; masked lower runs expose only their bucket count.
CREATE FUNCTION bee.pixel_paint_column_view(items jsonb) RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE result jsonb:='[]'; j integer:=0; n integer:=jsonb_array_length(items); k integer; item jsonb;
BEGIN
 WHILE j<n AND jsonb_array_length(result)<3 LOOP
  item:=items->j;
  IF j>0 AND coalesce((item->>'hidden')::boolean,false) THEN
   k:=j;
   WHILE j<n AND coalesce((items->j->>'hidden')::boolean,false) LOOP j:=j+1; END LOOP;
   result:=result||jsonb_build_array(jsonb_build_object('masked',true,'count',j-k));
  ELSE
   result:=result||jsonb_build_array(item-'hidden');j:=j+1;
  END IF;
 END LOOP;
 RETURN result;
END
$$;
REVOKE ALL ON FUNCTION bee.pixel_paint_neighbors(integer,integer),bee.pixel_paint_frontier(boolean[],integer,integer),bee.pixel_paint_spread(integer[],boolean[],integer,integer,integer),bee.pixel_paint_number(text,integer),bee.pixel_paint_generate(jsonb,integer,text),bee.pixel_paint_column_view(jsonb) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION bee.pixel_paint(p_action text,p_instance uuid,p_version bigint,p_size integer,p_bucket integer,p_target integer,p_location text,p_offer_slot integer,p_expected_cost integer,p_menu_version integer,p_reroll_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE o uuid:=auth.uid(); s bee.pixel_paint_progress%ROWTYPE; g jsonb; picture text; init jsonb; seed uuid; f boolean[]; c integer[];
 item jsonb; source text; col integer; pos integer; ii integer; pixels integer[]; remaining integer; k integer; j integer;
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
  SELECT l.picture_id,l.grid INTO picture,g FROM bee.picture_grid_library l
   WHERE l.grid->>'width' IN ('16','32') AND l.grid->>'height'=l.grid->>'width'
   AND NOT EXISTS(SELECT 1 FROM bee.pixel_paint_seen v WHERE v.owner_id=o AND v.picture_id=l.picture_id)
   ORDER BY (l.picture_id<>'beehive-kae-portrait-v1'),md5(o::text||':'||l.picture_id),l.picture_id LIMIT 1;
  IF picture IS NULL THEN RAISE EXCEPTION 'Gathering more pictures. Try again in a moment.'; END IF;
  seed:=gen_random_uuid();init:=bee.pixel_paint_generate(g,p_size,seed::text);
  SELECT array_agg(v::integer ORDER BY ord) INTO c FROM jsonb_array_elements_text(init->'colors') WITH ORDINALITY a(v,ord);
  f:=array_fill(false,ARRAY[p_size*p_size]);
  INSERT INTO bee.pixel_paint_progress(owner_id,instance_id,picture_id,width,colors,filled,initial_supply,supply)
  VALUES(o,seed,picture,p_size,c,f,init->'supply',init->'supply')
  ON CONFLICT(owner_id) DO UPDATE SET instance_id=excluded.instance_id,picture_id=excluded.picture_id,width=excluded.width,
   colors=excluded.colors,filled=excluded.filled,initial_supply=excluded.initial_supply,supply=excluded.supply,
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
   remaining:=(item->>'amount')::integer;
   IF p_action='pour' THEN
    IF p_target IS NULL OR p_target NOT BETWEEN 1 AND s.width*s.width OR s.colors[p_target]<>(item->>'color')::integer THEN RAISE EXCEPTION 'Choose an exposed matching square'; END IF;
    pixels:=bee.pixel_paint_spread(s.colors,s.filled,s.width,p_target,remaining);
    IF cardinality(pixels)=0 THEN RAISE EXCEPTION 'Choose an exposed matching square'; END IF;
    FOREACH k IN ARRAY pixels LOOP s.filled[k]:=true; END LOOP;
    remaining:=remaining-cardinality(pixels);
   END IF;
   item:=jsonb_set(item-'hidden','{amount}',to_jsonb(remaining));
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
   s.solved:=NOT (false=ANY(s.filled));
   IF s.solved THEN
    UPDATE bee.pixel_paint_seen SET solved=true WHERE owner_id=o AND picture_id=s.picture_id AND NOT solved;
    IF FOUND THEN INSERT INTO public.reward_ledger(owner_id,coins_delta,reason) VALUES(o,1,'pixel_paint_win:'||s.picture_id); awarded:=true; END IF;
   END IF;
   UPDATE bee.pixel_paint_progress SET filled=s.filled,supply=s.supply,tray=s.tray,overflow=s.overflow,stuck=s.stuck,
    solved=s.solved,version=version+1 WHERE owner_id=o RETURNING * INTO s;
  ELSIF p_action='restart' THEN
   pending:=s.pending_id;
   UPDATE bee.pixel_paint_progress SET filled=array_fill(false,ARRAY[width*width]),supply=initial_supply,tray='[]',overflow='[]',
    stuck=NULL,pending_id=NULL,version=version+1 WHERE owner_id=o RETURNING * INTO s;
  ELSIF p_action='prepare' AND s.stuck IS NOT NULL AND s.pending_id IS NULL THEN
   IF p_location IS NULL OR p_location NOT IN ('Florence','Williamsburg','Anywhere') THEN RAISE EXCEPTION 'Invalid task location'; END IF;
   menu:=gen_random_uuid();
   PERFORM bee.play_task_reserve(o,'pixel-paint',menu::text,p_location,3);
   UPDATE bee.pixel_paint_progress SET pending_id=menu,version=version+1 WHERE owner_id=o RETURNING * INTO s;
  ELSIF p_action IN ('task','buy','reroll') THEN
   IF s.stuck IS NULL OR s.pending_id IS NULL THEN RAISE EXCEPTION 'No overflow rescue is pending'; END IF;
   IF p_action='reroll' THEN
    rr:=bee.play_task_reroll(o,'pixel-paint',s.pending_id::text,ARRAY[1,2,3],p_reroll_id,p_menu_version,p_expected_cost);
   ELSE
    pending:=s.pending_id;
    IF p_action='task' THEN
     PERFORM bee.play_task_require_menu_version(o,'pixel-paint',pending::text,p_menu_version);
     taskid:=bee.play_task_redeem(o,'pixel-paint',pending::text,p_offer_slot);
    ELSE
     PERFORM bee.play_spend_coins(o,50,'pixel_paint_rescue:'||pending::text,p_expected_cost);paid:=true;
    END IF;
    UPDATE bee.pixel_paint_progress SET overflow=overflow||jsonb_build_array(stuck),stuck=NULL,pending_id=NULL,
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
  'width',s.width,'filled',to_jsonb(s.filled),'solved',coalesce(s.solved,false),'stuck',s.stuck,'tray',s.tray,'overflow',s.overflow,
  'columns',CASE WHEN s.owner_id IS NULL THEN NULL ELSE (SELECT jsonb_agg(bee.pixel_paint_column_view(s.supply->n) ORDER BY n) FROM generate_series(0,3)n) END,
  'pending_id',s.pending_id,'task_offers',CASE WHEN s.pending_id IS NULL THEN '[]'::jsonb ELSE bee.play_task_offers_for(o,'pixel-paint',s.pending_id::text) END,
  'menu_version',CASE WHEN s.pending_id IS NULL THEN 0 ELSE bee.play_task_menu_version(o,'pixel-paint',s.pending_id::text) END,
  'coin_cost',50,'reroll_cost',10,'balance',bee.play_coin_balance(o),'charged',paid,'awarded',awarded,'task_redeemed',taskid IS NOT NULL,
  'reroll_charged',coalesce((rr->>'reroll_charged')::boolean,false),'seen_count',(SELECT count(*) FROM bee.pixel_paint_seen WHERE owner_id=o),
  'catalog_count',(SELECT count(*) FROM bee.picture_grid_library WHERE grid->>'width' IN ('16','32') AND grid->>'height'=grid->>'width'));
END
$$;
REVOKE ALL ON FUNCTION bee.pixel_paint(text,uuid,bigint,integer,integer,integer,text,integer,integer,integer,uuid) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION bee.pixel_paint(text,uuid,bigint,integer,integer,integer,text,integer,integer,integer,uuid) TO authenticated;
CREATE FUNCTION public.pixel_paint(p_action text,p_instance uuid,p_version bigint,p_size integer,p_bucket integer,p_target integer,p_location text,p_offer_slot integer,p_expected_cost integer,p_menu_version integer,p_reroll_id uuid)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
 SELECT bee.pixel_paint(p_action,p_instance,p_version,p_size,p_bucket,p_target,p_location,p_offer_slot,p_expected_cost,p_menu_version,p_reroll_id)
$$;
REVOKE ALL ON FUNCTION public.pixel_paint(text,uuid,bigint,integer,integer,integer,text,integer,integer,integer,uuid) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.pixel_paint(text,uuid,bigint,integer,integer,integer,text,integer,integer,integer,uuid) TO authenticated;
ALTER TABLE public.beehive_games DROP CONSTRAINT beehive_games_game_key_check;
ALTER TABLE public.beehive_games ADD CONSTRAINT beehive_games_game_key_check CHECK(game_key IN ('three','wordle','sudoku','wumpus','2048','kaedoku','gem-vault','cryptogram','nonogram','pixel-paint'));
DO $$
DECLARE sig regprocedure:=coalesce(to_regprocedure('bee.read_core_20261117(uuid,text,text,uuid,integer,integer)'),to_regprocedure('bee.read(uuid,text,text,uuid,integer,integer)'));
 definition text; old text:='array[''three'',''wordle'',''sudoku'',''wumpus'',''2048'',''kaedoku'',''gem-vault'',''cryptogram'',''nonogram'']';
 new text:='array[''three'',''wordle'',''sudoku'',''wumpus'',''2048'',''kaedoku'',''gem-vault'',''cryptogram'',''nonogram'',''pixel-paint'']';
BEGIN
 definition:=pg_get_functiondef(sig);
 IF length(definition)-length(replace(definition,old,''))<>length(old) THEN RAISE EXCEPTION 'Unexpected game registry definition'; END IF;
 EXECUTE replace(definition,old,new);
END
$$;

-- Reuse the existing global cursor and shared source lease, never duplicate it.
CREATE OR REPLACE FUNCTION public.picture_grid_reserve_refill(p_owner uuid,p_game text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE s bee.picture_grid_refill_state%ROWTYPE; token uuid;
BEGIN
 IF p_owner IS NULL OR (p_game='nonogram' AND NOT EXISTS(SELECT 1 FROM bee.nonogram_progress WHERE owner_id=p_owner))
  OR (p_game='pixel-paint' AND NOT EXISTS(SELECT 1 FROM bee.pixel_paint_progress WHERE owner_id=p_owner))
  OR p_game IS NULL OR p_game NOT IN ('nonogram','pixel-paint') THEN
  RETURN jsonb_build_object('reserved',false,'reason','not eligible');
 END IF;
 SELECT * INTO s FROM bee.picture_grid_refill_state WHERE source_key='atlas-v1' FOR UPDATE;
 IF (p_game='nonogram' AND EXISTS(SELECT 1 FROM bee.nonogram_catalog c WHERE NOT EXISTS(
     SELECT 1 FROM bee.nonogram_seen v WHERE v.owner_id=p_owner AND v.picture_id=c.picture_id)))
  OR (p_game='pixel-paint' AND EXISTS(SELECT 1 FROM bee.picture_grid_library c WHERE c.grid->>'width' IN ('16','32') AND c.grid->>'height'=c.grid->>'width' AND NOT EXISTS(
     SELECT 1 FROM bee.pixel_paint_seen v WHERE v.owner_id=p_owner AND v.picture_id=c.picture_id))) THEN
  RETURN jsonb_build_object('reserved',false,'reason','pictures available');
 END IF;
 IF s.lease_until>now() OR s.last_attempt>now()-interval '1 minute' THEN RETURN jsonb_build_object('reserved',false,'reason','recent attempt'); END IF;
 IF s.next_offset>=1405308 THEN RETURN jsonb_build_object('reserved',false,'reason','source exhausted'); END IF;
 token:=gen_random_uuid();
 UPDATE bee.picture_grid_refill_state SET lease_token=token,lease_until=now()+interval '2 minutes',last_attempt=now() WHERE source_key='atlas-v1';
 RETURN jsonb_build_object('reserved',true,'token',token,'offset',s.next_offset);
END;
$$;
