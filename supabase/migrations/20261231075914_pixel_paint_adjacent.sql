-- Restrict future linked pairs to neighboring columns.
-- Existing progress and supplies are not changed. Function privileges are preserved.
CREATE OR REPLACE FUNCTION bee.pixel_paint_generate_v3(grid jsonb,h integer,seed text,p_links boolean) RETURNS jsonb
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
   -- Place the second member in an adjacent column, preferring unequal
   -- depths. Order within each lane still respects the solution witness.
   partner_col:=group_columns[partners[i]];best_delta:=-1;
   FOR j IN 0..3 LOOP
    IF abs(j-partner_col)<>1 THEN CONTINUE; END IF;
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
    IF abs(k-partner_col)<>1 THEN CONTINUE;END IF;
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
