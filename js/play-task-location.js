export const PLAY_TASK_LOCATIONS=Object.freeze(['Florence','Williamsburg','Anywhere']);
export const playTaskLocation=value=>PLAY_TASK_LOCATIONS.includes(value)?value:'Florence';

// Device-local and account-scoped; all Play games can use the same setting.
// A game snapshots it when creating a new puzzle.
export function createPlayTaskLocation({select,storage=localStorage}){
 let owner=null;
 const key=()=> 'beehive.play.task-location.'+owner;
 const get=()=>playTaskLocation(select.value);
 function setOwner(who){
  owner=who;let value;
  try{if(owner)value=storage.getItem(key());}catch{}
  select.value=playTaskLocation(value);select.disabled=!owner;
 }
 select.addEventListener('change',()=>{
  if(owner)try{storage.setItem(key(),get());}catch{}
 });
 setOwner(null);
 return {get,setOwner};
}
