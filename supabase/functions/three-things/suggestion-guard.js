// Pure, intentionally conservative duplicate guard for Three Things suggestions.
// The language model supplies the ideas; this rejects high-confidence repeats of
// open tasks, recently suggested work, and duplicates within one generated batch.
// Distinct intentions, targets and clearly smaller scopes remain eligible.
const aliases=new Map(Object.entries({
 stairs:'stair',staircase:'stair',stairway:'stair',steps:'stair',step:'stair',
 fluff:'fur',fuzz:'fur',hair:'fur',hairs:'fur',fuzzy:'fur',
 squashed:'flatten',flattened:'flatten',crushed:'flatten',squished:'flatten',
 lumps:'clump',lump:'clump',clumps:'clump',wad:'clump',wads:'clump',
 shelves:'shelf',shelving:'shelf',countertops:'counter',counters:'counter',
 leaking:'leak',leaky:'leak',dripping:'leak',drips:'leak',
 tiles:'tile',patches:'patch',entryway:'entrance',doorway:'entrance',
 cupboards:'cabinet',cupboard:'cabinet',cabinets:'cabinet',
 boxes:'box',windows:'window',floors:'floor',sinks:'sink',
 fixing:'fix',repairs:'repair',cleaning:'clean',scrubbing:'scrub'
}));
const ignored=new Set([
 'a','an','the','and','or','of','to','for','from','at','by','with','about','on',
 'in','into','around','near','behind','under','beneath','above','below','beside',
 'my','our','your','this','that','these','those','there','here','it','its','is',
 'be','been','being','do','does','doing','get','got','give','make','some','few',
 'little','thing','stuff','something','today','tonight','tomorrow','again',
 'another','next','quick','brief','just','please','one','two','three','minute',
 'minutes','declare','defeat','tackle','deal','try','time','have','has','had'
]);
const actionGroups={
 inspect:['inspect','investigate','check','diagnose','troubleshoot','assess','examine','trace','test','review'],
 repair:['repair','fix','replace','patch','mend','tighten','install','unclog','restore'],
 clean:['clean','sweep','vacuum','scrub','wash','wipe','dust','mop','tidy','dispose','discard','remove','collect'],
 create:['draw','paint','craft','build','sew','write','fold','design','knit','sketch'],
 plan:['plan','research','list','schedule','budget'],
 buy:['buy','purchase','order','shop'],
 contact:['call','email','message','ask']
};
const actionWords=new Map(Object.entries(actionGroups).flatMap(([group,words])=>words.map(w=>[w,group])));
const surfaces=new Set(['stair','floor','counter','sink','faucet','drain','mirror','shelf','desk','window','door','carpet','rug','toilet','wall','ceiling','pipe','fridge','cabinet','roof','table','bed','chair']);
const smallScope=/\b(patch|section|corner|square[ -]foot|small area|tiny area|two[ -]minute|few minutes)\b/i;
const wholeScope=/\b(entire|whole|all|every|deep[ -]clean|full room)\b/i;

function words(value){
 return String(value||'').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'')
  .match(/[a-z0-9]+/g)||[];
}
function canonical(token){
 if(aliases.has(token))return aliases.get(token);
 if(token.endsWith('ies')&&token.length>5)return token.slice(0,-3)+'y';
 if(token.endsWith('s')&&!token.endsWith('ss')&&token.length>4)return token.slice(0,-1);
 return token;
}
function signature(title){
 const tokens=words(title).map(canonical);
 const actions=new Set(tokens.map(x=>actionWords.get(x)).filter(Boolean));
 const content=new Set(tokens.filter(x=>!ignored.has(x)&&!actionWords.has(x)&&x.length>1));
 const targets=new Set([...content].filter(x=>surfaces.has(x)));
 const scope=smallScope.test(title)?'small':wholeScope.test(title)?'whole':'normal';
 return {actions,content,targets,scope};
}
function sharedCount(first,second){
 let n=0;for(const x of first)if(second.has(x))n++;return n;
}
export function isNearDuplicate(first,second){
 const titleA=typeof first==='string'?first:first?.title;
 const titleB=typeof second==='string'?second:second?.title;
 if(!titleA||!titleB)return false;
 const a=signature(titleA),b=signature(titleB);
 const simpleA=words(titleA).map(canonical).filter(x=>!ignored.has(x)).join(' ');
 const simpleB=words(titleB).map(canonical).filter(x=>!ignored.has(x)).join(' ');
 if(simpleA===simpleB)return true;
 if(a.scope!==b.scope&&(a.scope!=='normal'||b.scope!=='normal'))return false;
 // Distinct actions with the same location are not the same task:
 // diagnosing a sink leak and repairing that leak can be separate steps.
 if(a.actions.size&&b.actions.size&&!sharedCount(a.actions,b.actions)){
  // Inspecting and fixing a leak are different stages. But "investigate this
  // particular clump of fur" and "clean that same clump of fur" can be two
  // theatrical titles for one tiny disposal chore.
  const inspectAndClean=(a.actions.has('inspect')&&b.actions.has('clean'))||
    (a.actions.has('clean')&&b.actions.has('inspect'));
  const waste=new Set(['fur','clump','dirt','grime','crumb','trash','litter','dust']);
  const sameWaste=[...waste].some(x=>a.content.has(x)&&b.content.has(x));
  if(!inspectAndClean||!sameWaste||sharedCount(a.content,b.content)<3)return false;
 }
 // Two explicitly different surfaces are distinct jobs even in one room.
 if(a.targets.size&&b.targets.size&&(a.targets.size!==b.targets.size||
    sharedCount(a.targets,b.targets)!==a.targets.size))return false;
 const overlap=sharedCount(a.content,b.content);
 if(overlap<2)return false;
 const small=Math.min(a.content.size,b.content.size);
 const union=a.content.size+b.content.size-overlap;
 return overlap/small>=0.8&&overlap/union>=0.55;
}
export function findSuggestionCollision(candidate,openTasks=[],recentSuggestions=[],accepted=[]){
 const lists=[
  ['open task',openTasks],
  ['recent suggestion',recentSuggestions],
  ['same batch',accepted]
 ];
 for(const [kind,records] of lists){
  for(const record of records||[]){
   if(isNearDuplicate(candidate,record))return {kind,title:record.title||String(record)};
  }
 }
 return null;
}

