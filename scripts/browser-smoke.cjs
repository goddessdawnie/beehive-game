const {chromium}=require('playwright');
const http=require('http'),fs=require('fs'),path=require('path'),assert=require('assert/strict');
(async()=>{
const root=process.cwd();const server=http.createServer((req,res)=>{const p=path.join(root,req.url==='/'?'index.html':req.url.split('?')[0]);try{res.setHeader('Content-Type',p.endsWith('.css')?'text/css':p.endsWith('.js')?'application/javascript':p.endsWith('.html')?'text/html':p.endsWith('.svg')?'image/svg+xml':p.endsWith('.png')?'image/png':p.endsWith('.webp')?'image/webp':p.endsWith('.jpg')?'image/jpeg':'application/octet-stream');res.end(fs.readFileSync(p));}catch{res.statusCode=404;res.end();}}).listen(0,'127.0.0.1');
await new Promise(r=>server.once('listening',r));const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true,args:['--no-sandbox'],...(process.env.BEE_BROWSER_EXECUTABLE?{executablePath:process.env.BEE_BROWSER_EXECUTABLE}:{})});
const mock=`window.registryRows=[{game_key:'sudoku',enabled:false}];window.inventoryRows=[];window.registryError=false;window.timerRows=[];window.cancelDuringSend=false;window.rewardPurchaseCalls=0;window.rpcCalls=[];window.exchangeMutations=[];window.pictureRefillCalls=[];window.ledgerRows=[{coins_delta:20},{coins_delta:5},{coins_delta:-4}];window.mockCarePoints=2;window.rewardTotalsError=false;window.taskSelectCalls=0;window.tableReads={};window.sleepRequests=[];window.sleepScenario='data';window.sleepRows=[{start_time:'2026-11-20T04:30:00Z',end_time:'2026-11-20T09:30:00Z',minutes_asleep:280,minutes_deep:70},{start_time:'2026-11-19T14:00:00Z',end_time:'2026-11-19T16:00:00Z',minutes_asleep:110,minutes_deep:30},{start_time:'2026-11-20T17:00:00Z',end_time:'2026-11-20T18:00:00Z',minutes_asleep:50,minutes_deep:10}];
const initialVault=JSON.parse(localStorage.getItem('mock-gem-vault')||'{"won":[],"boosted":[]}');
window.ledgerRows.push(...initialVault.won.map(id=>({coins_delta:initialVault.rewards?.[id]??1})),...initialVault.boosted.map(()=>({coins_delta:-5})),...(initialVault.secondBoosted??[]).map(()=>({coins_delta:-5})));
const testEarned=Number(localStorage.getItem('mock-vault-test-earned')||0);if(testEarned)window.ledgerRows.push({coins_delta:testEarned});
window.chatRows=[{role:'user',content:'Can you read this?',created_at:'2026-11-07T08:00:00Z'},{role:'mochi',content:'Dragon decree:\\nNo more paperwork. 🐉 *I insist.*',created_at:'2026-11-07T08:01:00Z'},{role:'mochi',content:'*italic* **bold** ***both*** ~~strike~~ \\\\*literal\\\\* <script>bad()</script> \`code\`',created_at:'2026-11-07T08:02:00Z'}];
window.taskRows=[
{id:'earlier',title:'Earlier finished, edited later',status:'completed',created_at:'2026-10-01T10:00:00Z',completed_at:'2026-11-05T09:00:00Z',updated_at:'2026-11-07T20:00:00Z',reward_coins:5,completion_notes:'Edited after completion'},
{id:'recent',title:'Recently finished',status:'completed',created_at:'2026-09-01T10:00:00Z',completed_at:'2026-11-06T18:00:00Z',updated_at:'2026-11-06T18:00:00Z',due_at:'2026-12-25T12:00:00Z',reward_coins:5},
{id:'legacy',title:'Legacy completion',status:'completed',created_at:'2026-10-30T10:00:00Z',completed_at:null,updated_at:'2026-11-07T21:00:00Z',reward_coins:5},
{id:'cancelled',title:'Cancelled item',status:'cancelled',created_at:'2026-11-04T10:00:00Z',updated_at:'2026-11-07T22:00:00Z',reward_coins:5},
{id:'deferred',title:'Deferred item',status:'deferred',created_at:'2026-11-03T10:00:00Z',updated_at:'2026-11-07T23:00:00Z',reward_coins:5},
{id:'open',title:'Open task',status:'open',created_at:'2026-11-07T10:00:00Z',updated_at:'2026-11-07T10:00:00Z',reward_coins:5,task_location:'Florence',task_category:'House',task_origin:'bee'}
];
window.threeRows=[{id:'three-test-1',title:'Inspect an interesting fossil',detail:'A tiny optional exploration',category:'curiosity',difficulty:'tiny',status:'suggested',feedback:null,created_at:'2026-11-09T12:00:00Z'}];
window.catalogRows=[
{id:'both',title:'Shared dishes',property:'Both',category:'cleaning',active:true,locations:[]},
{id:'florence',title:'Florence stairs',property:'Florence',category:'cleaning',active:true,locations:[]},
{id:'williamsburg',title:'Williamsburg porch',property:'Williamsburg',category:'cleaning',active:true,locations:[]},
{id:'unassigned',title:'Undecided chore',property:null,category:'cleaning',active:true,locations:[]}
];
const user={id:'2ba0f2a9-8af0-41a1-9bc6-b7448bd0bc9b'};window.authUser=user;
window.catalogRows=JSON.parse(localStorage.getItem('mock-catalog')||'null')||window.catalogRows.map(a=>({...a,owner_id:user.id,suggested_difficulty:null,rating_tiny:a.id==='both'?3:0,rating_medium:a.id==='both'?1:0,times_done:a.id==='both'?4:0}));
window.catalogWrites=[];window.taskInserts=[];
window.wordleSaved=[];window.kaedokuClaims=[];
window.supabase={createClient:()=>({functions:{invoke:async(name,{body,headers})=>{
  if(name==='cryptogram'){
   const {localMessage,drawKindFor,taskMessage,proof,normalized}=await import(location.origin+'/js/cryptogram.js');
   const cache=JSON.parse(localStorage.getItem('mock-cryptogram')||'{"claims":{},"issues":{},"actions":{}}');
   const save=()=>localStorage.setItem('mock-cryptogram',JSON.stringify(cache));
   window.cryptoCalls??=[];window.cryptoCalls.push(body.action);
   if(body.action==='draw'){
    if(window.cryptoDrawFail)return {data:null,error:{message:'offline'}};
    window.cryptoLastAvoid=body.avoid;
    const category=drawKindFor(body.seed),line=category==='task'?taskMessage('Clear the kitchen counter',body.seed):(window.cryptoCustomLine||window.cryptoLayoutLine||'A royal observation: your dragon has an exceptionally distinguished nose.');
    cache.issues[body.id]={category,line};save();return {data:{category,line},error:null};
   }
   if(body.action==='claim'){
    const plain=proof(body.seed,body.cipher,body.guesses),expected=body.dynamic?cache.issues[body.id]?.line:localMessage(body.seed).line;
    if(!plain||plain!==normalized(expected))return {data:null,error:{message:'Invalid proof'}};
    const awarded=!cache.claims[body.id],data={coins:1,awarded,task_title:cache.issues[body.id]?.category==='task'?'Clear the kitchen counter':null};
    if(data.task_title)data.task_detail='A small royal experiment.';
    cache.claims[body.id]=data;save();
    if(window.cryptoLoseClaim){window.cryptoLoseClaim=false;return {data:null,error:{message:'response lost'}};}
    return {data,error:null};
   }
   if(body.action==='task'){
    const data=cache.actions[body.id]??{action:body.choice,task_id:'test-quest',bonus:body.choice==='complete'};
    cache.actions[body.id]=data;save();if(window.cryptoLoseAction){window.cryptoLoseAction=false;return {data:null,error:{message:'response lost'}};}
    return {data,error:null};
   }
  }
  if(name==='task-pull'){
   if(window.mockTaskPullGenerated&&body.game==='nonogram'){
    const key='mock-nonogram-'+window.authUser.id,st=JSON.parse(localStorage.getItem(key));
    if(st.pending_id===body.instance&&st.menu_version===body.version){
     window.mockTaskPullGenerated=false;st.menu_version++;
     st.task_offers=st.task_offers.map(o=>o.slot===3?{slot:3,title:'Fold a clean dish towel',difficulty:'tiny',detail:'My royal linen awaits.'}:o);
     localStorage.setItem(key,JSON.stringify(st));return {data:{menu_version:st.menu_version,task_offers:st.task_offers},error:null};
    }
   }
   return {data:null,error:{message:'No generated options this time'}};
  }
  if(name==='picture-grid-refill'){window.pictureRefillCalls.push(body);return {data:{started:true},error:null};}
  if(name==='kaedoku-achievement'){const {validateGenerated}=await import(location.origin+'/js/kaedoku-generate.js');const r=validateGenerated(body.n,body.layout,body.solution);if(!r)return {data:null,error:{message:'Invalid generated solution'}};const awarded=!window.kaedokuClaims.includes(r.id);window.kaedokuClaims.push(r.id);return {data:{coins:r.tier==='fiendish'?5:2,awarded},error:null};}
  if(name==='wordle-screenshot'&&headers?.['x-wordle-mode']==='helper'){
   if(window.wordleHelperError)return {data:null,error:{message:'Unreadable board'}};
   return {data:{rows:[{word:'STARE',colors:'BYBYY'}]},error:null};
  }
  window.wordleUpload={name,type:body.type,size:body.size};
  if(window.wordleForceError)return {data:null,error:{context:{json:async()=>({error:'Mock unreadable board'})}}};
  return {data:{answer:'QUIET',guesses:6,commentary:'ARISE ruled out four letters.\\n\\nQUIET fit the final pattern and finished in 6/6.'},error:null};
 }},auth:{getUser:async()=>({data:{user:window.authUser}}),getSession:async()=>({data:{session:{access_token:'test-browser-token'}}}),signOut:async()=>{window.authUser=null;return {error:null};},signInWithPassword:async()=>{window.authUser=user;return {data:{user},error:null};},onAuthStateChange:()=>{}},rpc:async(name,args)=>{window.rpcCalls.push(name);
 if(name==='apply_task_csv'){
 const rows=args.p_kind==='possibilities'?window.catalogRows:window.taskRows,counts={added:0,updated:0,removed:0};
 window.csvBatches??=[];window.csvBatches.push(args);
 for(const c of args.p_changes){const row=rows.find(r=>r.id===c.id);if(c.action==='add'){rows.push({id:c.id,owner_id:args.p_owner,active:true,updated_at:new Date().toISOString(),...c.patch});counts.added++;}else if(c.action==='update'){Object.assign(row,c.patch,{updated_at:new Date().toISOString()});counts.updated++;}else{row.active=false;counts.removed++;}}
 return {data:counts,error:null};
 }
 if(name==='nonogram'&&['task','buy','reroll'].includes(args.p_action)||name==='gem_vault'&&['task1','task2','buy','buy2','reroll'].includes(args.p_action))
  window.exchangeMutations.push({game:name,action:args.p_action,slot:args.p_offer_slot??null});
 if(['kaedoku_assistance','wordle_helper_exchange','hex_wumpus_rescue'].includes(name)){
 const key='mock-'+name+'-'+window.authUser?.id+'-'+args.p_instance;
 let st=JSON.parse(localStorage.getItem(key)||'null');
 if(args.p_action==='prepare'&&!st)st={instance:args.p_instance,granted:false,menu_version:0,coin_cost:50,reroll_cost:10,balance:500,
 task_offers:[{slot:1,title:'Clean one counter',difficulty:'tiny'},{slot:2,title:'Fold a towel',difficulty:'tiny'},{slot:3,title:'Wipe a door',difficulty:'medium'}]};
 if(!st)return {data:null,error:{message:'Prepare first'}};
 if(!st.granted&&['task','buy'].includes(args.p_action)){
  if(args.p_action==='task'&&args.p_menu_version!==st.menu_version)return {data:null,error:{message:'Stale menu'}};
  window.exchangeMutations.push({game:name,action:args.p_action,slot:args.p_offer_slot});
  st.granted=true;st.task_offers=[];st.task_redeemed=args.p_action==='task';st.charged=args.p_action==='buy';
 }
 if(!st.granted&&args.p_action==='reroll'){st.menu_version++;st.task_offers=[{slot:1,title:'Clear a shelf',difficulty:'tiny'}];st.reroll_charged=true;}
 localStorage.setItem(key,JSON.stringify(st));return {data:st,error:null};
 }
 if(name==='pixel_paint'){
 const key='mock-pixel-paint-'+window.authUser?.id;
 let st=JSON.parse(localStorage.getItem(key)||'null'), awarded=false,charged=false,task_redeemed=false;
 const action=args.p_action;
 const fresh=()=>({instance_id:crypto.randomUUID(),version:0,picture_id:'paint-fixture',picture_grid:{id:'paint-fixture',title:'Paint fixture',version:1,width:16,height:16,palette:[null,'#773399'],rows:Array(16).fill('1'.repeat(16))},width:16,filled:Array(256).fill(false),columns:[[{id:1,color:1,amount:18},{masked:true,count:3}],[{id:2,color:1,amount:18}],[{id:3,color:1,amount:18}],[{id:4,color:1,amount:18}]],tray:[],overflow:[],stuck:null,solved:false,pending_id:null,task_offers:[],menu_version:0,balance:500,coin_cost:50,reroll_cost:10,seen_count:1,catalog_count:1});
 if(action==='new'&&!st)st=fresh();
 if(!st)return {data:{instance_id:null,version:0,balance:500,coin_cost:50,seen_count:0,catalog_count:1},error:null};
 if(args.p_instance===st.instance_id&&args.p_version===st.version){
  if(action==='pour'){
   const t=args.p_target-1,slot=st.columns.findIndex(c=>c[0]?.id===args.p_bucket);
   const tray=st.tray.findIndex(b=>b.id===args.p_bucket),over=st.overflow.findIndex(b=>b.id===args.p_bucket);
   if(st.testLinked&&slot>=0&&st.columns[slot][0].partner){
    const first=st.columns[slot][0],otherSlot=st.columns.findIndex(c=>c[0]?.id===first.partner);
    if(otherSlot<0)return {data:null,error:{message:'Unbury partner'}};
    st.columns[slot].shift();st.columns[otherSlot].shift();
    const other={id:first.partner,color:3,amount:7};
    st.tray.push(other);st.filled[t]=true;window.mockLinkedPour={bucket:args.p_bucket,target:args.p_target};st.version++;
    localStorage.setItem(key,JSON.stringify(st));return {data:{...st,awarded:false,charged:false,task_redeemed:false,reroll_charged:false},error:null};
   }
   if(t<0||st.filled[t])return {data:null,error:{message:'Invalid target'}};
   for(let i=t;i>=Math.max(0,t-17);i--)st.filled[i]=true;
   if(slot>=0)st.columns[slot]=[{id:10+st.version,color:1,amount:18}];
   else if(tray>=0)st.tray.splice(tray,1);
   else if(over>=0)st.overflow.splice(over,1);
   st.version++;
  }
  if(action==='park'){
   const slot=st.columns.findIndex(c=>c[0]?.id===args.p_bucket);
   if(slot<0)return {data:null,error:{message:'Bad bucket'}};
   const b=st.columns[slot][0];if(st.testLinked)st.columns[slot].shift();else st.columns[slot]=[{id:10+st.version,color:1,amount:18}];
   if(st.tray.length<5)st.tray.push(b);else st.stuck=b;st.version++;
  }
  if(action==='prepare'&&st.stuck&&!st.pending_id){st.pending_id=crypto.randomUUID();st.task_offers=[{slot:1,title:'Wipe counter',difficulty:'tiny'},{slot:2,title:'Wash dishes',difficulty:'medium'},{slot:3,title:'Clear desk',difficulty:'tiny'}];st.version++;}
  if(action==='buy'&&st.stuck&&st.pending_id&&args.p_expected_cost===50){st.balance-=50;charged=true;}
  if(action==='task'&&st.stuck&&st.pending_id&&args.p_offer_slot===2){st.balance+=3;task_redeemed=true;}
  if(charged||task_redeemed){window.exchangeMutations.push({game:'pixel_paint',action,slot:args.p_offer_slot});st.overflow.push(st.stuck);st.stuck=null;st.pending_id=null;st.task_offers=[];st.version++;}
  if(action==='restart')st={...fresh(),instance_id:st.instance_id,version:st.version+1,balance:st.balance};
 }
 localStorage.setItem(key,JSON.stringify(st));return {data:{...st,awarded,charged,task_redeemed,reroll_charged:false},error:null};
 }
 if(name==='nonogram'){
 const ngKey='mock-nonogram-'+window.authUser?.id;
 const state=JSON.parse(localStorage.getItem(ngKey)||'{"instance_id":null,"picture_id":null,"category":null,"solved":false,"pending_id":null,"task_offers":[],"balance":500,"coin_cost":50,"menu_version":0,"reroll_cost":10,"seen_count":0,"catalog_count":64,"done":[],"seen":[],"rerolls":{}}');
 let awarded=false,charged=false,task_redeemed=false,reroll_charged=false;
 const {loadPictureGrids,binaryPictureMask}=await import(location.origin+'/js/picture-grid.js');
 const all=(await loadPictureGrids({categories:['animals']})).filter(g=>g.binaryNonogram==='solved');
 const assign=(id)=>{
  const chosen=window.mockImportedPicture?({...all.find(g=>!state.seen.includes(g.id)),id:'atlas-0999999'}):all.find(g=>!state.seen.includes(g.id))||all[0];
  if(window.mockImportedPicture){state.importedGrid=chosen;window.mockImportedPicture=false;}
  state.instance_id=id;state.picture_id=chosen.id;state.category=chosen.category;state.solved=false;
  state.pending_id=null;state.task_offers=[];state.menu_version=0;state.seen.push(chosen.id);state.seen_count=state.seen.length;
 };
 const fail=message=>({data:null,error:{message}});
 if(args.p_action==='prepare'){
  if(!state.instance_id)assign(crypto.randomUUID());
  else if(!state.pending_id&&args.p_instance===state.instance_id){
   if(state.seen_count>=state.catalog_count)return fail('New pictures are being gathered. Try again shortly.');
   state.pending_id=crypto.randomUUID();
   state.task_offers=[{slot:1,title:'Sweep stairs',difficulty:'tiny'},{slot:2,title:'Wash dishes',difficulty:'medium'},{slot:3,title:'Brush teeth',difficulty:'tiny'}];
  }
 }
 if(args.p_action==='reroll'){
  if(args.p_instance!==state.pending_id)return fail('Stale picture');
  if(!state.rerolls[args.p_reroll_id]){
   if(args.p_menu_version!==state.menu_version||args.p_expected_cost!==10)return fail('Stale menu');
   state.menu_version++;state.balance-=10;reroll_charged=true;state.rerolls[args.p_reroll_id]=true;
   state.task_offers=[{slot:1,title:'Wipe desk',difficulty:'tiny'},{slot:2,title:'Put away clothes',difficulty:'medium'},{slot:3,title:'Fill water bottle',difficulty:'tiny'}];
  }
 }
 if(['task','buy'].includes(args.p_action)&&args.p_instance!==state.instance_id){
  if(args.p_instance!==state.pending_id)return fail('Stale picture');
  if(args.p_action==='task'){
   if(args.p_menu_version!==state.menu_version||!state.task_offers.find(o=>o.slot===args.p_offer_slot))return fail('Stale menu');
   state.balance+=2;task_redeemed=true;window.mockNonogramLastTask=args.p_offer_slot;
  }else{
   if(args.p_expected_cost!==50)return fail('Coin price changed');
   state.balance-=50;charged=true;
  }
  assign(args.p_instance);
 }
 if(args.p_action==='claim'){
  const chosen=all.find(g=>g.id===state.picture_id);
  if(args.p_instance!==state.instance_id||args.p_marks!==Array.from(binaryPictureMask(chosen)).join(''))return fail('Invalid proof');
  if(!state.done.includes(state.picture_id)){state.done.push(state.picture_id);state.balance++;awarded=true;}
  state.solved=true;
 }
 localStorage.setItem(ngKey,JSON.stringify(state));
 if(window.mockNgLoseReroll&&args.p_action==='reroll'){window.mockNgLoseReroll=false;return fail('Connection dropped after reroll');}
 if(window.mockNgLoseUnlock&&['task','buy'].includes(args.p_action)){window.mockNgLoseUnlock=false;return fail('Connection dropped after unlock');}
 if(window.mockNgLoseClaim&&args.p_action==='claim'){window.mockNgLoseClaim=false;return fail('Connection dropped after claim');}
 // Match the deployed RPC exactly; fixture-only keys stay in localStorage.
 const data=Object.fromEntries(['instance_id','picture_id','category','solved','pending_id','task_offers','balance','coin_cost','menu_version','reroll_cost','seen_count','catalog_count'].map(k=>[k,state[k]]));
 if(state.importedGrid?.id===state.picture_id)data.picture_grid=state.importedGrid;
 return {data:{...data,awarded,charged,task_redeemed,reroll_charged},error:null};
}if(name==='save_wordle_completion'){const credited=window.wordleSaved.some(row=>row.p_date===args.p_date);window.wordleSaved.push(args);if(!credited)window.ledgerRows.push({coins_delta:2,reason:'wordle_completion:'+args.p_date});return {data:{saved:true,coins:credited?0:2,credited:true},error:null};}if(name==='reward_ledger_totals'){if(window.rewardTotalsError)return {data:null,error:{message:'mock reward totals failed'}};return {data:{earned:window.ledgerRows.reduce((n,r)=>n+Math.max(0,r.coins_delta),0),spent:window.ledgerRows.reduce((n,r)=>n+Math.max(0,-r.coins_delta),0)},error:null};}if(name==='bee_sleep_recent'){window.sleepRequests.push(args.p_days);return window.sleepScenario==='error'?{data:null,error:{message:'mock sleep offline'}}:{data:window.sleepScenario==='empty'?[]:window.sleepRows,error:null};}if(name==='claim_kaedoku_achievement'){const awarded=!window.kaedokuClaims.includes(args.p_puzzle_id);window.kaedokuClaims.push(args.p_puzzle_id);return {data:{coins:2,awarded},error:null};}if(name==='gem_vault_draw_with_tasks'){
 const draws=JSON.parse(localStorage.getItem('mock-vault-draws')||'{}'),id='draw-'+args.p_id;
 let row=draws[id];
 if(!row){row={id,grade:args.p_grade,seed: window.vaultMockSeed??((987654321+Object.keys(draws).length*54321)>>>0),board:null,attempt:null,veil:window.vaultMockVeil??0};draws[id]=row;}
 if(row.attempt===null&&args.p_attempt!==null){
  const generator=await import(location.origin+'/js/gem-vault-generator.js');
  row.attempt=args.p_attempt;row.board=generator.candidate(row.seed,row.grade,row.attempt);row.proof=args.p_moves;row.location=args.p_location;row.menu_version=0;row.reroll_cost=10;row.task_offers=window.vaultMockTasks?[{slot:1,title:'Brush teeth',difficulty:'tiny'},{slot:2,title:'Wash dishes',difficulty:'medium'},{slot:3,title:'Clear desk',difficulty:'tiny'},{slot:4,title:'Fold laundry',difficulty:'medium'},{slot:5,title:'Wipe counter',difficulty:'tiny'},{slot:6,title:'Gather paper',difficulty:'medium'}]:[];
 }
 localStorage.setItem('mock-vault-draws',JSON.stringify(draws));
 if(window.vaultFailNextDraw&&row.board){window.vaultFailNextDraw=false;return {data:null,error:{message:'connection dropped after save'}};}
 return {data:row,error:null};
}if(name==='gem_vault'){
 const saved=JSON.parse(localStorage.getItem('mock-gem-vault')||'{"won":[],"boosted":[]}');
 saved.secondBoosted??=[];saved.rewards??={};
 const id=args.p_level_id,action=args.p_action;
 const grade=JSON.parse(localStorage.getItem('mock-vault-draws')||'{}')[id]?.grade??(id>='vault-031'&&id<='vault-038'?'Fiendish':'Other');
 let charged=false,awarded=false,task_redeemed=false;
 const coinCost=window.vaultMockCoinCost??50;
 saved.taskRedeemed??=[];saved.taskEarned??=0;saved.rerolls??=[];
 const balance=()=>11+Number(localStorage.getItem('mock-vault-test-earned')||0)+(window.vaultBalanceOffset||0)+saved.won.reduce((n,id)=>n+(saved.rewards[id]??1),0)-(saved.boosted.length+saved.secondBoosted.length-saved.taskRedeemed.length)*50+saved.taskEarned-10*saved.rerolls.length;
 if(action==='buy'&&!saved.boosted.includes(id)){
  if(args.p_expected_cost!==coinCost)return {data:null,error:{message:'Coin price changed; refresh the game before purchasing'}};
  if(balance()<coinCost)return {data:null,error:{message:'Not enough coins'}};
  saved.boosted.push(id);charged=true;window.ledgerRows.push({coins_delta:-coinCost});
 }
 if(action==='buy2'&&!saved.secondBoosted.includes(id)){
  if(args.p_expected_cost!==coinCost)return {data:null,error:{message:'Coin price changed; refresh the game before purchasing'}};
  if(!['Diabolical','Nefarious'].includes(grade)||!saved.boosted.includes(id)||balance()<coinCost)return {data:null,error:{message:'Cannot add second space'}};
  saved.secondBoosted.push(id);charged=true;window.ledgerRows.push({coins_delta:-coinCost});
 }
 if(action==='reroll'){
  const draws=JSON.parse(localStorage.getItem('mock-vault-draws')||'{}'),row=draws[id];
  let reroll_charged=false;
  if(!saved.rerolls.includes(args.p_reroll_request)){
   if(args.p_menu_version!==(row.menu_version??0))return {data:null,error:{message:'Task menu changed; refresh the game before rerolling'}};
   if(args.p_expected_cost!==10||balance()<10)return {data:null,error:{message:'Not enough coins'}};
   if(window.vaultNoNewReroll)return {data:null,error:{message:'No new eligible tasks; no coins spent'}};
   const slots=saved.boosted.includes(id)?[2,5,6]:[1,3,4];
   row.task_offers=row.task_offers.map(o=>slots.includes(o.slot)?{...o,title:o.slot===6?'Put away paper':'Fresh task '+o.slot}:o);
   row.menu_version=(row.menu_version??0)+1;saved.rerolls.push(args.p_reroll_request);reroll_charged=true;
   localStorage.setItem('mock-vault-draws',JSON.stringify(draws));localStorage.setItem('mock-gem-vault',JSON.stringify(saved));
   window.ledgerRows.push({coins_delta:-10});if(window.vaultFailNextReroll){window.vaultFailNextReroll=false;return {data:null,error:{message:'connection dropped after save'}};}
  }
  return {data:{won:saved.won,boosted:saved.boosted,second_boosted:saved.secondBoosted,rewards:saved.rewards,balance:balance(),coin_cost:coinCost,reroll_cost:10,menu_version:row.menu_version,reroll_charged,task_offers:row.task_offers},error:null};
 }
 if((action==='task1'||action==='task2')&&!(action==='task1'?saved.boosted:saved.secondBoosted).includes(id)){
  const row=JSON.parse(localStorage.getItem('mock-vault-draws')||'{}')[id];
  if((args.p_menu_version??0)!==(row?.menu_version??0))return {data:null,error:{message:'Task menu changed; refresh the game before confirming a task'}};
  const slot=args.p_offer_slot??(action==='task1'?1:2),offer=row?.task_offers?.find(o=>o.slot===slot);
  const allowed=action==='task2'?[2,5,6]:['Nefarious','Diabolical'].includes(grade)?[1,3,4]:[1,2,3];
  if(window.vaultStaleOffer===slot||!offer||!allowed.includes(slot)||action==='task2'&&!saved.boosted.includes(id))return {data:null,error:{message:'Unavailable task'}};
  (action==='task1'?saved.boosted:saved.secondBoosted).push(id);saved.taskRedeemed.push(id+':'+slot);
  const earned=offer.difficulty==='tiny'?2:5;saved.taskEarned+=earned;window.ledgerRows.push({coins_delta:earned});task_redeemed=true;
 }
 if(action==='claim'&&!saved.won.includes(id)){
  if(window.vaultFailNextClaim){window.vaultFailNextClaim=false;return {data:null,error:{message:'offline'}};}
  const reward=saved.boosted.includes(id)?1:grade==='Fiendish'?2:['Diabolical','Nefarious'].includes(grade)?5:1;
  saved.won.push(id);saved.rewards[id]=reward;awarded=true;window.ledgerRows.push({coins_delta:reward});
 }
 localStorage.setItem('mock-gem-vault',JSON.stringify(saved));
 return {data:{won:saved.won.filter(x=>x.startsWith('vault-')||x===id),boosted:saved.boosted.filter(x=>x.startsWith('vault-')||x===id),second_boosted:saved.secondBoosted.filter(x=>x.startsWith('vault-')||x===id),rewards:Object.fromEntries(saved.won.filter(x=>x.startsWith('vault-')||x===id).map(x=>[x,saved.rewards[x]??1])),balance:balance(),coin_cost:coinCost,reroll_cost:10,menu_version:JSON.parse(localStorage.getItem('mock-vault-draws')||'{}')[id]?.menu_version??0,charged,awarded,task_redeemed,task_offers:JSON.parse(localStorage.getItem('mock-vault-draws')||'{}')[id]?.task_offers??[]},error:null};
}if(name==='purchase_kae_reward')window.rewardPurchaseCalls++;if(name==='complete_task_with_notes'){const task=window.taskRows.find(t=>t.id===args.p_task_id);task.status='completed';task.completed_at??=new Date().toISOString();task.updated_at=new Date().toISOString();task.completion_notes=args.p_notes;return {data:true,error:null};}if(name==='set_task_status'){const task=window.taskRows.find(t=>t.id===args.p_task_id);task.status=args.p_status;task.completed_at=args.p_status==='completed'?new Date().toISOString():null;return {data:true,error:null};}if(name==='beehive_cancel_timer'&&window.cancelDuringSend){window.timerRows.find(t=>t.id===args.p_id).status='sending';window.timerRows.find(t=>t.id===args.p_id).attempts=1;return {data:false,error:null};}return {data:null,error:null};},from(table){
if(table==='three_things'){
 let one=false,patch=null,filters=[];
 const q=new Proxy({}, {get(_,key){
  if(key==='then')return resolve=>{
   const rows=window.threeRows.filter(x=>filters.every(([name,value])=>x[name]===value));
   if(patch)for(const row of rows)Object.assign(row,patch);
   resolve({data:one?(rows[0]||null):rows,error:null});
  };
  return (...args)=>{if(key==='update')patch=args[0];if(key==='eq')filters.push(args);if(key==='maybeSingle'||key==='single')one=true;return q;};
 }});
 return q;
}
if(table==='activity_catalog'){
 let single=false,patch=null,filters=[];
 const q=new Proxy({}, {get(_,key){
  if(key==='then')return async resolve=>{
   if(!patch){
    const rows=structuredClone(window.catalogRows.filter(x=>filters.every(([k,v])=>x[k]===v)));
    if(window.holdCatalogRead)await new Promise(r=>window.releaseCatalogRead=r);
    return resolve({data:single?rows[0]:rows,error:null,count:rows.length});
   }
   window.catalogWrites.push({patch,filters});
   if(window.holdCatalogWrite===filters.find(([k])=>k==='id')?.[1])await new Promise(r=>window.releaseCatalogWrite=r);
   if(window.failCatalogWrite){window.failCatalogWrite=false;return resolve({data:null,error:{message:'offline'}});}
   const rows=window.catalogRows.filter(x=>filters.every(([k,v])=>x[k]===v));
   if(rows.length!==1)return resolve({data:null,error:{message:'No matching activity'}});
   Object.assign(rows[0],patch);localStorage.setItem('mock-catalog',JSON.stringify(window.catalogRows));
   return resolve({data:single?structuredClone(rows[0]):null,error:null});
  };
  return (...args)=>{if(key==='select')window.tableReads[table]=(window.tableReads[table]||0)+1;if(key==='update')patch=args[0];if(key==='eq'||key==='is')filters.push(args);if(key==='single'||key==='maybeSingle')single=true;return q;};
 }});
 return q;
}
let single=false,patch=null,matchId=null;const chain=new Proxy({}, {get(_,key){if(key==='then')return (resolve)=>{if(table==='tasks'){window.taskSelectCalls++;if(patch&&matchId)Object.assign(window.taskRows.find(t=>t.id===matchId)||{},patch)}resolve({data:table==='beehive_timers'?window.timerRows:table==='beehive_games'?window.registryRows:table==='tasks'?window.taskRows:table==='activity_catalog'?window.catalogRows:table==='kae_inventory'?window.inventoryRows:table==='mochi_messages'?window.chatRows:table==='pet_state'?{name:'Kae',comfort_value:100,care_points:window.mockCarePoints}:single?null:[],error:table==='beehive_games'&&window.registryError?{message:'offline'}:null,count:table==='tasks'?window.taskRows.length:null});};return (...args)=>{if(key==='select')window.tableReads[table]=(window.tableReads[table]||0)+1;if(key==='update')patch=args[0];if(key==='insert'&&table==='tasks'){window.taskInserts.push(args[0]);}if(key==='eq'&&args[0]==='id')matchId=args[1];if(key==='maybeSingle'||key==='single')single=true;return chain;}}});return chain;}})};`;
for(const viewport of [{width:393,height:851},{width:1280,height:900}]){
const ctx=await browser.newContext({viewport,hasTouch:viewport.width<500,serviceWorkers:'block'});const page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
// Pre-existing one-slot Android calibration must migrate without touching actual inventory.
await page.addInitScript(()=>localStorage.setItem('beehive:cushion-layout:v1:2ba0f2a9-8af0-41a1-9bc6-b7448bd0bc9b',JSON.stringify({left:29,bottom:11,width:47,height:15})));
await page.addInitScript(()=>{
 window.confirmScrolls={};window.nativeConfirmMessages=[];
 const nativeConfirm=window.confirm.bind(window);
 window.confirm=message=>{window.nativeConfirmMessages.push(String(message));return nativeConfirm(message);};
 const original=Element.prototype.scrollIntoView;
 Element.prototype.scrollIntoView=function(...args){
  if(this.id==='vault-confirm'||this.id==='nonogram-confirm')window.confirmScrolls[this.id]=(window.confirmScrolls[this.id]||0)+1;
  return original.apply(this,args);
 };
});
const exchangeCalls=game=>page.evaluate(game=>window.exchangeMutations.filter(x=>x.game===game),game);
const confirmationScrolls=prefix=>page.evaluate(id=>window.confirmScrolls[id]||0,prefix+'-confirm');
const nativeConfirmCount=()=>page.evaluate(()=>window.nativeConfirmMessages.length);
const verifyAdjacentConfirmation=async(prefix,slot,title)=>{
 const box=page.locator('#'+prefix+'-confirm');
 await box.waitFor({state:'visible'});
 const geometry=await box.evaluate(n=>{
  const r=n.getBoundingClientRect(),button=n.parentElement.querySelector(':scope > button[data-offer-slot]');
  return {slot:button?.dataset.offerSlot,expanded:button?.getAttribute('aria-expanded'),parent:button?.parentElement===n.parentElement,
   focused:document.activeElement===n,role:n.getAttribute('role'),fullyVisible:r.top>=-1&&r.left>=-1&&r.bottom<=innerHeight+1&&r.right<=innerWidth+1};
 });
 assert.deepEqual(geometry,{slot:String(slot),expanded:'true',parent:true,focused:true,role:'group',fullyVisible:true},'One selection reveals a fully visible adjacent confirmation and safe group focus');
 assert.ok((await page.locator('#'+prefix+'-confirm-text').innerText()).includes(title),'Exact chosen task is named');
 assert.equal(await page.locator('#'+prefix+'-confirm-buy').isEnabled(),true);
};
// Exercise actual touch input, not a desktop mouse in a narrow viewport.
const touchSelect=async selector=>{
 const target=page.locator(selector);
 if(viewport.width>=500){await target.click();return;}
 await target.scrollIntoViewIfNeeded();
 // Model the reported hover-only first tap: suppress the compatibility
 // click. A stationary touch release must still open confirmation.
 await target.evaluate(n=>n.addEventListener('click',e=>{e.preventDefault();e.stopImmediatePropagation();},{capture:true,once:true}));
 await target.tap();
};
const touchScrollOffer=async selector=>{
 if(viewport.width>=500)return;
 const target=page.locator(selector);
 await target.scrollIntoViewIfNeeded();
 const b=await target.boundingBox(),x=b.x+b.width/2,y=b.y+b.height/2;
 const cdp=await ctx.newCDPSession(page);
 try{
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-32}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-65}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 }finally{await cdp.detach();}
 assert.equal(await target.getAttribute('aria-expanded'),'false','Scrolling over task does not select it');
};
const narrowConfirm=async()=>{if(viewport.width<500)await page.setViewportSize({width:360,height:640});};
const restoreConfirmViewport=async()=>{if(viewport.width<500)await page.setViewportSize(viewport);};

