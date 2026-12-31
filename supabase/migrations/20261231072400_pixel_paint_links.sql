-- Linked Paintworks: rectangular play grids, grouped colors and a certified
-- supply. Existing records retain their exact cells until new or explicit restart.
ALTER TABLE bee.pixel_paint_progress ADD COLUMN art_colors integer[];
ALTER TABLE bee.pixel_paint_progress DROP CONSTRAINT pixel_paint_progress_width_check,
 DROP CONSTRAINT pixel_paint_progress_check,
 ADD CONSTRAINT pixel_paint_progress_width_check CHECK (width IN (12,16,24,32)),
 ADD CONSTRAINT pixel_paint_progress_check CHECK (
  (cardinality(colors),width) IN ((192,12),(256,16),(768,24),(1024,32))
  AND cardinality(filled)=cardinality(colors)
  AND (art_colors IS NULL OR cardinality(art_colors)=cardinality(colors)));

CREATE FUNCTION bee.pixel_paint_neighbors_rect(i integer,w integer,h integer) RETURNS integer[]
LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT array_remove(ARRAY[CASE WHEN i>w THEN i-w END,CASE WHEN i%w<>0 THEN i+1 END,
 CASE WHEN i<=w*(h-1) THEN i+w END,CASE WHEN (i-1)%w<>0 THEN i-1 END],NULL)
$$;

CREATE OR REPLACE FUNCTION bee.pixel_paint_frontier(f boolean[],w integer,i integer) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT i BETWEEN 1 AND cardinality(f) AND NOT f[i] AND (i>cardinality(f)-2*w OR EXISTS(
 SELECT 1 FROM unnest(bee.pixel_paint_neighbors_rect(i,w,cardinality(f)/w)) n WHERE f[n]))
$$;

CREATE OR REPLACE FUNCTION bee.pixel_paint_spread(c integer[],f boolean[],w integer,i integer,amount integer) RETURNS integer[]
LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE queue integer[]:=ARRAY[i]; visited boolean[]:=array_fill(false,ARRAY[cardinality(c)]);
 result integer[]:='{}'; head integer:=1; k integer; dest integer; col integer:=c[i];
BEGIN
 IF amount<1 OR NOT coalesce(bee.pixel_paint_frontier(f,w,i),false) THEN RETURN '{}'::integer[]; END IF;
 visited[i]:=true;
 WHILE head<=cardinality(queue) AND cardinality(result)<amount LOOP
  k:=queue[head]; head:=head+1;
  IF NOT f[k] THEN result:=array_append(result,k); EXIT WHEN cardinality(result)>=amount; END IF;
  FOREACH dest IN ARRAY bee.pixel_paint_neighbors_rect(k,w,cardinality(c)/w) LOOP
   IF NOT visited[dest] AND c[dest]=col THEN queue:=array_append(queue,dest); visited[dest]:=true; END IF;
  END LOOP;
 END LOOP;
 RETURN result;
END
$$;

-- Euclidean distance to the drop, stable row-major tie break.
CREATE FUNCTION bee.pixel_paint_nearest(c integer[],f boolean[],w integer,clr integer,drop_cell integer) RETURNS integer
LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT n FROM generate_series(1,cardinality(c)) n
 WHERE c[n]=clr AND bee.pixel_paint_frontier(f,w,n)
 ORDER BY (((n-1)%w-(drop_cell-1)%w)^2+((n-1)/w-(drop_cell-1)/w)^2),n LIMIT 1
$$;

-- Palette clustering uses weighted sRGB error and a complete-link criterion:
-- no gradually shifting chain can merge genuinely different colors.
CREATE FUNCTION bee.pixel_paint_color_distance(a text,b text) RETURNS numeric
LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT .30*((('x'||substr(a,2,2))::bit(8)::int)-(('x'||substr(b,2,2))::bit(8)::int))^2+
        .59*((('x'||substr(a,4,2))::bit(8)::int)-(('x'||substr(b,4,2))::bit(8)::int))^2+
        .11*((('x'||substr(a,6,2))::bit(8)::int)-(('x'||substr(b,6,2))::bit(8)::int))^2
$$;

-- Preserve the original palette and indices separately. Only blank side
-- columns may be cropped to portrait; no stretching or artwork clipping.
CREATE FUNCTION bee.pixel_paint_image(grid jsonb,h integer) RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE sourcew integer:=(grid->>'width')::integer; sourceh integer:=(grid->>'height')::integer;
 w integer:=h; desired integer:=h*3/4; leftcol integer:=0; x integer;y integer;i integer;j integer;k integer;
 art integer[]:='{}'; play integer[]:='{}'; mapping integer[]:='{}'; palette text[];
 minx integer:=h; maxx integer:=-1; v integer; chosen integer; can_merge boolean;
