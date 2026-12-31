import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
export async function testPixelPaintNative(a,b,observer,blocked){
 const owner=randomUUID();
 await a.query('insert into auth.users values ($1)',[owner]);
 await a.query('insert into public.pet_state(owner_id,care_points,comfort_value,comfort_updated_at) values($1,0,100,now())',[owner]);
 await a.query("insert into public.reward_ledger(owner_id,coins_delta,reason) values($1,200,'paint fixture')",[owner]);
 await a.query("insert into public.tasks(owner_id,title,difficulty,reward_coins,task_location) select $1,'Paint task '||i,'tiny',2,'Florence' from generate_series(1,8) i",[owner]);
 const call=(c,action,s=null,{bucket=null,target=null,cost=null,slot=null,menu=null,reroll=null}={})=>c.query('select public.pixel_paint($1,$2,$3,16,$4,$5,\'Florence\',$6,$7,$8,$9) v',[action,s?.instance_id??null,s?.version??0,bucket,target,slot,cost,menu,reroll]).then(r=>r.rows[0].v);
 const start=async c=>{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[owner]);await c.query('set local role authenticated');};
 const once=async(action,s,args)=>{await start(a);const result=await call(a,action,s,args);await a.query('commit');return result;};
 const race=async(action,s,args)=>{
  await start(a);await start(b);const first=await call(a,action,s,args);
  const next=call(b,action,s,args);next.catch(()=>{});await blocked(observer,b,a);await a.query('commit');
  const second=await next;await b.query('commit');return [first,second];
 };
 let [state,duplicate]=await race('new',null);
 assert.equal(state.instance_id,duplicate.instance_id);
 const firstBucket=state.columns.find(c=>c[0])?.[0];
 [state,duplicate]=await race('park',state,{bucket:firstBucket.id});
 assert.equal(state.tray.length,1);assert.equal(duplicate.tray.length,1);
 for(let i=1;i<6;i++)state=await once('park',state,{bucket:state.columns.find(c=>c[0])[0].id});
 assert.equal(state.tray.length,5);assert.ok(state.stuck);
 state=await once('prepare',state);assert.equal(state.task_offers.length,3);
 const menu=state;
 const [task,retry]=await race('task',menu,{slot:menu.task_offers[1].slot,menu:menu.menu_version});
 assert.equal(task.task_redeemed,true);assert.equal(retry.task_redeemed,false);
 assert.equal(task.balance,202);assert.equal(retry.balance,202);assert.equal(retry.overflow.length,1);
 assert.equal((await observer.query("select count(*)::int n from bee.play_task_offers where owner_id=$1 and game_key='pixel-paint' and completed_task_id is not null",[owner])).rows[0].n,1);
 state=await once('restart',task);
 for(let i=0;i<6;i++)state=await once('park',state,{bucket:state.columns.find(c=>c[0])[0].id});
 state=await once('prepare',state);
 const [buy,retryBuy]=await race('buy',state,{cost:50});
 assert.equal(buy.charged,true);assert.equal(retryBuy.charged,false);assert.equal(retryBuy.balance,152);assert.equal(retryBuy.overflow.length,1);
 // Atomic linked pair with two overflow remnants, even when both clients
 // retry simultaneously. One rescue debit; each slot is independent.
 const pair=[{id:701,color:1,amount:4,partner:702,link:701},{id:702,color:2,amount:3,partner:701,link:701}];
 const tray=Array.from({length:5},(_,i)=>({id:800+i,color:0,amount:1}));
 await a.query("update bee.pixel_paint_progress set supply=$2,tray=$3,stuck=null,pending_id=null,overflow='[]',version=version+1 where owner_id=$1",[owner,JSON.stringify([[pair[0]],[pair[1]],[],[]]),JSON.stringify(tray)]);
 state=await once('status',null);
 const [parkPair,retryPair]=await race('park',state,{bucket:701});
 assert.equal(parkPair.stuck.id,701);assert.equal(parkPair.stuck.additional[0].id,702);assert.deepEqual(parkPair.stuck,retryPair.stuck);
 state=await once('prepare',parkPair);
 const [rescuePair,retryRescue]=await race('buy',state,{cost:50});
 assert.equal(rescuePair.charged,true);assert.equal(retryRescue.charged,false);assert.equal(retryRescue.balance,102);
 assert.deepEqual(retryRescue.overflow.map(b=>b.id),[701,702]);assert.ok(retryRescue.overflow.every(b=>!b.partner&&!b.link));

 // The game-specific unseen adapter shares the same import lease.
 const before=(await a.query('select count(*)::int n from bee.picture_grid_library')).rows[0].n;
 assert.equal(before>=74,true);
 await a.query("insert into bee.pixel_paint_seen(owner_id,picture_id) select $1,picture_id from bee.picture_grid_library on conflict do nothing",[owner]);
 // Previous nonogram native suite intentionally acquired this lease; clear
 // the disposable fixture's cooldown, not production state.
 await a.query("update bee.picture_grid_refill_state set last_attempt=null,lease_token=null,lease_until=null");
 await a.query('begin');await a.query('set local role service_role');
 const reserve=(await a.query('select public.picture_grid_reserve_refill($1,$2) v',[owner,'pixel-paint'])).rows[0].v;
 assert.equal(reserve.reserved,true);
 await a.query('rollback');
 console.log('PASS native paint draw, park, task and coin rescue concurrency and refill adapter');
}