let ambientCalls=0, chamberChatCalls=0;
const cachedOldHits=[],currentPlayAssets=new Set();
const priorRegistry=`export const installedGames=Object.freeze(['three','wordle','sudoku','wumpus','2048','kaedoku','gem-vault','cryptogram']);export function enabledGames(records){const disabled=new Set(records.filter(r=>r.enabled===false).map(r=>r.game_key));return new Set(installedGames.filter(k=>!disabled.has(k)));}export function renderGameRegistry(document,enabled){for(const k of installedGames){const b=document.getElementById('open-'+k);b.classList.toggle('game-registry-hidden',!enabled.has(k));b.disabled=!enabled.has(k);}}`;
const priorExchange=`export function playTaskOffers(list){return list??[];}export function createPlayTaskExchangeUI({root,onTask}){const button=document.createElement('button');button.onclick=()=>onTask();root.append(button);return {clear(){button.hidden=true;},paint({offer}){button.hidden=!offer;button.textContent=offer?.title??'';}};}`;
// Browser-only art fixtures exercise future approved registration without adding a shop item or purchase.
await page.route('**/*',route=>{
 const url=route.request().url();
 // Model the browser's 600-second cache: bare Play URLs can still serve
 // the previous release even if index.html has updated. Correct versioned
 // imports fetch the current resources and never touch these stale copies.
 if(url===origin+'/js/game-registry.js'||url===origin+'/js/play-task-exchange.js'||url===origin+'/js/nonogram.js'){
  // Previous logic had no mark-color export. A bare import could otherwise
  // return that cached incompatible module and stop the entire shell.
  const prior=url.endsWith('game-registry.js')?priorRegistry:url.endsWith('play-task-exchange.js')?priorExchange:'export function nonogramPuzzle(){}';
  cachedOldHits.push(url);return route.fulfill({contentType:'application/javascript',body:prior,headers:{'cache-control':'max-age=600'}});
 }
 const requested=new URL(url);
 if(requested.origin===origin&&/^\/js\/(?:game-registry|gem-vault-ui|nonogram-ui|nonogram|play-task-exchange)\.js$/.test(requested.pathname)&&requested.searchParams.has('v'))currentPlayAssets.add(requested.pathname);

 if(url.endsWith('/functions/v1/kae-ambient')){
  ambientCalls++;
  return route.fulfill({contentType:'application/json',body:JSON.stringify({line:'Fixture chamber blurb '+ambientCalls})});
 }
 if(url.endsWith('/functions/v1/kae-chat')){chamberChatCalls++;return route.abort();}
 if(url===origin+'/assets/scene-catalog.json'){
  const catalog=JSON.parse(fs.readFileSync(path.join(root,'assets/scene-catalog.json'),'utf8'));
  catalog.assets.push({id:'fixture_vial',label:'Fixture vial',slots:['inventory_item'],renderer:'inventory_image',
   treasure:'fixture_vial',source:'assets/room/shelf/scale-oil-vial.svg',fit:'contain'});
  return route.fulfill({contentType:'application/json',body:JSON.stringify(catalog)});
 }
 if(url===origin+'/assets/treasure-quantity/manifest.json'){
  const manifest=JSON.parse(fs.readFileSync(path.join(root,'assets/treasure-quantity/manifest.json'),'utf8'));
  manifest.items.fixture_repeatable={label:'Fixture repeatable',shopSlug:'fixture_repeatable',variants:manifest.items.coin.variants};
  return route.fulfill({contentType:'application/json',body:JSON.stringify(manifest)});
 }
 return url.startsWith(origin)?route.continue():url.includes('supabase.min.js')?route.fulfill({contentType:'application/javascript',body:mock}):route.abort();
});
page.on('pageerror',err=>console.error('PAGE SCRIPT ERROR:',err.message));
await page.goto(origin);
await page.locator('#game:not(.hidden)').waitFor();
await page.waitForFunction(()=>document.querySelector('#coins')?.textContent==='11');
assert.equal(await page.locator('#coinledger').textContent(),'25 earned · 14 spent','Totals include ledger debits and care spending');
assert.equal(await page.evaluate(()=>window.tableReads.reward_ledger||0),0,'No historical reward rows are downloaded');
assert.equal(await page.evaluate(()=>window.rpcCalls.filter(x=>x==='reward_ledger_totals').length),1,'Initial full refresh fetches one aggregate');
assert.deepEqual(cachedOldHits,[],'No request uses a stale unversioned Play module URL');
assert.deepEqual([...currentPlayAssets].sort(),['/js/game-registry.js','/js/gem-vault-ui.js','/js/nonogram-ui.js','/js/nonogram.js','/js/play-task-exchange.js']);

// Picture grids are infrastructure, not a new game or startup dependency.
const pictureCatalog=await page.evaluate(async()=>{
 const m=await import(location.origin+'/js/picture-grid.js');
 const grids=await m.loadPictureGrids();
 const ready=m.selectPictureGrids(grids,{nonogramReady:true});
 const first=ready[0];
 return {total:grids.length,ready:ready.length,pixels:m.decodePictureGrid(first).length,solved:m.analyzeBinaryNonogram(first).status};
});
assert.ok(pictureCatalog.total>=70&&pictureCatalog.ready>=50,'Static picture catalog loads in browser');
assert.equal(pictureCatalog.pixels,256);
assert.equal(pictureCatalog.solved,'solved');


// A real chamber click refreshes its blurb, never Chat or navigation.
await page.waitForFunction(()=>document.querySelector('#kae-ambient')?.textContent==='Fixture chamber blurb 1');
await page.locator('#kaetap').click();
await page.waitForFunction(()=>document.querySelector('#kae-ambient')?.textContent==='Fixture chamber blurb 2');
await page.locator('#kaetap').click();
assert.equal(ambientCalls,2,'Rapid taps do not generate new observations');
assert.equal(chamberChatCalls,0,'Chamber taps do not invoke Chat');
assert.equal(await page.locator('#kae-ambient').isVisible(),true);

// A choice records reaction without removing the suggestion or completion notes.
await page.evaluate(()=>window.registryRows=['sudoku','wumpus','2048'].map(game_key=>({game_key,enabled:false})));
await page.locator('#tab-play').click();
await page.waitForFunction(()=>['sudoku','wumpus','2048'].every(k=>document.querySelector('#open-'+k)?.disabled));
for(const game of ['sudoku','wumpus','2048'])assert.equal(await page.locator('#open-'+game).isVisible(),false);
for(const game of ['three','wordle','kaedoku','gem-vault','cryptogram','nonogram','pixel-paint','acrostic'])assert.equal(await page.locator('#open-'+game).isVisible(),true);
await page.evaluate(()=>{window.registryRows=[{game_key:'sudoku',enabled:false}];document.dispatchEvent(new Event('visibilitychange'));});
await page.waitForFunction(()=>!document.querySelector('#open-wumpus').disabled&&!document.querySelector('#open-2048').disabled);
await page.locator('#open-three').click();
await page.locator('#three-list .three-card').first().waitFor();
const title='Inspect an interesting fossil';
const positive=page.getByRole('button',{name:'Positive reaction for '+title});
const neutral=page.getByRole('button',{name:'Neutral reaction for '+title});
const negative=page.getByRole('button',{name:'Negative reaction for '+title});
assert.equal(await positive.getAttribute('aria-pressed'),'false','No implicit positive');
assert.equal(await neutral.getAttribute('aria-pressed'),'false','Unset is not neutral');
await page.getByRole('textbox',{name:'Completion notes for '+title}).fill('Keep these notes while saving');
await positive.click();
await page.waitForFunction(()=>window.threeRows[0].feedback==='positive');
assert.equal(await positive.getAttribute('aria-pressed'),'true');
assert.equal(await page.getByRole('textbox',{name:'Completion notes for '+title}).inputValue(),'Keep these notes while saving');
await neutral.click();
await page.waitForFunction(()=>window.threeRows[0].feedback==='neutral');
assert.equal(await neutral.getAttribute('aria-pressed'),'true');
assert.equal(await positive.getAttribute('aria-pressed'),'false');
await negative.click();
await page.waitForFunction(()=>window.threeRows[0].feedback==='negative');
assert.equal(await negative.getAttribute('aria-pressed'),'true');
assert.equal(await page.evaluate(()=>window.threeRows[0].status),'suggested','Reaction does not complete or clear a suggestion');
await page.locator('#back-to-games').click();
assert.equal(await page.locator('#play-claim-budget').count(),0);
await page.locator('#open-wordle').click();
await page.locator('#wordle-screenshot').setInputFiles({
 name:'finished.png',mimeType:'image/png',buffer:Buffer.from([137,80,78,71,13,10,26,10])
});
await page.getByText('ARISE ruled out four letters.').waitFor();
const review=page.locator('#wordle-commentary');
assert.equal(await review.textContent(),'ARISE ruled out four letters.\n\nQUIET fit the final pattern and finished in 6/6.');
assert.equal(await review.evaluate(node=>getComputedStyle(node).whiteSpace),'pre-line');
assert.equal(await page.locator('#wordle-detected-answer').textContent(),'QUIET · 6/6');
assert.deepEqual(await page.evaluate(()=>window.wordleUpload),{name:'wordle-screenshot',type:'image/png',size:8});
assert.equal(await page.evaluate(()=>window.wordleSaved.length),0,'Nothing is saved until confirmation');
const balanceBeforeWordle=Number(await page.locator('#coins').textContent());
const date=await page.locator('#wordle-save-date').inputValue();
assert.equal(date,await page.evaluate(()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())));
await page.getByRole('button',{name:'Save answer'}).click();
await page.getByText('Saved QUIET for '+date+'. Two coins earned.').waitFor();
await page.waitForFunction(target=>Number(document.querySelector('#coins').textContent)===target,balanceBeforeWordle+2);
assert.equal(await page.evaluate(()=>window.ledgerRows.filter(r=>r.reason?.startsWith('wordle_completion:')).length),1);
assert.deepEqual(await page.evaluate(()=>window.wordleSaved),[{p_date:date,p_answer:'QUIET'}]);
assert.ok(await page.locator('#wordle-screenshot').evaluate(input=>input.getBoundingClientRect().right<=input.closest('section').getBoundingClientRect().right),'File picker stays within the Wordle card');
await page.evaluate(()=>{window.wordleForceError=true;});
await page.locator('#wordle-screenshot').setInputFiles({
 name:'unreadable.png',mimeType:'image/png',buffer:Buffer.from([137,80,78,71,13,10,26,10])
});
await page.getByText('Mock unreadable board').waitFor();
assert.equal(await review.textContent(),'','An unreadable upload clears the previous review');
await page.getByRole('textbox',{name:'Answer',exact:true}).fill('crane');
await page.getByRole('button',{name:'Save answer'}).click();
await page.getByText('Saved CRANE for '+date+'. Already credited for this date.').waitFor();
assert.equal(await page.evaluate(()=>window.ledgerRows.filter(r=>r.reason?.startsWith('wordle_completion:')).length),1);
assert.deepEqual(await page.evaluate(()=>window.wordleSaved.at(-1)),{p_date:date,p_answer:'CRANE'});

// Helper's screenshot upload is distinct from completed save; confirm detected tiles first.
await page.locator('#wordle-helper summary').click();
await page.locator('#wordle-helper-screenshot').setInputFiles({
 name:'in-progress.png',mimeType:'image/png',buffer:Buffer.from([137,80,78,71,13,10,26,10])
});
await page.getByText('Check every detected letter and tile, then tap Find words.').waitFor();
assert.equal(await page.locator('#wordle-helper-guess-0').inputValue(),'STARE');
assert.equal(await page.locator('.wordle-helper-tile').count(),5);
assert.equal(await page.locator('#wordle-helper-results').isVisible(),false);
assert.equal(await page.evaluate(()=>window.rpcCalls.filter(x=>x==='wordle_helper_exchange').length),0);
await page.locator('#wordle-helper-guess-0').fill('STARE');
// STARE against THEIR yields BYBYY; underlying dictionary has at least THEIR.
await page.locator('#wordle-helper-find').click();
await page.locator('#wordle-helper-task-unlock').waitFor();
assert.equal(await page.locator('#wordle-helper-results').isVisible(),false);
await page.locator('#wordle-helper-task-unlock').click();
await page.locator('#wordle-helper-confirm-buy').click();
await page.getByText('Unlocked. This exact set of guesses is free to reopen.').waitFor();
assert.equal(await page.locator('#wordle-helper-results').isVisible(),true);
assert.equal(await page.locator('#wordle-helper-results').getByText('THEIR',{exact:true}).count(),1);
const helperCharges=()=>page.evaluate(()=>window.exchangeMutations.filter(x=>x.game==='wordle_helper_exchange').length);
assert.equal(await helperCharges(),1);
await page.locator('#wordle-helper-find').click();
await page.getByText('Unlocked. This exact set of guesses is free to reopen.').waitFor();
assert.equal(await helperCharges(),1);
await page.evaluate(()=>{window.wordleHelperError=true;});
await page.locator('#wordle-helper-screenshot').setInputFiles({
 name:'unreadable-current.png',mimeType:'image/png',buffer:Buffer.from([137,80,78,71,13,10,26,10])
});
await page.getByText('Could not read the screenshot. Enter or correct guesses below; nothing charged.').waitFor();
assert.equal(await helperCharges(),1);
assert.equal(await page.locator('#wordle-helper-results').isVisible(),false);
assert.ok(await page.locator('#wordle-helper-screenshot').evaluate(input=>input.getBoundingClientRect().right<=input.closest('section').getBoundingClientRect().right));
// Independent solved answer path and coin count are unchanged.
assert.equal(await page.evaluate(()=>window.wordleSaved.length),2);
await page.locator('#wordle-helper summary').click();
assert.equal(await page.locator('#wordle-claim').count(),0);
await page.locator('#back-wordle').click();
assert.equal(await page.locator('#sudoku-claim').count(),0);
assert.equal(await page.locator('#open-sudoku').isDisabled(),true,'retired claim cleanup preserves hidden game preferences');
for(const game of ['wumpus','2048']){
 await page.locator('#open-'+game).click();
 assert.equal(await page.locator('[id="'+game+'-claim"]').count(),0);
 await page.locator('#back-'+game).click();
}
assert.equal(await page.evaluate(()=>window.rpcCalls.filter(x=>x==='claim_daily_game'||x==='play_claims_today').length),0,'No obsolete Play claim RPC is called');
await page.locator('#tab-tasks').click();

// Sleep UI module: range and two sessions starting on one Eastern day, including an overnight crossing.
await page.locator('#tab-sleep').click();
await page.waitForFunction(()=>window.sleepRequests.length===1 && document.querySelectorAll('#sleep-days details').length===2);
assert.deepEqual(await page.evaluate(()=>window.sleepRequests),[7],'Sleep defaults to seven days');
assert.match(await page.locator('#sleep-status').textContent(),/2 day\(s\) · 3 session\(s\) · 7h 20m asleep/);
const sleepSummaries=await page.locator('#sleep-days summary').allTextContents();
assert.match(sleepSummaries[0],/^2026-11-20 · 0h 50m asleep · 0h 10m deep · 1 session\(s\)$/);
assert.match(sleepSummaries[1],/^2026-11-19 · 6h 30m asleep · 1h 40m deep · 2 session\(s\)$/);
assert.equal(await page.locator('#sleep-chart .sleep-bar-wrap').count(),2,'Two Eastern start-day groups, not three calendar-time rows');
await page.locator('#sleep-days details').nth(1).locator('summary').click();
assert.equal(await page.locator('#sleep-days details').nth(1).locator('.sleep-session').count(),2,'Overnight session and daytime nap stay separate');
assert.match(await page.locator('#sleep-days details').nth(1).textContent(),/Nov 20, 4:30 AM/,'Overnight end may fall on next local day');
await page.locator('#sleep-range').selectOption('14');
await page.waitForFunction(()=>window.sleepRequests.length===2);
await page.locator('#sleep-range').selectOption('30');
await page.waitForFunction(()=>window.sleepRequests.length===3);
assert.deepEqual(await page.evaluate(()=>window.sleepRequests),[7,14,30],'All supported range changes call the existing browser RPC');
await page.evaluate(()=>window.sleepScenario='empty');
await page.locator('#sleep-range').selectOption('7');
await page.waitForFunction(()=>document.querySelector('#sleep-status').textContent==='No imported sleep sessions in this range.');
assert.equal(await page.locator('#sleep-chart .sleep-bar-wrap').count(),0);
assert.equal(await page.locator('#sleep-days details').count(),0);
assert.equal(await page.locator('#sleep-legend').count(),0);
await page.evaluate(()=>window.sleepScenario='error');
await page.locator('#sleep-range').selectOption('14');
await page.waitForFunction(()=>document.querySelector('#sleep-status').textContent.includes('mock sleep offline'));
assert.match(await page.locator('#sleep-status').textContent(),/^Could not load sleep history:/);
await page.evaluate(()=>window.sleepScenario='data');
await page.locator('#tab-tasks').click();
await page.locator('#tab-sleep').click();
await page.waitForFunction(()=>document.querySelectorAll('#sleep-days details').length===2);
assert.equal(await page.locator('#tab-sleep').getAttribute('aria-selected'),'true');
assert.equal(await page.locator('#panel-sleep').isVisible(),true);
await page.locator('#tab-tasks').click();

// Task selection stays wired to the existing browser panels and counters.
await page.locator('[data-filter="anytime"]').click();
await page.waitForFunction(()=>document.querySelector('#taskcount').textContent==='1 tasks in anytime');
assert.deepEqual(await page.locator('#tasks .task strong').allTextContents(),['Open task']);
assert.match(await page.locator('[data-filter="completed"]').textContent(),/Completed \(5\)/);
await page.locator('[data-filter="today"]').click();
await page.waitForFunction(()=>document.querySelector('#taskcount').textContent==='0 tasks in today');
assert.equal(await page.locator('#tasks .task').count(),0);
await page.locator('[data-filter="today"]').click();

// Filter-only interactions use a detached signed-in task snapshot, with no background reloads.
await page.locator('[data-filter="anytime"]').click();
const readsBeforeLocal=await page.evaluate(()=>({tasks:window.taskSelectCalls,comfort:window.rpcCalls.filter(x=>x==='kae_refresh_comfort').length,roll:window.rpcCalls.filter(x=>x==='roll_forward_daily_tasks').length}));
await page.locator('#task-search').fill('OPEN');
await page.waitForFunction(()=>document.querySelector('#tasks .task strong')?.textContent==='Open task');
await page.locator('#task-filter-location').fill('florence');
await page.locator('#task-filter-category').fill('house');
await page.locator('#task-filter-origin').selectOption('bee');
assert.deepEqual(await page.locator('#tasks .task strong').allTextContents(),['Open task']);
await page.locator('#task-filter-origin').selectOption('kae');
assert.equal(await page.locator('#tasks .task').count(),0,'Origin composes with local text and context filters');
await page.locator('#task-filter-origin').selectOption('');
await page.locator('#task-filter-category').fill('');
await page.locator('#task-filter-location').fill('');
await page.locator('#task-search').fill('');
await page.locator('[data-filter="completed"]').click();
await page.locator('[data-filter="anytime"]').click();
const readsAfterLocal=await page.evaluate(()=>({tasks:window.taskSelectCalls,comfort:window.rpcCalls.filter(x=>x==='kae_refresh_comfort').length,roll:window.rpcCalls.filter(x=>x==='roll_forward_daily_tasks').length}));
assert.deepEqual(readsAfterLocal,readsBeforeLocal,'Typing, origin switches and tab changes cause zero task reads, comfort or recurrence RPC calls');
 // Non-reward task planning only refetches tasks, never the whole estate.
 const beforeTaskEdit=await page.evaluate(()=>({tables:{...window.tableReads},rpc:window.rpcCalls.slice(),taskReads:window.taskSelectCalls}));
 await page.locator('#tasks .task').filter({hasText:'Open task'}).getByRole('button',{name:'Choose for today'}).click();
 await page.waitForFunction(()=>document.querySelector('#taskcount')?.textContent==='0 tasks in anytime');
 const afterTaskEdit=await page.evaluate(()=>({tables:{...window.tableReads},rpc:window.rpcCalls.slice(),taskReads:window.taskSelectCalls}));
 assert.equal(afterTaskEdit.taskReads,beforeTaskEdit.taskReads+2,'Plan write plus one fresh task SELECT');
 assert.equal(afterTaskEdit.tables.tasks,beforeTaskEdit.tables.tasks+1,'Task edit performs one task SELECT');
 for(const name of ['reward_ledger','pet_state','activity_catalog','reward_shop','kae_inventory','reward_requests'])
  assert.equal(afterTaskEdit.tables[name]||0,beforeTaskEdit.tables[name]||0,'Unrelated table not refetched: '+name);
 assert.equal(afterTaskEdit.rpc.filter(x=>x==='kae_refresh_comfort').length,beforeTaskEdit.rpc.filter(x=>x==='kae_refresh_comfort').length,'Task-only change skips comfort');
 assert.equal(afterTaskEdit.rpc.filter(x=>x==='roll_forward_daily_tasks').length,beforeTaskEdit.rpc.filter(x=>x==='roll_forward_daily_tasks').length+1,'Task-only change preserves recurrence roll-forward');
 await page.locator('[data-filter="today"]').click();
 assert.deepEqual(await page.locator('#tasks .task strong').allTextContents(),['Open task'],'Choosing today changes membership after scoped read');
 await page.locator('#tasks .task').first().getByRole('button',{name:'Remove from today'}).click();
 await page.waitForFunction(()=>document.querySelector('#taskcount')?.textContent==='0 tasks in today');
 await page.locator('[data-filter="anytime"]').click();
 assert.deepEqual(await page.locator('#tasks .task strong').allTextContents(),['Open task']);


