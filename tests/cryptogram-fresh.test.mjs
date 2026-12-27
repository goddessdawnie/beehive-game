import test from 'node:test';
import assert from 'node:assert/strict';
import {categoryFor,drawKindFor,FRESH_KINDS,repeatedPhrase,recentPromptLines,validMessage,localMessage} from '../js/cryptogram.js';
import {generateFreshMessage,sanitizeAvoid} from '../supabase/functions/cryptogram/fresh-message.js';
const old='My royal decree: no dragon has ever misplaced anything, merely concealed it strategically.';
const repeat='Listen well! No dragon has ever misplaced anything, merely concealed it strategically. So there.';
const fresh='The moon is a silver button on the coat of a very absentminded giant.';
test('fresh selection preserves task and personal weights and splits verified quotations',()=>{
 const counts={};for(let i=0;i<20000;i++){const k=drawKindFor(i),v=categoryFor(i);counts[k??'quote']=(counts[k??'quote']||0)+1;
  assert.ok(v==='quote'?k===null||k==='original':k===v);assert.ok(validMessage(localMessage(i).line));
 }
 for(const [k,w] of Object.entries({quote:.11,original:.11,humor:.19,inspiration:.16,dragon:.16,personal:.15,task:.12}))assert.ok(Math.abs(counts[k]/20000-w)<.02,k);
});
test('repeated sentence fragments are rejected even with different prefixes and endings',()=>{
 assert.equal(repeatedPhrase(repeat,[old]),true);
 assert.equal(repeatedPhrase(old.toUpperCase(),[old]),true);
 assert.equal(repeatedPhrase(fresh,[old]),false);
});
test('prompt history is capped, category-prioritized and excludes personal and task data from generic generation',()=>{
 const history=[{category:'personal',line:old},{category:'task',line:old},{category:'quote',line:fresh},{category:'dragon',line:repeat},...Array(12).fill({category:'humor',line:fresh})];
 const lines=recentPromptLines(history,'dragon');assert.equal(lines.length,8);assert.equal(lines[0],repeat);assert.ok(!lines.includes(old));
 assert.deepEqual(recentPromptLines(history,'personal'),[old]);
 assert.deepEqual(sanitizeAvoid([null,'bad',...Array(10).fill(fresh)]),Array(8).fill(fresh));
});
test('each fresh kind requests one bounded, original, non-task message',async()=>{
 for(const kind of FRESH_KINDS){
  let n=0;
  const result=await generateFreshMessage(kind,246,[old],'test-key',async(url,req)=>{
   n++;assert.equal(url,'https://api.deepseek.com/chat/completions');assert.equal(req.headers.Authorization,'Bearer test-key');
   const body=JSON.parse(req.body);assert.equal(body.model,'deepseek-chat');assert.equal(body.max_tokens,100);assert.ok(req.signal);
   assert.match(body.messages[0].content,/original/);assert.match(body.messages[0].content,/no headings, attribution/);
   const data=JSON.parse(body.messages[1].content);assert.deepEqual(data.recent_messages_to_avoid,[old]);assert.equal(data.variation,246);assert.ok(data.subject);
   return Response.json({choices:[{message:{content:fresh}}]});
  });assert.equal(n,1);assert.equal(result,fresh);
 }
});
test('bad, repeated, missing or unavailable model content falls back instead of retrying',async()=>{
 for(const line of [repeat,old,'bad','"'+fresh+'"','x'.repeat(146)]){
  let n=0;assert.equal(await generateFreshMessage('dragon',1,[old],'key',async()=>{n++;return Response.json({choices:[{message:{content:line}}]});}),null);assert.equal(n,1);
 }
 assert.equal(await generateFreshMessage('original',1,[],'key',async()=>{throw Error('offline');}),null);
 assert.equal(await generateFreshMessage('original',1,[],'key',async()=>new Response('',{status:429})),null);
 assert.equal(await generateFreshMessage('original',1,[],null,()=>assert.fail('unnecessary model call')),null);
});
