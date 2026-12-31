// Called only by the disposable PostgreSQL/PostgREST integration suite.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';

export async function testNonogramNative(a,b,observer,blocked){
 const owner=randomUUID();
 await a.query('insert into auth.users values ($1)',[owner]);
 await a.query('insert into public.pet_state(owner_id,care_points,comfort_value,comfort_updated_at) values($1,0,100,now())',[owner]);
 await a.query("insert into public.reward_ledger(owner_id,coins_delta,reason) values($1,200,'nonogram concurrency fixture')",[owner]);
 await a.query("insert into public.tasks(owner_id,title,difficulty,reward_coins,task_location) select $1,'Nonogram task '||i,'tiny',2,'Florence' from generate_series(1,8) i",[owner]);
 const call=(c,action,instance=null,{location='Florence',slot=null,cost=null,marks=null,version=null,reroll=null}={})=>c.query('select public.nonogram($1,$2,$3,$4,$5,$6,$7,$8) v',[action,instance,location,slot,cost,marks,version,reroll]).then(r=>r.rows[0].v);
 const begin=async c=>{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[owner]);await c.query('set local role authenticated');};
 const race=async(action,instance,args={})=>{
  await begin(a);await begin(b);
  const first=await call(a,action,instance,args);
  const pending=call(b,action,instance,args);pending.catch(()=>{});
  await blocked(observer,b,a);await a.query('commit');
  const retry=await pending;await b.query('commit');return [first,retry];
 };
 const [first,same]=await race('prepare');assert.equal(first.instance_id,same.instance_id);assert.equal(first.balance,200);assert.equal(same.balance,200);
 const mask=(await a.query('select mask from bee.nonogram_catalog where picture_id=$1',[first.picture_id])).rows[0].mask;
 const [win,replayWin]=await race('claim',first.instance_id,{marks:mask});assert.equal(win.awarded,true);assert.equal(replayWin.awarded,false);assert.equal(replayWin.balance,201);
 const [menu,menuRetry]=await race('prepare',first.instance_id);assert.equal(menu.pending_id,menuRetry.pending_id);assert.equal(menu.task_offers.length,3);
 const token=randomUUID();const [reroll,replayReroll]=await race('reroll',menu.pending_id,{cost:10,version:menu.menu_version,reroll:token});
 assert.equal(reroll.reroll_charged,true);assert.equal(replayReroll.reroll_charged,false);assert.equal(replayReroll.balance,191);assert.deepEqual(reroll.task_offers,replayReroll.task_offers);
 const [task,replayTask]=await race('task',menu.pending_id,{slot:reroll.task_offers[2].slot,version:reroll.menu_version});
 assert.equal(task.task_redeemed,true);assert.equal(replayTask.task_redeemed,false);assert.equal(replayTask.balance,193);assert.equal(task.instance_id,replayTask.instance_id);
 const [next]=await race('prepare',task.instance_id);const [buy,replayBuy]=await race('buy',next.pending_id,{cost:50});assert.equal(buy.charged,true);assert.equal(replayBuy.charged,false);assert.equal(replayBuy.balance,143);assert.equal(buy.instance_id,replayBuy.instance_id);
 const ledger=(await observer.query('select coins_delta from public.reward_ledger where owner_id=$1 order by coins_delta',[owner])).rows.map(r=>r.coins_delta);
 assert.deepEqual(ledger,[-50,-10,1,2,200]);
 assert.equal((await observer.query("select count(*)::int n from bee.play_task_offers where owner_id=$1 and completed_task_id is not null",[owner])).rows[0].n,1);
 // Disposable fixture only: pretend the owner dealt every starter image.
 await a.query("insert into bee.nonogram_seen(owner_id,picture_id,last_seen) select $1,picture_id,1000 from bee.nonogram_catalog on conflict do nothing",[owner]);
 await a.query('begin');await a.query('set local role service_role');
 await b.query('begin');await b.query('set local role service_role');
 const reserved=(await a.query('select public.picture_grid_reserve_refill($1,$2) v',[owner,'nonogram'])).rows[0].v;
 assert.equal(reserved.reserved,true);
 const pending=b.query('select public.picture_grid_reserve_refill($1,$2) v',[owner,'nonogram']);pending.catch(()=>{});
 await blocked(observer,b,a);await a.query('commit');
 assert.equal((await pending).rows[0].v.reserved,false,'Concurrent refill attempts share one lease');await b.query('commit');
 await a.query('begin');await a.query('set local role service_role');
 assert.equal((await a.query('select public.picture_grid_finish_refill($1,$2::jsonb,false) v',[reserved.token,'[]'])).rows[0].v.accepted,true);
 await a.query('commit');
 console.log('PASS native Nonogram draw, claim, reroll, selected task and coin unlock concurrency');
}