// Server edits are not silently visible until an explicit Refresh.
await page.evaluate(()=>{window.taskRows.find(x=>x.id==='open').title='Updated from server';window.ledgerRows.push({coins_delta:-3});window.mockCarePoints=3;});
await page.locator('[data-filter="today"]').click();
await page.locator('[data-filter="anytime"]').click();
assert.deepEqual(await page.locator('#tasks .task strong').allTextContents(),['Open task'],'Snapshot is detached from server array');
await page.locator('#refresh').click();
await page.waitForFunction(()=>document.querySelector('#tasks .task strong')?.textContent==='Updated from server');
await page.waitForFunction(()=>document.querySelector('#coins')?.textContent==='5');
assert.equal(await page.locator('#coinledger').textContent(),'27 earned · 22 spent','Full refresh combines Wordle reward, new ledger debit and additional care');
assert.equal(await page.evaluate(()=>window.tableReads.reward_ledger||0),0,'Refresh still never selects raw ledger entries');
assert.ok((await page.evaluate(()=>window.taskSelectCalls))>readsAfterLocal.tasks,'Explicit Refresh performs an authenticated task read');
await page.evaluate(()=>{window.taskRows.find(x=>x.id==='open').title='Open task';});
await page.locator('#refresh').click();
await page.waitForFunction(()=>document.querySelector('#tasks .task strong')?.textContent==='Open task');
await page.locator('[data-filter="today"]').click();

// The existing Timer tab now exposes scheduled one-shot and repeatable dings.
await page.locator('#tab-timer').click();
await page.locator('#bell-schedule-details summary').click();
await page.locator('#bell-kind').selectOption('weekly');
assert.equal(await page.locator('#bell-weekly-wrap').isVisible(),true);
assert.equal(await page.locator('#bell-once-wrap').isVisible(),false);
await page.locator('#bell-weekdays').click();
assert.equal(await page.locator('[data-bell-day]:checked').count(),5,'Workdays selection covers weekdays only');
await page.locator('#bell-local-time').fill('01:30');
await page.locator('#bell-kind').selectOption('monthly');
assert.equal(await page.locator('#bell-monthly-wrap').isVisible(),true);
await page.locator('#bell-month-day').fill('31');
await page.locator('#bell-kind').selectOption('once');
assert.equal(await page.locator('#bell-once-wrap').isVisible(),true);
await page.locator('#tab-tasks').click();

await page.locator('#add-task-details summary').click();
assert.deepEqual(await page.locator('#repeat option').evaluateAll(options=>options.map(o=>o.value)),['','daily','weekly','monthly','interval'],'Recurring options available');
await page.locator('#repeat').selectOption('interval');
assert.equal(await page.locator('#repeat-interval-label').isVisible(),true,'Interval controls appear');
await page.locator('#repeat-interval').fill('3');
await page.locator('#repeat-unit').selectOption('weeks');
assert.equal(await page.locator('#repeat-unit').inputValue(),'weeks');
await page.locator('#repeat').selectOption('monthly');
assert.equal(await page.locator('#repeat-interval-label').isVisible(),false,'Monthly uses due-date anchor');
await page.locator('#add-task-details summary').click();

assert.equal(await page.locator('#maintenance-menu').isVisible(),false);
assert.equal(await page.locator('.chamber-pillow').evaluate(el=>el.style.width),'47%','Legacy cushion calibration carries forward');
await page.locator('#hive-settings').click();
assert.equal(await page.locator('#hive-settings').getAttribute('aria-expanded'),'true');
await page.locator('#open-layout').click();
assert.equal(await page.locator('#layout-tools').isVisible(),true);
assert.equal(await page.locator('#layout-guide').isVisible(),true);
assert.equal(await page.locator('#kaetap').evaluate(el=>el.classList.contains('layout-preview-sticky')),true);
// High-impact concept skins preview behind Kae and every movable piece, without granting ownership.
await page.locator('#room-background option[value="moonlit_observatory"]').waitFor({state:'attached'});
assert.deepEqual(await page.locator('#room-background option').evaluateAll(nodes=>nodes.map(n=>n.value)),
 ['','moonlit_observatory','mosslight_grotto']);
const skinKey='beehive:room-background:v1:2ba0f2a9-8af0-41a1-9bc6-b7448bd0bc9b';
const originalRoom=await page.locator('#kae-chamber').evaluate(n=>getComputedStyle(n).backgroundImage);
await page.locator('#room-background').selectOption('moonlit_observatory');
assert.match(await page.locator('#kae-chamber').evaluate(n=>getComputedStyle(n).backgroundImage),/moonlit-observatory\.svg/);
assert.equal(await page.evaluate(key=>localStorage.getItem(key),skinKey),null,'Preview never saves unowned background');
await page.locator('#room-background').selectOption('mosslight_grotto');
assert.match(await page.locator('#kae-chamber').evaluate(n=>getComputedStyle(n).backgroundImage),/mosslight-grotto\.svg/);
assert.equal(await page.evaluate(key=>localStorage.getItem(key),skinKey),null);
assert.match(await page.locator('.chamber-kae').getAttribute('src'),/kae_cutout\.webp/,'Background must not alter portrait');
await page.locator('#layout-close').click();
assert.equal(await page.locator('#kae-chamber').evaluate(n=>getComputedStyle(n).backgroundImage),originalRoom,'Closing preview restores original illustrated room');
assert.equal(await page.locator('#room-background').inputValue(),'');
// The main maintenance panel was hidden when the editor originally opened.
await page.locator('#hive-settings').click();
await page.locator('#open-layout').click();
// Ambient decoration cannot intercept taps and sits below the independent room objects.
assert.match(await page.locator('#kae-chamber').evaluate(n=>getComputedStyle(n,'::before').backgroundImage),/amber-vault-glow\.svg/);
assert.equal(await page.locator('#kae-chamber').evaluate(n=>getComputedStyle(n,'::before').pointerEvents),'none');
assert.deepEqual(await page.locator('#layout-slot option').allTextContents(),[
 'Cushion · Under Kae','Kae · Dragon','Behind · Throne','Left Lower · Table','Right · Display Case','Jewel · Owned treasure','Wall shelf','Display case · Interior shelf','Treasure chest','Gold coins','Minnie whiskers','Jeweled collar','Platinum crown','Scale Oil · Apothecary vial'
]);
assert.equal(await page.locator('.chamber-scale-oil').count(),1,'Scale Oil has one independent room node');
// Coins and whiskers are direct children of the room, with independently editable geometry.
for(const [slot,selector] of [['gold','.chamber-gold'],['whisker','.chamber-whisker']]){
 assert.equal(await page.locator(selector).evaluate(el=>el.parentElement?.id),'kae-chamber');
 await page.locator('#layout-slot').selectOption(slot);
 await page.locator('#layout-width').evaluate(el=>{el.value='30';el.dispatchEvent(new Event('input',{bubbles:true}));});
 assert.equal(await page.locator(selector).evaluate(el=>el.style.width),'30%');
 assert.equal(await page.locator('#chamber-generic-treasures').count(),0,'No shared treasure container');
 await page.locator('#layout-reset').click();
}
// Universal room controls target independent actual scene nodes, not inventory or purchases.
await page.locator('#layout-slot').selectOption('wall_shelf');
await page.locator('#layout-bottom').evaluate(el=>{el.value='55';el.dispatchEvent(new Event('input',{bubbles:true}));});
assert.equal(await page.locator('#chamber-wall-shelf').evaluate(el=>el.style.bottom),'55%');
assert.equal(await page.locator('#chamber-generic-treasures').count(),0,'Wall shelf is independent of individual items');
await page.locator('#layout-visible').uncheck();
assert.equal(await page.locator('#chamber-wall-shelf').evaluate(el=>el.classList.contains('room-layout-hidden')),true);
await page.locator('#layout-reset').click();
assert.equal(await page.locator('#chamber-wall-shelf').evaluate(el=>el.classList.contains('room-layout-hidden')),false);
assert.equal(await page.locator('#chamber-wall-shelf').evaluate(el=>el.style.bottom),'');
await page.locator('#layout-slot').selectOption('case_shelf');
await page.locator('#layout-width').evaluate(el=>{el.value='9';el.dispatchEvent(new Event('input',{bubbles:true}));});
assert.equal(await page.locator('#chamber-case-shelf').evaluate(el=>el.style.width),'9%');
assert.equal(await page.locator('#chamber-wall-shelf').evaluate(el=>el.style.width),'','Case shelf has independent dimensions');
await page.locator('#layout-slot').selectOption('shelf_jewel');
await page.locator('#layout-left').evaluate(el=>{el.value='50';el.dispatchEvent(new Event('input',{bubbles:true}));});
assert.equal(await page.locator('#chamber-jewel-owned').evaluate(el=>el.style.left),'50%','Owned jewel follows actual layout slot');
await page.locator('#layout-slot').selectOption('cushion');
assert.equal(await page.locator('#layout-width-value').textContent(),'47%');
await page.locator('#layout-width').evaluate(el=>{el.value='48';el.dispatchEvent(new Event('input',{bubbles:true}));});
assert.equal(await page.locator('.chamber-pillow').evaluate(el=>el.style.width),'48%');
assert.equal(await page.locator('#layout-width-value').textContent(),'48%');
assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('beehive:room-layout:v1:2ba0f2a9-8af0-41a1-9bc6-b7448bd0bc9b')).cushion.width),48);
await page.locator('#layout-slot').selectOption('kae');
assert.equal(await page.locator('#layout-height').inputValue(),'72','Dragon slot has distinct slider limits');
assert.equal(await page.locator('#layout-height').getAttribute('max'),'95');
await page.locator('#layout-left').evaluate(el=>{el.value='35';el.dispatchEvent(new Event('input',{bubbles:true}));});
assert.equal(await page.locator('.chamber-kae').evaluate(el=>el.style.left),'35%');
await page.locator('#layout-slot').selectOption('behind');
assert.equal(await page.locator('.chamber-throne').isVisible(),false,'Unowned throne stays hidden');
assert.equal(await page.locator('#layout-guide').isVisible(),true,'Invisible slots have guide outlines');
assert.equal(await page.locator('#layout-guide').evaluate(el=>getComputedStyle(el,'::after').content),'none','Guide has no text label obscuring artwork');
assert.equal(await page.locator('#layout-slot').inputValue(),'behind','Selected slot remains named in controls');
await page.locator('#layout-artwork option[value="throne_svg"]').waitFor({state:'attached'});
assert.deepEqual(await page.locator('#layout-artwork option').evaluateAll(nodes=>nodes.map(node=>node.value)),['','throne_svg','throne_css']);
await page.locator('#layout-artwork').selectOption('throne_svg');
assert.equal(await page.locator('.chamber-throne').isVisible(),true,'Unowned imperial SVG throne previews safely');
assert.match(await page.locator('.chamber-throne').evaluate(el=>getComputedStyle(el).backgroundImage),/ornate-throne-back\.svg/);
assert.equal(await page.locator('.chamber-throne').evaluate(el=>getComputedStyle(el).backgroundSize),'100% 100%','Decorative backrest stretches to the slot boundaries');
assert.equal(await page.locator('.chamber-throne').evaluate(el=>getComputedStyle(el).boxSizing),'border-box');
await page.locator('#layout-artwork').selectOption('throne_css');
assert.equal(await page.locator('.chamber-throne').evaluate(el=>el.classList.contains('preview-legacy')),true);
assert.match(await page.locator('.chamber-throne').evaluate(el=>getComputedStyle(el).backgroundImage),/linear-gradient/);
await page.locator('#layout-artwork').selectOption('throne_svg');
assert.equal(await page.locator('.chamber-throne').evaluate(el=>el.classList.contains('preview-legacy')),false,'SVG preview resets old CSS styling');
await page.locator('#layout-slot').selectOption('right');
assert.equal(await page.locator('.chamber-throne').isVisible(),false,'Changing slots restores unowned throne');
assert.equal(await page.locator('.chamber-throne').evaluate(el=>el.classList.contains('preview-legacy')),false);
assert.equal(await page.locator('#layout-artwork').inputValue(),'','Preview does not carry over to another slot');
assert.equal(await page.locator('.chamber-case').evaluate(el=>el.style.left),'','Default right-anchored case remains unchanged until edited');
await page.locator('#layout-left').evaluate(el=>{el.value='75';el.dispatchEvent(new Event('input',{bubbles:true}));});
assert.equal(await page.locator('.chamber-case').evaluate(el=>el.style.left),'75%');
assert.equal(await page.locator('.chamber-case').evaluate(el=>el.style.right),'auto');
assert.equal(await page.locator('.chamber-case').isVisible(),false);
await page.locator('#layout-artwork option[value="case_svg"]').waitFor({state:'attached'});
assert.deepEqual(await page.locator('#layout-artwork option').evaluateAll(nodes=>nodes.map(node=>node.value)),['','case_svg','case_css']);
await page.locator('#layout-artwork').selectOption('case_svg');
assert.equal(await page.locator('.chamber-case').isVisible(),true,'Right side previews unowned glass case');
assert.match(await page.locator('.chamber-case').evaluate(el=>getComputedStyle(el,'::after').backgroundImage),/wood-glass-display-case\.svg/);
assert.equal(await page.locator('.chamber-case').evaluate(el=>getComputedStyle(el).boxSizing),'border-box','SVG artwork stays within slot geometry');
assert.equal(await page.locator('.chamber-case-contents').evaluate(el=>getComputedStyle(el).zIndex),'1','Future jewels sit beneath foreground glass');
await page.locator('#layout-artwork').selectOption('case_css');
assert.equal(await page.locator('.chamber-case').evaluate(el=>el.classList.contains('preview-legacy')),true,'Legacy placeholder can still be compared');
assert.equal(await page.locator('.chamber-case').evaluate(el=>getComputedStyle(el,'::after').display),'none');
await page.locator('#layout-artwork').selectOption('');
assert.equal(await page.locator('.chamber-case').isVisible(),false,'Normal room mode restores owned-only display');
assert.equal(await page.locator('.chamber-case').evaluate(el=>el.classList.contains('preview-legacy')),false,'Legacy preview styling is cleaned up');
await page.locator('#layout-slot').selectOption('shelf_jewel');
await page.locator('#layout-artwork option[value="jewel_svg"]').waitFor({state:'attached'});
assert.deepEqual(await page.locator('#layout-artwork option').evaluateAll(nodes=>nodes.map(n=>n.value)),['','jewel_svg']);
assert.equal(await page.locator('#chamber-jewel-preview').isVisible(),false,'No unowned jewel appears by default');
await page.locator('#layout-artwork').selectOption('jewel_svg');
assert.equal(await page.locator('#chamber-jewel-preview').isVisible(),true,'Jewel is visible only for temporary preview');
assert.equal(await page.locator('#chamber-jewel-preview').evaluate(node=>getComputedStyle(node).zIndex),'2','Jewel is below the glass case in the scene');
assert.equal(await page.locator('.chamber-case').evaluate(node=>getComputedStyle(node).zIndex),'3','Glass case overlays jewel');
assert.equal(await page.locator('.chamber-case').evaluate(node=>getComputedStyle(node,'::after').zIndex),'2','Case foreground renders above its clear interior');
await page.locator('.chamber-case').evaluate(node=>node.classList.add('visible'));
assert.equal(await page.locator('.chamber-case').isVisible(),true,'Glass case can appear in front of temporary jewel');
assert.match(await page.locator('.chamber-case').evaluate(node=>getComputedStyle(node,'::after').backgroundImage),/wood-glass-display-case\.svg/);
await page.locator('.chamber-case').evaluate(node=>node.classList.remove('visible'));
assert.match(await page.locator('#chamber-jewel-preview').evaluate(el=>getComputedStyle(el).backgroundImage),/violet-jewel\.svg/);
await page.locator('#layout-width').evaluate(el=>{el.value='12';el.dispatchEvent(new Event('input',{bubbles:true}));});
assert.equal(await page.locator('#chamber-jewel-preview').evaluate(el=>el.style.width),'12%','Jewel placement uses real slot geometry');
assert.equal(await page.evaluate(()=>window.rewardPurchaseCalls),0,'Jewel preview never purchases inventory');
await page.locator('#layout-slot').selectOption('kae');
assert.equal(await page.locator('#chamber-jewel-preview').isVisible(),false,'Changing slots removes temporary jewel');
await page.locator('#layout-artwork').selectOption('kae_svg');
assert.match(await page.locator('.chamber-kae').getAttribute('src'),/assets\/kae\.svg/);
await page.locator('#layout-slot').selectOption('cushion');
assert.match(await page.locator('.chamber-kae').getAttribute('src'),/assets\/kae_cutout\.webp/,'Slot switch restores Kae');
assert.equal(await page.locator('.chamber-pillow').isVisible(),false);
await page.locator('#layout-artwork').selectOption('plum_cushion');
assert.equal(await page.locator('.chamber-pillow').isVisible(),true,'Unowned pillow previews safely');
assert.equal(await page.evaluate(()=>window.rewardPurchaseCalls),0,'Preview does not buy inventory');
assert.equal(await page.locator('#layout-width').inputValue(),'48','Switching slots preserves other geometry');
// Optional portrait choices come from the same verified art catalog, while the illustrated original stays default.
assert.equal(await page.locator('#kae-portrait').inputValue(),'');
await page.locator('#kae-portrait option[value="kae_smug"]').waitFor({state:'attached'});
assert.deepEqual(await page.locator('#kae-portrait option').evaluateAll(nodes=>nodes.map(n=>n.value)),
 ['','kae_svg','kae_smug','kae_skeptical','kae_intrigued']);
await page.locator('#kae-portrait').selectOption('kae_smug');
assert.match(await page.locator('.chamber-kae').getAttribute('src'),/kae-smug\.svg/);
assert.equal(await page.evaluate(()=>localStorage.getItem('beehive:kae-portrait:v1:2ba0f2a9-8af0-41a1-9bc6-b7448bd0bc9b')),'kae_smug');
await page.locator('#layout-slot').selectOption('kae');
await page.locator('#layout-artwork').selectOption('kae_intrigued');
assert.match(await page.locator('.chamber-kae').getAttribute('src'),/kae-intrigued\.svg/,'Temporary preview takes precedence');
await page.locator('#layout-slot').selectOption('cushion');
assert.match(await page.locator('.chamber-kae').getAttribute('src'),/kae-smug\.svg/,'Leaving preview restores saved chosen portrait');
await page.reload();
await page.locator('#game:not(.hidden)').waitFor();
assert.equal(await page.locator('.chamber-pillow').evaluate(el=>el.style.width),'48%');
assert.equal(await page.locator('.chamber-pillow').isVisible(),false,'Refresh removes temporary unowned art');
await page.waitForFunction(()=>document.querySelector('.chamber-kae')?.getAttribute('src')?.includes('kae-smug.svg'));
assert.match(await page.locator('.chamber-kae').getAttribute('src'),/kae-smug\.svg/,'Owner-selected portrait survives reload');
assert.equal(await page.locator('#kae-portrait').inputValue(),'kae_smug');
assert.equal(await page.locator('.chamber-kae').evaluate(el=>el.style.left),'35%');
assert.equal(await page.locator('.chamber-case').evaluate(el=>el.style.left),'75%');
assert.equal(await page.locator('#chamber-jewel-preview').isVisible(),false,'Reload discards temporary jewel');
assert.equal(await page.locator('#chamber-jewel-preview').evaluate(el=>el.style.width),'12%','Jewel geometry persists independently');
await page.locator('#hive-settings').click();
await page.locator('#open-layout').click();
await page.locator('#kae-portrait').selectOption('');
assert.match(await page.locator('.chamber-kae').getAttribute('src'),/kae_cutout\.webp/,'Restore original illustration without touching room layout');
assert.equal(await page.evaluate(()=>localStorage.getItem('beehive:kae-portrait:v1:2ba0f2a9-8af0-41a1-9bc6-b7448bd0bc9b')),'');
await page.locator('#layout-reset').click();
assert.equal(await page.locator('.chamber-pillow').evaluate(el=>el.style.width),'','Restoring removes the override and uses CSS defaults');
assert.equal(await page.locator('#layout-width-value').textContent(),'36%');
assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('beehive:room-layout:v1:2ba0f2a9-8af0-41a1-9bc6-b7448bd0bc9b')).cushion),null,'Explicit reset blocks old legacy calibration');
await page.locator('#layout-artwork').selectOption('plum_cushion');
assert.equal(await page.locator('.chamber-pillow').isVisible(),true);
await page.locator('#layout-close').click();
assert.equal(await page.locator('.chamber-pillow').isVisible(),false,'Close discards unowned art');
assert.equal(await page.locator('#layout-artwork').inputValue(),'');
assert.equal(await page.locator('#layout-guide').isVisible(),false);
assert.equal(await page.locator('#kaetap').evaluate(el=>el.classList.contains('layout-preview-sticky')),false);
await page.reload();
await page.locator('#game:not(.hidden)').waitFor();
assert.equal(await page.locator('.chamber-pillow').evaluate(el=>el.style.width),'','Legacy value must not reappear after reset');
// Property: Both belongs to either location, while Unassigned remains a separate value.
await page.locator('[data-filter="possibilities"]').click();
assert.deepEqual(await page.locator('#poss-new-property option').evaluateAll(nodes=>nodes.map(x=>x.value)),['','Florence','Williamsburg','Both']);
assert.deepEqual(await page.locator('#poss-property option').evaluateAll(nodes=>nodes.map(x=>x.value)),['','Florence','Williamsburg','Both','Unassigned']);
const titles=()=>page.locator('#poss-list .task strong').allTextContents();
assert.equal((await titles()).length,4);
await page.locator('#poss-property').selectOption('Florence');
assert.deepEqual((await titles()).sort(),['Florence stairs','Shared dishes']);
await page.locator('#poss-property').selectOption('Williamsburg');
assert.deepEqual((await titles()).sort(),['Shared dishes','Williamsburg porch']);
await page.locator('#poss-property').selectOption('Both');
assert.deepEqual(await titles(),['Shared dishes']);
await page.locator('#poss-property').selectOption('Unassigned');
assert.deepEqual(await titles(),['Undecided chore']);
await page.locator('#poss-property').selectOption('');
const bothRow=page.locator('#poss-list .task').filter({hasText:'Shared dishes'});
await bothRow.getByRole('button',{name:'Edit'}).click();
assert.deepEqual(await bothRow.locator('form select').first().locator('option').evaluateAll(nodes=>nodes.map(x=>x.value)),['','Florence','Williamsburg','Both']);
assert.equal(await bothRow.locator('form select').first().inputValue(),'Both');
await bothRow.getByRole('button',{name:'Close'}).click();
// Calibrate the reusable defaults directly; no task or coin mutation, even across refresh.
const stairsRow=page.locator('#poss-list .task').filter({hasText:'Florence stairs'});
const bothSize=bothRow.getByRole('combobox',{name:'Default size for Shared dishes'});
const stairsSize=stairsRow.getByRole('combobox',{name:'Default size for Florence stairs'});
assert.equal(await bothSize.inputValue(),'');
assert.match(await bothSize.locator('option[value=""]').textContent(),/Use ratings.*Tiny/);
const initialCounts=await page.evaluate(()=>({tasks:window.taskRows.length,ledger:JSON.stringify(window.ledgerRows)}));
await page.evaluate(()=>{window.holdCatalogWrite='both';window.holdCatalogRead=true;window.originalSizeControl=document.querySelector('[aria-label="Default size for Shared dishes"]')});
await bothSize.selectOption('large');
await page.waitForFunction(()=>!!window.releaseCatalogWrite);
assert.equal(await bothRow.getByRole('button',{name:'Add to Anytime'}).isDisabled(),true);
await stairsSize.selectOption('medium');
await stairsRow.getByRole('status').filter({hasText:'Saved'}).waitFor();
assert.equal(await bothRow.getByRole('status').textContent(),'Saving…');
assert.equal(await page.evaluate(()=>window.originalSizeControl.isConnected),true,'Independent save preserves existing row controls');
await page.locator('#refresh').click();
await page.waitForFunction(()=>!!window.releaseCatalogRead);
await page.evaluate(()=>{window.holdCatalogWrite=null;window.releaseCatalogWrite()});
await bothRow.getByRole('status').filter({hasText:'Saved'}).waitFor();
await page.evaluate(()=>{window.holdCatalogRead=false;window.releaseCatalogRead()});
await page.waitForFunction(()=>!window.originalSizeControl.isConnected&&document.querySelector('[aria-label="Default size for Shared dishes"]')?.value==='large');
assert.equal(await bothSize.inputValue(),'large');
assert.equal(await stairsSize.inputValue(),'medium');
assert.deepEqual(await page.evaluate(()=>({tasks:window.taskRows.length,ledger:JSON.stringify(window.ledgerRows)})),initialCounts);
const write=await page.evaluate(()=>window.catalogWrites.find(x=>x.patch.suggested_difficulty==='large'));
assert.deepEqual(write.filters,[['owner_id','2ba0f2a9-8af0-41a1-9bc6-b7448bd0bc9b'],['id','both'],['active',true],['suggested_difficulty',null]]);
assert.deepEqual(Object.keys(write.patch).sort(),['suggested_difficulty','updated_at']);
await page.evaluate(()=>{window.failCatalogWrite=true});
await bothSize.selectOption('ugh');
await bothRow.getByRole('status').filter({hasText:'Not saved'}).waitFor();
assert.equal(await bothSize.inputValue(),'large');
await page.reload();
await page.locator('#game:not(.hidden)').waitFor();
await page.locator('[data-filter="possibilities"]').click();
await bothSize.waitFor();
assert.equal(await bothSize.inputValue(),'large');
assert.equal(await stairsSize.inputValue(),'medium');
await bothRow.getByRole('button',{name:'Edit'}).click();
assert.equal(await bothRow.locator('form select').nth(1).inputValue(),'large');
await bothRow.locator('form textarea').fill('Updated metadata');
await bothRow.getByRole('button',{name:'Save',exact:true}).click();
await page.waitForFunction(()=>!document.querySelector('#poss-list form')&&window.catalogRows.find(x=>x.id==='both').notes==='Updated metadata');
assert.equal(await bothSize.inputValue(),'large');
await bothRow.getByRole('button',{name:'Add to Anytime'}).click();
await page.waitForFunction(()=>window.taskInserts.length===1&&document.querySelector('[data-filter="anytime"]')?.getAttribute('aria-pressed')==='true');
assert.equal(await page.evaluate(()=>window.taskInserts[0].difficulty),'large');
assert.equal(await page.evaluate(()=>window.taskInserts[0].reward_coins),9);
await page.locator('[data-filter="possibilities"]').click();
await bothSize.selectOption('');
await bothRow.getByRole('status').filter({hasText:'Saved'}).waitFor();
assert.equal(await page.evaluate(()=>window.catalogRows.find(x=>x.id==='both').suggested_difficulty),null);
assert.equal(await page.evaluate(()=>window.catalogRows.find(x=>x.id==='both').rating_tiny),3);
await page.locator('#tab-estate').click();
await page.waitForFunction(()=>document.querySelectorAll('#chatlog .chat-line').length===3);
await page.evaluate(()=>{window.chatRequests=[];const oldFetch=window.fetch;window.fetch=async(url,opts)=>{if(String(url).includes('/functions/v1/kae-chat')){const request=JSON.parse(opts.body);if(window.failChat)return {ok:false,json:async()=>({error:"Try again"})};window.chatRequests.push(request);window.chatRows.push({role:request.mode?'mochi':'user',content:request.mode?'You have summoned His Lordship.':request.message,created_at:'2026-11-07T08:02:00Z'});return {ok:true,json:async()=>({})}}return oldFetch(url,opts)}});
const composer=page.locator('#chattext');
assert.equal(await composer.evaluate(el=>el.tagName),'TEXTAREA');
assert.equal(await composer.getAttribute('maxlength'),'4000');
await composer.fill('x'.repeat(4000));
assert.equal((await composer.inputValue()).length,4000,'Composer accepts 4000 characters');
await composer.press('End');await composer.type('y');
assert.equal((await composer.inputValue()).length,4000,'Typing cannot exceed 4000 characters');
await composer.fill('');
await composer.fill('First paragraph');
const initialHeight=await composer.evaluate(el=>el.offsetHeight);
await composer.press('Enter');
await composer.type('Second paragraph');
assert.equal(await composer.inputValue(),'First paragraph\nSecond paragraph');
assert.equal(await page.evaluate(()=>window.chatRequests.length),0,'Enter must not submit chat');
const expandedHeight=await composer.evaluate(el=>el.offsetHeight);
assert.ok(expandedHeight>=initialHeight,'Composer must not shrink while adding lines');
await page.locator('#chat button[type="submit"]').click();
await page.waitForFunction(()=>window.chatRequests.length===1);
assert.equal(await page.evaluate(()=>window.chatRequests[0].message),'First paragraph\nSecond paragraph','Send preserves newline content');
await page.waitForFunction(()=>document.querySelector('#chattext').value==='');
await composer.fill('Keyboard shortcut works');
await composer.press('Control+Enter');
await page.waitForFunction(()=>window.chatRequests.length===2);
assert.equal(await page.evaluate(()=>window.chatRequests[1].message),'Keyboard shortcut works');
assert.equal(await composer.inputValue(),'');

