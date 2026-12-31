import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {initializeFixture} from './database-fixture.mjs';
import {paintPicture,paintFrontier,paintNeedsContrast,nearestPaintTarget} from '../js/pixel-paint.js';

test('paint frontier exposes only bottom two rows and orthogonal neighbors',()=>{
 const f=Array(16).fill(false);
 for(let i=0;i<16;i++)assert.equal(!!paintFrontier(f,4,i),i>=8);
 f[8]=true;assert.equal(!!paintFrontier(f,4,4),true);assert.equal(!!paintFrontier(f,4,5),false);
 assert.equal(!!paintFrontier(f,4,8),false);
 const grid={width:16,height:16,version:1,palette:[null,'#223344'],rows:Array(16).fill('0000000011111111')};
 const p=paintPicture(grid,32);assert.equal(p.colors.length,1024);
 assert.deepEqual(p.colors.slice(0,32),Array(16).fill(0).concat(Array(16).fill(1)));
});
test('dark canvas preserves pigment with contrast only when needed',()=>{
 for(const c of ['#000000','#0d0b0f','#252331','#26354c'])assert.equal(paintNeedsContrast(c),true,c);
 for(const c of ['#c9bda8','#ffe4a0','#ffffff'])assert.equal(paintNeedsContrast(c),false,c);
});
test('paint tap snaps only to nearest accessible matching color',()=>{
 const f=Array(16).fill(false),colors=Array(16).fill(0);
 colors[8]=colors[10]=colors[4]=1;
 assert.equal(nearestPaintTarget(f,4,colors,1,10),10);
 assert.equal(nearestPaintTarget(f,4,colors,1,9),8); // deterministic tie
 assert.equal(nearestPaintTarget(f,4,colors,1,4),8); // locked matching dot
 f[8]=true;
 assert.equal(nearestPaintTarget(f,4,colors,1,8),4); // filled tap; closest exposed
 assert.equal(nearestPaintTarget(f,4,colors,2,8),-1); // no matching frontier
 assert.equal(nearestPaintTarget(f,4,colors,1,-1),-1);
});