export async function testNonogramRest(db,request){
 const owner=randomUUID(),other=randomUUID();
 await db.query('insert into auth.users values ($1),($2)',[owner,other]);
 await db.query('insert into public.pet_state(owner_id,care_points,comfort_value,comfort_updated_at) values($1,0,100,now())',[owner]);
 await db.query("insert into public.reward_ledger(owner_id,coins_delta,reason) values($1,50,'nonogram HTTP fixture')",[owner]);
 const body=(action,instance=null,extras={})=>({p_action:action,p_instance:instance,p_location:'Florence',p_offer_slot:null,p_expected_cost:null,p_marks:null,p_menu_version:null,p_reroll_id:null,...extras});
 const call=async(action,instance=null,extras={})=>{const r=await request('rpc/nonogram',owner,body(action,instance,extras));assert.equal(r.status,200,JSON.stringify(r.data));return r.data;};
 assert.ok((await request('rpc/nonogram',null,body('status'))).status>=400);
 assert.equal((await call('status')).instance_id,null);
 const first=await call('prepare');assert.equal(first.balance,50);assert.equal(first.coin_cost,50);
 assert.equal(first.picture_grid.id,first.picture_id);
 assert.deepEqual((await request('rpc/picture_grid_read',owner,{p_id:first.picture_id})).data,first.picture_grid);
 assert.ok((await request('rpc/picture_grid_read',null,{p_id:first.picture_id})).status>=400);
 assert.ok((await request('rpc/picture_grid_reserve_refill',owner,{p_owner:owner,p_game:'nonogram'})).status>=400);
 assert.ok((await request('picture_grid_library',owner,undefined,{'Accept-Profile':'bee'})).status>=400);

 assert.equal((await request('rpc/nonogram',other,body('status'))).data.instance_id,null);
 const menu=await call('prepare',first.instance_id);
 const stale=await request('rpc/nonogram',owner,body('buy',menu.pending_id,{p_expected_cost:5}));assert.ok(stale.status>=400);
 const out=await call('buy',menu.pending_id,{p_expected_cost:50});assert.equal(out.charged,true);assert.equal(out.balance,0);
 const retry=await call('buy',menu.pending_id,{p_expected_cost:50});assert.equal(retry.charged,false);assert.equal(retry.balance,0);
 const mask=(await db.query('select mask from bee.nonogram_catalog where picture_id=$1',[out.picture_id])).rows[0].mask;
 const won=await call('claim',out.instance_id,{p_marks:mask});assert.equal(won.awarded,true);assert.equal(won.balance,1);
 assert.equal((await call('claim',out.instance_id,{p_marks:mask})).awarded,false);
 assert.ok((await request('nonogram_catalog',owner,undefined,{'Accept-Profile':'bee'})).status>=400);
 console.log('PASS authenticated HTTP Nonogram issuance, stale quote, unlock retry, claim and privacy');
 const paintBody=(action,s=null,extra={})=>({p_action:action,p_instance:s?.instance_id??null,p_version:s?.version??0,p_size:16,p_bucket:null,p_target:null,p_location:'Florence',p_offer_slot:null,p_expected_cost:null,p_menu_version:null,p_reroll_id:null,...extra});
 assert.ok((await request('rpc/pixel_paint',null,paintBody('status'))).status>=400);
 const paint=(await request('rpc/pixel_paint',owner,paintBody('new'))).data;
 assert.equal(paint.picture_id,'beehive-kae-portrait-v1');assert.equal(paint.width,16);
 assert.equal((await request('rpc/pixel_paint',other,paintBody('status'))).data.instance_id,null);
 const parked=await request('rpc/pixel_paint',owner,paintBody('park',paint,{p_bucket:paint.columns.find(c=>c[0])[0].id}));
 assert.equal(parked.status,200);assert.equal(parked.data.tray.length,1);
 assert.ok((await request('pixel_paint_progress',owner,undefined,{'Accept-Profile':'bee'})).status>=400);
 console.log('PASS authenticated HTTP Paintworks, owner isolation and hidden supply privacy');

}