assert.equal(await page.locator('#chatlog .chat-copy').count(),5,'All existing and newly sent messages have copy controls');
assert.equal(await page.getByRole('button',{name:'Copy your message'}).count(),3);
assert.equal(await page.getByRole('button',{name:'Copy Kae message'}).count(),2);
await page.evaluate(()=>{window.lastCopiedText=null;Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.lastCopiedText=text}}});});
await page.getByRole('button',{name:'Copy your message'}).first().click();
assert.equal(await page.evaluate(()=>window.lastCopiedText),'Can you read this?','Copy preserves user message');
assert.match(await page.getByRole('button',{name:'Copy your message'}).first().innerText(),/Copied/);
await page.getByRole('button',{name:'Copy Kae message'}).first().click();
assert.equal(await page.evaluate(()=>window.lastCopiedText),'Dragon decree:\nNo more paperwork. 🐉 *I insist.*','Copy preserves entire raw response');
assert.match(await page.getByRole('button',{name:'Copy Kae message'}).first().innerText(),/Copied/);
assert.match(await page.locator('#chatlog .chat-line').filter({hasText:'No more paperwork'}).innerText(),/No more paperwork/);

const kaeLine=page.locator('#chatlog .chat-line').filter({hasText:'No more paperwork'});
assert.equal(await kaeLine.locator('em').count(),1,'Historical Kae italics render');
assert.equal(await kaeLine.locator('em').innerText(),'I insist.');
const markdownLine=page.locator('#chatlog .chat-line').filter({hasText:'bad()'});
assert.equal(await markdownLine.locator('script').count(),0,'Chat markup must never create executable HTML');
assert.equal(await markdownLine.locator('em').count(),2);
assert.equal(await markdownLine.locator('strong').count(),3,'Includes speaker label and two formatted strong nodes');
assert.equal(await markdownLine.locator('s').count(),1);
assert.equal(await markdownLine.locator('code').count(),1);
const markdownText=await markdownLine.innerText();
assert.ok(markdownText.includes('*literal*'),'Escaped stars remain literal');
assert.ok(markdownText.includes('<script>bad()</script>'),'Angle brackets stay text');

const fileInput=page.locator('#chat-file');
const sample={name:'sample.png',mimeType:'image/png',buffer:await page.evaluate(()=>{
 const c=document.createElement('canvas');c.width=2400;c.height=1200;
 c.getContext('2d').fillRect(0,0,600,300);
 return c.toDataURL().split(',')[1];
}).then(data=>Buffer.from(data,'base64'))};
await fileInput.setInputFiles({name:'bad.pdf',mimeType:'application/pdf',buffer:Buffer.from('bad')});
await page.getByText('Choose JPEG, PNG, WebP or a .txt file.').waitFor();
await fileInput.setInputFiles({name:'big.txt',mimeType:'text/plain',buffer:Buffer.alloc(8193)});
await page.getByText('Choose a text file up to 8 KB.').waitFor();
await fileInput.setInputFiles({name:'small.txt',mimeType:'text/plain',buffer:Buffer.from('dragon')});
await page.locator('#chat-note').getByText('dragon').or(page.locator('#chat-note:text-is("dragon")')).first().waitFor();
await page.locator('#chat-remove').click();
assert.equal(await composer.evaluate(e=>e.required),true);
const chooser=page.waitForEvent('filechooser');
await page.locator('#chat-add').click();
await (await chooser).setFiles(sample);
await page.waitForFunction(()=>document.querySelector('#chat-photo').naturalWidth===1600);
await page.evaluate(()=>window.failChat=true);
await page.locator('#chat button').click();
await page.getByText(/Try again.*retrying/).waitFor();
assert.ok(await page.locator('#chat-photo').isVisible());
await page.evaluate(()=>window.failChat=false);
await page.locator('#chat button').click();
await page.locator('#chat-preview').waitFor({state:'hidden'});
const sent=await page.evaluate(()=>window.chatRequests.at(-1));
assert.equal(sent.message,'');
const {attachmentTurn}=await import('../supabase/functions/kae-chat/attachment.js');
assert.equal(attachmentTurn(sent.attachment,'').content[1].image_url.url,sent.attachment.url);
await composer.fill('Which corner?');
await page.locator('#chat button').click();
await page.waitForFunction(()=>window.chatRequests.at(-1).message==='Which corner?');
assert.deepEqual(await page.evaluate(()=>window.chatRequests.at(-1)),{message:'Which corner?'});

const requestsBeforeChamberTap=await page.evaluate(()=>window.chatRequests.length);
const historyBeforeChamberTap=await page.locator('#chatlog .chat-line').allTextContents();
await page.locator('#kaetap').click();
assert.equal(await page.evaluate(()=>window.chatRequests.length),requestsBeforeChamberTap,'Chamber tap must not send a Chat request');
assert.deepEqual(await page.locator('#chatlog .chat-line').allTextContents(),historyBeforeChamberTap,'Chamber tap leaves the saved Chat history alone');

await page.locator('#tab-tasks').click();
await page.locator('[data-filter="completed"]').click();
await page.waitForFunction(()=>document.querySelectorAll('#tasks .task').length===5);
const completedTitles=()=>page.locator('#tasks .task strong').allTextContents();
assert.deepEqual(await completedTitles(),['Recently finished','Earlier finished, edited later','Cancelled item','Deferred item','Legacy completion']);
const renderedDetails=await page.locator('#tasks .task small').allTextContents();
const expectedCompletedDate=await page.evaluate(()=>new Date('2026-11-06T18:00:00Z').toLocaleString());
const hiddenScheduledDate=await page.evaluate(()=>new Date('2026-12-25T12:00:00Z').toLocaleString());
assert.ok(renderedDetails[0].includes(expectedCompletedDate),'Completed view must show actual completion time');
assert.ok(!renderedDetails[0].includes(hiddenScheduledDate),'Completed view must hide scheduled due date');
assert.ok(renderedDetails[4].includes('Completion time unavailable'),'Legacy completion must not fabricate a date');
assert.ok(!renderedDetails[2].includes('Someday')&&!renderedDetails[3].includes('Someday'),'Other closed statuses must not show scheduled placeholders');

await page.locator('#tasks .task').first().getByRole('button',{name:'Undo'}).click();
await page.waitForFunction(()=>document.querySelectorAll('#tasks .task').length===4);
assert.deepEqual(await completedTitles(),['Earlier finished, edited later','Cancelled item','Deferred item','Legacy completion']);
await page.evaluate(()=>{const t=window.taskRows.find(x=>x.id==='recent');t.status='completed';t.completed_at='2026-11-07T23:30:00Z';t.updated_at=t.completed_at;});
await page.locator('#refresh').click();
await page.locator('[data-filter="completed"]').click();
await page.waitForFunction(()=>document.querySelectorAll('#tasks .task').length===5);
assert.deepEqual(await completedTitles(),['Recently finished','Earlier finished, edited later','Cancelled item','Deferred item','Legacy completion']);
await page.locator('#tab-play').click();await page.waitForFunction(()=>document.querySelector('#open-sudoku').disabled);
assert.equal(await page.locator('#open-sudoku').isVisible(),false);assert.equal(await page.locator('#open-wordle').isVisible(),true);
await page.evaluate(()=>window.registryRows=[]);await page.locator('#tab-tasks').click();await page.locator('#tab-play').click();await page.waitForFunction(()=>!document.querySelector('#open-sudoku').disabled);
assert.equal(await page.locator('#open-sudoku').isVisible(),true);await page.locator('#open-sudoku').click();assert.equal(await page.locator('#play-sudoku').isVisible(),true);
await page.evaluate(()=>{window.registryRows=[{game_key:'sudoku',enabled:false}];document.dispatchEvent(new Event('visibilitychange'));});await page.waitForFunction(()=>document.querySelector('#open-sudoku').disabled);
assert.equal(await page.locator('#play-library').isVisible(),true);assert.equal(await page.locator('#play-sudoku').isVisible(),false);
await page.evaluate(()=>{window.registryError=true;document.dispatchEvent(new Event('visibilitychange'));});await page.waitForFunction(()=>document.querySelector('#game-registry-status').textContent.includes('could not refresh'));
assert.equal(await page.locator('#open-sudoku').isVisible(),false);
// Kaedoku uses the actual Play tab and generates locally without calling a server.
await page.evaluate(()=>{window.originalKaeRandom=Math.random;Math.random=()=>0.1;});
await page.locator('#open-kaedoku').click();
await page.locator('#kaedoku-grid [data-cell="48"]').waitFor();await page.locator('#kaedoku-new:enabled').waitFor();
await page.evaluate(()=>{Math.random=window.originalKaeRandom;});
assert.equal(await page.locator('#play-kaedoku').isVisible(),true);
assert.equal(await page.locator('#kaedoku-grid .kaedoku-cell').count(),49);
const kaedokuCell=page.locator('#kaedoku-grid [data-cell="0"]');
await kaedokuCell.click();assert.equal(await kaedokuCell.getAttribute('data-mark'),'1');
await kaedokuCell.click();assert.equal(await kaedokuCell.getAttribute('data-mark'),'2');
await kaedokuCell.click();assert.equal(await kaedokuCell.getAttribute('data-mark'),'0');
await page.locator('#kaedoku-undo').click();assert.equal(await kaedokuCell.getAttribute('data-mark'),'2');
await page.locator('#kaedoku-undo').click();assert.equal(await kaedokuCell.getAttribute('data-mark'),'1');
// A fast stroke should fill all traversed empty cells, preserve dragons and undo as a unit.
const kCell=i=>page.locator('#kaedoku-grid [data-cell="'+i+'"]');
await kCell(2).click();await kCell(2).click();
const startBox=await kCell(1).boundingBox(),endBox=await kCell(5).boundingBox();
await page.mouse.move(startBox.x+startBox.width/2,startBox.y+startBox.height/2);
await page.mouse.down();
await page.mouse.move(endBox.x+endBox.width/2,endBox.y+endBox.height/2);
await page.mouse.up();
for(const i of [0,1,3,4,5])assert.equal(await kCell(i).getAttribute('data-mark'),'1');
assert.equal(await kCell(2).getAttribute('data-mark'),'2');
// Start on an X to erase an entire stroke, including crossed Xs but not dragons.
const eraseStart=await kCell(0).boundingBox(),eraseEnd=await kCell(6).boundingBox();
await page.mouse.move(eraseStart.x+eraseStart.width/2,eraseStart.y+eraseStart.height/2);
await page.mouse.down();await page.mouse.move(eraseEnd.x+eraseEnd.width/2,eraseEnd.y+eraseEnd.height/2);await page.mouse.up();
for(const i of [0,1,3,4,5,6])assert.equal(await kCell(i).getAttribute('data-mark'),'0');
assert.equal(await kCell(2).getAttribute('data-mark'),'2');
await page.locator('#kaedoku-undo').click();
for(const i of [0,1,3,4,5])assert.equal(await kCell(i).getAttribute('data-mark'),'1');
await page.locator('#kaedoku-undo').click();
for(const i of [1,3,4,5])assert.equal(await kCell(i).getAttribute('data-mark'),'0');
assert.equal(await kCell(2).getAttribute('data-mark'),'2');
await page.locator('#kaedoku-undo').click();await page.locator('#kaedoku-undo').click();
assert.equal(await kCell(2).getAttribute('data-mark'),'0');
// Real Chromium touch input in the narrow fixture, including tap cycles and drag.
if(viewport.width<500){
 const cdp=await ctx.newCDPSession(page);
 const point=async i=>{const b=await kCell(i).boundingBox();return {x:b.x+b.width/2,y:b.y+b.height/2};};
 const touch=async(type,p)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:p?[p]:[]});
 for(const mark of ['1','2','0']){
  await touch('touchStart',await point(7));await touch('touchEnd');
  assert.equal(await kCell(7).getAttribute('data-mark'),mark);
 }
 await touch('touchStart',await point(7));await touch('touchMove',await point(11));await touch('touchEnd');
 for(let i=7;i<=11;i++)assert.equal(await kCell(i).getAttribute('data-mark'),'1');
 await touch('touchStart',await point(7));await touch('touchMove',await point(12));await touch('touchEnd');
 for(let i=7;i<=12;i++)assert.equal(await kCell(i).getAttribute('data-mark'),'0');
 await page.locator('#kaedoku-undo').click();
 for(let i=7;i<=11;i++)assert.equal(await kCell(i).getAttribute('data-mark'),'1');
 await page.locator('#kaedoku-undo').click();
 for(let i=7;i<=11;i++)assert.equal(await kCell(i).getAttribute('data-mark'),'0');
 // Restore the history as well as the visible board before testing resume/new puzzle.
 for(let i=0;i<3;i++)await page.locator('#kaedoku-undo').click();
 assert.equal(await kCell(7).getAttribute('data-mark'),'0');
 await cdp.detach();
}
await kCell(6).focus();await page.keyboard.press('Space');assert.equal(await kCell(6).getAttribute('data-mark'),'1');
await page.locator('#kaedoku-undo').click();
await page.locator('#back-kaedoku').click();await page.locator('#open-kaedoku').click();
assert.equal(await kaedokuCell.getAttribute('data-mark'),'1');
const layoutBeforeReset=await page.locator('#kaedoku-grid .kaedoku-cell').evaluateAll(nodes=>nodes.map(n=>n.dataset.region));
const gradeBeforeReset=await page.locator('#kaedoku-difficulty').innerText();
await kCell(2).click();await kCell(2).click();
const marksBeforeReset=await page.locator('#kaedoku-grid .kaedoku-cell').evaluateAll(nodes=>nodes.map(n=>n.dataset.mark));
await page.locator('#kaedoku-reset').click();
assert.equal(await page.locator('#kaedoku-grid [data-mark]:not([data-mark="0"])').count(),0);
assert.deepEqual(await page.locator('#kaedoku-grid .kaedoku-cell').evaluateAll(nodes=>nodes.map(n=>n.dataset.region)),layoutBeforeReset,'Reset must preserve puzzle');
assert.equal(await page.locator('#kaedoku-difficulty').innerText(),gradeBeforeReset);
assert.equal(await page.locator('#kaedoku-reset').isDisabled(),true);
await page.locator('#back-kaedoku').click();await page.locator('#open-kaedoku').click();
assert.equal(await page.locator('#kaedoku-grid [data-mark]:not([data-mark="0"])').count(),0);
await page.locator('#kaedoku-undo').click();
assert.deepEqual(await page.locator('#kaedoku-grid .kaedoku-cell').evaluateAll(nodes=>nodes.map(n=>n.dataset.mark)),marksBeforeReset,'Undo restores entire reset');
await page.locator('#kaedoku-undo').click();await page.locator('#kaedoku-undo').click();await page.locator('#kaedoku-undo').click();
assert.equal(await page.locator('#kaedoku-grid [data-mark]:not([data-mark="0"])').count(),0);
await page.locator('#kaedoku-size').selectOption('9');
// Deterministically choose the hard band and check the visible grade.
await page.evaluate(()=>{window.originalKaeRandom=Math.random;let i=0;Math.random=()=>i++===0?0.4:20261226/4294967296;});
await page.locator('#kaedoku-new').click();
await page.locator('#kaedoku-grid [data-cell="80"]').waitFor();await page.locator('#kaedoku-new:enabled').waitFor();
await page.evaluate(()=>{Math.random=window.originalKaeRandom;});
assert.equal(await page.locator('#kaedoku-grid .kaedoku-cell').count(),81);
assert.equal(await page.locator('#kaedoku-difficulty').innerText(),'Difficulty: Hard');
assert.equal(await page.evaluate(()=>{const k=Object.keys(localStorage).find(k=>k.startsWith('beehive.kaedoku.v1.')&&!k.endsWith('.meta'));return !!JSON.parse(localStorage.getItem(k)).generated;}),true,'Hard puzzle should be freshly generated');
assert.ok(await page.locator('#kaedoku-grid').evaluate(node=>node.getBoundingClientRect().right<=window.innerWidth),'Kaedoku must not overflow the viewport');
const beforeHints=await page.locator('#kaedoku-grid .kaedoku-cell').evaluateAll(nodes=>nodes.map(n=>n.dataset.mark));
const earnKaedokuHelp=async kind=>{
 await page.locator('#kaedoku-'+kind).click();
 await page.locator('#kaedoku-task-unlock').waitFor({state:'visible'});
 await page.locator('#kaedoku-task-unlock').click();
 await page.locator('#kaedoku-confirm-buy').click();
 await page.locator('#kaedoku-assistance').waitFor({state:'hidden'});
};
await earnKaedokuHelp('hint');
assert.ok((await page.locator('#kaedoku-hint-text').innerText()).length);
assert.ok(await page.locator('#kaedoku-grid [data-proof]').count());
const earnedCount=(await exchangeCalls('kaedoku_assistance')).length;
await page.locator('#kaedoku-close-hint').click();
await page.locator('#kaedoku-hint').click();
assert.equal(await page.locator('#kaedoku-proof').isVisible(),true);
assert.equal((await exchangeCalls('kaedoku_assistance')).length,earnedCount,'Reopening same proof is free');

assert.deepEqual(await page.locator('#kaedoku-grid .kaedoku-cell').evaluateAll(nodes=>nodes.map(n=>n.dataset.mark)),beforeHints,'Preview never changes marks');
await page.locator('#kaedoku-apply-hint').click();
assert.notDeepEqual(await page.locator('#kaedoku-grid .kaedoku-cell').evaluateAll(nodes=>nodes.map(n=>n.dataset.mark)),beforeHints,'Apply makes the actual deduction');
await page.locator('#kaedoku-undo').click();
assert.deepEqual(await page.locator('#kaedoku-grid .kaedoku-cell').evaluateAll(nodes=>nodes.map(n=>n.dataset.mark)),beforeHints,'Hint is one undoable move');
// Hypothesis mode has its own undo history, keeps changed/erased marks visible,
// and preserves the checkpoint when leaving and returning to the puzzle.
await kCell(0).click();
await earnKaedokuHelp('try');
assert.equal(await page.locator('#kaedoku-undo').isDisabled(),true);
await kCell(0).click();await kCell(0).click();await kCell(1).click();
assert.equal(await kCell(0).getAttribute('data-mark'),'0');
assert.equal(await kCell(0).getAttribute('data-provisional'),'true');
assert.equal(await kCell(1).getAttribute('data-provisional'),'true');
assert.equal(await kCell(2).getAttribute('data-provisional'),null);
await page.locator('#kaedoku-undo').click();
assert.equal(await kCell(1).getAttribute('data-provisional'),null);
await page.reload();await page.locator('#game:not(.hidden)').waitFor();
await page.locator('#tab-play').click();await page.locator('#open-kaedoku').click();
assert.equal(await kCell(0).getAttribute('data-provisional'),'true');
await page.locator('#kaedoku-discard').click();
assert.equal(await kCell(0).getAttribute('data-mark'),'1');
assert.equal(await page.locator('#kaedoku-grid [data-provisional]').count(),0);
await page.locator('#kaedoku-undo').click();
assert.equal(await kCell(0).getAttribute('data-mark'),'0');
await earnKaedokuHelp('try');
await kCell(0).click();await kCell(1).click();
await page.locator('#kaedoku-keep').click();
assert.equal(await page.locator('#kaedoku-grid [data-provisional]').count(),0);
assert.equal(await kCell(0).getAttribute('data-mark'),'1');
await page.locator('#kaedoku-undo').click();
assert.equal(await page.locator('#kaedoku-grid [data-mark]:not([data-mark="0"])').count(),0);
const actualSolution=await page.evaluate(async()=>{const {solve}=await import('./js/kaedoku.js');const regions=[...document.querySelectorAll('#kaedoku-grid .kaedoku-cell')].map(n=>Number(n.dataset.region));return solve(9,regions)[0];});
await earnKaedokuHelp('try');
for(const i of actualSolution){await kCell(i).click();await kCell(i).click();}
assert.match(await page.locator('#kaedoku-progress').innerText(),/This possibility solves/);
assert.equal(await page.evaluate(()=>window.kaedokuClaims.length),0,'Provisional solutions do not award coins');
await page.locator('#kaedoku-discard').click();
assert.equal(await page.locator('#kaedoku-grid [data-mark]:not([data-mark="0"])').count(),0);
await earnKaedokuHelp('try');
for(const i of actualSolution){await kCell(i).click();await kCell(i).click();}
await page.locator('#kaedoku-keep').click();
await page.waitForFunction(()=>document.querySelector('#kaedoku-reward').textContent.includes('2 🪙'));
assert.match(await page.locator('#kaedoku-progress').innerText(),/All dragons settled/);
assert.equal(await page.evaluate(()=>window.kaedokuClaims.length),1);
await page.locator('#kaedoku-undo').click();
for(const i of actualSolution){await kCell(i).click();await kCell(i).click();}
assert.equal(await page.evaluate(()=>window.kaedokuClaims.length),1,'Re-solving does not duplicate the achievement');
await page.locator('#kaedoku-reset').click();assert.equal(await page.locator('#kaedoku-grid [data-mark]:not([data-mark="0"])').count(),0);
await page.locator('#kaedoku-undo').click();assert.match(await page.locator('#kaedoku-progress').innerText(),/All dragons settled/);
assert.equal(await page.evaluate(()=>window.kaedokuClaims.length),1,'Resetting a completed board cannot duplicate the award');
// Simulate a timed-out worker and a nearly exhausted saved deck. A fallback
// must be a sufficiently different puzzle at the requested tier or above.
const fallback=await page.evaluate(async()=>{
 const {puzzleBank,puzzleGrades}=await import('./js/kaedoku-puzzles.js');
 const {hasBalancedTerritories,isFreshLayout}=await import('./js/kaedoku-generate.js');
 const key=Object.keys(localStorage).find(k=>k.startsWith('beehive.kaedoku.v1.')&&k.endsWith('.meta'));
 const meta=JSON.parse(localStorage.getItem(key)),s=JSON.parse(localStorage.getItem(key.slice(0,-5)));
 const current=s.generated.layout;
 const index=puzzleGrades[9].findIndex((g,i)=>g==='hard'&&hasBalancedTerritories(9,puzzleBank[9][i])&&isFreshLayout(9,puzzleBank[9][i],[current]));
 if(index<0)throw Error('No suitable fallback fixture');
 meta.seen[9]=puzzleBank[9].map((_,i)=>i).filter(i=>i!==index);meta.recent[9]=[current];
 localStorage.setItem(key,JSON.stringify(meta));
 return {key,index,layout:puzzleBank[9][index],claimed:meta.claimed};
});
await page.reload();await page.locator('#game:not(.hidden)').waitFor();
await page.locator('#tab-play').click();await page.locator('#open-kaedoku').click();
await page.evaluate(()=>{
 window.savedWorker=window.Worker;window.originalKaeRandom=Math.random;Math.random=()=>.4;
 window.Worker=class{postMessage(){this.timer=setTimeout(()=>this.onmessage({data:null}),1000)}terminate(){clearTimeout(this.timer)}};
});
await page.locator('#kaedoku-new').click();
await page.locator('.kaedoku-search-dragon').waitFor({state:'visible'});
assert.equal(await page.locator('.kaedoku-search-dragon').getAttribute('aria-hidden'),'true');
assert.equal(await page.locator('#kaedoku-grid').getAttribute('aria-busy'),'true');
assert.equal(await page.locator('.kaedoku-search-dragon').evaluate(el=>getComputedStyle(el).animationName),'kaedoku-inspector');
await page.emulateMedia({reducedMotion:'reduce'});
assert.equal(await page.locator('.kaedoku-search-dragon').evaluate(el=>getComputedStyle(el).animationName),'none');
await page.emulateMedia({reducedMotion:'no-preference'});
await page.locator('#kaedoku-new:enabled').waitFor();
assert.equal(await page.locator('#kaedoku-grid .kaedoku-cell').evaluateAll(nodes=>nodes.map(n=>n.dataset.region).join('')),fallback.layout);
assert.equal(await page.locator('#kaedoku-difficulty').innerText(),'Difficulty: Hard');
assert.equal(await page.locator('.kaedoku-search-dragon').count(),0);
assert.deepEqual(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)).claimed,fallback.key),fallback.claimed,'Fallback preserves achievement receipts');
// Exhaust every safe Hard/Fiendish fallback with recent references. The
// current puzzle must remain byte-identical, not be replaced by an Easy one.
const retained=await page.evaluate(async key=>{
 const {puzzleBank,puzzleGrades}=await import('./js/kaedoku-puzzles.js');
 const {hasBalancedTerritories}=await import('./js/kaedoku-generate.js');
 const meta=JSON.parse(localStorage.getItem(key));meta.recent[9]=puzzleBank[9].filter((b,i)=>['hard','fiendish'].includes(puzzleGrades[9][i])&&hasBalancedTerritories(9,b));
 localStorage.setItem(key,JSON.stringify(meta));return localStorage.getItem(key.slice(0,-5));
},fallback.key);
await page.reload();await page.locator('#game:not(.hidden)').waitFor();await page.locator('#tab-play').click();await page.locator('#open-kaedoku').click();
await page.evaluate(()=>{window.savedWorker=window.Worker;window.originalKaeRandom=Math.random;Math.random=()=>.4;window.Worker=function(){throw Error('Worker unavailable');};});
await page.locator('#kaedoku-new').click();await page.locator('#kaedoku-new:enabled').waitFor();
assert.match(await page.locator('#kaedoku-generation').innerText(),/couldn’t find a fresh territory/);
assert.equal(await page.evaluate(key=>localStorage.getItem(key.slice(0,-5)),fallback.key),retained);
await page.evaluate(()=>{window.Worker=window.savedWorker;Math.random=window.originalKaeRandom;});


// Draw a real advanced board through the same worker and phone/desktop UI.
// The shared legacy achievement validator must still accept it as Fiendish.
for(const [draw,label,seed] of [[.96,'Diabolical',908178],[.85,'Nefarious',405264]]){
 await page.evaluate(({draw,seed})=>{window.originalKaeRandom=Math.random;let i=0;Math.random=()=>i++===0?draw:seed/4294967296;},{draw,seed});
 await page.locator('#kaedoku-new').click();await page.locator('#kaedoku-new:enabled').waitFor({timeout:15000});
 await page.evaluate(()=>{Math.random=window.originalKaeRandom;});
 assert.equal(await page.locator('#kaedoku-difficulty').innerText(),'Difficulty: '+label);
 const advancedKey=await page.evaluate(()=>Object.keys(localStorage).find(k=>k.startsWith('beehive.kaedoku.v1.')&&!k.endsWith('.meta')));
 const advanced=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),advancedKey);
 assert.equal(advanced.generated.tier,'fiendish');
 assert.equal(advanced.generated.challengeTier,label.toLowerCase());
 assert.equal(await page.locator('#kaedoku-assistance').isVisible(),false,'New board stays free');
 await page.reload();await page.locator('#game:not(.hidden)').waitFor();await page.locator('#tab-play').click();await page.locator('#open-kaedoku').click();
 assert.equal(await page.locator('#kaedoku-difficulty').innerText(),'Difficulty: '+label);
 assert.equal(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)).generated.id,advancedKey),advanced.generated.id);
 if(label==='Diabolical'){
  const solution=await page.evaluate(async()=>{const {solve}=await import('./js/kaedoku.js');return solve(9,[...document.querySelectorAll('#kaedoku-grid .kaedoku-cell')].map(n=>Number(n.dataset.region)))[0];});
  for(const i of solution){await kCell(i).click();await kCell(i).click();}
  await page.waitForFunction(()=>document.querySelector('#kaedoku-reward').textContent.includes('5 🪙'));
  assert.match(await page.locator('#kaedoku-progress').innerText(),/Diabolical conquered/);
 }
}