test('server paint: deterministic certified witness, exact supply conservation, owner isolation, overflow rescue and replay',async()=>{
 const db=new PGlite(),owner=randomUUID(),other=randomUUID();
 const q=async(sql,params=[])=> (await db.query(sql,params)).rows;
 try{
  let legacy;
  await initializeFixture(db,owner,other,{beforeMigration:async(c,path)=>{
   if(!path.includes('pixel_paint_regions'))return;
   await c.query('insert into public.pet_state(owner_id,care_points,comfort_value,comfort_updated_at) values($1,0,100,now())',[other]);
   await c.query("select set_config('request.jwt.claim.sub',$1,false)",[other]);
   const draw=(await c.query("select public.pixel_paint('new',null,0,16,null,null,'Florence',null,null,null,null) v")).rows[0].v;
   await c.query("select public.pixel_paint('park',$1,$2,16,$3,null,'Florence',null,null,null,null)",[draw.instance_id,draw.version,draw.columns.find(c=>c[0])[0].id]);
   legacy=(await c.query('select to_jsonb(p) v from bee.pixel_paint_progress p where owner_id=$1',[other])).rows[0].v;
  }});
  const unchanged=(await q('select to_jsonb(p) v from bee.pixel_paint_progress p where owner_id=$1',[other]))[0].v;
  assert.deepEqual(unchanged,{...legacy,art_colors:null},'applying the migration preserves active legacy board exactly apart from nullable art metadata');
  const upgraded=(await q("select public.pixel_paint('restart',$1,$2,16,null,null,'Florence',null,null,null,null) v",[legacy.instance_id,legacy.version]))[0].v;
  assert.equal(upgraded.instance_id,legacy.instance_id);assert.equal(upgraded.version,legacy.version+1);
  assert.equal(upgraded.tray.length,0);assert.ok(upgraded.columns.flat().filter(b=>!b.masked).every(b=>b.rules===3));

  const grid=(await q("select grid from bee.picture_grid_library where picture_id='beehive-kae-portrait-v1'"))[0].grid;
  assert.equal(grid.width,32);assert.equal(grid.height,32);assert.equal(grid.rows.length,32);
  const gen=async(seed,size,g=grid)=>(await q('select bee.pixel_paint_generate($1::jsonb,$2,$3) v',[JSON.stringify(g),size,seed]))[0].v;
  // Through an already-painted same-color bridge, but never across a different color.
  const cc=Array(16).fill(2);for(const i of [0,4,8,12])cc[i]=1;
  const ff=Array(16).fill(false);ff[8]=true;ff[4]=true;
  const spread=(await q('select bee.pixel_paint_spread($1,$2,4,13,16) v',[cc,ff]))[0].v;
  assert.ok(spread.includes(1),'paint passes through painted bridge');
  assert.ok(!spread.includes(5)&&!spread.includes(10)&&!spread.includes(14),'paint does not consume filled or differently colored cells');
  assert.equal((await q('select cardinality(bee.pixel_paint_spread($1,$2,4,13,2)) v',[cc,ff]))[0].v,2);
  for(const size of [16,32]){
   const a=await gen('test',size),b=await gen('test',size);
   assert.deepEqual(a,b);
   const counts=Array(10).fill(0),actual=Array(10).fill(0);
   for(const col of a.supply)for(const item of col)counts[item.color]+=item.amount;
   for(const color of a.colors)actual[color]++;
   assert.deepEqual(counts,actual);
   assert.ok(a.witness.length>5);
  }
  assert.equal((await q("select has_table_privilege('authenticated','bee.pixel_paint_progress','SELECT') v"))[0].v,false);
  assert.equal((await q("select has_function_privilege('anon','public.pixel_paint(text,uuid,bigint,integer,integer,integer,text,integer,integer,integer,uuid)','EXECUTE') v"))[0].v,false);
  assert.equal((await q("select has_function_privilege('authenticated','bee.pixel_paint_generate(jsonb,integer,text)','EXECUTE') v"))[0].v,false);
  await q("insert into public.reward_ledger(owner_id,coins_delta,reason) values($1,200,'test')",[owner]);
  await q("select set_config('request.jwt.claim.sub',$1,false)",[owner]);
  const call=async(action,state=null,{size=16,bucket=null,target=null,slot=null,cost=null,menu=null,reroll=null}={})=>(await q('select public.pixel_paint($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) v',
   [action,state?.instance_id??null,state?.version??0,size,bucket,target,'Florence',slot,cost,menu,reroll]))[0].v;
  let state=await call('new');
  assert.equal(state.picture_id,'beehive-kae-portrait-v1');assert.equal(state.catalog_count,82);assert.equal(state.seen_count,1);
  assert.equal(state.height,16);assert.equal(state.balance,200);assert.equal(state.columns.length,4);
  assert.ok(state.columns.every(c=>!c[0]?.masked));
  const witness=(await gen(state.instance_id,16)).witness;
  // Locked, mismatched and hidden supply cannot be submitted as moves.
  const head=state.columns[witness[0].column][0];
  await assert.rejects(call('pour',state,{bucket:head.id,target:1}),/exposed matching/);
  await assert.rejects(call('park',state,{bucket:999999}),/not available/);
  for(let x=0;x<6;x++){
   const top=x===5?state.columns[witness[0].column][0]:state.columns.find((c,j)=>j!==witness[0].column&&c[0])?.[0];assert.ok(top);
   state=await call('park',state,{bucket:top.id});
  }
  assert.equal(state.tray.length,5);assert.ok(state.stuck);assert.equal(state.overflow.length,0);
  await assert.rejects(call('buy',state,{cost:50}),/No overflow rescue/);
  state=await call('prepare',state);assert.ok(state.pending_id);
  const pre=state;
  await assert.rejects(call('buy',state,{cost:49}),/price|quote|changed/i);
  state=await call('buy',state,{cost:50});
  assert.equal(state.balance,150);assert.equal(state.overflow.length,1);assert.equal(state.stuck,null);
  assert.equal(state.tray.length,5);
  const retry=await call('buy',pre,{cost:50});assert.equal(retry.balance,150);assert.equal(retry.overflow.length,1);
  assert.equal(state.overflow[0].id,witness[0].id);
  state=await call('pour',state,{bucket:witness[0].id,target:witness[0].target});
  const rem=state.overflow.find(b=>b.id===witness[0].id);
  assert.equal(state.overflow.length,rem?1:0,'overflow survives only while the pooled paint remains');
  assert.ok(!rem||rem.amount<head.amount);
  state=await call('restart',state);
  assert.equal(state.instance_id,pre.instance_id);assert.equal(state.tray.length,0);assert.equal(state.overflow.length,0);assert.equal(state.balance,150);
  assert.ok(!state.filled.some(Boolean));
  const p=paintPicture(grid,state.width,state.colors,state.art_colors);
  let peak=0;
  for(const move of witness){
   const top=move.source==='tray'?state.tray.find(b=>b.id===move.id):state.columns[move.column][0];
   assert.equal(top?.id,move.id);
   assert.ok(paintFrontier(state.filled,state.width,move.target-1));
   assert.equal(top.color,p.colors[move.target-1]);
   state=await call('pour',state,{bucket:move.id,target:move.target});
   peak=Math.max(peak,state.tray.length);
   assert.ok(state.tray.length<=4,'verified witness always leaves spare tray capacity');
   assert.equal(state.stuck,null);
  }
  assert.ok(peak>=1,'Kae witness actually uses the tray, not just zero-pressure pours');
  assert.equal(state.solved,true);assert.equal(state.balance,151);assert.equal(state.filled.filter(Boolean).length,state.width*state.height);
  assert.equal((await call('status')).balance,151);
  const next=await call('new',state,{size:32});assert.equal(next.height,32);assert.equal(next.width,24);assert.match(next.picture_id,/^beehive-portrait-/);assert.notEqual(next.picture_id,state.picture_id);assert.equal(next.seen_count,2);
  assert.equal((await call('new',state)).instance_id,next.instance_id,'stale next request does not deal another board');
  await q("select set_config('request.jwt.claim.sub',$1,false)",[other]);
  assert.equal((await call('status')).instance_id,legacy.instance_id,'another owner retains their own board only');

  // Synthetic portrait with three almost-black shades and two reds.
  const portrait={id:'test',title:'portrait',width:16,height:16,version:1,palette:[null,'#000000','#0d0b0f','#211f23','#ba2123','#c92926','#5c6386'],rows:Array.from({length:16},(_,y)=>'00000'+(['123456','456123','111666','654321'][y%4])+'00000')};
  const pic=(await q('select bee.pixel_paint_image($1,32) v',[JSON.stringify(portrait)]))[0].v;
  assert.equal(pic.width,24);assert.equal(pic.height,32);
  assert.ok(pic.art_colors.includes(2)&&pic.art_colors.includes(3)&&pic.art_colors.includes(5));
  assert.ok(!pic.colors.includes(2)&&!pic.colors.includes(3)&&!pic.colors.includes(5),'near shades grouped; originals retained');
  const preview=paintPicture(portrait,pic.width,pic.colors,pic.art_colors);
  assert.equal(preview.height,32);assert.equal(preview.artColors.length,768);
  assert.ok(paintFrontier(Array(768).fill(false),24,744));assert.ok(!paintFrontier(Array(768).fill(false),24,650));
  assert.equal((await q("select has_function_privilege('authenticated','bee.pixel_paint_generate_v3(jsonb,integer,text,boolean)','EXECUTE') v"))[0].v,false);
  const linkOwner=randomUUID(),seed=randomUUID();
  await q('insert into auth.users values ($1)',[linkOwner]);
  await q('insert into public.pet_state(owner_id,care_points,comfort_value,comfort_updated_at) values($1,0,100,now())',[linkOwner]);
  await q("insert into public.reward_ledger(owner_id,coins_delta,reason) values($1,200,'link test')",[linkOwner]);
  await q("select set_config('request.jwt.claim.sub',$1,false)",[linkOwner]);
  const generated=(await q('select bee.pixel_paint_generate_v3($1,32,$2,true) v',[JSON.stringify(grid),'certified-links']))[0].v;
  const linked=generated.supply.flat().filter(b=>b.partner);assert.ok(linked.length>=4);
  const positions=generated.supply.flatMap((c,col)=>c.map((b,row)=>({...b,col,row})));
  assert.ok(positions.filter(b=>b.partner).every(b=>Math.abs(positions.find(x=>x.id===b.partner).col-b.col)===1),'linked partners are always in adjacent columns');
  assert.ok(positions.some(b=>b.partner&&positions.find(x=>x.id===b.partner).row!==b.row),'some pairs are unequally buried');
  const total=generated.supply.flat().reduce((a,b)=>a+b.amount,0);assert.equal(total,generated.colors.length);
  await q("insert into bee.pixel_paint_seen(owner_id,picture_id) values($1,'beehive-kae-portrait-v1')",[linkOwner]);
  await q("insert into bee.pixel_paint_progress(owner_id,instance_id,picture_id,width,colors,art_colors,filled,initial_supply,supply) values($1,$2,'beehive-kae-portrait-v1',$3,$4,$5,$6,$7,$7)",[linkOwner,seed,generated.width,generated.colors,generated.art_colors,Array(generated.colors.length).fill(false),JSON.stringify(generated.supply)]);
  let l=await call('status'),buriedChecked=false,linkCount=0;
  for(const move of generated.witness){
   const heads=l.columns.map(c=>c[0]).filter(Boolean);
   const buried=heads.find(b=>b.partner&&!heads.some(p=>p.id===b.partner));
   if(buried&&!buriedChecked){
    await assert.rejects(call('park',l,{bucket:buried.id}),/Unbury the linked partner/);buriedChecked=true;
    assert.equal((await call('status')).version,l.version);
   }
   const before=l;
   if(move.partner){linkCount++;assert.ok(heads.some(b=>b.id===move.id)&&heads.some(b=>b.id===move.partner));}
   // Either member may be tapped; the server deterministically pours in ID order.
   l=await call(move.action==='park'?'park':'pour',l,{bucket:move.partner??move.id,target:move.target});
   assert.equal(l.version,before.version+1);
   assert.equal(l.stuck,null,'linked witness needs no rescue');assert.ok(l.tray.length<=5);
   assert.ok(l.tray.every(b=>!b.link&&!b.partner),'leftovers independent immediately');
   if(move.partner)assert.equal((await call('pour',before,{bucket:move.id,target:move.target})).version,l.version);
  }
  assert.ok(buriedChecked&&linkCount>=2);assert.equal(l.solved,true);assert.equal(l.balance,201);

  // Controlled pair that has no room whatsoever, with a full regular tray.
  const pair=[{id:900,color:1,amount:4,link:900,partner:901,rules:3},{id:901,color:2,amount:6,link:900,partner:900,rules:3}];
  const trays=Array.from({length:5},(_,i)=>({id:1000+i,color:0,amount:1}));
  await q("update bee.pixel_paint_progress set solved=false,filled=array_fill(false,array[cardinality(colors)]),supply=$2,tray=$3,overflow='[]',stuck=null,pending_id=null where owner_id=$1",[linkOwner,JSON.stringify([[pair[0]],[pair[1]],[],[]]),JSON.stringify(trays)]);
  l=await call('status');l=await call('park',l,{bucket:900});assert.equal(l.tray.length,5);assert.equal(l.stuck.id,900);assert.equal(l.stuck.additional[0].id,901);
  assert.ok(!l.stuck.partner&&!l.stuck.additional[0].partner);
  l=await call('prepare',l);const beforeBuy=l;
  l=await call('buy',l,{cost:50});assert.equal(l.balance,151);assert.equal(l.overflow.length,2);assert.ok(l.overflow.every(b=>!b.partner&&!b.additional));
  assert.equal((await call('buy',beforeBuy,{cost:50})).balance,151);

 }finally{await db.close();}
});
