import {test} from 'node:test';
import assert from 'node:assert/strict';
import {exportCsv,parseCsv,planCsv,csvHeaders,readCsvRows} from '../js/task-csv.js';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const stamp='2026-12-31T22:23:34.123456+00:00';
const poss=(n,title)=>({id:id(n),updated_at:stamp,title,property:'Both',locations:['Kitchen','Porch'],suggested_difficulty:'tiny',category:'cleaning',notes:'A, "quote"\n🐝',work_compatible:false,active:true,times_done:3});
const task=(n,title)=>({id:id(n),updated_at:stamp,title,status:'open',task_location:'Florence',task_category:'cleaning',instructions:null,difficulty:'medium',reward_coins:5,planned_on:'2027-01-01',due_at:null,recurrence_rule:null,completion_notes:null,completed_at:null});
const csv=rows=>rows.map(r=>r.map(s=>'"'+String(s).replaceAll('"','""')+'"').join(',')).join('\r\n');
const edit=(kind,rows,fn)=>{const parsed=parseCsv(exportCsv(kind,rows));fn(parsed,parsed[0]);return csv(parsed)};
test('CSV exact roundtrip, quoted notes and spreadsheet formula protection',()=>{
 const rows=[poss(1,'=HYPERLINK("http://example.test")'),poss(2,"'literal"),poss(3,' @danger')];
 const content=exportCsv('possibilities',rows);
 assert.match(content,/"'=HYPERLINK/);
 const p=planCsv('possibilities',content,rows);
 assert.deepEqual(p,{changes:[],errors:[],unchanged:3});
 assert.throws(()=>parseCsv('"dangling'),/Unclosed/);
 assert.throws(()=>parseCsv('"a"x'),/Unexpected/);
});
test('plan a full Possibility edit, add, archive; omission does not remove',()=>{
 const rows=[poss(1,'Dishes'),poss(2,'Stairs'),poss(3,'Ignore me')];
 const source=edit('possibilities',rows,(lines,h)=>{
  lines[1][h.indexOf('Property')]='Williamsburg';lines[1][h.indexOf('Size')]='Ugh';lines[1][h.indexOf('Notes')]='';
  lines[2][0]='DELETE';lines.pop();
  const fresh=Array(h.length).fill('');fresh[h.indexOf('Title')]='New chore';fresh[h.indexOf('Locations')]='Kitchen, Hall';lines.push(fresh);
 });
 const p=planCsv('possibilities',source,rows,{uuid:()=>id(4)});
 assert.deepEqual(p.errors,[]);
 assert.deepEqual(p.changes.map(c=>[c.action,c.id]),[['update',id(1)],['delete',id(2)],['add',id(4)]]);
 assert.deepEqual(p.changes[0].patch,{property:'Williamsburg',suggested_difficulty:'ugh',notes:null});
 assert.deepEqual(p.changes[2].patch.locations,['Kitchen','Hall']);
 assert.equal(p.changes[2].patch.category,'other');
});
test('stale version, duplicate ID, wrong headers and history edit fail closed',()=>{
 const rows=[task(1,'Clean'),{...task(2,'History'),status:'completed',completion_notes:'Original'}];
 const source=edit('tasks',rows,(lines,h)=>{lines[1][h.indexOf('Size')]='tiny';lines[1][2]='v:old';lines[2][h.indexOf('Title')]='Change';lines.push(lines[1])});
 const p=planCsv('tasks',source,rows);assert.equal(p.errors.length,3);assert.equal(p.changes.length,0);
 assert.throws(()=>planCsv('tasks',exportCsv('possibilities',[]),[]),/Columns/);
 assert.equal(planCsv('tasks',exportCsv('tasks',rows),rows).unchanged,2);
 const deletion=edit('tasks',rows,ch=>ch[2][0]='DELETE');
 assert.match(planCsv('tasks',deletion,rows).errors.join(),/history is read-only/);
});
test('open tasks recalculate default reward on size change and can add future recurrence',()=>{
 const rows=[task(1,'Clean'),task(2,'Feed')];
 const source=edit('tasks',rows,(lines,h)=>{
  lines[1][h.indexOf('Size')]='tiny';lines[2][h.indexOf('Size')]='large';lines[2][h.indexOf('Reward')]='7';
  const fresh=Array(h.length).fill('');for(const [key,v] of Object.entries({'Title':'Furnace','Size':'medium','Due (ISO timestamp)':'2027-02-01T08:00:00-05:00','Repeat':'monthly:1','Planned date':'2027-02-01'}))fresh[h.indexOf(key)]=v;
  lines.push(fresh);
 });
 const p=planCsv('tasks',source,rows,{uuid:()=>id(3)});assert.deepEqual(p.errors,[]);
 assert.deepEqual(p.changes[0].patch,{difficulty:'tiny',reward_coins:2});
 assert.deepEqual(p.changes[1].patch,{difficulty:'large',reward_coins:7});
 assert.equal(p.changes[2].patch.reward_coins,5);
 assert.equal(p.changes[2].patch.recurrence_rule,'monthly:1');
});
test('invalid action, readonly edits, invalid new inputs and duplicate entries cannot apply',()=>{
 const rows=[task(1,'Clean')];
 const invalid=edit('tasks',rows,(lines,h)=>{lines[1][h.indexOf('Status (read only)')]='';});
 assert.match(planCsv('tasks',invalid,rows).errors.join(),/read only/);
 const duplicate=edit('possibilities',[poss(1,'Clean')],(lines)=>{const copy=[...lines[1]];copy[1]='';copy[2]='';lines.push(copy)});
 assert.match(planCsv('possibilities',duplicate,[poss(1,'Clean')]).errors.join(),/identical/);
 const malformed=edit('tasks',rows,(lines,h)=>{lines[1][h.indexOf('Repeat')]='monthly:1';});
 assert.match(planCsv('tasks',malformed,rows).errors.join(),/due date/);
});
test('complete owner-scoped export pages beyond REST limit',async()=>{
 const rows=Array.from({length:1001},(_,i)=>poss(i+1,'Item '+i));
 let reads=0;
 const db={from(table){assert.equal(table,'activity_catalog');let cursor=null;
 const q={select(){return q},eq(k,v){assert.ok(k==='owner_id'&&v==='owner'||k==='active'&&v===true);return q},order(){return q},limit(n){assert.equal(n,500);return q},gt(k,v){cursor=v;return q},then(resolve){reads++;resolve({data:rows.filter(r=>!cursor||r.id>cursor).slice(0,500),count:rows.length,error:null})}};return q}};
 assert.deepEqual(await readCsvRows(db,'possibilities','owner'),rows);assert.equal(reads,3);
});