const beforeRelax=await page.locator('#kaedoku-difficulty').innerText();
await page.locator('#kaedoku-mode').click();
assert.equal(await page.locator('#kaedoku-mode').getAttribute('aria-pressed'),'true');
assert.equal(await page.locator('#kaedoku-difficulty').innerText(),beforeRelax,'Mode does not replace the current puzzle');
await page.reload();await page.locator('#game:not(.hidden)').waitFor();await page.locator('#tab-play').click();await page.locator('#open-kaedoku').click();
assert.equal(await page.locator('#kaedoku-mode').getAttribute('aria-pressed'),'true');
await page.evaluate(()=>{window.originalKaeRandom=Math.random;let i=0;Math.random=()=>i++===0?.85:20261226/4294967296;});
await page.locator('#kaedoku-new').click();await page.locator('#kaedoku-new:enabled').waitFor({timeout:15000});
await page.evaluate(()=>{Math.random=window.originalKaeRandom;});
assert.ok(['Difficulty: Moderate','Difficulty: Easy'].includes(await page.locator('#kaedoku-difficulty').innerText()),'Relaxing draw cannot be Nefarious despite the .85 draw');
await page.locator('#kaedoku-mode').click();assert.equal(await page.locator('#kaedoku-mode').getAttribute('aria-pressed'),'false');


// Real 11×11 worker generation, actual palette and touch interactions through reload.
await page.locator('#kaedoku-size').selectOption('11');
await page.evaluate(()=>{window.originalKaeRandom=Math.random;let i=0;Math.random=()=>i++===0?.4:(20261226+2*32197)/4294967296;});
await page.locator('#kaedoku-new').click();await page.locator('#kaedoku-grid [data-cell="120"]').waitFor({timeout:15000});
await page.locator('#kaedoku-new:enabled').waitFor({timeout:15000});
await page.evaluate(()=>{Math.random=window.originalKaeRandom;});
assert.equal(await page.locator('#kaedoku-difficulty').innerText(),'Difficulty: Hard');
assert.equal(await page.locator('#kaedoku-grid .kaedoku-cell').count(),121);
await page.evaluate(()=>{document.documentElement.dataset.theme='dark';});
const colors11=await page.locator('#kaedoku-grid .kaedoku-cell').evaluateAll(nodes=>[...new Set(nodes.map(n=>getComputedStyle(n).backgroundColor))]);
assert.equal(colors11.length,11);assert.ok(!colors11.includes('rgba(0, 0, 0, 0)'));
assert.ok(await page.locator('#kaedoku-grid').evaluate(el=>el.getBoundingClientRect().right<=innerWidth));
const last=kCell(120);await last.click();assert.equal(await last.getAttribute('data-mark'),'1');
await page.reload();await page.locator('#game:not(.hidden)').waitFor();await page.locator('#tab-play').click();await page.locator('#open-kaedoku').click();
assert.equal(await page.locator('#kaedoku-size').inputValue(),'11');assert.equal(await last.getAttribute('data-mark'),'1');
assert.deepEqual(await page.locator('#kaedoku-grid .kaedoku-cell').evaluateAll(nodes=>[...new Set(nodes.map(n=>getComputedStyle(n).backgroundColor))]),colors11);
await page.locator('#kaedoku-undo').click();assert.equal(await last.getAttribute('data-mark'),'0');
const sol11=await page.evaluate(async()=>{const {solve}=await import('./js/kaedoku.js');return solve(11,[...document.querySelectorAll('#kaedoku-grid .kaedoku-cell')].map(n=>Number(n.dataset.region)))[0];});
for(const i of sol11){await kCell(i).click();await kCell(i).click();}
await page.waitForFunction(()=>document.querySelector('#kaedoku-reward').textContent.includes('2 🪙'));
assert.match(await page.locator('#kaedoku-progress').innerText(),/All dragons settled/);
await page.locator('#kaedoku-size').selectOption('9');
assert.equal(await page.locator('#kaedoku-size').inputValue(),'9');
await page.locator('#back-kaedoku').click();
// Original hex cave: mobile/dark six-neighbor geometry, local save, actual loss and task-funded rescue.
await page.locator('#open-hex-wumpus').click();
await page.locator('#hex-hunt-mode').selectOption('normal');
await page.locator('#hex-hunt-new').click();
assert.equal(await page.locator('#hex-hunt-board .hex-hunt-cell').count(),169);
assert.equal(await page.locator('#hex-hunt-board .hex-hunt-cell[data-adjacent="true"]').count(),6);
assert.ok(await page.locator('#hex-hunt-board').evaluate(e=>e.getBoundingClientRect().right<=innerWidth&&e.getBoundingClientRect().height>150));
const huntState=()=>page.evaluate(()=>JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k=>k.startsWith('beehive.hex-wumpus.v1.')))).state);
const firstHunt=await huntState();
const caveBoard=page.locator('#hex-hunt-board'),caveWorld=page.locator('.hex-hunt-world');
const initialCamera=await caveWorld.evaluate(e=>e.style.transform);
await caveBoard.scrollIntoViewIfNeeded();const caveBox=await caveBoard.boundingBox(),px=caveBox.x+caveBox.width/2,py=caveBox.y+caveBox.height/2;
if(viewport.width<500){
 const touch=await ctx.newCDPSession(page);
 await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:px,y:py}]});
 await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:px+90,y:py+35}]});
 await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await touch.detach();
}else{await page.mouse.move(px,py);await page.mouse.down();await page.mouse.move(px+90,py+35,{steps:4});await page.mouse.up();}
assert.notEqual(await caveWorld.evaluate(e=>e.style.transform),initialCamera);
assert.deepEqual(await huntState(),firstHunt,'Panning must not move the player');
await page.locator('#hex-hunt-center').click();
assert.equal(await caveWorld.evaluate(e=>e.style.transform),initialCamera);
const missTarget=['1,0','1,-1','0,-1','-1,0','-1,1','0,1'].find(k=>k!==firstHunt.wumpus);
await page.reload();await page.locator('#game:not(.hidden)').waitFor();await page.locator('#tab-play').click();await page.locator('#open-hex-wumpus').click();
assert.deepEqual(await huntState(),firstHunt);
for(let i=0;i<3;i++){
 await page.locator('#hex-hunt-aim').click();await page.locator('#hex-hunt-board [data-cell="'+missTarget+'"]').click();
 await page.locator('#hex-hunt-fire').click();
}
const lostHunt=await huntState();assert.equal(lostHunt.status,'lost');
await page.locator('#hex-hunt-rescue').click();await page.locator('#hex-hunt-task-unlock').waitFor();
await page.locator('#hex-hunt-task-unlock').click();await page.locator('#hex-hunt-confirm-buy').click();
await page.waitForFunction(()=>document.querySelector('#hex-hunt-board').dataset.state==='playing');
const savedHunt=await huntState();assert.notEqual(savedHunt.at,lostHunt.at);assert.notEqual(savedHunt.wumpus,lostHunt.wumpus);
assert.deepEqual(savedHunt.pits,lostHunt.pits);assert.deepEqual(savedHunt.bats,lostHunt.bats);
assert.equal(savedHunt.visited[lostHunt.at].smell,null);assert.equal(savedHunt.arrows,3);
assert.ok(await page.locator('#hex-hunt-board .hex-hunt-cell[data-current="true"]').evaluate(e=>{const b=e.getBoundingClientRect(),p=e.closest('#hex-hunt-board').getBoundingClientRect();return Math.abs(b.x+b.width/2-(p.x+p.width/2))<3&&Math.abs(b.y+b.height/2-(p.y+p.height/2))<3;}));
const currentCaveCell=page.locator('#hex-hunt-board .hex-hunt-cell[data-current="true"]');
assert.equal(await currentCaveCell.evaluate(e=>getComputedStyle(e).marginTop),'0px');
assert.deepEqual(await caveBoard.evaluate(e=>[e.scrollLeft,e.scrollTop]),[0,0]);
assert.equal(await currentCaveCell.getAttribute('data-draft'),String(savedHunt.visited[savedHunt.at].pit));
assert.equal(await currentCaveCell.getAttribute('data-flutter'),String(savedHunt.visited[savedHunt.at].bat));
await page.locator('#back-hex-wumpus').click();