BEGIN
 IF h NOT IN (16,32) OR (sourcew,sourceh) NOT IN ((16,16),(32,32),(24,32),(12,16)) THEN RAISE EXCEPTION 'Unsupported paint grid'; END IF;
 SELECT array_agg(CASE WHEN ord=1 THEN CASE WHEN grid->>'paintBackground'~'^#[0-9a-fA-F]{6}$' THEN grid->>'paintBackground' ELSE '#c7d9ae' END ELSE val END ORDER BY ord)
 INTO palette FROM jsonb_array_elements_text(grid->'palette') WITH ORDINALITY a(val,ord);
 FOR i IN 1..cardinality(palette) LOOP
  chosen:=i-1;
  IF i>2 THEN
   -- Keep background independent from foreground, even if its hue resembles it.
   FOR j IN 2..i-1 LOOP
    IF mapping[j]<>j-1 THEN CONTINUE; END IF;
    can_merge:=true;
    FOR k IN 2..i-1 LOOP
     IF mapping[k]=j-1 AND bee.pixel_paint_color_distance(palette[i],palette[k])>1225 THEN can_merge:=false;EXIT;END IF;
    END LOOP;
    IF can_merge THEN chosen:=j-1;EXIT;END IF;
   END LOOP;
  END IF;
  mapping:=array_append(mapping,chosen);
 END LOOP;
 IF sourcew<sourceh THEN
  w:=desired;
 ELSE
 FOR y IN 0..h-1 LOOP FOR x IN 0..h-1 LOOP
  v:=strpos('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_',substr(grid->'rows'->>(y*sourceh/h),x*sourcew/h+1,1))-1;
  IF v<>0 THEN minx:=least(minx,x);maxx:=greatest(maxx,x);END IF;
 END LOOP; END LOOP;
 IF maxx>=minx AND maxx-minx+1<=desired-2 THEN
  w:=desired;leftcol:=greatest(0,least(h-w,(minx+maxx-w+1)/2));
 END IF;
 END IF;
 FOR y IN 0..h-1 LOOP FOR x IN leftcol..leftcol+w-1 LOOP
  v:=strpos('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_',substr(grid->'rows'->>(y*sourceh/h),x*sourcew/(CASE WHEN sourcew<sourceh THEN w ELSE h END)+1,1))-1;
  art:=array_append(art,v);play:=array_append(play,mapping[v+1]);
 END LOOP; END LOOP;
 RETURN jsonb_build_object('width',w,'height',h,'art_colors',to_jsonb(art),'colors',to_jsonb(play));
END
$$;

-- Prefer pictures with useful connected foreground regions, not just many
-- isolated flecks or one overwhelmingly large region. Portrait is a bonus;
-- no picture is deleted from the shared library or permanently excluded.
CREATE FUNCTION bee.pixel_paint_quality(g jsonb,h integer) RETURNS numeric
LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE im jsonb:=bee.pixel_paint_image(g,h); w integer:=(im->>'width')::int; c integer[]; visited boolean[];
 i integer;j integer;k integer;head integer; queue integer[]; n integer; medium integer:=0; tiny integer:=0; huge integer:=0; foreground integer:=0; large_bg integer:=0;
BEGIN
 SELECT array_agg(v::int ORDER BY ord) INTO c FROM jsonb_array_elements_text(im->'colors') WITH ORDINALITY a(v,ord);
 visited:=array_fill(false,ARRAY[cardinality(c)]);
 FOR i IN 1..cardinality(c) LOOP
  IF visited[i] THEN CONTINUE; END IF;
  queue:=ARRAY[i];visited[i]:=true;head:=1;
  WHILE head<=cardinality(queue) LOOP
   k:=queue[head];head:=head+1;
   FOREACH j IN ARRAY bee.pixel_paint_neighbors_rect(k,w,h) LOOP
    IF NOT visited[j] AND c[j]=c[i] THEN visited[j]:=true;queue:=array_append(queue,j);END IF;
   END LOOP;
  END LOOP;
  n:=cardinality(queue);
  IF c[i]<>0 THEN
   foreground:=foreground+n;
   IF n>=greatest(2,h*h/128) AND n<=h*h/8 THEN medium:=medium+n;
   ELSIF n<greatest(2,h*h/128) THEN tiny:=tiny+n;
   ELSE huge:=huge+n;END IF;
  ELSE large_bg:=greatest(large_bg,n);END IF;
 END LOOP;
 RETURN (medium-tiny*.45-huge*.25)/greatest(foreground,1)+CASE WHEN w<h THEN .20 ELSE 0 END - greatest(0,large_bg::numeric/cardinality(c)-.45)*.65;
END
$$;

-- Each intended pair pours at the SAME drop coordinate. Build the witness
-- before making supply columns, so unequal-depth links never create a cycle.
-- Full regions can share a bucket; large components are split by finite caps.
CREATE FUNCTION bee.pixel_paint_generate_v3(grid jsonb,h integer,seed text,p_links boolean) RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE im jsonb:=bee.pixel_paint_image(grid,h); w integer:=(im->>'width')::int;
 c integer[]; f boolean[]:=array_fill(false,ARRAY[w*h]); columns jsonb:='[[],[],[],[]]';
 i integer;j integer;k integer;q integer;steps integer:=0; remaining integer:=w*h;
 choices integer[]; target integer; drop_cell integer; target_color integer; pixels integer[]; all_pixels integer[]; amount integer; col integer; item jsonb;
 targets integer[]:='{}'; colors integer[]:='{}'; amounts integer[]:='{}'; full_regions boolean[]:='{}'; partners integer[]:='{}'; after_masks bigint[]:='{}'; deferred boolean[]; mask bigint;
 group_ids integer[]; loads integer[]; group_amounts integer[]; group_columns integer[];
 members integer[]; candidates integer[]; last_step integer; cap integer; witness jsonb:='[]';
 pair_now boolean; paired_once boolean:=false; partner_col integer; depth_delta integer; best_delta integer;
 parked_early boolean[]; pre_parks integer[]; park_actions jsonb[]; before_item jsonb; after_item jsonb; row_idx integer; action_step integer; can_park boolean;
