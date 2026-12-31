-- Start on an exposed unpainted pixel; traverse through previously painted
-- same-color pixels without consuming paint. Never cross another color.
CREATE OR REPLACE FUNCTION bee.pixel_paint_spread(c integer[],f boolean[],w integer,i integer,amount integer) RETURNS integer[]
LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE queue integer[]:=ARRAY[i]; visited boolean[]:=array_fill(false,ARRAY[w*w]);
 result integer[]:='{}'; head integer:=1; k integer; dest integer; col integer:=c[i];
BEGIN
 IF amount<1 OR NOT coalesce(bee.pixel_paint_frontier(f,w,i),false) THEN RETURN '{}'::integer[]; END IF;
 visited[i]:=true;
 WHILE head<=cardinality(queue) AND cardinality(result)<amount LOOP
  k:=queue[head]; head:=head+1;
  IF NOT f[k] THEN result:=array_append(result,k); EXIT WHEN cardinality(result)>=amount; END IF;
  FOREACH dest IN ARRAY bee.pixel_paint_neighbors(k,w) LOOP
   IF NOT visited[dest] AND c[dest]=col THEN queue:=array_append(queue,dest); visited[dest]:=true; END IF;
  END LOOP;
 END LOOP;
 RETURN result;
END
$$;

-- Generate a full-component witness, then pool paint for separated same-color
-- regions. At most four pooled groups may be partially spent on the witness,
-- leaving one regular tray space spare. Supply heads preserve first-use order.
-- Choosing a different region may strand remnants, making the tray strategic.
CREATE OR REPLACE FUNCTION bee.pixel_paint_generate(grid jsonb,w integer,seed text) RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE c integer[]:='{}'; f boolean[]:=array_fill(false,ARRAY[w*w]); columns jsonb:='[[],[],[],[]]';
 sourcew integer:=(grid->>'width')::integer; x integer; y integer; i integer; j integer; k integer; steps integer:=0; remaining integer:=w*w;
 choices integer[]; target integer; pixels integer[]; col integer; item jsonb;
 targets integer[]:='{}'; colors integer[]:='{}'; amounts integer[]:='{}';
 group_ids integer[]; loads integer[]; group_amounts integer[]; group_columns integer[];
 members integer[]; candidates integer[]; last_step integer; cap integer; witness jsonb:='[]';
BEGIN
 IF w NOT IN (16,32) OR sourcew NOT IN (16,32) OR (grid->>'height')::integer<>sourcew THEN RAISE EXCEPTION 'Unsupported paint grid'; END IF;
 FOR y IN 0..w-1 LOOP FOR x IN 0..w-1 LOOP
  c:=array_append(c,strpos('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_',substr(grid->'rows'->>(y*sourcew/w),x*sourcew/w+1,1))-1);
 END LOOP; END LOOP;
 WHILE remaining>0 LOOP
  SELECT array_agg(n ORDER BY n) INTO choices FROM generate_series(1,w*w) n WHERE bee.pixel_paint_frontier(f,w,n);
  target:=choices[1+bee.pixel_paint_number(seed||':target:'||steps,cardinality(choices))];
  pixels:=bee.pixel_paint_spread(c,f,w,target,w*w);
  steps:=steps+1;
  targets:=array_append(targets,target); colors:=array_append(colors,c[target]); amounts:=array_append(amounts,cardinality(pixels));
  FOREACH k IN ARRAY pixels LOOP f[k]:=true; END LOOP;
  remaining:=remaining-cardinality(pixels);
 END LOOP;
 group_ids:=array_fill(0,ARRAY[steps]); loads:=array_fill(0,ARRAY[steps]);
 group_amounts:=array_fill(0,ARRAY[steps]); group_columns:=array_fill(0,ARRAY[steps]);
 FOR i IN 1..steps LOOP
  IF group_ids[i]<>0 THEN CONTINUE; END IF;
  group_ids[i]:=i; members:=ARRAY[i]; last_step:=i;
  cap:=2+bee.pixel_paint_number(seed||':pool:'||i,3);
  WHILE cardinality(members)<cap AND last_step<steps LOOP
   candidates:='{}';
   FOR j IN last_step+1..steps LOOP
    -- A longer-lived pool is only allowed while the witnessed tray fits.
    EXIT WHEN loads[j-1]>=4;
    IF group_ids[j]=0 AND colors[j]=colors[i] THEN candidates:=array_append(candidates,j); END IF;
   END LOOP;
   EXIT WHEN cardinality(candidates)=0;
   -- Prefer a spread-out future region rather than consecutive trivial fills.
   j:=candidates[1+bee.pixel_paint_number(seed||':member:'||i||':'||last_step,cardinality(candidates))];
   FOR k IN last_step..j-1 LOOP loads[k]:=loads[k]+1; END LOOP;
   members:=array_append(members,j); group_ids[j]:=i; last_step:=j;
  END LOOP;
  FOREACH k IN ARRAY members LOOP group_amounts[i]:=group_amounts[i]+amounts[k]; END LOOP;
  col:=bee.pixel_paint_number(seed||':column:'||i,4); group_columns[i]:=col;
  item:=jsonb_build_object('id',i,'color',colors[i],'amount',group_amounts[i],'hidden',bee.pixel_paint_number(seed||':hidden:'||i,5)<2,'rules',2);
  columns:=jsonb_set(columns,ARRAY[col::text],columns->col||jsonb_build_array(item));
 END LOOP;
 FOR i IN 1..steps LOOP
  witness:=witness||jsonb_build_array(jsonb_build_object('id',group_ids[i],'target',targets[i],'column',group_columns[group_ids[i]],'source',CASE WHEN group_ids[i]=i THEN 'supply' ELSE 'tray' END));
 END LOOP;
 RETURN jsonb_build_object('colors',to_jsonb(c),'supply',columns,'witness',witness);
END
$$;

-- Explicitly restarting a legacy board upgrades its deterministic supply.
-- Merely refreshing or applying this migration never changes saved progress.
DO $$
DECLARE sig regprocedure:='bee.pixel_paint(text,uuid,bigint,integer,integer,integer,text,integer,integer,integer,uuid)'::regprocedure;
 definition text; old text:='   pending:=s.pending_id;
   UPDATE bee.pixel_paint_progress SET filled=array_fill(false,ARRAY[width*width]),supply=initial_supply,tray=''[]'',overflow=''[]'','; new text:='   pending:=s.pending_id;
   IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(s.initial_supply) a(v) CROSS JOIN LATERAL jsonb_array_elements(a.v) b(v) WHERE b.v->>''rules''=''2'') THEN
    SELECT grid INTO g FROM bee.picture_grid_library WHERE picture_id=s.picture_id;
    init:=bee.pixel_paint_generate(g,s.width,s.instance_id::text);
    s.initial_supply:=init->''supply'';
   END IF;
   UPDATE bee.pixel_paint_progress SET filled=array_fill(false,ARRAY[width*width]),initial_supply=s.initial_supply,supply=s.initial_supply,tray=''[]'',overflow=''[]'',';
BEGIN
 definition:=pg_get_functiondef(sig);
 IF length(definition)-length(replace(definition,old,''))<>length(old) THEN RAISE EXCEPTION 'Unexpected paint restart definition'; END IF;
 EXECUTE replace(definition,old,new);
END
$$;