// Gem Vault is a first-class Play game, with actual paired tap movement.
await page.locator('#open-gem-vault').click();
assert.equal(await page.locator('#open-mosaic').count(),0,'Retire the rejected prototype');
const vaultCells=page.locator('#vault-board .vault-compartment');
const vaultCell=i=>vaultCells.nth(i);
const vaultProof=JSON.parse(fs.readFileSync(path.join(root,'tests/fixtures/gem-vault-solutions.json'),'utf8'))['vault-001'];
const vaultTap=async locator=>{
 if(viewport.width>=500){await locator.click();return;}
 await locator.scrollIntoViewIfNeeded();
 const cdp=await ctx.newCDPSession(page),box=await locator.boundingBox();
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:box.x+box.width/2,y:box.y+box.height/2}]});
 await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();
};
const vaultMove=async([from,to])=>{await vaultTap(vaultCell(from));assert.equal(await vaultCell(to).getAttribute('data-destination'),'true');await vaultTap(vaultCell(to));};
const vaultState=()=>page.evaluate(()=>JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k=>k.startsWith('beehive.gem-vault.v1.')))));
await page.waitForFunction(()=>document.querySelector('#vault-balance').textContent.includes('11'));
assert.equal(await vaultCells.count(),6);
await page.locator('#tab-tasks').click();await page.evaluate(()=>window.vaultBalanceOffset=4);
await page.locator('#tab-play').click();await page.waitForFunction(()=>document.querySelector('#vault-balance').textContent.includes('15 🪙'));
await page.evaluate(()=>{window.vaultBalanceOffset=0;document.dispatchEvent(new Event('visibilitychange'));});
await page.waitForFunction(()=>document.querySelector('#vault-balance').textContent.includes('11 🪙'));
assert.equal(await page.locator('#vault-board .vault-gem:not([hidden])').count(),16);
assert.ok(await page.locator('#vault-board').evaluate(n=>n.getBoundingClientRect().right<=innerWidth),'Gem Vault must fit the phone');
await vaultMove(vaultProof[0]);
assert.deepEqual((await vaultState()).runs['vault-001'],[vaultProof[0]]);
assert.equal(await vaultCell(vaultProof[0][1]).locator('.vault-gem:not([hidden])').count(),2,'One tap pair moves both exposed gems');
await page.locator('#vault-undo').click();assert.deepEqual((await vaultState()).runs['vault-001'],[]);
await vaultMove(vaultProof[0]);await page.locator('#vault-restart').click();assert.deepEqual((await vaultState()).runs['vault-001'],[]);
await vaultMove(vaultProof[0]);
await page.reload();await page.locator('#game:not(.hidden)').waitFor();
await page.locator('#tab-play').click();await page.locator('#open-gem-vault').click();
await page.waitForFunction(()=>document.querySelector('#vault-balance').textContent.includes('11'));
assert.deepEqual((await vaultState()).runs['vault-001'],[vaultProof[0]],'Local history resumes');
assert.equal(await page.locator('#vault-boost').isDisabled(),true);
assert.match(await page.locator('#vault-boost').innerText(),/50 🪙/);
await page.evaluate(()=>{localStorage.setItem('mock-vault-test-earned','100');window.ledgerRows.push({coins_delta:100});document.dispatchEvent(new Event('visibilitychange'));});
await page.waitForFunction(()=>document.querySelector('#vault-balance').textContent==='111 🪙 available');
await page.locator('#vault-boost').click();assert.equal(await page.locator('#vault-confirm').isVisible(),true);
assert.match(await page.locator('#vault-confirm-text').innerText(),/Spend 50 coins/);
await page.locator('#vault-confirm-cancel').click();
assert.equal(await vaultCells.count(),6,'Cancel does not buy anything');
await page.evaluate(()=>window.vaultFailNextClaim=true);
for(const move of vaultProof.slice(1))await vaultMove(move);
await page.waitForFunction(()=>document.querySelector('#vault-reward').textContent.includes('pending sync'));
assert.match(await page.locator('#vault-progress').innerText(),/Vault sorted/);
assert.ok((await vaultState()).pending['vault-001'].length);
await page.locator('#vault-retry').click();
await page.waitForFunction(()=>document.querySelector('#vault-reward').textContent.includes('Reward earned'));
assert.equal(await page.locator('#vault-balance').innerText(),'112 🪙 available');
assert.deepEqual((await vaultState()).won,['vault-001']);
await page.locator('#vault-restart').click();
for(const move of vaultProof)await vaultMove(move);
assert.match(await page.locator('#vault-progress').innerText(),/Vault sorted/);
assert.equal(await page.locator('#vault-balance').innerText(),'112 🪙 available','Replay cannot duplicate the reward');
await page.locator('#vault-next').click();
assert.equal(await page.locator('#vault-level').inputValue(),'1');
await page.locator('#vault-boost').click();
await page.evaluate(()=>window.vaultMockCoinCost=51);
await page.locator('#vault-confirm-buy').click();
await page.waitForFunction(()=>document.querySelector('#vault-boost').textContent.includes('51 🪙'));
assert.equal(await vaultCells.count(),6);assert.equal(await page.locator('#vault-balance').innerText(),'112 🪙 available');
await page.evaluate(()=>{window.vaultMockCoinCost=50;document.dispatchEvent(new Event('visibilitychange'));});
await page.waitForFunction(()=>document.querySelector('#vault-boost').textContent.includes('50 🪙'));
await page.locator('#vault-boost').click();await page.locator('#vault-confirm-buy').click();
await page.waitForFunction(()=>document.querySelector('#vault-balance').textContent==='62 🪙 available');
assert.equal(await vaultCells.count(),7);assert.equal(await page.locator('#vault-boost').isDisabled(),true);
assert.deepEqual((await vaultState()).boosted,['vault-002']);
for(const theme of ['light','dark']){
 await page.evaluate(value=>{document.documentElement.dataset.theme=value;},theme);
 assert.ok(await vaultCell(0).evaluate(n=>getComputedStyle(n).backgroundImage.includes('gradient')),'Vault keeps its velvet appearance in both themes');
 if(process.env.BEE_SCREENSHOT_DIR){fs.mkdirSync(process.env.BEE_SCREENSHOT_DIR,{recursive:true});await page.locator('#play-gem-vault').screenshot({path:path.join(process.env.BEE_SCREENSHOT_DIR,'gem-vault-'+viewport.width+'-'+theme+'.png')});}
}
await page.reload();await page.locator('#game:not(.hidden)').waitFor();
await page.locator('#tab-play').click();await page.locator('#open-gem-vault').click();
await page.waitForFunction(()=>document.querySelector('#vault-balance').textContent.includes('62 🪙'));
assert.equal(await vaultCells.count(),7,'Paid extra space resumes with server receipt');
const secondProof=JSON.parse(fs.readFileSync(path.join(root,'tests/fixtures/gem-vault-solutions.json'),'utf8'))['vault-002'];
await vaultMove(secondProof[0]);await page.locator('#vault-restart').click();
assert.equal(await vaultCells.count(),7,'Free restart preserves purchased space');
assert.equal(await page.locator('#vault-balance').innerText(),'62 🪙 available');
// A lost registration response resumes the exact server-issued board.
await page.evaluate(()=>window.vaultFailNextDraw=true);
await page.locator('#vault-new-grade').selectOption('Tricky');await page.locator('#vault-new').click();
await page.waitForFunction(()=>document.querySelector('#vault-new').textContent==='Resume new vault'&&!document.querySelector('#vault-new').disabled);
const draft=(await vaultState()).draft;assert.ok(draft);assert.equal((await vaultState()).generated,null);
await page.reload();await page.locator('#game:not(.hidden)').waitFor();await page.locator('#tab-play').click();await page.locator('#open-gem-vault').click();
await page.waitForFunction(()=>!document.querySelector('#vault-new').disabled);
await page.locator('#vault-new').click();
await page.waitForFunction(()=>document.querySelector('#vault-level').value==='38'&&!document.querySelector('#vault-new').disabled);
const generated=(await vaultState()).generated;assert.equal(generated.id,'draw-'+draft.id);
assert.equal(await vaultCells.count(),generated.board.length);
assert.equal((await vaultState()).recent.length,1);
const newProof=await page.evaluate(id=>JSON.parse(localStorage.getItem('mock-vault-draws'))[id].proof,generated.id);
await vaultMove(newProof[0]);await page.reload();await page.locator('#game:not(.hidden)').waitFor();
await page.locator('#tab-play').click();await page.locator('#open-gem-vault').click();
await page.waitForFunction(()=>document.querySelector('#vault-level').value==='38'&&!document.querySelector('#vault-new').disabled);
assert.deepEqual((await vaultState()).runs[generated.id],[newProof[0]]);
await page.locator('#vault-boost').click();await page.locator('#vault-confirm-buy').click();
await page.waitForFunction(()=>document.querySelector('#vault-boost').textContent==='Extra space unlocked');
assert.equal(await vaultCells.count(),generated.board.length+1);
await page.locator('#vault-level').selectOption('1');assert.equal(await vaultCells.count(),7);
await page.locator('#vault-level').selectOption('38');assert.equal(await vaultCells.count(),generated.board.length+1);
for(const m of newProof.slice(1))await vaultMove(m);
await page.waitForFunction(()=>document.querySelector('#vault-reward').textContent.includes('Reward earned'));
assert.equal(await page.locator('#vault-balance').innerText(),'13 🪙 available');
await page.locator('#vault-new-grade').selectOption('Diabolical');await page.locator('#vault-next').click();
await page.waitForFunction(()=>document.querySelector('#vault-level').selectedOptions[0].textContent.includes('Diabolical')&&!document.querySelector('#vault-new').disabled);
const lastGenerated=(await vaultState()).generated;assert.notEqual(lastGenerated.id,generated.id);assert.equal(await vaultCells.count(),10);
assert.equal((await vaultState()).runs[generated.id],undefined,'Only one fresh board is retained');
assert.equal((await vaultState()).recent.length,2);assert.deepEqual((await vaultState()).won,['vault-001']);
assert.ok(await page.locator('#vault-board').evaluate(n=>n.getBoundingClientRect().right<=innerWidth),'Nine-color vault fits phone width');
assert.equal(await page.locator('#vault-board .vault-gem:not([hidden])').count(),36);
if(process.env.BEE_SCREENSHOT_DIR)await page.locator('#play-gem-vault').screenshot({path:path.join(process.env.BEE_SCREENSHOT_DIR,'gem-vault-generated-'+viewport.width+'.png')});
assert.match(await page.locator('#vault-reward').innerText(),/\+5/);
await page.locator('#vault-level').selectOption('30');
assert.match(await page.locator('#vault-reward').innerText(),/\+2/);
await page.locator('#vault-level').selectOption('38');
await page.evaluate(()=>{localStorage.setItem('mock-vault-test-earned','192');window.ledgerRows.push({coins_delta:92});document.dispatchEvent(new Event('visibilitychange'));});
await page.waitForFunction(()=>document.querySelector('#vault-balance').textContent==='105 🪙 available');
await page.locator('#vault-boost').click();await page.locator('#vault-confirm-buy').click();
await page.waitForFunction(()=>document.querySelector('#vault-balance').textContent==='55 🪙 available');
assert.equal(await vaultCells.count(),11);assert.match(await page.locator('#vault-reward').innerText(),/\+1/);
assert.match(await page.locator('#vault-boost').innerText(),/2nd extra slot/);
await page.locator('#vault-boost').click();await page.locator('#vault-confirm-buy').click();
await page.waitForFunction(()=>document.querySelector('#vault-balance').textContent==='5 🪙 available');
assert.equal(await vaultCells.count(),12);assert.equal(await page.locator('#vault-boost').isDisabled(),true);
assert.equal(await page.locator('#vault-board [data-extra="true"]').count(),2);
await vaultMove([0,11]);await page.reload();await page.locator('#game:not(.hidden)').waitFor();
await page.locator('#tab-play').click();await page.locator('#open-gem-vault').click();
await page.waitForFunction(()=>document.querySelector('#vault-balance').textContent==='5 🪙 available');
assert.deepEqual((await vaultState()).runs[lastGenerated.id],[[0,11]]);
assert.equal(await vaultCells.count(),12);
await page.locator('#vault-restart').click();assert.equal(await vaultCells.count(),12);
assert.match(await page.locator('#vault-reward').innerText(),/\+1/);
// New 12-color vault: server-reserved veil is not a user-selectable setting.
await page.evaluate(()=>{window.vaultMockVeil=2;window.vaultMockSeed=197576525;});
await page.locator('#vault-new-grade').selectOption('Nefarious');page.once('dialog',d=>d.accept());
await page.locator('#vault-new').click();
await page.waitForFunction(()=>document.querySelector('#vault-level').selectedOptions[0].textContent.includes('Nefarious')&&!document.querySelector('#vault-new').disabled);
const mystery=(await vaultState()).generated;
assert.equal(mystery.veil,2);assert.equal(await vaultCells.count(),14);
const hiddenGems=page.locator('#vault-board .vault-gem[data-concealed="true"]');
assert.equal(await hiddenGems.count(),36);assert.equal(await page.locator('#vault-board .vault-gem:not([hidden])').count(),48);
assert.ok(await hiddenGems.evaluateAll(gems=>gems.every(g=>!g.dataset.shape&&!g.style.getPropertyValue('--gem-color'))),'No concealed colors in rendered gem styles');
assert.match(await vaultCell(0).getAttribute('aria-label'),/unknown gem, unknown gem, unknown gem/);
assert.match(await page.locator('#vault-reward').innerText(),/\+5/);
assert.ok(await page.locator('#vault-board').evaluate(n=>n.getBoundingClientRect().right<=innerWidth),'Large vault fits phone');
if(viewport.width<500){
 assert.ok(await vaultCells.first().evaluate(n=>n.getBoundingClientRect().width>=42),'Tap target stays large enough');
 await page.setViewportSize({width:320,height:viewport.height});
 assert.ok(await page.locator('#vault-board').evaluate(n=>n.getBoundingClientRect().right<=innerWidth),'Large vault fits 320px');
 await page.setViewportSize(viewport);
}
if(process.env.BEE_SCREENSHOT_DIR)await page.locator('#play-gem-vault').screenshot({path:path.join(process.env.BEE_SCREENSHOT_DIR,'gem-vault-mystery-'+viewport.width+'.png')});
await vaultMove([0,12]);assert.ok(await hiddenGems.count()<36);
const revealed=await hiddenGems.count();
await page.reload();await page.locator('#game:not(.hidden)').waitFor();await page.locator('#tab-play').click();await page.locator('#open-gem-vault').click();
await page.waitForFunction(()=>document.querySelector('#vault-level').selectedOptions[0].textContent.includes('Nefarious')&&!document.querySelector('#vault-new').disabled);
assert.equal(await hiddenGems.count(),revealed);assert.equal((await vaultState()).generated.veil,2);assert.deepEqual((await vaultState()).runs[mystery.id],[[0,12]]);
await page.locator('#vault-undo').click();assert.equal(await hiddenGems.count(),36);
await vaultMove([0,12]);await page.locator('#vault-restart').click();assert.equal(await hiddenGems.count(),36);
const mysteryProof=await page.evaluate(id=>JSON.parse(localStorage.getItem('mock-vault-draws'))[id].proof,mystery.id);
for(const m of mysteryProof)await vaultMove(m);
await page.waitForFunction(()=>document.querySelector('#vault-reward').textContent.includes('Reward earned'));
assert.equal(await hiddenGems.count(),0);assert.match(await page.locator('#vault-reward').innerText(),/\+5/);
assert.equal(await page.evaluate(()=>window.rpcCalls.filter(x=>x==='claim_daily_game'||x==='play_claims_today').length),0,'Gem Vault never uses shared Play claims');
await page.locator('#back-gem-vault').click();
// A task option is visible from generation, survives restart/reload, and
// can grant both compartments without spending the shared coins.
assert.equal(await page.locator('#play-task-location').inputValue(),'Florence');
await page.locator('#play-task-location').selectOption('Williamsburg');
await page.locator('#open-gem-vault').click();
await page.evaluate(()=>{window.vaultMockTasks=true;window.vaultMockSeed=197576525;});
await page.locator('#vault-new').click();
await page.waitForFunction(()=>!document.querySelector('#vault-task-offer').hidden&&!document.querySelector('#vault-task-unlock').disabled);
const taskVault=(await vaultState()).generated;
assert.equal(await page.evaluate(id=>JSON.parse(localStorage.getItem('mock-vault-draws'))[id].location,taskVault.id),'Williamsburg');
assert.equal(await page.locator('#vault-task-title').innerText(),'Brush teeth');
assert.match(await page.locator('#vault-reward').innerText(),/\+5/);
await vaultMove([0,12]);await page.locator('#vault-restart').click();
assert.equal(await page.locator('#vault-task-title').innerText(),'Brush teeth');
await narrowConfirm();
const vaultBeforeSelection=await exchangeCalls('gem_vault'),vaultNativeBefore=await nativeConfirmCount();
const firstVaultScrolls=await confirmationScrolls('vault');
await page.locator('#vault-task-unlock').press('Enter');
await verifyAdjacentConfirmation('vault',1,'Brush teeth');
assert.deepEqual(await exchangeCalls('gem_vault'),vaultBeforeSelection,'Selection by keyboard makes no mutation');
assert.equal(await confirmationScrolls('vault'),firstVaultScrolls+1);
await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
await page.waitForFunction(()=>!document.querySelector('#vault-confirm-buy').disabled);
assert.equal(await confirmationScrolls('vault'),firstVaultScrolls+1,'Routine refresh while confirming does not rescroll');
await page.locator('#vault-confirm-cancel').click();assert.equal(await vaultCells.count(),14);
assert.deepEqual(await exchangeCalls('gem_vault'),vaultBeforeSelection,'Cancel changes no task or coin state');
assert.equal(await page.evaluate(()=>document.activeElement.id),'vault-task-unlock','Keyboard focus returns to first offer');
await touchScrollOffer('#vault-task-unlock-slot-4');
await touchSelect('#vault-task-unlock-slot-4');
await verifyAdjacentConfirmation('vault',4,'Fold laundry');
assert.deepEqual(await exchangeCalls('gem_vault'),vaultBeforeSelection,'Third selection makes no mutation');
await page.locator('#vault-confirm-cancel').click();
assert.equal(await page.evaluate(()=>document.activeElement.id),'vault-task-unlock-slot-4');
assert.deepEqual(await exchangeCalls('gem_vault'),vaultBeforeSelection);
assert.equal(await nativeConfirmCount(),vaultNativeBefore,'Task selection and cancellation never invoke a native dialog');
await restoreConfirmViewport();
const beforeTask=Number((await page.locator('#vault-balance').innerText()).split(' ')[0]);
assert.deepEqual(await page.locator('#vault-task-options button').evaluateAll(ns=>ns.map(n=>n.dataset.offerSlot)),['1','3','4']);
await page.evaluate(()=>{window.vaultStaleOffer=1;});
await page.locator('#vault-task-unlock').click();await page.locator('#vault-confirm-buy').click();
await page.waitForFunction(()=>document.querySelector('#vault-status').textContent.includes('Task unlock not confirmed'));
assert.equal(await vaultCells.count(),14);
await page.locator('#vault-task-unlock-slot-3').click();assert.match(await page.locator('#vault-confirm-text').innerText(),/Clear desk/);
await page.locator('#vault-confirm-buy').click();
await page.waitForFunction(()=>document.querySelector('#vault-task-title').textContent==='Wash dishes'&&!document.querySelector('#vault-task-unlock').disabled);
assert.equal(await vaultCells.count(),15);assert.match(await page.locator('#vault-reward').innerText(),/\+1/);
assert.equal(Number((await page.locator('#vault-balance').innerText()).split(' ')[0]),beforeTask+2);
if(process.env.BEE_SCREENSHOT_DIR)await page.locator('#play-gem-vault').screenshot({path:path.join(process.env.BEE_SCREENSHOT_DIR,'gem-vault-task-offer-'+viewport.width+'.png')});
await page.reload();await page.locator('#game:not(.hidden)').waitFor();await page.locator('#tab-play').click();
assert.equal(await page.locator('#play-task-location').inputValue(),'Williamsburg');
await page.locator('#play-task-location').selectOption('Florence');await page.locator('#open-gem-vault').click();
await page.waitForFunction(()=>!document.querySelector('#vault-task-unlock').disabled);
assert.equal(await page.locator('#vault-task-title').innerText(),'Wash dishes');
assert.deepEqual(await page.locator('#vault-task-options button').evaluateAll(ns=>ns.map(n=>n.dataset.offerSlot)),['2','5','6']);
await page.evaluate(()=>{window.vaultNoNewReroll=true;});
await page.locator('#vault-task-reroll').click();assert.match(await page.locator('#vault-confirm-text').innerText(),/Spend 10 coins/);
await page.locator('#vault-confirm-buy').click();
await page.waitForFunction(()=>document.querySelector('#vault-status').textContent.includes('No new eligible tasks'));
assert.equal(Number((await page.locator('#vault-balance').innerText()).split(' ')[0]),beforeTask+2);
await page.evaluate(()=>{window.vaultNoNewReroll=false;window.vaultFailNextReroll=true;});
await page.locator('#vault-task-reroll').click();await page.locator('#vault-confirm-buy').click();
await page.waitForFunction(()=>document.querySelector('#vault-status').textContent.includes('Retry to recover'));
await page.locator('#vault-task-reroll').click();await page.locator('#vault-confirm-buy').click();
await page.waitForFunction(()=>document.querySelector('#vault-task-title').textContent==='Fresh task 2');
assert.equal(await vaultCells.count(),15);assert.equal(Number((await page.locator('#vault-balance').innerText()).split(' ')[0]),beforeTask+2-10);
await narrowConfirm();
const vaultBeforeThirdConfirm=await exchangeCalls('gem_vault'),vaultThirdNativeBefore=await nativeConfirmCount();
await page.locator('#vault-task-unlock-slot-6').click();
await verifyAdjacentConfirmation('vault',6,'Put away paper');
assert.deepEqual(await exchangeCalls('gem_vault'),vaultBeforeThirdConfirm);
await page.evaluate(()=>{const b=document.querySelector('#vault-confirm-buy');b.click();b.click();});
await page.waitForFunction(()=>document.querySelector('#vault-task-offer').hidden&&document.querySelector('#vault-board').children.length===16);
assert.deepEqual((await exchangeCalls('gem_vault')).slice(vaultBeforeThirdConfirm.length),[{game:'gem_vault',action:'task2',slot:6}],'Two rapid confirm events still submit the selected task exactly once');
assert.equal(await nativeConfirmCount(),vaultThirdNativeBefore,'Deliberate task confirmation adds no second native question');
await restoreConfirmViewport();
assert.equal(Number((await page.locator('#vault-balance').innerText()).split(' ')[0]),beforeTask+7-10);
assert.equal(await page.locator('#vault-boost').isDisabled(),true);
await page.locator('#back-gem-vault').click();
// Cipher: deterministic source selection in this mock only, actual tap UI.
const cryptoSeed=async(category,startAt=1)=>page.evaluate(async ({category,startAt})=>{
 const {categoryFor,drawKindFor}=await import('./js/cryptogram.js');const matches=s=>category==='quote'?categoryFor(s)==='quote'&&drawKindFor(s)===null:drawKindFor(s)===category;let s=startAt;while(!matches(s))s++;
 localStorage.setItem('beehive.cryptogram.v1.'+window.authUser.id+'.draws',JSON.stringify([category]));
 const native=crypto.getRandomValues.bind(crypto);crypto.getRandomValues=a=>{if(a instanceof Uint32Array&&a.length===1){a[0]=s++;while(!matches(s))s++;return a;}return native(a);};
},{category,startAt});
const cryptoState=()=>page.evaluate(()=>JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k=>k.startsWith('beehive.cryptogram.v1.')&&!k.endsWith('.recent')&&!k.endsWith('.phrases')&&!k.endsWith('.draws')))));
const cryptoSolve=async()=>{
 const state=await cryptoState(),mapping=await page.evaluate(async seed=>{const {substitution}=await import('./js/cryptogram.js');return Object.entries(substitution(seed)).map(([p,c])=>[c,p]);},state.seed);
 for(const [c,p] of mapping){
  if(!state.cipher.includes(c)||state.guesses[c]===p)continue;
  await page.locator('#crypto-board [data-cipher="'+c+'"]').first().click();
  await page.locator('#crypto-keyboard button').filter({hasText:new RegExp('^'+p+'$')}).click();
 }
 await page.waitForFunction(()=>document.querySelector('#crypto-progress').textContent==='Decoded!');
};
const assertAnswerHidden=async()=>{
 assert.equal(await page.locator('#crypto-answer').isVisible(),false);
 assert.equal(await page.locator('#crypto-plaintext').textContent(),'','no plaintext left in the solving DOM');
 assert.equal(await page.locator('#crypto-copy-status').textContent(),'','no stale clipboard status');
};
const assertAnswerCopy=async()=>{
 const solvedState=await cryptoState();
 assert.equal(await page.locator('#crypto-answer').isVisible(),true);
 assert.equal(await page.locator('#crypto-plaintext').textContent(),solvedState.line,'original case and punctuation');
 assert.ok(await page.locator('#crypto-copy').evaluate(n=>n.getBoundingClientRect().height>=44),'mobile-sized copy button');
 if(solvedState.attribution)assert.ok((await page.locator('#crypto-source').textContent()).includes(solvedState.attribution));
 const before=await page.evaluate(()=>JSON.stringify(localStorage.getItem('mock-cryptogram')));
 await page.evaluate(()=>{window.cryptoCopied=null;Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.cryptoCopied=text;}}});});
 await page.locator('#crypto-copy').click();
 await page.waitForFunction(()=>document.querySelector('#crypto-copy-status').textContent==='Copied!');
 assert.equal(await page.evaluate(()=>window.cryptoCopied),solvedState.line,'only original message copied, without category/attribution');
 assert.deepEqual(await cryptoState(),solvedState,'copy does not change saved puzzle');
 assert.equal(await page.evaluate(()=>JSON.stringify(localStorage.getItem('mock-cryptogram'))),before,'copy neither awards nor acts on quests');
};
await cryptoSeed('quote');
await page.locator('#open-cryptogram').click();
await page.locator('#crypto-board .crypto-letter').first().waitFor();
assert.equal(await page.locator('#crypto-source').isVisible(),false);assert.equal(await page.locator('#crypto-task').isVisible(),false);
assert.equal(await page.evaluate(()=>window.cryptoCalls?.length||0),0,'verified quote draw is entirely local');
await assertAnswerHidden();
const initial=await cryptoState(),unfilled=await page.evaluate(()=>Array.from(document.querySelectorAll('#crypto-board [data-cipher]')).find(x=>x.dataset.fixed==='false').dataset.cipher);
await page.locator('#crypto-board [data-cipher="'+unfilled+'"]').first().click();
const key=await page.locator('#crypto-keyboard button:enabled').first().innerText();
await page.locator('#crypto-keyboard button:enabled').first().click();
assert.equal(await page.locator('#crypto-board [data-cipher="'+unfilled+'"] .crypto-guess').evaluateAll((nodes,key)=>nodes.every(n=>n.textContent===key),key),true);
await page.locator('#crypto-undo').click();
assert.deepEqual((await cryptoState()).guesses,initial.guesses);
// Regression: select a later occurrence, not the first tile for that cipher.
const cursor=()=>page.locator('#crypto-board [data-active="true"]');
const cursorPosition=async()=>{assert.equal(await cursor().count(),1);return Number(await cursor().getAttribute('data-position'));};
const tapPosition=at=>page.locator('#crypto-board [data-position="'+at+'"]').click();
const enterPlain=plain=>page.locator('#crypto-keyboard button').filter({hasText:new RegExp('^'+plain+'$')}).click();
const cursorCase=await page.evaluate(async state=>{
 const {substitution}=await import('./js/cryptogram.js');
 const inverse=Object.fromEntries(Object.entries(substitution(state.seed)).map(([p,c])=>[c,p]));
 const locations=[...state.cipher].map((c,at)=>({c,at})).filter(x=>/[A-Z]/.test(x.c)&&!state.guesses[x.c]);
 const distinct=[...new Set(locations.map(x=>x.c))];
 for(const {c,at} of locations){
  if(state.cipher.indexOf(c)===at)continue;
  const after=locations.find(x=>x.at>at&&x.c!==c),old=distinct[(distinct.indexOf(c)+1)%distinct.length];
  if(after&&after.c!==old&&after.at>at+1)return {c,at,plain:inverse[c],next:after.at};
 }
 throw Error('Fixture must have a repeated occurrence whose physical successor differs from unique-letter order');
},initial);
await tapPosition(cursorCase.at);assert.equal(await cursorPosition(),cursorCase.at);
assert.equal(await cursor().getAttribute('aria-current'),'true');
assert.equal(await page.locator('#crypto-board [data-cipher="'+cursorCase.c+'"][data-selected="true"]').count(),await page.locator('#crypto-board [data-cipher="'+cursorCase.c+'"]').count(),'all matching letters remain highlighted');
assert.notEqual(await cursor().evaluate(n=>getComputedStyle(n).boxShadow),'none','actual cursor has a distinct inset ring');
await enterPlain(cursorCase.plain);
assert.equal(await cursorPosition(),cursorCase.next,'next blank follows the exact tapped occurrence across a word boundary');
assert.equal(await page.locator('#crypto-board [data-cipher="'+cursorCase.c+'"] .crypto-guess').evaluateAll((nodes,p)=>nodes.every(n=>n.textContent===p),cursorCase.plain),true);
await tapPosition(cursorCase.at);await page.locator('#crypto-clear').click();assert.equal(await cursorPosition(),cursorCase.at);
await page.locator('#crypto-undo').click();assert.equal(await cursorPosition(),cursorCase.at);
await page.locator('#crypto-undo').click();assert.deepEqual((await cryptoState()).guesses,initial.guesses);
const wrapCase=await page.evaluate(async state=>{
 const {substitution}=await import('./js/cryptogram.js');
 const inverse=Object.fromEntries(Object.entries(substitution(state.seed)).map(([p,c])=>[c,p]));
 const blank=[...state.cipher].map((c,at)=>({c,at})).filter(x=>/[A-Z]/.test(x.c)&&!state.guesses[x.c]);
 const last=blank.at(-1);return {...last,plain:inverse[last.c],next:blank.find(x=>x.c!==last.c).at};
},initial);
await tapPosition(wrapCase.at);await enterPlain(wrapCase.plain);assert.equal(await cursorPosition(),wrapCase.next,'wrap only after the last remaining blank');
await page.locator('#crypto-undo').click();assert.deepEqual((await cryptoState()).guesses,initial.guesses);
// Physical arrows navigate adjacent glyphs even when they already have clues.
await tapPosition(cursorCase.at);
const nextGlyph=[...initial.cipher].findIndex((c,i)=>i>cursorCase.at&&/[A-Z]/.test(c));
await page.keyboard.press('ArrowRight');assert.equal(await cursorPosition(),nextGlyph);
await page.keyboard.press('ArrowLeft');assert.equal(await cursorPosition(),cursorCase.at);
// Put one correct and two incorrect mappings on the board via the touch keyboard.
const hintSetup=await page.evaluate(async state=>{
 const {substitution}=await import('./js/cryptogram.js');
 const inverse=Object.fromEntries(Object.entries(substitution(state.seed)).map(([p,c])=>[c,p]));
 const open=[...new Set(state.cipher.match(/[A-Z]/g))].filter(c=>!state.guesses[c]);
 const [a,b,c,d]=open,correct=inverse[a],used=new Set([...Object.values(state.guesses),correct]);
 const wrongB='ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').find(p=>!used.has(p)&&p!==b&&p!==inverse[b]);used.add(wrongB);
 const wrongC='ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').find(p=>!used.has(p)&&p!==c&&p!==inverse[c]);
 return {a,b,c,d,correct,wrongB,wrongC};
},initial);
for(const [cipher,plain] of [[hintSetup.a,hintSetup.correct],[hintSetup.b,hintSetup.wrongB],[hintSetup.c,hintSetup.wrongC]]){
 await page.locator('#crypto-board [data-cipher="'+cipher+'"]').first().click();
 await page.locator('#crypto-keyboard button').filter({hasText:new RegExp('^'+plain+'$')}).click();
}
await page.locator('#crypto-board [data-cipher="'+hintSetup.d+'"]').first().click();
const mixed=await cryptoState();
await page.locator('#crypto-hint').click();
assert.deepEqual((await cryptoState()).guesses,{...initial.guesses,[hintSetup.a]:hintSetup.correct});
assert.match(await page.locator('#crypto-status').innerText(),/cleared 2 incorrect letters/);
await page.locator('#crypto-undo').click();assert.deepEqual((await cryptoState()).guesses,mixed.guesses);
await page.locator('#crypto-hint').click();
await page.locator('#crypto-hint').click();const hintState=await cryptoState();
assert.equal(Object.keys(hintState.guesses).length,Object.keys(initial.guesses).length+2);
assert.ok(Object.keys(hintState.guesses).length>Object.keys(initial.guesses).length);
await page.reload();await page.locator('#game:not(.hidden)').waitFor();await page.locator('#tab-play').click();await page.locator('#open-cryptogram').click();
assert.deepEqual((await cryptoState()).guesses,hintState.guesses);
assert.equal(await cursorPosition(),[...hintState.cipher].findIndex(c=>/[A-Z]/.test(c)&&!hintState.guesses[c]));
assert.equal(await page.locator('#crypto-source').isVisible(),false);
assert.ok(await page.locator('#crypto-keyboard').evaluate(n=>n.getBoundingClientRect().right<=innerWidth));
await page.evaluate(()=>window.cryptoLoseClaim=true);
await cryptoSolve();await page.locator('#crypto-retry').waitFor();
assert.ok((await cryptoState()).attribution,'verified quote fixture has attribution');
await assertAnswerCopy(); // readable and copyable before a reward retry succeeds
await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async()=>{throw Error('Permission denied');}}}));
await page.locator('#crypto-copy').click();
await page.waitForFunction(()=>document.querySelector('#crypto-copy-status').textContent.includes('manually'));
assert.equal(await page.locator('#crypto-plaintext').textContent(),(await cryptoState()).line,'manual-selection fallback stays visible');
await page.locator('#crypto-retry').click();
await page.waitForFunction(()=>document.querySelector('#crypto-status').textContent.includes('One coin recorded'));
assert.equal(await page.locator('#crypto-source').isVisible(),true);assert.equal(await page.locator('#crypto-task').isVisible(),false);assert.equal(await page.locator('#crypto-input-tray').isVisible(),false,'no keyboard obscures a solved message');
assert.equal(await page.evaluate(()=>Object.keys(JSON.parse(localStorage.getItem('mock-cryptogram')).claims).length),1);
// A fresh ordinary message uses one draw, no model calls while solving.
await cryptoSeed('dragon');
await page.evaluate(()=>{window.cryptoCustomLine='My collection of buttons has grown so large that I suspect the coat is now a dependent.';window.cryptoCalls=[];});
await page.locator('#crypto-new').click();await page.locator('#crypto-new:enabled').waitFor();
assert.equal((await cryptoState()).dynamic,true);assert.equal(await page.locator('#crypto-source').isVisible(),false);
await assertAnswerHidden();
assert.deepEqual(await page.evaluate(()=>window.cryptoCalls),['draw']);
await page.reload();await page.locator('#game:not(.hidden)').waitFor();await page.locator('#tab-play').click();await page.locator('#open-cryptogram').click();
await cryptoSeed('dragon');
await page.evaluate(()=>{window.confirm=()=>true;window.cryptoCustomLine='The council agrees my collection of buttons has grown remarkably large.';});
await page.locator('#crypto-new').click();await page.locator('#crypto-new:enabled').waitFor();
assert.equal((await cryptoState()).dynamic,false,'shared phrase rejected, local fallback');
assert.ok((await page.evaluate(()=>window.cryptoLastAvoid)).some(x=>x.includes('collection of buttons has grown')));
assert.ok(!(await cryptoState()).line.includes('collection of buttons has grown'));
await cryptoSeed('original');
await page.evaluate(()=>{window.cryptoCustomLine='The moon is a silver button on the coat of a very absentminded giant.';window.cryptoCalls=[];});
await page.locator('#crypto-new').click();await page.locator('#crypto-new:enabled').waitFor();
assert.equal((await cryptoState()).category,'original');assert.equal(await page.locator('#crypto-source').isVisible(),false);
await cryptoSolve();await page.waitForFunction(()=>document.querySelector('#crypto-status').textContent.includes('One coin recorded'));
assert.deepEqual(await page.evaluate(()=>window.cryptoCalls),['draw','claim']);
assert.match(await page.locator('#crypto-source').textContent(),/An original saying/);assert.equal(await page.locator('#crypto-task').isVisible(),false);
await assertAnswerCopy();
await page.evaluate(()=>window.cryptoCustomLine=null);
await cryptoSeed('personal');await page.evaluate(()=>window.cryptoDrawFail=true);
await page.locator('#crypto-new').click();await page.locator('#crypto-new:enabled').waitFor();
assert.equal((await cryptoState()).dynamic,false);assert.equal(await page.locator('#crypto-source').isVisible(),false);
await page.evaluate(()=>{window.cryptoDrawFail=false;window.confirm=()=>true;});
await cryptoSeed('task');await page.locator('#crypto-new').click();await page.locator('#crypto-new:enabled').waitFor();
assert.equal((await cryptoState()).category,'task');assert.equal(await page.locator('#crypto-task').isVisible(),false);assert.equal(await page.locator('#crypto-task-detail').isVisible(),false);
await cryptoSolve();await page.locator('#crypto-task-complete').waitFor();assert.equal(await page.locator('#crypto-task-detail').innerText(),'A small royal experiment.');
assert.equal(await page.locator('#crypto-task-title').textContent(),'Clear the kitchen counter');
await assertAnswerCopy();
assert.equal(await page.evaluate(()=>Object.keys(JSON.parse(localStorage.getItem('mock-cryptogram')).actions).length),0,'solving must never select a task action');
await page.evaluate(()=>window.confirm=()=>false);await page.locator('#crypto-task-complete').click();
assert.equal(await page.evaluate(()=>Object.keys(JSON.parse(localStorage.getItem('mock-cryptogram')).actions).length),0);
await page.evaluate(()=>{window.confirm=()=>true;window.cryptoLoseAction=true;});await page.locator('#crypto-task-complete').click();
await page.waitForFunction(()=>document.querySelector('#crypto-status').textContent.includes('not confirmed'));
assert.equal(await page.locator('#crypto-task-today').isDisabled(),true);await page.locator('#crypto-task-complete').click();
await page.waitForFunction(()=>document.querySelector('#crypto-task-status').textContent.includes('5 bonus'));
assert.equal(await page.evaluate(()=>Object.keys(JSON.parse(localStorage.getItem('mock-cryptogram')).actions).length),1);
await page.reload();await page.locator('#game:not(.hidden)').waitFor();await page.locator('#tab-play').click();await page.locator('#open-cryptogram').click();
assert.match(await page.locator('#crypto-task-status').textContent(),/5 bonus/);assert.equal(await page.locator('#crypto-task-complete').isVisible(),false);
await assertAnswerCopy();
// Regression from Dawn's Android screenshot: long words must not silently
// become two words; true word gaps must be visibly larger than letter gaps.
await cryptoSeed('personal');
await page.evaluate(()=>{window.cryptoLayoutLine='An ordinary day can hold extraordinary things, even when the kindly dragon is pondering the finer points of a wildly improbable plan of incomprehensibilities.';window.confirm=()=>true;});
await page.locator('#crypto-new').click();await page.locator('#crypto-new:enabled').waitFor();
const layoutState=await cryptoState();assert.match(layoutState.line,/extraordinary/);
await assertAnswerHidden();
const layoutCursor=layoutState.cipher.lastIndexOf(layoutState.cipher.match(/[A-Z]/g).at(-1));await tapPosition(layoutCursor);assert.equal(await cursorPosition(),layoutCursor);
const layoutSnapshot=()=>page.evaluate(()=>{
 const board=document.querySelector('#crypto-board'),bounds=board.getBoundingClientRect();
 const words=[...board.querySelectorAll(':scope > .crypto-word')].map(word=>{
  const cells=[...word.querySelectorAll('.crypto-letter,.crypto-punct')],r=word.getBoundingClientRect();
  return {cipher:cells.map(c=>c.dataset.cipher||c.textContent).join(''),top:r.top,left:r.left,right:r.right,
   rows:new Set(cells.filter(c=>c.matches('.crypto-letter')).map(c=>Math.round(c.getBoundingClientRect().top))).size,
   tile:cells.find(c=>c.matches('.crypto-letter'))?.getBoundingClientRect().width,
   markers:[...word.querySelectorAll('.crypto-continuation')].map(m=>m.textContent),
   segmentWidths:[...word.querySelectorAll('.crypto-segment')].map(s=>s.getBoundingClientRect().width),
   compact:word.style.getPropertyValue('--crypto-letter-size')};
 });
 return {words,wordGap:parseFloat(getComputedStyle(board).columnGap),letterGap:parseFloat(getComputedStyle(board.firstElementChild).columnGap),overflow:board.scrollWidth-board.clientWidth,verticalOverflow:board.scrollHeight-board.clientHeight,overflowY:getComputedStyle(board).overflowY,
  available:board.clientWidth-parseFloat(getComputedStyle(board).paddingLeft)-parseFloat(getComputedStyle(board).paddingRight),bounds:{left:bounds.left,right:bounds.right}};
});
async function assertLayout(){
 const layout=await layoutSnapshot();
 assert.deepEqual(layout.words.map(w=>w.cipher),layoutState.cipher.split(' '),'layout preserves every cipher symbol, punctuation and word');
 assert.ok(layout.wordGap>=12&&layout.wordGap-layout.letterGap>=9,'separate words have a visibly larger gap');
 assert.ok(layout.overflow<=1,'board has no horizontal overflow');
 assert.ok(layout.verticalOverflow<=1&&layout.overflowY==='visible','every row is in the page flow, not an inner scroll region');
 for(const w of layout.words){
  assert.ok(w.tile>=20.9,'compact tiles have a minimum width');
  if(w.rows>1){
   assert.ok(w.markers.length>=2&&w.markers[0]==='↴'&&w.markers.at(-1)==='↳','a wrapping word needs visible arrows at both ends');
   assert.equal(w.markers.length,2*(w.rows-1));
   assert.ok(w.segmentWidths.every(width=>width<=layout.available+1),'continued segments fit inside the board');
  }else assert.equal(w.markers.length,0);
 }
 return layout;
}
let layout=await assertLayout();
assert.equal(layout.words[5].rows,1,'extraordinary should fit in one line at normal phone width');
if(viewport.width<500){
 assert.ok(layout.words[5].compact,'only the overlong word is compacted');
 assert.equal(layout.words[1].compact,'','ordinary retains normal tiles');
 assert.ok(layout.words.at(-1).markers.length>=2,'a much longer word needs marked continuation at phone width');
 if(process.env.BEE_SCREENSHOT_DIR)await page.locator('#crypto-board').screenshot({path:path.join(process.env.BEE_SCREENSHOT_DIR,'cryptogram-word-layout-'+viewport.width+'.png')});
 await page.setViewportSize({width:320,height:viewport.height});
 await page.waitForFunction(()=>document.querySelectorAll('#crypto-board .crypto-word')[5]?.classList.contains('crypto-word--continued'));
 layout=await assertLayout();assert.ok(layout.words[5].markers.length>=2);
 await page.setViewportSize(viewport);
 await page.waitForFunction(()=>!!document.querySelectorAll('#crypto-board .crypto-word')[5]?.style.getPropertyValue('--crypto-letter-size'));
 await assertLayout();
 assert.deepEqual(await cryptoState(),layoutState,'resizing cannot alter saved puzzle state');
 assert.equal(await cursorPosition(),layoutCursor,'compaction and continued words preserve exact cursor identity');
 // With a whole long puzzle in the page flow, the mobile key tray must
 // remain visible when the player scrolls to the beginning of the board.
 await page.evaluate(()=>{const board=document.querySelector('#crypto-board');window.scrollTo(0,window.scrollY+board.getBoundingClientRect().top-35);});
 await page.waitForFunction(()=>{
  const board=document.querySelector('#crypto-board'),tray=document.querySelector('#crypto-input-tray'),r=tray.getBoundingClientRect();
  return board.getBoundingClientRect().height>innerHeight*.55&&getComputedStyle(tray).position==='sticky'&&r.top>=0&&r.bottom<=innerHeight+1;
 });
 const beforeScroll=await page.evaluate(()=>window.scrollY);
 await page.evaluate(()=>{document.querySelector('#crypto-board').scrollTop=100;});
 assert.equal(await page.locator('#crypto-board').evaluate(n=>n.scrollTop),0);
 const tap=await page.evaluate(async state=>{
  const {substitution}=await import('./js/cryptogram.js');
  const inverse=Object.fromEntries(Object.entries(substitution(state.seed)).map(([p,c])=>[c,p]));
  const tray=document.querySelector('#crypto-input-tray').getBoundingClientRect();
  const tile=[...document.querySelectorAll('#crypto-board .crypto-letter')].find(n=>{const r=n.getBoundingClientRect();return !state.guesses[n.dataset.cipher]&&r.top>=0&&r.bottom<tray.top;});
  return {cipher:tile.dataset.cipher,plain:inverse[tile.dataset.cipher]};
 },layoutState);
 await page.locator('#crypto-board [data-cipher="'+tap.cipher+'"]').first().click();
 await page.locator('#crypto-keyboard button').filter({hasText:new RegExp('^'+tap.plain+'$')}).click();
 assert.equal((await cryptoState()).guesses[tap.cipher],tap.plain);
 assert.ok(Math.abs(await page.evaluate(()=>window.scrollY)-beforeScroll)<50,'tap and guess do not jump the page to the bottom');
 if(process.env.BEE_SCREENSHOT_DIR)await page.screenshot({path:path.join(process.env.BEE_SCREENSHOT_DIR,'cryptogram-page-scroll-'+viewport.width+'.png')});

}
await page.locator('#back-cryptogram').click();
// Acrostic: a number selected in a definition is simultaneously selected
// throughout the quotation; real input, undo, reload and complete reward.
await page.evaluate(()=>{window.cryptoCustomLine='A lantern on the stairs lights the way through the dark hallway.';window.cryptoDrawFail=false;document.documentElement.dataset.theme='dark';});
await cryptoSeed('original');
await page.locator('#open-acrostic').click();
await page.waitForFunction(()=>document.querySelectorAll('#acro-clues .acro-clue').length>=8&&!document.querySelector('#acro-new').disabled);
const acroState=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('beehive.acrostic.v1.'+window.authUser.id)));
const acro=await acroState();
assert.ok(acro.clueWords.length>=8);
const acroDefinitions=await page.locator('#acro-clues .acro-definition').allTextContents();
const acroMapping=await page.evaluate(async seed=>{const {numberSubstitution}=await import('./js/acrostic.js');return Object.fromEntries(Object.entries(numberSubstitution(seed)).map(([p,c])=>[c,p]));},acro.seed);
const sharedKey=await page.evaluate(guesses=>[...document.querySelectorAll('#acro-clues [data-key]')].map(e=>e.dataset.key).find(k=>!guesses[k]&&document.querySelector('#acro-quote [data-key="'+k+'"]')),acro.guesses);
assert.ok(sharedKey);
assert.equal(await page.locator('#acro-plaintext').textContent(),'','not exposed before solve');
await page.locator('#acro-clues [data-key="'+sharedKey+'"]').first().click();
assert.ok(await page.locator('#acro-quote [data-key="'+sharedKey+'"][data-selected=true]').count()>0);
await page.locator('#acro-keyboard [data-letter="'+acroMapping[sharedKey]+'"]').click();
assert.equal((await acroState()).guesses[sharedKey],acroMapping[sharedKey]);
for(const tile of await page.locator('#play-acrostic [data-key="'+sharedKey+'"] .acro-guess').all())assert.equal(await tile.textContent(),acroMapping[sharedKey]);
await page.locator('#acro-undo').click();assert.equal((await acroState()).guesses[sharedKey],undefined);
await page.locator('#acro-quote [data-key="'+sharedKey+'"]').first().click();
await page.keyboard.press(acroMapping[sharedKey]);
assert.equal((await acroState()).guesses[sharedKey],acroMapping[sharedKey]);
await page.reload();await page.locator('#game:not(.hidden)').waitFor();await page.locator('#tab-play').click();await page.locator('#open-acrostic').click();
assert.equal((await acroState()).id,acro.id);assert.equal((await acroState()).guesses[sharedKey],acroMapping[sharedKey]);
assert.deepEqual(await page.locator('#acro-clues .acro-definition').allTextContents(),acroDefinitions);
assert.deepEqual((await acroState()).clueWords,acro.clueWords);
await page.evaluate(()=>{document.documentElement.dataset.theme='dark';});
assert.equal(await page.locator('#acro-quote .acro-tile:not([data-selected=true])').first().evaluate(n=>getComputedStyle(n).backgroundColor),'rgb(50, 41, 61)');
assert.equal(await page.locator('#acro-quote').evaluate(n=>n.scrollWidth<=n.clientWidth+1),true);
const remaining=await page.evaluate(()=>[...new Set([...document.querySelectorAll('#play-acrostic [data-key]')].map(n=>n.dataset.key))]);
for(const k of remaining){if((await acroState()).guesses[k]===acroMapping[k])continue;await page.locator('#play-acrostic [data-key="'+k+'"]').first().click();await page.keyboard.press(acroMapping[k]);}
await page.waitForFunction(()=>!document.querySelector('#acro-answer').hidden&&!document.querySelector('#acro-new').disabled);
assert.equal(await page.locator('#acro-plaintext').textContent(),acro.line);assert.ok((await acroState()).receipt);
assert.equal(await page.locator('#acro-input').isHidden(),true);
if(process.env.BEE_SCREENSHOT_DIR)await page.locator('#play-acrostic').screenshot({path:path.join(process.env.BEE_SCREENSHOT_DIR,'acrostic-'+viewport.width+'.png')});
// Simulate an in-flight v1 save (no clueWords property): upgrade must preserve
// its precise legacy layout and seed the cooldown from that existing board.
const legacyAcro=await page.evaluate(async()=>{
 const {makeAcrostic,acrosticGivens}=await import('./js/acrostic.js');
 const line='A stranger wore a velvet cloak beneath the moon.',seed=42,grade='Fiendish';
 const p=makeAcrostic(line,seed,grade);
 const state={line,seed,grade,id:crypto.randomUUID(),category:'quote',dynamic:false,guesses:acrosticGivens(p,seed,grade),history:[],receipt:null};
 const key='beehive.acrostic.v1.'+window.authUser.id;
 localStorage.setItem(key,JSON.stringify(state));localStorage.removeItem(key+'.clueRecent');
 return {state,words:p.clues.map(c=>c.word),definitions:p.clues.map((c,i)=>(i+1)+'. '+c.definition+' ('+c.word.length+')')};
});
await page.reload();await page.locator('#game:not(.hidden)').waitFor();await page.locator('#tab-play').click();await page.locator('#open-acrostic').click();
await page.waitForFunction(()=>document.querySelectorAll('#acro-clues .acro-clue').length>=8&&!document.querySelector('#acro-new').disabled);
assert.deepEqual(await page.locator('#acro-clues .acro-definition').allTextContents(),legacyAcro.definitions);
assert.equal((await acroState()).id,legacyAcro.state.id);
assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('beehive.acrostic.v1.'+window.authUser.id+'.clueRecent'))),[legacyAcro.words]);
await page.locator('#acro-new').click();
await page.waitForFunction(id=>{const state=JSON.parse(localStorage.getItem('beehive.acrostic.v1.'+window.authUser.id));return state.id!==id&&!document.querySelector('#acro-new').disabled;},legacyAcro.state.id);
const nextAcro=await acroState();
assert.ok(nextAcro.clueWords.every(w=>!legacyAcro.words.includes(w)),'new fiendish board avoids legacy clue words');
assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('beehive.acrostic.v1.'+window.authUser.id+'.clueRecent'))),[nextAcro.clueWords,legacyAcro.words]);
// Same shared deck supplies a real optional quest to Acrostic. Select a
// different template from the earlier cryptogram so repeat rejection remains active.
const taskSeed=await page.evaluate(async()=>{
 const {drawKindFor,taskMessage}=await import('./js/cryptogram.js');
 const used=Object.values(JSON.parse(localStorage.getItem('mock-cryptogram')).issues).map(v=>v.line);
 let s=777;while(drawKindFor(s)!=='task'||used.includes(taskMessage('Clear the kitchen counter',s)))s++;
 return s;
});
await cryptoSeed('task',taskSeed);
await page.evaluate(()=>{localStorage.setItem('beehive.cryptogram.v1.'+window.authUser.id+'.draws',JSON.stringify(['task','quote']));window.confirm=()=>true;window.cryptoCalls=[];});
await page.locator('#acro-new').click();await page.locator('#acro-new:enabled').waitFor();
const questAcro=await acroState();assert.equal(questAcro.category,'task');
assert.equal(await page.locator('#acro-task').isVisible(),false);assert.equal(await page.locator('#acro-task-title').textContent(),'');
assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('beehive.cryptogram.v1.'+window.authUser.id+'.draws'))),['quote']);
const questMap=await page.evaluate(async seed=>{const {numberSubstitution}=await import('./js/acrostic.js');return Object.fromEntries(Object.entries(numberSubstitution(seed)).map(([p,c])=>[c,p]));},questAcro.seed);
const keys=await page.evaluate(()=>[...new Set([...document.querySelectorAll('#play-acrostic [data-key]')].map(n=>n.dataset.key))]);
for(const k of keys){if((await acroState()).guesses[k]===questMap[k])continue;await page.locator('#play-acrostic [data-key="'+k+'"]').first().click();await page.keyboard.press(questMap[k]);}
await page.locator('#acro-task-complete:enabled').waitFor();
assert.equal(await page.locator('#acro-task-title').textContent(),'Clear the kitchen counter');
assert.equal(await page.locator('#acro-task-detail').textContent(),'A small royal experiment.');
assert.deepEqual(await page.evaluate(()=>window.cryptoCalls),['draw','claim']);
await page.evaluate(()=>window.confirm=()=>false);await page.locator('#acro-task-complete').click();
assert.deepEqual(await page.evaluate(()=>window.cryptoCalls),['draw','claim']);
await page.evaluate(()=>{window.confirm=()=>true;window.cryptoLoseAction=true;});
await page.locator('#acro-task-complete').click();
await page.waitForFunction(()=>document.querySelector('#acro-status').textContent.includes('not confirmed'));
assert.equal(await page.locator('#acro-task-today').isDisabled(),true);
await page.reload();await page.locator('#game:not(.hidden)').waitFor();await page.locator('#tab-play').click();await page.locator('#open-acrostic').click();
assert.equal((await acroState()).id,questAcro.id);assert.equal((await acroState()).pending,'complete');
assert.equal(await page.locator('#acro-task-today').isDisabled(),true);
await page.locator('#acro-task-complete').click();
await page.waitForFunction(()=>document.querySelector('#acro-task-status').textContent.includes('5 bonus'));
assert.equal(await page.locator('#acro-task-complete').isVisible(),false);
assert.deepEqual(await page.evaluate(id=>JSON.parse(localStorage.getItem('mock-cryptogram')).actions[id],questAcro.id),{action:'complete',task_id:'test-quest',bonus:true});
await page.locator('#back-acrostic').click();
await page.locator('#open-cryptogram').click();await page.evaluate(()=>window.confirm=()=>true);
await page.locator('#crypto-new').click();await page.locator('#crypto-new:enabled').waitFor();
assert.equal((await cryptoState()).dynamic,false,'remaining quote came from the shared deck');
assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('beehive.cryptogram.v1.'+window.authUser.id+'.draws'))),[]);
await page.locator('#back-cryptogram').click();