BEGIN
 SELECT array_agg(v::int ORDER BY ord) INTO c FROM jsonb_array_elements_text(im->'colors') WITH ORDINALITY a(v,ord);
 WHILE remaining>0 LOOP
  SELECT array_agg(n ORDER BY n) INTO choices FROM generate_series(1,w*h) n WHERE bee.pixel_paint_frontier(f,w,n);
  target:=choices[1+bee.pixel_paint_number(seed||':target:'||steps,cardinality(choices))];drop_cell:=target;
  pair_now:=p_links AND steps>=2 AND (NOT paired_once OR bee.pixel_paint_number(seed||':pair:'||steps,6)=0);
  FOR q IN 1..2 LOOP
   IF q=2 THEN
    EXIT WHEN NOT pair_now OR remaining=0;
    SELECT array_agg(DISTINCT c[n] ORDER BY c[n]) INTO choices FROM generate_series(1,w*h)n WHERE bee.pixel_paint_frontier(f,w,n) AND c[n]<>colors[steps];
    -- Different colors preferred; no artificial pair if only one is available.
    EXIT WHEN choices IS NULL;
    target_color:=choices[1+bee.pixel_paint_number(seed||':partner:'||steps,cardinality(choices))];
    target:=bee.pixel_paint_nearest(c,f,w,target_color,drop_cell);
   END IF;
   all_pixels:=bee.pixel_paint_spread(c,f,w,target,w*h);
   cap:=CASE WHEN h=32 THEN 16+bee.pixel_paint_number(seed||':cap:'||steps,49) ELSE 4+bee.pixel_paint_number(seed||':cap:'||steps,13) END;
   amount:=least(cardinality(all_pixels),cap);pixels:=all_pixels[1:amount];
   steps:=steps+1;targets:=array_append(targets,target);colors:=array_append(colors,c[target]);amounts:=array_append(amounts,amount);
   full_regions:=array_append(full_regions,amount=cardinality(all_pixels));partners:=array_append(partners,0);
   IF q=2 THEN partners[steps-1]:=steps;partners[steps]:=steps-1;paired_once:=true;END IF;
   FOREACH k IN ARRAY pixels LOOP f[k]:=true; END LOOP;
   remaining:=remaining-amount;
   mask:=0;IF p_links THEN SELECT coalesce(bit_or(1::bigint << c[n]),0) INTO mask FROM generate_series(1,w*h)n WHERE bee.pixel_paint_frontier(f,w,n);END IF;
   after_masks:=array_append(after_masks,mask);
  END LOOP;
 END LOOP;
 group_ids:=array_fill(0,ARRAY[steps]); loads:=array_fill(0,ARRAY[steps]);
 group_amounts:=array_fill(0,ARRAY[steps]); group_columns:=array_fill(0,ARRAY[steps]);
 -- For real tray pressure, connect selected early buckets to paint that
 -- cannot yet be poured anywhere even after the first member fills. It
 -- becomes an independent parked remnant along the certified witness.
 -- The interval budget counts those forced remnants AND pooled leftovers.
 deferred:=array_fill(false,ARRAY[steps]);
 IF p_links THEN
  FOR i IN 1..steps-1 LOOP
   IF partners[i]<>0 OR bee.pixel_paint_number(seed||':defer:'||i,3)=0 THEN CONTINUE;END IF;
   candidates:='{}';
   FOR j IN i+1..steps LOOP
    EXIT WHEN loads[j-1]>=4;
    IF partners[j]=0 AND (after_masks[i] & (1::bigint << colors[j]))=0 THEN candidates:=array_append(candidates,j);END IF;
   END LOOP;
   IF cardinality(candidates)>0 THEN
    j:=candidates[1+bee.pixel_paint_number(seed||':deferred-partner:'||i,cardinality(candidates))];
    partners[i]:=j;partners[j]:=i;deferred[j]:=true;
    FOR k IN i..j-1 LOOP loads[k]:=loads[k]+1;END LOOP;
   END IF;
  END LOOP;
 END IF;

 FOR i IN 1..steps LOOP
  IF group_ids[i]<>0 THEN CONTINUE; END IF;
  group_ids[i]:=i;members:=ARRAY[i];last_step:=i;
  cap:=2+bee.pixel_paint_number(seed||':pool:'||i,3);
  WHILE partners[i]=0 AND full_regions[i] AND cardinality(members)<cap AND last_step<steps LOOP
   candidates:='{}';
   FOR j IN last_step+1..steps LOOP
    EXIT WHEN loads[j-1]>=4;
    IF group_ids[j]=0 AND partners[j]=0 AND full_regions[j] AND colors[j]=colors[i] THEN candidates:=array_append(candidates,j); END IF;
   END LOOP;
   EXIT WHEN cardinality(candidates)=0;
   j:=candidates[1+bee.pixel_paint_number(seed||':member:'||i||':'||last_step,cardinality(candidates))];
   FOR k IN last_step..j-1 LOOP loads[k]:=loads[k]+1; END LOOP;
   members:=array_append(members,j);group_ids[j]:=i;last_step:=j;
  END LOOP;
  FOREACH k IN ARRAY members LOOP group_amounts[i]:=group_amounts[i]+amounts[k]; END LOOP;
  col:=bee.pixel_paint_number(seed||':column:'||i,4);
  IF partners[i]>0 AND partners[i]<i THEN
   -- Place the second member in a different column, preferring unequal
   -- depths. Order within each lane still respects the solution witness.
   partner_col:=group_columns[partners[i]];best_delta:=-1;
   FOR j IN 0..3 LOOP
    IF j=partner_col THEN CONTINUE; END IF;
    depth_delta:=abs(jsonb_array_length(columns->j)-(jsonb_array_length(columns->partner_col)-1));
    IF depth_delta>best_delta THEN col:=j;best_delta:=depth_delta;END IF;
   END LOOP;
  END IF;
  group_columns[i]:=col;
  item:=jsonb_build_object('id',i,'color',colors[i],'amount',group_amounts[i],'hidden',bee.pixel_paint_number(seed||':hidden:'||i,5)<2,'rules',3);
  IF partners[i]<>0 THEN item:=item||jsonb_build_object('partner',partners[i],'link',least(i,partners[i]));END IF;
  columns:=jsonb_set(columns,ARRAY[col::text],columns->col||jsonb_build_array(item));
  IF partners[i]>i AND deferred[partners[i]] THEN
   j:=partners[i];partner_col:=col;best_delta:=-1;
   FOR k IN 0..3 LOOP
    IF k=partner_col THEN CONTINUE;END IF;
    depth_delta:=abs(jsonb_array_length(columns->k)-(jsonb_array_length(columns->partner_col)-1));
    IF depth_delta>best_delta THEN col:=k;best_delta:=depth_delta;END IF;
   END LOOP;
   group_ids[j]:=j;group_columns[j]:=col;group_amounts[j]:=amounts[j];
   item:=jsonb_build_object('id',j,'color',colors[j],'amount',amounts[j],'hidden',false,'rules',3,'partner',i,'link',i);
   columns:=jsonb_set(columns,ARRAY[col::text],columns->col||jsonb_build_array(item));
  END IF;
 END LOOP;
 -- Occasionally bury a linked member behind a future single bucket. The
 -- preceding bucket may need parking; insert that exact park in the free
 -- witness and account for its full lifetime in the five-slot tray budget.
 parked_early:=array_fill(false,ARRAY[steps]);pre_parks:=array_fill(0,ARRAY[steps]);park_actions:=array_fill('[]'::jsonb,ARRAY[steps]);
 IF p_links THEN
  FOR col IN 0..3 LOOP
   IF jsonb_array_length(columns->col)<2 THEN CONTINUE;END IF;
   FOR row_idx IN 0..jsonb_array_length(columns->col)-2 LOOP
    before_item:=columns->col->row_idx;after_item:=columns->col->(row_idx+1);
    IF NOT(before_item?'partner') OR after_item?'partner' THEN CONTINUE;END IF;
    action_step:=least((before_item->>'id')::int,(before_item->>'partner')::int);j:=(after_item->>'id')::int;
    IF row_idx>0 AND parked_early[(columns->col->(row_idx-1)->>'id')::int] THEN CONTINUE;END IF;
    IF j<=action_step OR parked_early[j] THEN CONTINUE;END IF;
    IF coalesce(loads[action_step-1],0)+pre_parks[action_step]>=5 THEN CONTINUE;END IF;
    can_park:=true;
    FOR k IN action_step..j-1 LOOP IF loads[k]>=5 THEN can_park:=false;EXIT;END IF;END LOOP;
    IF NOT can_park THEN CONTINUE;END IF;
    FOR k IN action_step..j-1 LOOP loads[k]:=loads[k]+1;END LOOP;
    pre_parks[action_step]:=pre_parks[action_step]+1;parked_early[j]:=true;
    park_actions[action_step]:=park_actions[action_step]||jsonb_build_array(jsonb_build_object('id',j,'column',col,'action','park','source','supply'));
    columns:=jsonb_set(columns,ARRAY[col::text,row_idx::text],after_item);
    columns:=jsonb_set(columns,ARRAY[col::text,(row_idx+1)::text],before_item);
   END LOOP;
  END LOOP;
 END IF;
 FOR i IN 1..steps LOOP
  IF partners[i]>0 AND partners[i]<i AND NOT deferred[i] THEN CONTINUE;END IF;
  witness:=witness||park_actions[i]||jsonb_build_array(jsonb_build_object('id',group_ids[i],'target',targets[i],'column',group_columns[group_ids[i]],'source',CASE WHEN group_ids[i]=i AND NOT deferred[i] AND NOT parked_early[i] THEN 'supply' ELSE 'tray' END,'partner',CASE WHEN deferred[i] THEN NULL ELSE nullif(partners[i],0) END,'defer_partner',partners[i]>i AND deferred[greatest(partners[i],1)]));
 END LOOP;
 RETURN im||jsonb_build_object('supply',columns,'witness',witness);
