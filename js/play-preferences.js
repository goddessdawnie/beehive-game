// Reusable owner-scoped device preference. Games opt in explicitly; changing
// modes never edits an already issued board or its reward/assistance contract.
const key=owner=>'beehive.play.preferences.v1.'+owner;
export function readPlayMode(storage,owner){
 if(!owner)return 'normal';
 try{return JSON.parse(storage.getItem(key(owner)))?.mode==='relaxing'?'relaxing':'normal';}catch{return 'normal';}
}
export function writePlayMode(storage,owner,mode){
 if(!owner||!['normal','relaxing'].includes(mode))return false;
 try{let previous={};try{const value=JSON.parse(storage.getItem(key(owner)));if(value&&typeof value==='object'&&!Array.isArray(value))previous=value;}catch{}
  storage.setItem(key(owner),JSON.stringify({...previous,mode}));return true;}catch{return false;}
}