await page.locator('#tab-timer').click();
await page.evaluate(()=>{window.timerRows=[{id:'test-timer',status:'pending',attempts:0,label:'Tea',due_at:new Date(Date.now()+300000).toISOString()},{id:'test-timer-2',status:'pending',attempts:0,label:'Laundry',due_at:new Date(Date.now()+1800000).toISOString()}];document.dispatchEvent(new Event('visibilitychange'));});
await page.getByRole('button',{name:'Cancel Tea'}).waitFor();
assert.equal(await page.getByRole('button',{name:'Cancel Laundry'}).isEnabled(),true,'Second countdown remains independently cancellable');
await page.evaluate(()=>window.cancelDuringSend=true);await page.getByRole('button',{name:'Cancel Tea'}).click();
await page.waitForFunction(()=>document.querySelector('#timer-status').textContent.includes('Delivery has started'));
assert.equal(await page.getByRole('button',{name:'Cancel Tea'}).isDisabled(),true);
assert.equal(await page.getByRole('button',{name:'Cancel Laundry'}).isEnabled(),true,'Attempted delivery on one timer must not disable another');
await page.waitForTimeout(1100);assert.match(await page.locator('#timer-status').textContent(),/Delivery has started/);
// Quantity tier artwork is derived from actual returned inventory data only; no purchase path is invoked.
await page.locator('#tab-tasks').click();
const originalBalance=await page.locator('#coins').textContent();
const countsToCheck=[[1,'single'],[4,'single'],[5,'pile'],[12,'pile'],[13,'mound'],[25,'mound'],[26,'chest'],[44,'chest']];
for(const [qty,tier] of countsToCheck){
 await page.evaluate(q=>{
  window.inventoryRows=[
   {item_id:'coin-id',quantity:q,item:{name:'Gold coin',slug:'gold_coin'}},
   {item_id:'whisker-id',quantity:q,item:{name:'Minnie whisker',slug:'minnie_whisker'}}
  ];
 },qty);
 await page.locator('#refresh').click();
 await page.waitForFunction(q=>document.querySelector('.chamber-gold')?.dataset.quantity===String(q)&&document.querySelector('.chamber-whisker')?.dataset.quantity===String(q),qty);
 for(const [selector,stem] of [['.chamber-gold','coin'],['.chamber-whisker','whisker']]){
  assert.equal(await page.locator(selector).isVisible(),true,'Owned '+stem+' must be displayed');
  assert.equal(await page.locator(selector).evaluate(n=>n.classList.contains('tier-art')),true);
  assert.match(await page.locator(selector).evaluate(n=>getComputedStyle(n).backgroundImage),new RegExp(stem+'-'+tier+'\.svg'));
 }
}
// New approved art uses catalog-only inventory registration and an existing movable keyed slot.
// It cannot create an owned item: the mock returns an explicit inventory row first.
await page.evaluate(()=>window.inventoryRows=[
 {item_id:'fixture-owned-id',quantity:2,item:{name:'Fixture Vial',slug:'fixture_vial'}},
 {item_id:'fixture-seal-id',quantity:1,item:{name:'Royal Seal of House Vexmoor',slug:'royal_seal'}}
]);
await page.locator('#refresh').click();
await page.locator('#treasure-item-fixture-owned-id.illustrated').waitFor();
await page.locator('#treasure-item-fixture-seal-id.illustrated').waitFor();
assert.match(await page.locator('#treasure-item-fixture-seal-id').evaluate(n=>getComputedStyle(n).backgroundImage),/royal-seal\.svg/);
assert.equal(await page.locator('#layout-slot option[value="item:fixture-seal-id"]').count(),1,'Seal has its own movable slot');
assert.match(await page.locator('#treasure-item-fixture-owned-id').evaluate(n=>getComputedStyle(n).backgroundImage),/scale-oil-vial\.svg/);
assert.equal(await page.locator('#treasure-item-fixture-owned-id').getAttribute('aria-label'),'Fixture Vial quantity 2');
assert.equal(await page.locator('#layout-slot option[value="item:fixture-owned-id"]').count(),1,'Fixture has an independent movable slot');
assert.equal(await page.locator('#coins').textContent(),originalBalance,'Rendering does not spend or award coins');
// Quantity artwork manifests also work for new non-static collectible slugs without JS changes.
for(const [qty,tier] of [[1,'single'],[5,'pile'],[13,'mound'],[26,'chest']]){
 await page.evaluate(quantity=>window.inventoryRows=[
  {item_id:'fixture-repeat-id',quantity,item:{name:'Fixture Repeatable',slug:'fixture_repeatable'}}
 ],qty);
 await page.locator('#refresh').click();
 await page.waitForFunction(q=>document.querySelector('#treasure-item-fixture-repeat-id')?.dataset.quantity===String(q),qty);
 assert.match(await page.locator('#treasure-item-fixture-repeat-id').evaluate(n=>getComputedStyle(n).backgroundImage),new RegExp('coin-'+tier+'\.svg'));
}
await page.evaluate(()=>window.inventoryRows=[]);
await page.locator('#refresh').click();
assert.equal(await page.locator('#treasure-item-fixture-owned-id').count(),0,'Unowned artwork is not left in the room');
assert.equal(await page.locator('#treasure-item-fixture-seal-id').count(),0,'Unowned royal seal is not left in the room');
assert.equal(await page.locator('#treasure-item-fixture-repeat-id').count(),0,'Unowned tiers do not linger');
assert.equal(await page.locator('#layout-slot option[value="item:fixture-owned-id"]').count(),0,'Removed inventory drops only its dynamic slot');
assert.equal(await page.locator('#coins').textContent(),originalBalance,'No purchased item, coins or reward accounting changed');

