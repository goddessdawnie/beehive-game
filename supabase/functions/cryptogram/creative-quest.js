import {generateTaskPull,validateNovel} from "../_shared/task-pull.js";
import {isNearDuplicate} from "../three-things/suggestion-guard.js";

const titleKey=s=>String(s||"").trim().replace(/\s+/g," ").toLowerCase();
export function validateQuest(raw,open=[],recent=[],now=new Date()){
 return validateNovel(raw?.suggestion,{open,recent,now});
}
export function questConflict(info){
 if(!info)return false;
 if(info.partial||!Array.isArray(info.tasks)||typeof info.title!=="string")return true;
 // Exact matches are safely reused/rechecked by the task transaction.
 if(info.tasks.some(t=>titleKey(t.title)===titleKey(info.title)))return false;
 return info.tasks.some(t=>isNearDuplicate(info.title,t.title));
}

export async function generateCreativeQuest(db,owner,issueHistory,seed,apiKey,fetcher=fetch,candidates=[]){
 const results=await generateTaskPull(db,owner,{apiKey,count:1,policy:'quest',candidates,history:issueHistory,seed,fetcher});
 return results?.[0]??null;
}
