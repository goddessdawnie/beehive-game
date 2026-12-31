// Disposable fixture only: compare Dawn's "exhaust one bucket" strategy.
import {PGlite} from '@electric-sql/pglite';
import {randomUUID} from 'node:crypto';
import {initializeFixture} from '../tests/database-fixture.mjs';
import {paintFrontier,nearestPaintTarget} from '../js/pixel-paint.js';
const db=new PGlite();
function spread(c,f,w,i,amount){
 if(!paintFrontier(f,w,i))return [];
 const seen=new Set([i]),queue=[i],result=[];
 for(let h=0;h<queue.length&&result.length<amount;h++){
  const k=queue[h],x=k%w;
  if(!f[k])result.push(k);
  for(const n of [k>=w?k-w:-1,x<w-1?k+1:-1,k<c.length-w?k+w:-1,x?k-1:-1])
   if(n>=0&&!seen.has(n)&&c[n]===c[i]){seen.add(n);queue.push(n);}
 }
 return result;
}
function play(g,seed,certified=false){
 let rng=seed>>>0;const pick=a=>a[((rng=(Math.imul(rng,1664525)+1013904223)>>>0)>>>16)%a.length];
 const c=g.colors,w=g.width??Math.sqrt(c.length),f=Array(c.length).fill(false),cols=structuredClone(g.supply),tray=[],over=[];
 let rescues=0,peak=0,moves=0,last=null,pairs=0,buried=0;
 while(f.some(x=>!x)){
  const heads=cols.map(x=>x[0]).filter(Boolean),available=[...heads.filter(b=>!b.partner||heads.some(p=>p.id===b.partner)),...tray,...over];
  const colors=new Set();for(let i=0;i<c.length;i++)if(paintFrontier(f,w,i))colors.add(c[i]);
  buried+=heads.filter(b=>b.partner&&!heads.some(p=>p.id===b.partner)).length;
  const valid=available.filter(b=>colors.has(b.color)||b.partner&&colors.has(heads.find(p=>p.id===b.partner).color));
  const witness=g.witness[moves];
  const b=certified?available.find(b=>b.id===witness.id):valid.find(b=>b.id===last)||(valid.length?pick(valid):pick(available.filter(b=>heads.includes(b))));
  if(!b)throw Error('stalled '+moves);
  last=b.id;const items=b.partner?[b,heads.find(p=>p.id===b.partner)].sort((a,b)=>a.id-b.id):[b];
  pairs+=items.length===2;
  const tap=certified?witness.target-1:pick(Array.from({length:c.length},(_,i)=>i));
  let spill=false;
  for(const item of items){
   const col=cols.find(x=>x[0]?.id===item.id);
   let target=certified&&items.length===1?tap:nearestPaintTarget(f,w,c,item.color,tap);
   if((!certified&&!valid.length)||(certified&&witness.action==='park'))target=-1;
   const px=target>=0?spread(c,f,w,target,item.amount):[];
   if(certified&&witness.action!=='park'&&px.length===0&&!(witness.defer_partner&&item.id===witness.partner))throw Error('invalid witness '+moves);
   for(const k of px)f[k]=true;item.amount-=px.length;
   if(col){
    col.shift();delete item.partner;delete item.link;
    if(item.amount>0){if(tray.length<5)tray.push(item);else{over.push(item);spill=true;}}
   }else if(!item.amount){let i=tray.indexOf(item);if(i!==-1)tray.splice(i,1);else over.splice(over.indexOf(item),1);}
  }
  if(spill)rescues++;
  peak=Math.max(peak,tray.length);moves++;if(moves>c.length*5)throw Error('infinite');
 }
 if(cols.some(x=>x.length)||tray.length||over.length)throw Error('paint conservation');
 return {rescues,peak,moves,pairs,buried};
}
let old=[];
async function sample(client,v3,portrait=false){
 const grids=await client.query("select picture_id,grid from bee.picture_grid_library where "+(portrait?"grid->>'width'<>grid->>'height'":"grid->>'width'=grid->>'height'")+" order by (picture_id<>'beehive-kae-portrait-v1'),md5(picture_id) limit 8");
 const all=[];
 for(const {picture_id,grid} of grids.rows)for(const h of portrait?[32]:[16,32]){
  const g=(await client.query(v3?'select bee.pixel_paint_generate_v3($1,$2,$3,true) v':'select bee.pixel_paint_generate($1,$2,$3) v',[JSON.stringify(grid),h,'sample-'+picture_id+h])).rows[0].v;
  all.push({picture_id,h,g});
 }
 return all;
}
try{
 const portraitOnly=process.argv.includes('--portraits');
 await initializeFixture(db,randomUUID(),randomUUID(),{beforeMigration:async(c,path)=>{if(!portraitOnly&&path.includes('pixel_paint_links'))old=await sample(c,false);}});
 const fresh=portraitOnly?await sample(db,true,true):await sample(db,true);
 for(const [label,boards] of portraitOnly?[['portraits',fresh]]:[['v2',old],['links',fresh]]){
  let rows=[];
  for(const {picture_id,h,g} of boards){
   const positions=g.supply.flatMap((c,col)=>c.map(b=>({...b,col})));
   if(positions.some(b=>b.partner&&Math.abs(positions.find(p=>p.id===b.partner).col-b.col)!==1))throw Error('Non-adjacent link '+picture_id);
   const witness=play(g,1,true);if(witness.rescues)throw Error('Witness overflow');
   const random=Array.from({length:30},(_,i)=>play(g,i+27));
   rows.push({picture_id,h,width:g.width??h,peak:witness.peak,pairs:witness.pairs,buried:witness.buried,buckets:g.supply.flat().length,totalRescues:random.reduce((s,x)=>s+x.rescues,0),withRescue:random.filter(x=>x.rescues>0).length,max:Math.max(...random.map(x=>x.rescues))});
  }
  console.log(label,JSON.stringify(rows));
 }
}finally{await db.close();}