// Crown stays distinct from collar, appears only with ownership (or explicit preview),
// and uses the existing placement/visibility persistence beneath display-case glass.
assert.equal(await page.locator('.chamber-crown').isVisible(),false);
await page.evaluate(()=>window.inventoryRows=[
 {item_id:'crown-test',quantity:1,item:{name:'Platinum Crown',slug:'platinum_crown'}},
 {item_id:'collar-test',quantity:1,item:{name:'Jeweled Collar',slug:'jeweled_collar'}},
 {item_id:'case-test',quantity:1,item:{name:'Glass Display Case',slug:'display_case'}}
]);
await page.locator('#refresh').click();
await page.locator('.chamber-crown.visible').waitFor();
assert.equal(await page.locator('.chamber-collar').isVisible(),true);
assert.equal(await page.locator('#treasure-item-crown-test').count(),0,'No duplicate generic crown');
assert.match(await page.locator('.chamber-crown').evaluate(n=>getComputedStyle(n).backgroundImage),/platinum-crown\.svg/);
assert.ok(await page.evaluate(()=>Number(getComputedStyle(document.querySelector('.chamber-crown')).zIndex)<Number(getComputedStyle(document.querySelector('.chamber-case')).zIndex)));
await page.locator('#hive-settings').click();
await page.locator('#open-layout').click();
await page.locator('#layout-slot').selectOption('crown');
await page.locator('#layout-left').evaluate(n=>{n.value='80';n.dispatchEvent(new Event('input',{bubbles:true}));});
await page.locator('#layout-bottom').evaluate(n=>{n.value='43';n.dispatchEvent(new Event('input',{bubbles:true}));});
await page.locator('#layout-width').evaluate(n=>{n.value='14';n.dispatchEvent(new Event('input',{bubbles:true}));});
await page.locator('#layout-visible').uncheck();
assert.equal(await page.locator('.chamber-crown').isVisible(),false);
await page.locator('#layout-visible').check();
await page.locator('#hive-settings').click();
await page.reload();
await page.locator('#game:not(.hidden)').waitFor();
await page.evaluate(()=>window.inventoryRows=[{item_id:'crown-test',quantity:1,item:{name:'Platinum Crown',slug:'platinum_crown'}},{item_id:'case-test',quantity:1,item:{name:'Glass Display Case',slug:'display_case'}}]);
await page.locator('#refresh').click();
await page.locator('.chamber-crown.visible').waitFor();
assert.equal(await page.locator('.chamber-crown').evaluate(n=>n.style.left),'80%','Placement survives reload');
assert.equal(await page.locator('.chamber-crown').evaluate(n=>n.style.width),'14%');
assert.equal(await page.locator('.chamber-collar').isVisible(),false,'Crown does not grant collar');
await page.evaluate(async()=>{for(const selector of ['.chamber-crown','.chamber-case']){const node=document.querySelector(selector);const value=getComputedStyle(node,selector==='.chamber-case'?'::after':null).backgroundImage;const src=value.match(/url\(["']?(.*?)["']?\)/)?.[1];if(!src)throw Error('Missing art '+selector);const img=new Image();img.src=src;await img.decode();}});
if(process.env.BEE_SCREENSHOT_DIR){fs.mkdirSync(process.env.BEE_SCREENSHOT_DIR,{recursive:true});await page.locator('#kae-chamber').screenshot({path:path.join(process.env.BEE_SCREENSHOT_DIR,'crown-'+viewport.width+'.png')});}
await page.evaluate(()=>window.inventoryRows=[]);
await page.locator('#refresh').click();
await page.waitForFunction(()=>!document.querySelector('.chamber-crown').classList.contains('visible'));
assert.equal(await page.locator('.chamber-crown').isVisible(),false,'No stale crown without ownership');
// Unillustrated inventory is represented by one independent room object per item.
await page.evaluate(()=>window.inventoryRows=[{item_id:'unique-ornament',quantity:2,item:{name:'Dragon ornament',slug:'dragon_ornament'}}]);
await page.locator('#refresh').click();
await page.waitForFunction(()=>document.querySelector('#treasure-item-unique-ornament')?.textContent==='Dragon ornament');
assert.equal(await page.locator('#treasure-item-unique-ornament').evaluate(el=>el.parentElement.id),'kae-chamber');
assert.equal(await page.locator('#treasure-item-unique-ornament').textContent(),'Dragon ornament','Quantity stays in inventory, not room label');
await page.locator('#hive-settings').click();
await page.locator('#open-layout').click();
await page.locator('#layout-slot').selectOption('item:unique-ornament');
await page.locator('#layout-width').evaluate(el=>{el.value='35';el.dispatchEvent(new Event('input',{bubbles:true}));});
assert.equal(await page.locator('#treasure-item-unique-ornament').evaluate(el=>el.style.width),'35%');
await page.locator('#layout-visible').uncheck();
assert.equal(await page.locator('#treasure-item-unique-ornament').evaluate(el=>el.classList.contains('room-layout-hidden')),true);
await page.locator('#layout-reset').click();
assert.equal(await page.locator('#treasure-item-unique-ornament').evaluate(el=>el.classList.contains('room-layout-hidden')),false);
await page.locator('#hive-settings').click();
await page.evaluate(()=>window.inventoryRows=[]);
await page.locator('#refresh').click();
await page.waitForFunction(()=>!document.querySelector('.chamber-gold')?.classList.contains('visible')&&!document.querySelector('.chamber-whisker')?.classList.contains('visible'));
assert.equal(await page.locator('.chamber-gold').evaluate(n=>n.classList.contains('tier-art')),false,'No stale art after quantity reaches zero');
assert.equal(await page.locator('.chamber-whisker').evaluate(n=>n.classList.contains('tier-art')),false);
assert.equal(await page.locator('#coins').textContent(),originalBalance,'Visual switching never alters coin balance');
assert.equal(await page.evaluate(()=>window.rewardPurchaseCalls),0,'Quantity display never makes purchases');
// Auth transitions destroy cached task content and allow a fresh signed-in fetch.
await page.locator('#tab-tasks').click();
await page.locator('[data-filter="anytime"]').click();
await page.waitForFunction(()=>document.querySelector('#tasks .task strong')?.textContent==='Open task');
const tasksBeforeAuth=await page.evaluate(()=>window.taskSelectCalls);
await page.locator('#signout').click();
await page.waitForFunction(()=>document.querySelector('#game').classList.contains('hidden'));
assert.equal(await page.locator('#tasks .task').count(),0,'Signed-out DOM cannot retain previously loaded task rows');
assert.equal(await page.locator('#taskcount').textContent(),'','Signed-out task count is erased');
await page.locator('#signin').click();
await page.waitForFunction(()=>document.querySelector('#game:not(.hidden)')!==null && document.querySelector('#tasks .task strong')?.textContent==='Open task');
assert.ok((await page.evaluate(()=>window.taskSelectCalls))>tasksBeforeAuth,'Sign-in fetches a fresh authenticated task snapshot');

// Hidden Pictures integrates its own authenticated server receipt; only
// player-filled cells show artwork, and the title waits for the solution.
await page.locator('#tab-play').click();await page.locator('#open-nonogram').click();
await page.waitForFunction(()=>!document.querySelector('#nonogram-new').disabled);
await page.locator('#nonogram-new').click();
await page.locator('#nonogram-board button.ng-cell').first().waitFor();
const ngCells=page.locator('#nonogram-board button.ng-cell');
assert.equal(await ngCells.count(),256);
assert.ok(await ngCells.evaluateAll(all=>all.every(n=>!n.style.getPropertyValue('--ng-color'))),'No answer colors in puzzle DOM');
assert.equal(await page.locator('#nonogram-title').isVisible(),false);
const ngState=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('mock-nonogram-'+window.authUser.id)));
const firstNg=await ngState();

assert.equal(firstNg.balance,500,'First picture free');
const firstColors=await page.evaluate(async()=>{
 const st=JSON.parse(localStorage.getItem('mock-nonogram-'+window.authUser.id));
 const {loadPictureGrids,decodePictureGrid}=await import(location.origin+'/js/picture-grid.js');
 const image=(await loadPictureGrids({categories:[st.category]})).find(g=>g.id===st.picture_id);
 return Array.from(decodePictureGrid(image),v=>image.palette[v]);
});
const actualCell=firstColors.findIndex(Boolean),wrongCell=firstColors.findIndex(c=>!c),actualColor=firstColors[actualCell];
const cellColor=i=>ngCells.nth(i).evaluate(n=>n.style.getPropertyValue('--ng-color'));
const rgbOf=hex=>'rgb('+[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)).join(', ')+')';
assert.ok(actualCell>=0&&wrongCell>=0);
const marksNow=()=>ngCells.evaluateAll(cells=>cells.map(n=>n.dataset.mark).join(''));
const firstBaseline=await marksNow();
assert.match(await page.locator('#nonogram-progress').textContent(),/^0 \/ 256 cells marked$/);
assert.equal(await page.locator('#nonogram-undo').isDisabled(),true);
assert.equal(await page.locator('#nonogram-restart').isDisabled(),true);
const clueAt=(axis,line,run=0)=>page.locator('#nonogram-board .ng-clue[data-axis="'+axis+'"][data-line="'+line+'"][data-run="'+run+'"]');
const green=async(axis,line,run=0)=>(await clueAt(axis,line,run).getAttribute('data-complete'))==='true';
const filledRanges=line=>{
 const ranges=[];
 for(let i=0;i<line.length;){if(!line[i]){i++;continue;}const start=i++;while(line[i])i++;ranges.push([start,i-1]);}
 return ranges;
};
const rows=Array.from({length:16},(_,y)=>firstColors.slice(y*16,y*16+16));
const rowIndex=rows.findIndex(line=>filledRanges(line).length===2);
const runs=filledRanges(rows[rowIndex]);
assert.ok(rowIndex>=0&&runs.length===2&&runs[0][1]+1<runs[1][0]);
const cellAt=(row,col)=>row*16+col;
const swipeNg=async(from,to)=>{
 await ngCells.nth(from).scrollIntoViewIfNeeded();
 const a=await ngCells.nth(from).boundingBox(),b=await ngCells.nth(to).boundingBox();
 await page.mouse.move(a.x+a.width/2,a.y+a.height/2);await page.mouse.down();
 await page.mouse.move(b.x+b.width/2,b.y+b.height/2,{steps:12});await page.mouse.up();
};
const prevClueSize=await clueAt('row',rowIndex).evaluate(n=>getComputedStyle(n).fontSize);
await swipeNg(cellAt(rowIndex,runs[0][0]),cellAt(rowIndex,runs[0][1]));
assert.equal(await green('row',rowIndex,0),true,'First exact run turns green immediately after the gesture');
assert.equal(await green('row',rowIndex,1),false,'Second distinct run has not been filled');
const confirmedStyle=await clueAt('row',rowIndex).evaluate(n=>{const s=getComputedStyle(n);return {color:s.color,underline:s.textDecorationLine,font:s.fontSize};});
assert.deepEqual(confirmedStyle,{color:'rgb(17, 96, 44)',underline:'underline',font:prevClueSize},'Confirmation is both high contrast and noncolor, with no smaller text');
assert.match(await ngCells.nth(cellAt(rowIndex,runs[0][0])).getAttribute('aria-label'),/confirmed/);
let rowMarks=(await marksNow()).slice(rowIndex*16,rowIndex*16+16);
assert.equal(rowMarks.replaceAll('1','0'),firstBaseline.slice(rowIndex*16,rowIndex*16+16),'The incomplete fixture row gets no new auto-crosses');
const extraCell=cellAt(rowIndex,runs[0][1]+1);
await ngCells.nth(extraCell).click();
assert.equal(await green('row',rowIndex,0),false,'An overlong run loses confirmation');
assert.equal(await ngCells.nth(extraCell).getAttribute('data-mark'),'1','Wrong fill is not removed automatically');
await page.locator('#nonogram-undo').click();assert.equal(await green('row',rowIndex,0),true);
const beforeSecond=await marksNow();
await swipeNg(cellAt(rowIndex,runs[1][0]),cellAt(rowIndex,runs[1][1]));
assert.equal(await green('row',rowIndex,0),true);assert.equal(await green('row',rowIndex,1),true);
rowMarks=(await marksNow()).slice(rowIndex*16,rowIndex*16+16);
assert.equal(rowMarks,rows[rowIndex].map(c=>c?'1':'2').join(''),'A perfectly filled row crosses every remaining blank');
assert.ok(await ngCells.evaluateAll((cells,y)=>cells.slice(y*16,y*16+16).every(n=>n.dataset.mark==='1'||!n.style.getPropertyValue('--ng-color')),rowIndex),'Automatic Xs reveal no art');
await page.locator('#nonogram-undo').click();
assert.equal(await marksNow(),beforeSecond,'One undo reverts the whole initiating swipe and all automatic Xs');
assert.equal(await green('row',rowIndex,1),false);
await page.locator('#nonogram-undo').click();assert.equal(await marksNow(),firstBaseline);
const cols=Array.from({length:16},(_,x)=>Array.from({length:16},(_,y)=>rows[y][x]));
const columnIndex=cols.findIndex(line=>filledRanges(line).length===1&&filledRanges(line)[0][1]-filledRanges(line)[0][0]<15);
const [colStart,colEnd]=filledRanges(cols[columnIndex])[0];
await swipeNg(cellAt(colStart,columnIndex),cellAt(colEnd,columnIndex));
assert.equal(await green('column',columnIndex),true);
const columnMarks=Array.from({length:16},(_,y)=>(cellAt(y,columnIndex)));
const crossedCol=await marksNow();
assert.equal(columnMarks.map(i=>crossedCol[i]).join(''),cols[columnIndex].map(c=>c?'1':'2').join(''),'A complete column auto-crosses blanks');
await page.locator('#nonogram-undo').click();assert.equal(await marksNow(),firstBaseline);
// Restore an old owner save whose correct row predates automatic Xs.
let oldMask='0'.repeat(256).split('');
rows[rowIndex].forEach((c,x)=>{if(c)oldMask[cellAt(rowIndex,x)]='1';});
await page.evaluate(({instance,marks})=>{
 localStorage.setItem('beehive.nonogram.v1.'+window.authUser.id,JSON.stringify({instance,marks,history:['0'.repeat(256)],mode:1,large:false}));
},{instance:firstNg.instance_id,marks:oldMask.join('')});
await page.reload();await page.locator('#game:not(.hidden)').waitFor();await page.locator('#tab-play').click();await page.locator('#open-nonogram').click();
await ngCells.first().waitFor();
assert.equal((await marksNow()).slice(rowIndex*16,rowIndex*16+16),rows[rowIndex].map(c=>c?'1':'2').join(''),'Legacy save normalizes completed lines on load');
assert.equal(await green('row',rowIndex,0),true);assert.equal(await green('row',rowIndex,1),true);
assert.equal((await ngState()).solved,false);assert.equal((await ngState()).balance,500,'Cross normalization does not create a win or spend');
await page.locator('#nonogram-undo').click();assert.equal(await marksNow(),firstBaseline,'Existing undo history remains usable');

await ngCells.nth(actualCell).click();
assert.equal(await cellColor(actualCell),actualColor,'A correct fill shows its actual picture color immediately');
assert.equal(await ngCells.nth(actualCell).evaluate(n=>getComputedStyle(n).backgroundColor),rgbOf(actualColor));
assert.equal(await ngCells.evaluateAll(all=>all.filter(n=>n.style.getPropertyValue('--ng-color')).length),1,'Unmarked cells expose no target colors');
await ngCells.nth(wrongCell).click();
const wrongColor=await cellColor(wrongCell);
assert.ok(firstColors.includes(wrongColor)&&wrongColor,'A mistaken fill gets a plausible actual palette color');
assert.equal(await ngCells.nth(wrongCell).evaluate(n=>getComputedStyle(n).backgroundColor),rgbOf(wrongColor));
assert.match(await ngCells.nth(wrongCell).getAttribute('aria-label'),/: filled$/,'Incorrect fill announces ordinary filled state');
assert.equal(await page.locator('#nonogram-board').getAttribute('data-reveal'),'false');
assert.equal((await ngState()).solved,false);assert.equal((await ngState()).balance,500);
await page.locator('#nonogram-undo').click();assert.equal(await cellColor(wrongCell),'','Undo conceals the wrong fill again');
await ngCells.nth(wrongCell).click();assert.equal(await cellColor(wrongCell),wrongColor,'Mistaken-fill color stays stable on replay');
await page.locator('#nonogram-undo').click();await page.locator('#nonogram-undo').click();
assert.equal(await cellColor(actualCell),'','Undo conceals the correct fill again');
await page.locator('#nonogram-modes button[data-mode="2"]').click();await ngCells.nth(actualCell).click();
assert.equal(await cellColor(actualCell),'','Crossing out a true target reveals no color');
await page.locator('#nonogram-undo').click();await page.locator('#nonogram-modes button[data-mode="1"]').click();
assert.ok(await ngCells.evaluateAll(all=>all.every(n=>!n.style.getPropertyValue('--ng-color'))));

await ngCells.nth(0).click();
assert.equal(await ngCells.nth(0).getAttribute('data-mark'),'1');
const savedMarkColor=await cellColor(0);assert.ok(savedMarkColor);
await page.locator('#nonogram-modes button[data-mode="2"]').click();
await ngCells.nth(1).click();assert.equal(await ngCells.nth(1).getAttribute('data-mark'),'2');
await page.locator('#nonogram-undo').click();assert.equal(await ngCells.nth(1).getAttribute('data-mark'),'0');
await page.locator('#nonogram-restart').click();assert.equal(await ngCells.nth(0).getAttribute('data-mark'),'0');assert.equal(await cellColor(0),'');
await page.locator('#nonogram-undo').click();assert.equal(await ngCells.nth(0).getAttribute('data-mark'),'1');
await page.locator('#nonogram-modes button[data-mode="1"]').click();
// A physical pointer swipe is a single undo transaction.
await ngCells.nth(16).scrollIntoViewIfNeeded();
const ngStart=await ngCells.nth(16).boundingBox(),ngEnd=await ngCells.nth(19).boundingBox();
await page.mouse.move(ngStart.x+ngStart.width/2,ngStart.y+ngStart.height/2);await page.mouse.down();
await page.mouse.move(ngEnd.x+ngEnd.width/2,ngEnd.y+ngEnd.height/2,{steps:8});await page.mouse.up();
assert.deepEqual(await ngCells.evaluateAll(all=>all.slice(16,20).map(n=>n.dataset.mark)),['1','1','1','1']);
assert.ok(await ngCells.evaluateAll(all=>all.slice(16,20).every(n=>n.style.getPropertyValue('--ng-color'))),'Dragged fills reveal color');
await page.locator('#nonogram-undo').click();assert.deepEqual(await ngCells.evaluateAll(all=>all.slice(16,20).map(n=>n.dataset.mark)),['0','0','0','0']);
if(viewport.width<500){
 assert.ok(await page.locator('#nonogram-board').evaluate(n=>n.getBoundingClientRect().right<=innerWidth),'Fitted nonogram stays within phone viewport');
 await page.locator('#nonogram-size').click();assert.ok(await ngCells.first().evaluate(n=>n.getBoundingClientRect().width>=30),'Larger accessible cells');
 await page.locator('#nonogram-modes button[data-mode="3"]').click();
 await page.locator('#nonogram-size').click();
}
await page.reload();await page.locator('#game:not(.hidden)').waitFor();await page.locator('#tab-play').click();await page.locator('#open-nonogram').click();
await ngCells.first().waitFor();assert.equal(await ngCells.nth(0).getAttribute('data-mark'),'1','Owner progress resumes after reload');
assert.equal(await cellColor(0),savedMarkColor,'Same fill color resumes after reload');
// Opening a replacement menu is not itself a spend or abandonment.
await page.locator('#nonogram-new').click();
await page.locator('#nonogram-menu').waitFor();
assert.equal(await (await ngState()).balance,500);
assert.equal((await ngState()).instance_id,firstNg.instance_id);
await narrowConfirm();
const ngBeforeSelection=await exchangeCalls('nonogram'),ngFirstScrolls=await confirmationScrolls('nonogram'),ngNativeBefore=await nativeConfirmCount();
await page.locator('#nonogram-task-unlock').press('Enter');
await verifyAdjacentConfirmation('nonogram',1,'Sweep stairs');
assert.deepEqual(await exchangeCalls('nonogram'),ngBeforeSelection,'First selection does not complete task');
assert.equal(await confirmationScrolls('nonogram'),ngFirstScrolls+1);
await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
await page.waitForFunction(()=>!document.querySelector('#nonogram-confirm-buy').disabled);
assert.equal(await confirmationScrolls('nonogram'),ngFirstScrolls+1,'Hidden Pictures refresh preserves visible confirmation without rescroll');
await page.locator('#nonogram-confirm-cancel').click();
assert.deepEqual(await exchangeCalls('nonogram'),ngBeforeSelection,'Cancel does not spend or unlock');
assert.equal(await page.evaluate(()=>document.activeElement.id),'nonogram-task-unlock');
assert.equal((await ngState()).instance_id,firstNg.instance_id);
assert.equal((await ngState()).balance,500);
await page.locator('#nonogram-close-menu').click();
assert.equal(await ngCells.nth(0).getAttribute('data-mark'),'1');
await page.locator('#nonogram-new').click();
await page.evaluate(()=>{window.mockNgLoseReroll=true;window.mockTaskPullGenerated=true;});
await page.locator('#nonogram-task-reroll').click();
await page.locator('#nonogram-confirm-buy').click();
await page.waitForFunction(()=>document.querySelector('#nonogram-status').textContent.includes('Connection dropped'));
assert.equal((await ngState()).balance,490);
await page.locator('#nonogram-confirm-buy').click();
await page.waitForFunction(()=>document.querySelector('#nonogram-status').textContent.includes('refreshed'));
assert.equal((await ngState()).balance,490,'Reroll retry charged only once');
// The next picture exhausts the mocked pool. Refill should start now,
 // while the puzzle is unsolved, not when she requests another one.
await page.evaluate(()=>{const k='mock-nonogram-'+window.authUser.id,s=JSON.parse(localStorage.getItem(k));s.catalog_count=2;localStorage.setItem(k,JSON.stringify(s));});
const ngBeforeThirdConfirm=await exchangeCalls('nonogram');
await touchScrollOffer('#nonogram-task-unlock-slot-3');
await touchSelect('#nonogram-task-unlock-slot-3');
assert.equal(await page.locator('#nonogram-task-detail-slot-3').innerText(),'My royal linen awaits.');
await verifyAdjacentConfirmation('nonogram',3,'Fold a clean dish towel');
assert.deepEqual(await exchangeCalls('nonogram'),ngBeforeThirdConfirm,'Third selection is also locally confirmed before any mutation');
await page.evaluate(()=>{const b=document.querySelector('#nonogram-confirm-buy');b.click();b.click();});
await page.waitForFunction(()=>document.querySelector('#nonogram-status').textContent.includes('New picture unlocked'));
assert.deepEqual((await exchangeCalls('nonogram')).slice(ngBeforeThirdConfirm.length),[{game:'nonogram',action:'task',slot:3}],'Rapid duplicate confirm sends exactly one selected-task RPC');
assert.equal(await nativeConfirmCount(),ngNativeBefore,'Hidden Pictures task selection, reroll and deliberate confirmation never add a native question');
await restoreConfirmViewport();
assert.equal(await page.evaluate(()=>window.mockNonogramLastTask),3,'Chose third task, not first');
assert.equal((await ngState()).balance,492);
assert.notEqual((await ngState()).instance_id,firstNg.instance_id);
// The next fixture picture has zero-clue columns. They are immediately
// confirmed and crossed, but the untouched puzzle is not a played board.
const zeroClues=page.locator('#nonogram-board .ng-clue').filter({hasText:/^0$/});
assert.ok(await zeroClues.count()>0);
for(let i=0;i<await zeroClues.count();i++){
 const info=await zeroClues.nth(i).evaluate(n=>({...n.dataset}));
 assert.equal(info.complete,'true');
 const cells=await marksNow(),line=Number(info.line);
 assert.ok(Array.from({length:16},(_,k)=>cells[info.axis==='row'?line*16+k:k*16+line]).every(m=>m==='2'),'Zero clue starts fully crossed');
}
assert.match(await page.locator('#nonogram-progress').textContent(),/^0 \/ 256 cells marked$/);
assert.equal(await page.locator('#nonogram-undo').isDisabled(),true);
assert.equal(await page.locator('#nonogram-restart').isDisabled(),true);
assert.equal((await ngState()).solved,false);
await page.waitForFunction(()=>window.pictureRefillCalls.length===1);
assert.deepEqual(await page.evaluate(()=>window.pictureRefillCalls),[{game:'nonogram'}]);
assert.match(await page.locator('#nonogram-seen').textContent(),/Gathering more/);
assert.equal(await page.locator('#nonogram-replace-warning').textContent(),'A new picture, not a hint.','Baseline crosses do not count as an unfinished played board');
const secondBaseline=await marksNow(),zeroIndex=secondBaseline.indexOf('2');
await page.locator('#nonogram-modes button[data-mode="2"]').click();await ngCells.nth(zeroIndex).click();
assert.equal(await marksNow(),secondBaseline,'Toggling a zero-line automatic cross is a no-op');
assert.equal(await page.locator('#nonogram-undo').isDisabled(),true,'No undo entry for a no-op automatic cross');
await page.locator('#nonogram-modes button[data-mode="1"]').click();
const secondTarget=await page.evaluate(async()=>{
 const {loadPictureGrids,binaryPictureMask}=await import(location.origin+'/js/picture-grid.js');
 const st=JSON.parse(localStorage.getItem('mock-nonogram-'+window.authUser.id)),image=(await loadPictureGrids({categories:[st.category]})).find(g=>g.id===st.picture_id);
 return Array.from(binaryPictureMask(image)).indexOf(1);
});
await ngCells.nth(secondTarget).click();assert.equal(await page.locator('#nonogram-restart').isEnabled(),true);
await page.locator('#nonogram-restart').click();assert.equal(await marksNow(),secondBaseline,'Restart restores just baseline crosses');
assert.match(await page.locator('#nonogram-progress').textContent(),/^0 \/ 256 cells marked$/);
assert.equal(await page.locator('#nonogram-restart').isDisabled(),true);
await page.evaluate(async()=>{
 const st=JSON.parse(localStorage.getItem('mock-nonogram-'+window.authUser.id));
 const {loadPictureGrids,binaryPictureMask}=await import(location.origin+'/js/picture-grid.js');
 const image=(await loadPictureGrids({categories:[st.category]})).find(g=>g.id===st.picture_id);
 const mask=binaryPictureMask(image),cells=document.querySelectorAll('#nonogram-board button.ng-cell');
 for(let i=0;i<mask.length;i++)if(mask[i])cells[i].click();
});
await page.waitForFunction(()=>document.querySelector('#nonogram-reward').textContent.includes('+1 coin'));
assert.ok(await page.locator('#nonogram-title').isVisible());
const solvedColors=await page.evaluate(async()=>{
 const st=JSON.parse(localStorage.getItem('mock-nonogram-'+window.authUser.id));
 const {loadPictureGrids,decodePictureGrid}=await import(location.origin+'/js/picture-grid.js');
 const image=(await loadPictureGrids({categories:[st.category]})).find(g=>g.id===st.picture_id);
 return Array.from(decodePictureGrid(image),v=>image.palette[v]??'');
});
assert.deepEqual(await ngCells.evaluateAll(cells=>cells.map(n=>n.style.getPropertyValue('--ng-color'))),solvedColors,'Finished board exactly reproduces the full picture');
assert.ok(await page.locator('#nonogram-board .ng-clue').evaluateAll(clues=>clues.every(n=>n.dataset.complete==='true')),'All clues confirm on final art reveal');
assert.equal((await ngState()).balance,493);
assert.equal(await page.evaluate(()=>window.rpcCalls.filter(x=>x==='claim_daily_game'||x==='play_claims_today').length),0,'Nonogram never uses unrelated daily Play claims');
assert.equal(await page.evaluate(()=>window.pictureRefillCalls.length),1,'Solving does not duplicate the in-flight refill');
const balanceBeforeRefillWait=(await ngState()).balance;
await page.locator('#nonogram-new').click();
await page.waitForFunction(()=>document.querySelector('#nonogram-status').textContent.includes('being gathered'));
assert.equal(await page.locator('#nonogram-menu').isHidden(),true);
assert.equal((await ngState()).balance,balanceBeforeRefillWait);
await page.evaluate(()=>{const k='mock-nonogram-'+window.authUser.id,s=JSON.parse(localStorage.getItem(k));s.catalog_count=3;localStorage.setItem(k,JSON.stringify(s));window.mockImportedPicture=true;});
await page.locator('#nonogram-new').click();await page.locator('#nonogram-menu').waitFor();
await page.locator('#nonogram-coins').click();await page.locator('#nonogram-confirm-buy').click();
await page.waitForFunction(()=>document.querySelector('#nonogram-status').textContent.includes('New picture unlocked'));
assert.equal((await ngState()).picture_id,'atlas-0999999','Fresh shared DB picture has no static asset');
assert.equal(await ngCells.count(),256);
assert.equal((await ngState()).balance,balanceBeforeRefillWait-50);

await page.locator('#back-nonogram').click();
await page.locator('#open-pixel-paint').click();
await page.locator('#pp-new').click();
await page.waitForFunction(()=>document.querySelectorAll('#pp-board .pp-cell').length===256);
assert.equal(await page.locator('#pp-board .pp-cell[data-state="open"]').count(),32);
assert.equal(await page.locator('#pp-supply .pp-masked').first().textContent(),'▤ 3');
assert.equal(await page.locator('#pp-tray .pp-empty').count(),5);
// Real dark theme previously replaced all active paint buttons with gold.
for(const theme of ['light','dark']){
 await page.evaluate(value=>{document.documentElement.dataset.theme=value;},theme);
 assert.equal(await page.locator('#pp-board').evaluate(n=>getComputedStyle(n).backgroundColor),theme==='dark'?'rgb(37, 35, 49)':'rgb(247, 245, 240)',theme+' board canvas');
 const actual=await page.locator('#pp-supply button.pp-bucket').first().evaluate(n=>getComputedStyle(n).backgroundColor);
 assert.equal(actual,'rgb(119, 51, 153)',theme+' bucket exact color');
 assert.notEqual(await page.locator('#pp-tray .pp-empty').first().evaluate(n=>getComputedStyle(n).backgroundColor),'rgb(181, 139, 69)',theme+' empty slot must not be gold');
 const dot=await page.locator('#pp-board .pp-cell[data-state=locked]').first().evaluate(n=>({shadow:getComputedStyle(n).boxShadow,bg:getComputedStyle(n).backgroundColor,dot:getComputedStyle(n,'::after').backgroundColor}));
 assert.deepEqual(dot,{shadow:'none',bg:'rgba(0, 0, 0, 0)',dot:'rgb(119, 51, 153)'},theme+' unboxed dot');
 const outline=await page.locator('#pp-board .pp-cell[data-state=open]').first().evaluate(n=>({border:getComputedStyle(n,'::after').borderTopColor,shadow:getComputedStyle(n,'::after').boxShadow}));
 assert.equal(outline.border,'rgb(119, 51, 153)',theme+' actual paint outline');
 assert.equal(outline.shadow==='none',theme==='light',theme+' dark pigment contrasting edge only on dark canvas');

}

await page.locator('#pp-supply button.pp-bucket').first().click();
assert.equal(await page.locator('#pp-board .pp-cell[data-match="true"]').count(),32);
const match=await page.locator('#pp-board .pp-cell[data-match=true]').first().evaluate(n=>({border:getComputedStyle(n,'::after').borderTopColor,bg:getComputedStyle(n,'::after').backgroundColor}));
assert.deepEqual(match,{border:'rgb(119, 51, 153)',bg:'rgb(119, 51, 153)'},'selected outline highlights in actual paint color');

await page.locator('#pp-board .pp-cell').nth(223).click(); // locked row above frontier; snap to 239
await page.waitForFunction(()=>document.querySelectorAll('#pp-board .pp-cell[data-state="filled"]').length===18);
const ppState=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('mock-pixel-paint-'+window.authUser.id)));
assert.equal((await ppState()).filled.filter(Boolean).length,18);
assert.equal((await ppState()).filled[239],true,'locked tap snaps to nearest exposed cell');
assert.equal((await ppState()).filled[255],false);
// The filled cell has a 120ms background transition; assert the final displayed color.
await page.waitForFunction(()=>getComputedStyle(document.querySelector('#pp-board .pp-cell[data-state=filled]')).backgroundColor==='rgb(119, 51, 153)');
await page.locator('#back-pixel-paint').click();await page.locator('#open-pixel-paint').click();
await page.waitForFunction(()=>document.querySelectorAll('#pp-board .pp-cell[data-state="filled"]').length===18);
for(let i=0;i<6;i++){
 await page.locator('#pp-supply button.pp-bucket').first().click();
 await page.locator('#pp-park').click();
 await page.waitForFunction(n=>JSON.parse(localStorage.getItem('mock-pixel-paint-'+window.authUser.id)).tray.length>=Math.min(n,5),i+1);
 await page.waitForFunction(()=>!document.querySelector('#pp-status')?.textContent.includes('Working'));
}
await page.locator('#pp-task-unlock-slot-2').waitFor();
assert.equal(await page.locator('#pp-tray .pp-empty').count(),0);
await page.locator('#pp-task-unlock-slot-2').click();
await page.locator('#pp-confirm-buy').waitFor();
await page.locator('#pp-confirm-buy').click();
await page.waitForFunction(()=>document.querySelector('#pp-overflow .pp-bucket')!==null);
assert.equal((await ppState()).overflow.length,1);
assert.equal(await page.locator('#pp-tray button.pp-bucket').first().evaluate(n=>getComputedStyle(n).backgroundColor),'rgb(119, 51, 153)');
assert.equal(await page.locator('#pp-overflow button.pp-bucket').first().evaluate(n=>getComputedStyle(n).backgroundColor),'rgb(119, 51, 153)');
assert.equal((await ppState()).balance,503);
assert.match(await page.locator('#pp-seen').textContent(),/Gathering more/);
assert.ok((await page.evaluate(()=>window.pictureRefillCalls)).some(x=>x.game==='pixel-paint'));
assert.equal(await page.locator('#pp-rescue').isHidden(),true);
// Real UI: portrait, grouped play colors, blocked cross-depth link, one
// combined drag/drop, independent leftover, and original shaded completion.
await page.locator('#back-pixel-paint').click();
await page.evaluate(()=>{
 const k='mock-pixel-paint-'+window.authUser.id,s=JSON.parse(localStorage.getItem(k));
 Object.assign(s,{testLinked:true,instance_id:crypto.randomUUID(),version:0,width:12,height:16,filled:Array(192).fill(false),
 picture_grid:{id:'portrait-fixture',title:'Portrait',version:1,width:16,height:16,palette:[null,'#000000','#0d0b0f','#bd2020'],rows:Array(16).fill('1122330000000000')},
 colors:Array.from({length:192},(_,i)=>i%12<6?1:3),
 art_colors:Array.from({length:192},(_,i)=>i%12<6?2:3),
 columns:[[{id:501,color:1,amount:5,partner:503,link:501}],[{id:502,color:3,amount:4},{id:503,color:3,amount:7,partner:501,link:501}],[],[]],tray:[],overflow:[],stuck:null,pending_id:null,solved:false});
 localStorage.setItem(k,JSON.stringify(s));window.mockLinkedPour=null;
});
await page.locator('#open-pixel-paint').click();
await page.waitForFunction(()=>document.querySelectorAll('#pp-board .pp-cell').length===192);
assert.equal(await page.locator('#pp-board').evaluate(n=>getComputedStyle(n).aspectRatio),'12 / 16');
const blackDot=await page.locator('#pp-board .pp-cell[data-state=locked]').first().evaluate(n=>({color:getComputedStyle(n,'::after').backgroundColor,shadow:getComputedStyle(n,'::after').boxShadow,state:n.dataset.lowContrast}));
assert.equal(blackDot.color,'rgb(0, 0, 0)');assert.equal(blackDot.state,'true');assert.notEqual(blackDot.shadow,'none','black dot has a light contrast ring');
const pairA=page.locator('#pp-supply button[data-bucket="501"]');
assert.equal(await pairA.getAttribute('aria-disabled'),'true');
assert.equal(await page.locator('#pp-supply [data-link="501"]').count(),2);
assert.equal(await page.locator('#pp-supply .pp-links line').count(),1);
// Unbury the second column, then both linked heads are selectable.
await page.locator('#pp-supply button[data-bucket="502"]').click();
await page.locator('#pp-park').click();
await page.waitForFunction(()=>document.querySelector('#pp-supply button[data-bucket="503"]'));
assert.equal(await pairA.getAttribute('aria-disabled'),'false');
await pairA.click();
assert.equal(await page.locator('#pp-supply button[aria-pressed=true][data-link="501"]').count(),2);
assert.equal(await page.locator('#pp-board .pp-cell[data-match=true]').count(),24);
const target=page.locator('#pp-board .pp-cell').nth(190);
await pairA.scrollIntoViewIfNeeded();await target.scrollIntoViewIfNeeded();
const from=await pairA.boundingBox(),to=await target.boundingBox(),x=from.x+from.width/2,y=from.y+from.height/2,dx=to.x+to.width/2,dy=to.y+to.height/2;
if(viewport.width<600){
 const cdp=await page.context().newCDPSession(page);
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
 await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:(x+dx)/2,y:(y+dy)/2}]});
 await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:dx,y:dy}]});
 await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();
}else{
 await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(dx,dy,{steps:8});await page.mouse.up();
}
await page.waitForFunction(()=>window.mockLinkedPour!==null);
assert.equal((await page.evaluate(()=>window.mockLinkedPour)).target,191);
assert.equal(await page.locator('#pp-supply [data-link="501"]').count(),0);
assert.equal(await page.locator('#pp-tray [data-bucket="503"]').getAttribute('data-link'),null);
await page.locator('#back-pixel-paint').click();
await page.evaluate(()=>{const k='mock-pixel-paint-'+window.authUser.id,s=JSON.parse(localStorage.getItem(k));s.filled=Array(192).fill(true);s.solved=true;localStorage.setItem(k,JSON.stringify(s));});
await page.locator('#open-pixel-paint').click();
await page.waitForFunction(()=>document.querySelector('#pp-board')?.dataset.solved==='true'&&getComputedStyle(document.querySelector('#pp-board .pp-cell')).backgroundColor==='rgb(13, 11, 15)');
await page.locator('#back-pixel-paint').click();await page.locator('#tab-tasks').click();
// The nonogram reload restores the default Today filter; reestablish the
// preceding authentication scenario's Anytime task selection.
await page.locator('[data-filter="anytime"]').click();
await page.waitForFunction(()=>document.querySelector('#tasks .task strong')?.textContent==='Open task');
assert.deepEqual(errors,[]);
// Cancel only dismisses this form; Complete persists the entered note.
const taskToComplete=page.locator('#tasks .task').filter({hasText:'Open task'});
await taskToComplete.getByRole('button',{name:'Done',exact:true}).click();
const completionForm=taskToComplete.locator('form');
const cancelCompletion=completionForm.getByRole('button',{name:'Cancel completion form'});
const completeTask=completionForm.getByRole('button',{name:'Complete task'});
assert.deepEqual(await completionForm.getByRole('button').allTextContents(),['Cancel','Complete task']);
await completionForm.getByRole('textbox').fill('Do not save this draft');
for(const theme of ['light','dark']){
 await page.evaluate(value=>{document.documentElement.dataset.theme=value;},theme);
 const left=await cancelCompletion.boundingBox(),right=await completeTask.boundingBox();
 assert.ok(left.x+left.width<=right.x && Math.abs(left.y-right.y)<2,'Completion actions are left/right on one row');
 const cancelColor=await cancelCompletion.evaluate(button=>getComputedStyle(button).backgroundColor);
 const completeColor=await completeTask.evaluate(button=>getComputedStyle(button).backgroundColor);
 assert.notEqual(cancelColor,completeColor,'Cancel uses a distinct tint in '+theme);
}
const completionCount=()=>page.evaluate(()=>window.rpcCalls.filter(x=>x==='complete_task_with_notes').length);
const beforeCompletion=await completionCount();
await cancelCompletion.click();
await completionForm.waitFor({state:'detached'});
assert.equal(await completionCount(),beforeCompletion,'Cancel never submits');
assert.equal(await page.evaluate(()=>window.taskRows.find(t=>t.id==='open').status),'open');
await taskToComplete.getByRole('button',{name:'Done',exact:true}).click();
assert.equal(await completionForm.getByRole('textbox').inputValue(),'','Cancel discarded only the unsaved draft');
await completionForm.getByRole('textbox').fill('Save this completion note');
await completeTask.click();
await page.waitForFunction(()=>window.taskRows.find(t=>t.id==='open').completion_notes==='Save this completion note');
assert.equal(await completionCount(),beforeCompletion+1);
await page.locator('[data-filter="completed"]').click();
const finished=page.locator('#tasks .task').filter({hasText:'Open task'});
await finished.getByText('Completion notes: Save this completion note',{exact:true}).waitFor();
await finished.getByRole('button',{name:'Edit notes'}).click();
assert.deepEqual(await finished.locator('form').getByRole('button').allTextContents(),['Cancel','Save notes']);
// An actual CSV file roundtrip in the user's default dark theme. No write
// occurs during export or preview, and explicit deletion archives only.
await page.evaluate(()=>{window.catalogRows=[
 {id:'00000000-0000-4000-8000-000000000001',owner_id:window.authUser.id,title:'CSV dishes',category:'cleaning',property:'Both',locations:['Kitchen'],active:true,suggested_difficulty:'tiny',updated_at:'2026-12-30T00:00:00Z',notes:'quoted, notes',times_done:4,work_compatible:false},
 {id:'00000000-0000-4000-8000-000000000002',owner_id:window.authUser.id,title:'CSV stairs',category:'cleaning',property:'Florence',locations:[],active:true,updated_at:'2026-12-30T00:00:00Z',work_compatible:false},
 {id:'00000000-0000-4000-8000-000000000003',owner_id:window.authUser.id,title:'CSV omitted',category:'other',locations:[],active:true,updated_at:'2026-12-30T00:00:00Z'}
];window.csvBatches=[];});
await page.locator('#csv-tools summary').click();
const downloadPromise=page.waitForEvent('download');
await page.locator('#csv-download').click();
const download=await downloadPromise;
const downloaded=fs.readFileSync(await download.path(),'utf8');
const {parseCsv}=await import('../js/task-csv.js');
const csvRows=parseCsv(downloaded),csvHead=csvRows[0];
assert.equal(csvRows.length,4);
csvRows[1][csvHead.indexOf('Size')]='medium';csvRows[1][csvHead.indexOf('Property')]='Williamsburg';
csvRows[2][0]='DELETE';csvRows.pop();
const newCsv=Array(csvHead.length).fill('');newCsv[csvHead.indexOf('Title')]='New CSV chore';newCsv[csvHead.indexOf('Category')]='household';csvRows.push(newCsv);
const csvEdited=csvRows.map(row=>row.map(cell=>'"'+cell.replaceAll('"','""')+'"').join(',')).join('\r\n');
await page.locator('#csv-file').setInputFiles({name:'edited.csv',mimeType:'text/csv',buffer:Buffer.from(csvEdited)});
await page.locator('#csv-preview').click();
await page.waitForFunction(()=>document.querySelector('#csv-status').textContent.includes('1 add · 1 update · 1 remove'));
assert.equal(await page.evaluate(()=>window.csvBatches.length),0);
assert.equal(await page.locator('#csv-apply').isEnabled(),true);
assert.equal(await page.locator('#csv-changes .task').count(),3);
await page.locator('#csv-apply').click();
await page.waitForFunction(()=>document.querySelector('#csv-status').textContent.startsWith('Applied 1 additions'));
const csvResult=await page.evaluate(()=>({writes:window.csvBatches.length,rows:window.catalogRows}));
assert.equal(csvResult.writes,1);assert.equal(csvResult.rows[0].suggested_difficulty,'medium');assert.equal(csvResult.rows[0].times_done,4);assert.equal(csvResult.rows[1].active,false);assert.equal(csvResult.rows[2].active,true);assert.equal(csvResult.rows[3].title,'New CSV chore');
assert.equal(await page.locator('#csv-apply').isEnabled(),false);
assert.deepEqual(errors,[]);
console.log('PASS mocked browser viewport '+viewport.width+'x'+viewport.height+': disable/enable, active panel, refresh error, timer cancellation race, completed ordering/undo/recompletion, Kae reply copy and multiline composer, no JS errors');await ctx.close();
}
await browser.close();server.close();
})().catch(e=>{console.error(e);process.exit(1)});

