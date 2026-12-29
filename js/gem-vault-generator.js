// Version 1 of a deterministic server-seeded shuffle. Keep the SQL twin in
// bee.gem_vault_candidate_v1 stable: existing receipts reference these boards.
import {boardKey,completed,solved,transfer} from './gem-vault.js';
export const GRADES=['Gentle','Classic','Tricky','Fiendish','Diabolical','Nefarious'];
export const MAX_ATTEMPTS=4096;
const MOD=4294967296;
export function candidate(seed,grade,attempt){
 if(!Number.isInteger(seed)||seed<0||seed>=MOD||!GRADES.includes(grade)||!Number.isInteger(attempt)||attempt<0||attempt>=MAX_ATTEMPTS)return null;
 const large=grade==='Nefarious',palette=large?12:9;
 const colors=large?10+seed%3:grade==='Gentle'?4:grade==='Classic'?5:grade==='Diabolical'?9:6+seed%3;
 const empty=['Fiendish','Diabolical'].includes(grade)?1:2;
 const copies=grade==='Gentle'?2:4,offset=(seed+attempt)%palette;
 const tokens=Array.from({length:colors*copies},(_,i)=>(Math.floor(i/copies)+offset)%palette);
 let s=(seed+attempt*2654435761)>>>0;
 for(let i=tokens.length-1;i>0;i--){
  s=(Math.imul(s,1664525)+1013904223)>>>0;
  const j=Math.floor(s*(i+1)/MOD);[tokens[i],tokens[j]]=[tokens[j],tokens[i]];
 }
 const gems=copies===2?tokens.flatMap(c=>[c,c]):tokens;
 return Array.from({length:colors},(_,i)=>gems.slice(i*4,i*4+4)).concat(Array.from({length:empty},()=>[]));
}
// Relabeling- and column-invariant recent comparison. This conservative
// signature may treat a few different layouts as similar, which is harmless.
export function fingerprint(board){
 const palette=[...new Set(board.flat())];
 const patterns=board.map(stack=>{const seen=[];return stack.map(c=>{if(!seen.includes(c))seen.push(c);return seen.indexOf(c)}).join('')}).sort();
 const colorPositions=palette.map(c=>Array.from({length:4},(_,pos)=>board.filter(s=>s[pos]===c).length).join('')).sort();
 const pairs=[];
 for(let i=0;i<palette.length;i++)for(let j=i+1;j<palette.length;j++)pairs.push(board.filter(s=>s.includes(palette[i])&&s.includes(palette[j])).length);
 return patterns.join('|')+';'+colorPositions.join('|')+';'+pairs.sort((a,b)=>a-b).join(',');
}
function candidates(board){
 const next=[];
 for(let a=0;a<board.length;a++){
  if(!board[a].length||completed(board[a]))continue;
  let usedEmpty=false;
  for(let b=0;b<board.length;b++){
   if(!board[b].length){
    if(usedEmpty||board[a].every(c=>c===board[a][0]))continue;
    usedEmpty=true;
   }
   const move=transfer(board,a,b);if(!move)continue;
   const score=(board[b].length?10:0)+move.count*3+(completed(move.board[b])?25:0)+(!move.board[a].length?15:0);
   next.push({a,b,score,board:move.board});
  }
 }
 return next.sort((a,b)=>b.score-a.score);
}
export function solveCandidate(board,limit=4000){
 const visited=new Map(),path=[];let calls=0;
 function dfs(b){
  if(solved(b))return true;
  if(++calls>limit||path.length>=85)return false;
  const k=boardKey(b),best=visited.get(k);if(best!==undefined&&best<=path.length)return false;
  visited.set(k,path.length);
  for(const m of candidates(b)){
   path.push([m.a,m.b]);if(dfs(m.board))return true;path.pop();if(calls>limit)return false;
  }
  return false;
 }
 return dfs(board)?path.slice():null;
}
export function findCandidate(seed,grade,recent=[],start=0,end=MAX_ATTEMPTS){
 const min={Gentle:4,Classic:8,Tricky:13,Fiendish:14,Diabolical:15,Nefarious:30}[grade];
 for(let attempt=start;attempt<Math.min(end,MAX_ATTEMPTS);attempt++){
  const board=candidate(seed,grade,attempt);if(!board||board.some(completed))continue;
  const signature=fingerprint(board);if(recent.includes(signature))continue;
  const proof=solveCandidate(board);if(proof&&proof.length>=min)return {attempt,board,proof,signature};
 }
 return null;
}
// Yield between small bounded slices so a slow phone can still render, scroll,
// and cancel by leaving/signing out. Gameplay does not need a network call.
export async function generateCandidate(seed,grade,recent=[],stillCurrent=()=>true){
 for(let start=0;start<MAX_ATTEMPTS&&stillCurrent();start+=16){
  const result=findCandidate(seed,grade,recent,start,start+16);if(result)return result;
  await new Promise(resolve=>setTimeout(resolve,0));
 }
 return null;
}