// Distinct tasks may still overfocus on one physical area. This is a rolling
// diversity guard, NOT a permanent forbidden-topic list. Restrict to concrete
// surfaces/places so generic words like "clean" or "creative" cannot become bans.
const concreteTopics=new Set([
 'stair','sink','floor','shelf','counter','cabinet','window','mirror','rug',
 'toilet','freezer','fridge','desk','porch','roof','bathroom','bedroom'
]);
export function suggestionTopics(record){
 const title=typeof record==='string'?record:record?.title||'';
 const detail=typeof record==='string'?'':record?.detail||'';
 return new Set(words(title+' '+detail)
  // "Take three steps" is not necessarily staircase work.
  .filter(token=>token!=='step'&&token!=='steps')
  .map(canonical).filter(token=>concreteTopics.has(token)));
}
export function saturatedSuggestionTopics(history=[],now=new Date()){
 const counts=new Map(),cutoff=now.getTime()-14*86400000;
 // This small window naturally expires old topics after new suggestions or time.
 for(const record of (history||[]).slice(0,12)){
  const when=Date.parse(record?.created_at||'');
  if(!Number.isFinite(when)||when<cutoff||when>now.getTime()+600000)continue;
  for(const topic of suggestionTopics(record))counts.set(topic,(counts.get(topic)||0)+1);
 }
 return new Set([...counts].filter(([,count])=>count>=2).map(([topic])=>topic));
}
export function findTopicFatigue(candidate,history=[],replacedTitle='',accepted=[],now=new Date()){
 const replaced=suggestionTopics(replacedTitle),cooled=saturatedSuggestionTopics(history,now);
 for(const topic of suggestionTopics(candidate)){
  if(replaced.has(topic))return {kind:'replaced topic',topic};
  if(cooled.has(topic))return {kind:'recently overused topic',topic};
  if((accepted||[]).some(x=>suggestionTopics(x).has(topic)))return {kind:'same batch topic',topic};
 }
 return null;
}

// Explicit durable preference, independent of feedback retention and completion.
// The guard covers the title AND detail; mere listening/reading is not creation.
export const CREATIVE_PREFERENCE="Dawn does not enjoy being assigned to compose songs, poems, lyrics, rhymes, haiku, ballads, or similar verse. Never suggest writing, composing, improvising or performing such an assignment, even as a joke. Completion is NOT evidence of enjoyment.";
export function violatesCreativePreference(record){
 const text=typeof record==='string'?record:[record?.title,record?.detail].filter(Boolean).join(' ');
 const verse=/\b(song[s]?|poem[s]?|poetry|lyric[s]?|haiku[s]?|limerick[s]?|ballad[s]?|sonnet[s]?|couplet[s]?|jingle[s]?|rhyme[s]?|verse[s]?|rap[s]?|ode[s]?|anthem[s]?|ditty|ditties|serenade[s]?)\b/i;
 const create=/\b(compos\w*|writ\w*|creat\w*|mak\w*|invent\w*|draft\w*|craft\w*|sing\w*|perform\w*|improvis\w*|recit\w*|pen\w*|scribbl\w*|rhym\w*|chant\w*)\b/i;
 return verse.test(text)&&create.test(text)||/\b(serenade|rhyme about|wax poetic|put .* to verse)\b/i.test(text);
}
export function purposefulSuggestion(record){
 if(violatesCreativePreference(record))return false;
 const title=String(record?.title||'');
 // Novel cryptogram quests should have a tangible practical benefit, not an
 // imaginative exercise about an object. Restrict category and action together.
 return ['cleaning','household','life_admin','movement','personal care','pet care','food'].includes(record?.category)
 && /\b(clean|wipe|wash|scrub|sort|put|clear|organize|organise|check|inspect|dust|tidy|fold|refill|replace|gather|pack|unpack|recycle|discard|file|label|water|stretch|walk|drink|eat|brush|charge|empty|sweep|mop|vacuum|take out|set aside|prepare|review|restock|rinse|dry|move|feed|cook|chop|slice|peel|moisturize|comb)\b/i.test(title)
 && !/\b(imaginar\w*|pretend|fictional|compose|song|poem|ballad|decree|tribute|haiku|limerick|riddle|joke|roleplay)\b/i.test(title);
}

// Interleaved 10-slot cycle: 4 existing, 3 purposeful, 3 playful. Count only
// persisted suggestions; replacements participate in the same cycle.
export function threeModes(offset,count){
 const cycle=['existing','purposeful','playful','existing','playful','purposeful','existing','playful','existing','purposeful'];
 return Array.from({length:count},(_,i)=>cycle[(Math.max(0,offset)+i)%cycle.length]);
}