END
$$;

-- Existing three-argument internal entry point remains for callers/tests.
CREATE OR REPLACE FUNCTION bee.pixel_paint_generate(grid jsonb,w integer,seed text) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT bee.pixel_paint_generate_v3(grid,w,seed,false)
$$;

-- A linked bucket is visible when within the preview rather than swallowed
-- by a masked run. This exposes its link, not any off-screen partner color.
CREATE OR REPLACE FUNCTION bee.pixel_paint_column_view(items jsonb) RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE result jsonb:='[]'; j integer:=0; n integer:=jsonb_array_length(items); k integer; item jsonb;
BEGIN
 WHILE j<n AND jsonb_array_length(result)<3 LOOP
  item:=items->j;
  IF j>0 AND NOT (item ? 'partner') AND coalesce((item->>'hidden')::boolean,false) THEN
   k:=j;
   WHILE j<n AND NOT (items->j ? 'partner') AND coalesce((items->j->>'hidden')::boolean,false) LOOP j:=j+1; END LOOP;
   result:=result||jsonb_build_array(jsonb_build_object('masked',true,'count',j-k));
  ELSE
   result:=result||jsonb_build_array(item-'hidden');j:=j+1;
  END IF;
 END LOOP;
 RETURN result;
END
$$;

REVOKE ALL ON FUNCTION bee.pixel_paint_neighbors_rect(integer,integer,integer),bee.pixel_paint_nearest(integer[],boolean[],integer,integer,integer),bee.pixel_paint_color_distance(text,text),bee.pixel_paint_image(jsonb,integer),bee.pixel_paint_quality(jsonb,integer),bee.pixel_paint_generate_v3(jsonb,integer,text,boolean) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION bee.pixel_paint(p_action text,p_instance uuid,p_version bigint,p_size integer,p_bucket integer,p_target integer,p_location text,p_offer_slot integer,p_expected_cost integer,p_menu_version integer,p_reroll_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE o uuid:=auth.uid(); s bee.pixel_paint_progress%ROWTYPE; g jsonb; picture text; init jsonb; seed uuid; f boolean[]; c integer[];
 item jsonb; source text; col integer; pos integer; ii integer; pixels integer[]; remaining integer; k integer; j integer;
 partner jsonb; partner_col integer; pair_items jsonb; moved jsonb; target integer; leftovers jsonb; art integer[]; h integer; links boolean; next_width integer;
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
  -- Score a bounded seeded shortlist; keep special first Kae art and never
  -- deprive other games of a picture. All unseen pictures remain eligible.
  WITH candidates AS MATERIALIZED(
   SELECT l.picture_id,l.grid FROM bee.picture_grid_library l
   WHERE (l.grid->>'width',l.grid->>'height') IN (('16','16'),('32','32'),('24','32'),('12','16'))
    AND NOT EXISTS(SELECT 1 FROM bee.pixel_paint_seen v WHERE v.owner_id=o AND v.picture_id=l.picture_id)
   ORDER BY (l.picture_id<>'beehive-kae-portrait-v1'),((l.grid->>'width')::int>=(l.grid->>'height')::int),md5(o::text||':'||l.picture_id),l.picture_id LIMIT 8
  )
  SELECT l.picture_id,l.grid INTO picture,g FROM candidates l
  ORDER BY (l.picture_id<>'beehive-kae-portrait-v1'),((l.grid->>'width')::int>=(l.grid->>'height')::int),bee.pixel_paint_quality(l.grid,p_size) DESC,l.picture_id LIMIT 1;
  IF picture IS NULL THEN RAISE EXCEPTION 'Gathering more pictures. Try again in a moment.'; END IF;
  -- First three pictures teach the normal game; then linked boards recur,
  -- interspersed with a simpler picture every fourth level.
  SELECT count(*)>=3 AND (s.art_colors IS NULL OR (count(*)+1)%4<>0) INTO links FROM bee.pixel_paint_seen WHERE owner_id=o;
  seed:=gen_random_uuid();init:=bee.pixel_paint_generate_v3(g,p_size,seed::text,links);
  SELECT array_agg(v::integer ORDER BY ord) INTO c FROM jsonb_array_elements_text(init->'colors') WITH ORDINALITY a(v,ord);
  SELECT array_agg(v::integer ORDER BY ord) INTO art FROM jsonb_array_elements_text(init->'art_colors') WITH ORDINALITY a(v,ord);
  next_width:=(init->>'width')::int;f:=array_fill(false,ARRAY[cardinality(c)]);
  INSERT INTO bee.pixel_paint_progress(owner_id,instance_id,picture_id,width,colors,art_colors,filled,initial_supply,supply)
  VALUES(o,seed,picture,next_width,c,art,f,init->'supply',init->'supply')
  ON CONFLICT(owner_id) DO UPDATE SET instance_id=excluded.instance_id,picture_id=excluded.picture_id,width=excluded.width,
   colors=excluded.colors,art_colors=excluded.art_colors,filled=excluded.filled,initial_supply=excluded.initial_supply,supply=excluded.supply,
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
   -- A linked supply head is only selectable when its partner is ALSO
   -- exposed. Resolve the two in stable ID order irrespective of which was
   -- touched. One RPC/revision; remnants lose their links immediately.
   IF source='supply' AND item ? 'partner' THEN
    FOR j IN 0..3 LOOP
     IF (s.supply->j->0->>'id')::int=(item->>'partner')::int THEN partner:=s.supply->j->0;partner_col:=j;EXIT;END IF;
    END LOOP;
    IF partner IS NULL OR partner_col=col OR (partner->>'partner')::int<>(item->>'id')::int THEN RAISE EXCEPTION 'Unbury the linked partner first';END IF;
    IF p_action='pour' AND (p_target IS NULL OR p_target NOT BETWEEN 1 AND cardinality(s.colors)) THEN RAISE EXCEPTION 'Choose a drop on the picture';END IF;
    pair_items:=CASE WHEN (item->>'id')::int<(partner->>'id')::int THEN jsonb_build_array(item,partner) ELSE jsonb_build_array(partner,item) END;
    s.supply:=jsonb_set(s.supply,ARRAY[col::text],(s.supply->col)-0);
    s.supply:=jsonb_set(s.supply,ARRAY[partner_col::text],(s.supply->partner_col)-0);
    leftovers:='[]';
    FOR moved IN SELECT v FROM jsonb_array_elements(pair_items) a(v) LOOP
     remaining:=(moved->>'amount')::int;
     IF p_action='pour' THEN
      target:=bee.pixel_paint_nearest(s.colors,s.filled,s.width,(moved->>'color')::int,p_target);
      IF target IS NOT NULL THEN
       pixels:=bee.pixel_paint_spread(s.colors,s.filled,s.width,target,remaining);
       FOREACH k IN ARRAY pixels LOOP s.filled[k]:=true;END LOOP;
       remaining:=remaining-cardinality(pixels);
      END IF;
     END IF;
     IF remaining>0 THEN
      moved:=jsonb_set(moved-'hidden'-'link'-'partner','{amount}',to_jsonb(remaining));
      IF jsonb_array_length(s.tray)<5 THEN s.tray:=s.tray||jsonb_build_array(moved);
      ELSE leftovers:=leftovers||jsonb_build_array(moved);END IF;
     END IF;
    END LOOP;
    -- One incident/rescue holds all actual remnants from this combined move.
    IF jsonb_array_length(leftovers)>0 THEN
     s.stuck:=leftovers->0;
     IF jsonb_array_length(leftovers)>1 THEN s.stuck:=s.stuck||jsonb_build_object('additional',leftovers-0);END IF;
    END IF;
   ELSE
    remaining:=(item->>'amount')::integer;
    IF p_action='pour' THEN
     IF p_target IS NULL OR p_target NOT BETWEEN 1 AND cardinality(s.colors) OR s.colors[p_target]<>(item->>'color')::integer THEN RAISE EXCEPTION 'Choose an exposed matching square'; END IF;
     pixels:=bee.pixel_paint_spread(s.colors,s.filled,s.width,p_target,remaining);
     IF cardinality(pixels)=0 THEN RAISE EXCEPTION 'Choose an exposed matching square'; END IF;
     FOREACH k IN ARRAY pixels LOOP s.filled[k]:=true; END LOOP;
     remaining:=remaining-cardinality(pixels);
    END IF;
    item:=jsonb_set(item-'hidden'-'link'-'partner','{amount}',to_jsonb(remaining));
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
   -- Upgrade older rules only on explicit free restart, never on refresh.
   IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(s.initial_supply) a(v) CROSS JOIN LATERAL jsonb_array_elements(a.v) b(v) WHERE b.v->>'rules'='3') THEN
    SELECT grid INTO g FROM bee.picture_grid_library WHERE picture_id=s.picture_id;
    SELECT count(*)>=4 INTO links FROM bee.pixel_paint_seen WHERE owner_id=o;
    h:=cardinality(s.colors)/s.width;
    init:=bee.pixel_paint_generate_v3(g,h,s.instance_id::text,links);
    SELECT array_agg(v::int ORDER BY ord) INTO s.colors FROM jsonb_array_elements_text(init->'colors') WITH ORDINALITY a(v,ord);
    SELECT array_agg(v::int ORDER BY ord) INTO s.art_colors FROM jsonb_array_elements_text(init->'art_colors') WITH ORDINALITY a(v,ord);
    s.width:=(init->>'width')::int;s.initial_supply:=init->'supply';
   END IF;
   UPDATE bee.pixel_paint_progress SET width=s.width,colors=s.colors,art_colors=s.art_colors,filled=array_fill(false,ARRAY[cardinality(s.colors)]),initial_supply=s.initial_supply,supply=s.initial_supply,tray='[]',overflow='[]',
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
    UPDATE bee.pixel_paint_progress SET overflow=overflow||jsonb_build_array(stuck-'additional')||coalesce(stuck->'additional','[]'::jsonb),stuck=NULL,pending_id=NULL,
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
  'width',s.width,'height',cardinality(s.colors)/s.width,'colors',to_jsonb(s.colors),'art_colors',to_jsonb(coalesce(s.art_colors,s.colors)),'filled',to_jsonb(s.filled),'solved',coalesce(s.solved,false),'stuck',s.stuck,'tray',s.tray,'overflow',s.overflow,
  'columns',CASE WHEN s.owner_id IS NULL THEN NULL ELSE (SELECT jsonb_agg(bee.pixel_paint_column_view(s.supply->n) ORDER BY n) FROM generate_series(0,3)n) END,
  'pending_id',s.pending_id,'task_offers',CASE WHEN s.pending_id IS NULL THEN '[]'::jsonb ELSE bee.play_task_offers_for(o,'pixel-paint',s.pending_id::text) END,
  'menu_version',CASE WHEN s.pending_id IS NULL THEN 0 ELSE bee.play_task_menu_version(o,'pixel-paint',s.pending_id::text) END,
  'coin_cost',50,'reroll_cost',10,'balance',bee.play_coin_balance(o),'charged',paid,'awarded',awarded,'task_redeemed',taskid IS NOT NULL,
  'reroll_charged',coalesce((rr->>'reroll_charged')::boolean,false),'seen_count',(SELECT count(*) FROM bee.pixel_paint_seen WHERE owner_id=o),
  'catalog_count',(SELECT count(*) FROM bee.picture_grid_library WHERE (grid->>'width',grid->>'height') IN (('16','16'),('32','32'),('24','32'),('12','16'))));
