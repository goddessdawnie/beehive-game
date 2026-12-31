// Synthetic simulation: no live user data or RPCs.
import {PGlite} from '@electric-sql/pglite';
import {randomUUID} from 'node:crypto';
import {initializeFixture} from '../tests/database-fixture.mjs';
import {paintFrontier} from '../js/pixel-paint.js';
const db=new PGlite(),q=async(sql,params=[])=>(await db.query(sql,params)).rows;
function spread(c,f,w,i,amount,legacy=false){
 if(!paintFrontier(f,w,i))return [];
 const seen=new Set([i]),queue=[i],result=[];
 for(let head=0;head<queue.length&&result.length<amount;head++){
  const k=queue[head],x=k%w,y=k/w|0;
  if(!f[k])result.push(k);
  for(const n of [y?k-w:-1,x<w-1?k+1:-1,y<w-1?k+w:-1,x?k-1:-1])
   if(n>=0&&!seen.has(n)&&c[n]===c[i]&&(!legacy||!f[n])){seen.add(n);queue.push(n);}
 }
 return result;
}
function play(g,w,seed,legacy=false,certified=false){
 let rng=seed>>>0;const pick=a=>a[(rng=(Math.imul(rng,1664525)+1013904223)>>>0)%a.length];
 const c=g.colors,f=Array(c.length).fill(false),cols=structuredClone(g.supply),tray=[],over=[];
 let rescues=0,peak=0,moves=0;
 while(f.some(x=>!x)){
  const available=[...cols.map(x=>x[0]).filter(Boolean),...tray,...over];
  const byColor=new Map();for(let i=0;i<c.length;i++)if(paintFrontier(f,w,i)){if(!byColor.has(c[i]))byColor.set(c[i],[]);byColor.get(c[i]).push(i);}
  const valid=available.filter(b=>byColor.has(b.color));
  const witness=g.witness[moves]; 
  const b=certified?available.find(b=>b.id===witness.id):valid.length?pick(valid):pick(cols.map(x=>x[0]).filter(Boolean));
  if(!b)throw Error('stalled '+moves);
  const col=cols.find(x=>x[0]?.id===b.id);
  const target=certified?witness.target-1:valid.length?pick(byColor.get(b.color)):-1;
  const px=target>=0?spread(c,f,w,target,b.amount,legacy):[];
  if(certified&&px.length===0)throw Error('invalid witness '+moves);
  for(const k of px)f[k]=true;
  b.amount-=px.length;
  if(col){col.shift();if(b.amount>0){if(tray.length<5)tray.push(b);else{over.push(b);rescues++;}}}
  else if(!b.amount){let i=tray.indexOf(b);if(i!==-1)tray.splice(i,1);else over.splice(over.indexOf(b),1);}
  peak=Math.max(peak,tray.length);moves++;
  if(moves>c.length*5)throw Error('infinite');
 }
 if(cols.some(x=>x.length)||tray.length||over.length)throw Error('paint conservation');
 return {rescues,peak,moves,buckets:g.supply.flat().length};
}
let old=[];
async function sample(client){
 const grids=await client.query("select picture_id,grid from bee.picture_grid_library order by (picture_id<>'beehive-kae-portrait-v1'),md5(picture_id) limit 8");
 const all=[];
 for(const {picture_id,grid} of grids.rows)for(const w of [16,32]){
  const g=(await client.query('select bee.pixel_paint_generate($1,$2,$3) v',[JSON.stringify(grid),w,'sample-'+picture_id+w])).rows[0].v;
  all.push({picture_id,w,g});
 }
 return all;
}
try{
 await initializeFixture(db,randomUUID(),randomUUID(),{beforeMigration:async(c,path)=>{if(path.includes('pixel_paint_regions'))old=await sample(c);}});
 let fresh=await sample(db);
 for(const [label,boards,legacy] of [['old',old,true],['new',fresh,false]]){
  let rows=[];
  for(const {picture_id,w,g} of boards){
   const witness=play(g,w,1,legacy,true);if(witness.rescues)throw Error('Witness overflow');
   const random=Array.from({length:20},(_,i)=>play(g,w,i+27,legacy));
   rows.push({picture_id,w,witnessPeak:witness.peak,buckets:witness.buckets,avgRescues:random.reduce((s,x)=>s+x.rescues,0)/random.length,withRescue:random.filter(x=>x.rescues>0).length,maxRescue:Math.max(...random.map(x=>x.rescues))});
  }
  console.log(label,JSON.stringify(rows));
 }
}finally{await db.close();}
