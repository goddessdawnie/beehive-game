// Transient chamber blurb only. No call into the Chat controller or history.
export function createKaeAmbient({getSession, requestLine, paint, now=()=>Date.now(), cooldownMs=30000}){
 let owner=null, automatic=false, busy=false, lastTap=-Infinity, generation=0;
 function setOwner(next){
  if(owner===next)return;
  owner=next;automatic=false;busy=false;lastTap=-Infinity;generation++;
  paint('');
 }
 async function refresh({manual=false}={}){
  if(!owner||busy)return false;
  if(manual){
   const time=now();
   if(time-lastTap<cooldownMs)return false;
   lastTap=time;
  }else if(automatic)return false;
  // A manual request during loading also satisfies the initial one-shot.
  automatic=true;
  const current=generation;
  busy=true;
  try{
   const session=await getSession();
   if(!session||current!==generation)return false;
   const line=await requestLine(session);
   if(current!==generation||typeof line!=='string'||!line.trim())return false;
   paint(line);
   return true;
  }catch{/* Keep the previous observation on transient failure. */return false;}
  finally{if(current===generation)busy=false;}
 }
 return {setOwner,refresh};
}