END
$$;

-- Eight authored native portrait grids, available through the shared library.
INSERT INTO bee.picture_grid_library(picture_id,category,grid) SELECT item->>'id',item->>'category',item FROM jsonb_array_elements($portrait_seed$[{"id":"beehive-portrait-lantern-v1","title":"Lantern at dusk","category":"home","tags":["lantern at dusk","portrait","pixel art"],"source":{"collection":"Beehive original artwork","generator":"scripts/build-paint-portraits.py"},"version":1,"width":24,"height":32,"palette":[null,"#27344c","#b58136","#66758b","#f7c45b","#ed7e36","#fff4b5","#4b8877","#285c55"],"paintBackground":"#c9bdad","rows":["000000000000000000000000","000000000000000000000000","000000011222222100000000","000000011222222110000000","000000010000000111000000","000000110000000011000000","000000110000000011000000","000000110000000011000000","000000110000000111000000","000000111111111110000000","000000111111111111000000","000001222222222222100000","000011222222222222110000","000122111111111111221000","000022333333353333220000","000022334444554433220000","000022334444554433220000","000022334445554433220000","000022334445654433220000","000022334455655433220000","000022334456665433220000","000022334555665533220000","000022334455655433220000","000022334455554433220000","000022333333333333220000","000171111111111111111070","000772222222222222211770","077777222222222222277777","007777000000000000007777","007777700000000000007778","888888888888888888888888","888888888888888800000000"],"binaryNonogram":"unresolved"},{"id":"beehive-portrait-mushroom-v1","title":"Woodland toadstool","category":"nature","tags":["woodland toadstool","portrait","pixel art"],"source":{"collection":"Beehive original artwork","generator":"scripts/build-paint-portraits.py"},"version":1,"width":24,"height":32,"palette":[null,"#457665","#4d344e","#e9cd9c","#c94445","#da5c4c","#ffe3b7","#bcaa88","#9fb475"],"paintBackground":"#8bb8b0","rows":["000000000000000000000000","000000000000000000000000","000000000000000000000000","000000000000000000000000","000000000222222000000000","000000222444444222000000","000002444444444454200000","000024455555555555420000","000244555555555565542000","000245556555555666542000","002445566655555565554200","002455556555555555555200","002555555555555555555200","002555555555655555565200","000555555556665555666000","000555555555655555565000","000555555555555555555000","000002777777777777200000","000000777777777777000000","000000002222222200000000","000010002232222200000000","000111102233332200000000","001111122233332221000000","011111122233332221110000","111111122233332221111100","111111122233332221111111","188118822233332221881881","188118812222222211881881","881188112222222218818811","881188111111111118818811","111111111111111111111111","111111111111111111111111"],"binaryNonogram":"unresolved"},{"id":"beehive-portrait-crystals-v1","title":"Moonstone cluster","category":"fantasy","tags":["moonstone cluster","portrait","pixel art"],"source":{"collection":"Beehive original artwork","generator":"scripts/build-paint-portraits.py"},"version":1,"width":24,"height":32,"palette":[null,"#322b57","#49345e","#a173be","#704c96","#239fba","#3272a1","#d5efe9","#f8bd59"],"paintBackground":"#b5cbd7","rows":["000000000000000000000000","000000000000000000000700","000000000000001000007770","007000000000011100077777","077700000000116110007770","777770000000156610000700","077700020001156611000000","007000232011556661100000","000000242115556666110000","000002344115556676110000","000022344115556776110000","000023344115557776110000","000223344115557776110000","000223344115557776110200","000223344115557776112200","000223344115557776112820","000023344115557776128820","000023344115557776228822","000023344115557776288822","000023344115557776288822","000023344115557776288822","000023344115557766288822","000003344115557762288822","000003324115557662288820","000003322115556662288820","000003222115111112288220","000011111111111112282220","000111111111111111111120","001113333333333333311111","000113333333333333311100","000011111111111111111000","000000000000000000000000"],"binaryNonogram":"unresolved"},{"id":"beehive-portrait-lighthouse-v1","title":"Lighthouse at moonrise","category":"objects","tags":["lighthouse at moonrise","portrait","pixel art"],"source":{"collection":"Beehive original artwork","generator":"scripts/build-paint-portraits.py"},"version":1,"width":24,"height":32,"palette":[null,"#376b93","#69a7bc","#397570","#e8d4a7","#b54747","#f5ca66","#2a3d52","#fff0b9"],"paintBackground":"#8fa6c7","rows":["000000000000000000000000","000000000000000000888000","000000000000000008888800","000000000000500008888800","000000000005550008888800","000000000055555000888000","060000000555555550000006","066666005555555555006666","066666666646666466666666","066666666646666466666666","066666666646666466666666","060000000444444400000006","000000000555555500000000","000000000555555540000000","000000004555555540000000","000000005555555550000000","000000005555555550000000","000000004477744440000000","000000004477744444000000","111111114477744444111111","111111125555555555111112","222222225555555555222222","222222145555777555111111","111111145555777555411111","111111144444777444411111","111111144444777444411121","122223333333777333333221","121133333333333333333311","111333333333333333333333","133333333333333333333333","333333333333333333333333","333333333333333333333333"],"binaryNonogram":"unresolved"},{"id":"beehive-portrait-owl-v1","title":"Forest watchkeeper","category":"animals","tags":["forest watchkeeper","portrait","pixel art"],"source":{"collection":"Beehive original artwork","generator":"scripts/build-paint-portraits.py"},"version":1,"width":24,"height":32,"palette":[null,"#45374a","#825c4a","#b9855c","#e9cda0","#f8c95d","#d88335","#628c76"],"paintBackground":"#a7b69d","rows":["000000000000000000000000","000100000000000000001000","007011000000000000011007","077011100000000001111077","077001111000000011111077","777701111111111111111777","777701111133333111111777","777711144443334444111177","077011444444344444411177","077114445544444554441107","070114451154445115441107","000114451154445115441100","000114445544444554441100","000122444446664444421100","000122244446664444221100","000122224444644442221100","000022224444644442221000","000022224444444442221000","000022224333433342221000","000022224434443442221000","000022224444444442221000","000011224443334442211000","000011124444344442111000","000001113444444431111012","000000111344444311112222","000000116663336661122111","000122216661116661211111","222211116661116661111000","211111111111111111100000","111100000000000100000000","100000000000000000000000","000000000000000000000000"],"binaryNonogram":"unresolved"},{"id":"beehive-portrait-iris-v1","title":"Purple iris","category":"nature","tags":["purple iris","portrait","pixel art"],"source":{"collection":"Beehive original artwork","generator":"scripts/build-paint-portraits.py"},"version":1,"width":24,"height":32,"palette":[null,"#2c6356","#58975f","#8fbd76","#513f7f","#8765bb","#a787d2","#c6b3df","#f3ce58"],"paintBackground":"#e3d8e6","rows":["000000000000000000000000","000004000000000004000000","000004440000000444400000","000004454440004446400000","000004455544444666440000","000044455555766666644000","000044555555766666644000","000044555557776666664400","000044455557776666644000","000004455577777666644000","000004445577777666440000","000000445578887666440000","000000444448884444400000","000200044448884444400000","000222000004740000000000","000022200001740000000000","000022222001410000000020","000022222221410000022220","000002222221110000222200","000000232222110000222200","000000223222110002232200","000000023332110022332200","000000002332210223322000","000000000333210223322000","000000000233222233320000","000000000033322332000000","000000000003323220000000","000000000003332000001000","000000000101120001111100","000000111111111111111111","000111111111111111111111","111111111111111111111111"],"binaryNonogram":"unresolved"},{"id":"beehive-portrait-dragon-egg-v1","title":"Kae’s mysterious egg","category":"fantasy","tags":["kae’s mysterious egg","portrait","pixel art"],"source":{"collection":"Beehive original artwork","generator":"scripts/build-paint-portraits.py"},"version":1,"width":24,"height":32,"palette":[null,"#655052","#b89159","#34223e","#62406b","#9962a2","#bd80bd","#4c315d","#ffe2a0"],"paintBackground":"#aebbc7","rows":["000000000000000000000000","000000000000000000000000","000000000003000000000000","000000000033330000000000","000000003335333300000000","000000033355443330000000","000000033555444430000000","000000335555444433000000","000000335555444463000000","000003355588446663300000","000003355588666664300000","000033555566666666330000","000033555566666886430000","000033555666666886430000","000335544666666664533000","000335445666666645533000","000334455555666555543000","000334458855555555553000","000334558855555555553000","000335555555555555553000","000334447555558855533000","000333447755558854333000","000033477777777744330000","000003477777777443300000","000003333477774443300000","000011333333733333110000","000111111333333111111000","011112222222322222211110","001112222222222222211110","001112222222222222211100","000111111111111111111100","000000000000000000000000"],"binaryNonogram":"unresolved"},{"id":"beehive-portrait-bottle-v1","title":"Bottled aurora","category":"fantasy","tags":["bottled aurora","portrait","pixel art"],"source":{"collection":"Beehive original artwork","generator":"scripts/build-paint-portraits.py"},"version":1,"width":24,"height":32,"palette":[null,"#59455d","#b7885f","#263e67","#77b3c6","#4d8c9d","#8ed5b8","#e1f5ea","#f6c65d"],"paintBackground":"#c8b8d5","rows":["000000000000000000000000","000000000000000000000000","000000001111111100000000","000000001222222100000000","000000001222222100000000","008000003333333300000000","008000003774443300008000","088800003774443300008000","008000003774443300088800","008000003344443300008000","000000003333333300008000","000000033333333330000000","000000334444444433000000","000003344444444443300000","000033344444444443330000","000333444444444444333000","000334477444444444433000","000334477444444544433000","000334477444445554433000","000334477554455565533000","000335555555555665533000","000335655555566666533000","000335666888888666533000","000335666888888666533000","000335666666666665533000","000333556666666665333000","000033355555555553330000","000003333333333333308000","000000333333333333008000","000000000000000000088800","000000000000000000008000","000000000000000000008000"],"binaryNonogram":"unresolved"}]$portrait_seed$::jsonb) item;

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
  OR (p_game='pixel-paint' AND EXISTS(SELECT 1 FROM bee.picture_grid_library c WHERE (c.grid->>'width',c.grid->>'height') IN (('16','16'),('32','32'),('24','32'),('12','16')) AND NOT EXISTS(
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
