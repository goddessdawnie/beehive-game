// Shared spreadsheet codec and side-effect-free planner. Existing record IDs and
// version stamps are immutable; omission is never an instruction to delete.
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const coins={tiny:2,medium:5,large:9,ugh:12};
const nullable=v=>v.trim()?v:null;
const enumValue=(v,values,label)=>{const a=v.trim();if(!a)return null;const x=values.find(x=>x.toLowerCase()===a.toLowerCase());if(!x)throw Error('Invalid '+label+': '+v);return x};
const textValue=(v,max,label)=>{if(v.length>max)throw Error(label+' exceeds '+max+' characters');return nullable(v)};
const title=v=>{const value=textValue(v.trim(),250,'Title');if(!value)throw Error('Title is required');return value};
const date=v=>{v=v.trim();if(!v)return null;if(!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(Date.parse(v))||new Date(v).toISOString().slice(0,10)!==v)throw Error('Use YYYY-MM-DD for Planned Date');return v};
const due=v=>{v=v.trim();if(!v)return null;if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,6})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(v)||!Number.isFinite(Date.parse(v)))throw Error('Due needs ISO date/time with offset, e.g. 2027-01-02T08:00:00-05:00');date(v.slice(0,10));return v};
const difficulty=v=>enumValue(v,['tiny','medium','large','ugh'],'size');
const reward=v=>{if(!/^\d{1,3}$/.test(v.trim()))throw Error('Reward must be 0–999');return Number(v)};
const repeat=v=>{v=v.trim().toLowerCase();if(!v||v==='never')return null;if(!/^(daily|weekly|monthly:(?:0?[1-9]|[12][0-9]|3[01])|every:[1-9][0-9]{0,2}:(days|weeks))$/.test(v))throw Error('Invalid recurrence');return v};
const locations=v=>{const a=v.split(',').map(x=>x.trim()).filter(Boolean);if(a.length>100||a.some(x=>x.length>250))throw Error('Use at most 100 locations, each 250 characters or fewer');return a};
const work=v=>{v=v.trim().toLowerCase();if(!v)return null;if(['yes','true','1'].includes(v))return true;if(['no','false','0'].includes(v))return false;throw Error('Work-compatible must be Yes or No')};
const value=v=>v==null?'':String(v);
const fields={
 possibilities:[
  ['Title','title',title],['Property','property',v=>enumValue(v,['Florence','Williamsburg','Both'],'property')],
  ['Locations','locations',locations,v=>(v||[]).join(', ')],
  ['Size','suggested_difficulty',difficulty],['Category','category',v=>textValue(v.trim(),120,'Category')||'other'],
  ['Notes','notes',v=>textValue(v,20000,'Notes')],['Work-compatible','work_compatible',work,v=>v==null?'':v?'Yes':'No']
 ],
 tasks:[
  ['Title','title',title],['Location','task_location',v=>textValue(v.trim(),120,'Location')],
  ['Size','difficulty',difficulty],['Category','task_category',v=>textValue(v.trim(),120,'Category')],
  ['Notes','instructions',v=>textValue(v,20000,'Notes')],['Reward','reward_coins',reward],
  ['Due (ISO timestamp)','due_at',due],['Planned date','planned_on',date],['Repeat','recurrence_rule',repeat],
  ['Status (read only)','status',null],['Completion notes (read only)','completion_notes',null],
  ['Completed at (read only)','completed_at',null]
 ]
};
const base=['Action','ID (do not edit)','Version (do not edit)'];
export const csvHeaders=kind=>[...base,...fields[kind].map(f=>f[0])];
// Reversible Excel formula guard. Escape a literal initial apostrophe as well.
function shield(v){return /^(?:'|\s*[=+\-@]|[\t\r\n])/.test(v)?"'"+v:v}
function unshield(v){return v.startsWith("'")&&shield(v.slice(1))===v?v.slice(1):v}
const quote=v=>'"'+shield(value(v)).replaceAll('"','""')+'"';
const line=(r,kind)=>['',r.id,'v:'+r.updated_at,...fields[kind].map(([,k,,format])=>(format||value)(r[k]))];
export function exportCsv(kind,rows){
 return '\ufeff'+[csvHeaders(kind),...rows.map(r=>line(r,kind))].map(r=>r.map(quote).join(',')).join('\r\n')+'\r\n';
}
export function parseCsv(source){
 if(source.length>5_000_000)throw Error('CSV is too large (5 MB maximum).');
 const s=source.replace(/^\ufeff/,'');let rows=[],row=[],cell='',quoted=false,closed=false;
 function push(){row.push(unshield(cell));cell='';closed=false}
 function end(){push();if(row.some(v=>v!==''))rows.push(row);row=[];if(rows.length>30000)throw Error('CSV has too many rows.')}
 for(let i=0;i<s.length;i++){
  const c=s[i];
  if(quoted){if(c==='"'){if(s[i+1]==='"'){cell+='"';i++}else{quoted=false;closed=true}}else cell+=c;continue}
  if(c===','){push();continue}
  if(c==='\r'||c==='\n'){if(c==='\r'&&s[i+1]==='\n')i++;end();continue}
  if(closed)throw Error('Unexpected characters after quoted cell');
  if(c==='"'){if(cell!=='')throw Error('Unexpected quote inside cell');quoted=true;continue}
  cell+=c;
 }
 if(quoted)throw Error('Unclosed quoted cell');
 if(row.length||cell||closed)end();
 return rows;
}
const same=(a,b)=>JSON.stringify(a??null)===JSON.stringify(b??null);
const getField=(r,f)=>(f[3]||value)(r[f[1]]);
export function planCsv(kind,source,current,{uuid=()=>crypto.randomUUID()}={}){
 const all=parseCsv(source),headers=csvHeaders(kind),head=all.shift()||[];
 if(head.length!==headers.length||new Set(head).size!==head.length||headers.some(h=>!head.includes(h)))throw Error('Columns do not match the '+kind+' export. Keep the exported column headers.');
 const records=new Map(current.map(r=>[r.id,r])),seen=new Set(),changes=[],errors=[];let unchanged=0;
 all.forEach((raw,i)=>{
  try{
   if(raw.length!==head.length)throw Error('Wrong number of cells');
   const row=Object.fromEntries(head.map((h,j)=>[h,raw[j]])),id=row[base[1]].trim().toLowerCase(),stamp=row[base[2]],action=row.Action.trim().toUpperCase();
   if(action!==''&&action!=='DELETE')throw Error('Action must be blank or DELETE');
   if(id&&(!UUID.test(id)||seen.has(id)))throw Error('Invalid or duplicate ID');
   if(id)seen.add(id);
   const old=id?records.get(id):null;
   if(id&&!old)throw Error('Record not found; export again or remove this row from the file');
   if(!id&&stamp)throw Error('New records must have both ID and Version blank');
   if(!id&&action)throw Error('DELETE needs an existing ID');
   const differences=fields[kind].filter(f=>old?row[f[0]]!==getField(old,f):row[f[0]]!=='');
   if(old&&!action&&!differences.length){unchanged++;return}
   if(old&&stamp!=='v:'+old.updated_at)throw Error('Changed since export; export again before editing this row');
   if(old&&kind==='tasks'&&old.status!=='open')throw Error('Task history is read-only');
   if(old&&kind==='possibilities'&&!old.active)throw Error('Possibility already archived');
   if(action==='DELETE'){
    changes.push({id,expected_updated_at:old.updated_at,action:'delete',patch:{},title:old.title,summary:kind==='tasks'?(old.recurrence_rule?'Stop recurring series (all open occurrences)':'Cancel open task'):'Archive possibility (history stays)'});
    return;
   }
   const patch={},details=[];
   for(const f of (old?differences:fields[kind])){
    const [label,key,parse]=f,rawValue=row[label];
    if(!parse){if(old||rawValue!=='')throw Error(label+' cannot be edited');continue}
    if(!old&&key==='reward_coins'&&!rawValue.trim())continue;
    const next=parse(rawValue);
    if(!old||!same(next,old[key])){patch[key]=next;details.push(label+': '+(old?getField(old,f)||'(blank)':'(new)')+' → '+getField({[key]:next},f))}
   }
   if(kind==='tasks'){
    const size=patch.difficulty??(Object.hasOwn(patch,'difficulty')?null:old?.difficulty);
    if(!old&&!Object.hasOwn(patch,'reward_coins')||old&&Object.hasOwn(patch,'difficulty')&&!Object.hasOwn(patch,'reward_coins')){
     patch.reward_coins=coins[size]??5;details.push('Reward: '+(old?.reward_coins??'(new)')+' → '+patch.reward_coins);
    }
    const next={...old,...patch};
    if(next.recurrence_rule&&!next.due_at)throw Error('Recurring tasks need a due date');
   }
   if(!Object.keys(patch).length){unchanged++;return}
   // Reject exact duplicate blank-ID inserts, including another new row in the same file.
   if(!old&&[...current,...changes.filter(c=>c.action==='add').map(c=>c.patch)].some(r=>
    (kind==='possibilities'?r.active!==false:r.status===undefined||r.status==='open')&&Object.entries(patch).every(([k,v])=>same(v,r[k]))))throw Error('An identical entry already exists; use its existing ID');
   changes.push({id:id||uuid(),expected_updated_at:old?.updated_at??null,action:old?'update':'add',patch,title:patch.title||old.title,summary:details.join('\n')});
  }catch(e){errors.push('Row '+(i+2)+': '+e.message)}
 });
 if(changes.length>500)errors.push('At most 500 changes per import; split into smaller files.');
 return {changes,errors,unchanged};
}
export async function readCsvRows(db,kind,owner,history=false){
 const table=kind==='tasks'?'tasks':'activity_catalog';
 const select=['id','updated_at',...(kind==='possibilities'?['active']:[]),...fields[kind].map(f=>f[1])].join(',');
 let result=[],cursor=null,total=null;
 while(true){
  let q=db.from(table).select(select,cursor?{}:{count:'exact'}).eq('owner_id',owner).order('id',{ascending:true}).limit(500);
  if(kind==='possibilities')q=q.eq('active',true);
  else if(!history)q=q.eq('status','open');
  if(cursor)q=q.gt('id',cursor);
  const {data,error,count}=await q;
  if(error)throw Error(error.message);
  if(!cursor){if(!Number.isInteger(count))throw Error('Incomplete export: count unavailable');total=count}
  if(!Array.isArray(data)||data.some(r=>!r.id||!r.updated_at))throw Error('Incomplete export; refresh and retry.');
  result.push(...data);
  if(result.length===total&&new Set(result.map(r=>r.id)).size===total)return result;
  if(result.length>=total||data.length<500)throw Error('Data changed during export; retry.');
  cursor=data.at(-1).id;
 }
}
