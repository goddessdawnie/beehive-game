import {exportCsv,planCsv,readCsvRows} from './task-csv.js?v=20270101-csv1';
// One shared controller; only a fresh owner-scoped diff can enable Apply.
export function createTaskCsvUI({db,el,refresh,stillCurrent}){
 const type=el('csv-kind'),file=el('csv-file'),download=el('csv-download'),preview=el('csv-preview'),apply=el('csv-apply'),status=el('csv-status'),list=el('csv-changes');
 let plan=null,revision=0,busy=false;
 const kind=()=>type.value==='possibilities'?'possibilities':'tasks';
 const history=()=>type.value==='all-tasks';
 const message=s=>status.textContent=s;
 function clear(){revision++;plan=null;apply.disabled=true;apply.textContent='Apply changes';list.replaceChildren();message('')}
 function controls(){
  for(const node of [type,file,download,preview])node.disabled=busy;
  apply.disabled=busy||!plan||!plan.changes.length||!!plan.errors.length;
 }
 async function owner(){const {data,error}=await db.auth.getUser();if(error||!data?.user?.id)throw Error('Sign in first');return data.user.id}
 async function run(fn){
  if(busy)return;
  const rev=revision;
  busy=true;controls();
  try{await fn(rev)}catch(e){if(rev===revision)message(e.message||String(e))}
  finally{busy=false;controls()}
 }
 function ensure(id,rev){if(rev!==revision||!stillCurrent(id))throw Error('Account changed; select the file again.')}
 type.onchange=()=>{clear();file.value='';controls()};
 file.onchange=()=>{clear();controls()};
 download.onclick=()=>run(async rev=>{
  const id=await owner();ensure(id,rev);const k=kind();
  message('Reading all matching rows…');
  const rows=await readCsvRows(db,k,id,history());ensure(id,rev);
  const blob=new Blob([exportCsv(k,rows)],{type:'text/csv;charset=utf-8'});
  const url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download='beehive-'+type.value+'-'+new Date().toISOString().slice(0,10)+'.csv';
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
  message('Exported '+rows.length+' rows. Keep the column names, IDs and versions.');
 });
 preview.onclick=()=>{
  if(busy)return;
  clear();
  void run(async rev=>{
   const selected=file.files[0];if(!selected)throw Error('Choose your edited CSV first.');
   if(selected.size>5_000_000)throw Error('CSV is too large (5 MB maximum).');
   const id=await owner();ensure(id,rev);const k=kind();
   message('Comparing with current records…');
   const [source,rows]=await Promise.all([selected.text(),readCsvRows(db,k,id,k==='tasks')]);ensure(id,rev);
   const result=planCsv(k,source,rows);
   const counts={add:0,update:0,delete:0};for(const c of result.changes)counts[c.action]++;
   plan={...result,id,kind:k,counts};
   const summary=counts.add+' add · '+counts.update+' update · '+counts.delete+' remove · '+result.unchanged+' unchanged';
   message(result.errors.length?summary+' · '+result.errors.length+' errors. Nothing can be applied until fixed.':summary+(result.changes.length?'. Review below, then apply.':'. Nothing to change.'));
   for(const error of result.errors){const p=document.createElement('p');p.className='overdue';p.textContent=error;list.append(p)}
   for(const c of result.changes){
    const card=document.createElement('div');card.className='task';const body=document.createElement('div'),heading=document.createElement('strong'),detail=document.createElement('p');
    heading.textContent=({add:'Add',update:'Update',delete:'Remove'})[c.action]+': '+c.title;
    detail.className='task-notes';detail.style.whiteSpace='pre-wrap';detail.style.overflowWrap='anywhere';detail.textContent=c.summary;body.append(heading,detail);card.append(body);list.append(card);
   }
   apply.textContent='Apply '+result.changes.length+' changes';
  });
 };
 apply.onclick=()=>run(async rev=>{
  const selected=plan;if(!selected||selected.errors.length||!selected.changes.length)return;
  const id=await owner();ensure(id,rev);if(id!==selected.id)throw Error('Account changed; preview again.');
  const expected=selected.counts;
  const changes=selected.changes.map(({id,expected_updated_at,action,patch})=>({id,expected_updated_at,action,patch}));
  // No blind resubmission on a lost response. Reconcile by fresh export/preview.
  plan=null;message('Applying one atomic batch…');
  const {data,error}=await db.rpc('apply_task_csv',{p_owner:id,p_kind:selected.kind,p_changes:changes});ensure(id,rev);
  if(error||data?.added!==expected.add||data?.updated!==expected.update||data?.removed!==expected.delete){
   message((error?.message||'Receipt not confirmed')+'. Refresh or export to verify before importing again.');return;
  }
  list.replaceChildren();file.value='';
  message('Applied '+data.added+' additions, '+data.updated+' updates and '+data.removed+' removals. History and earned coins preserved.');
  await refresh();
 });
 controls();
 return {discard(){clear();file.value='';controls()}};
}
