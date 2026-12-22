import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {attachmentTurn} from '../supabase/functions/kae-chat/attachment.js';
import * as history from '../supabase/functions/kae-chat/history-context.js';

test('Kae checks auth and attachment bounds, keeps file contents out of subsequent requests',async()=>{
 const source=readFileSync('supabase/functions/kae-chat/index.ts','utf8').replace(/^import .*$/gm,'');
 const calls=[],saved=[];
 let handler;
 const mock={
  auth:{getUser:async token=>({data:{user:token==='fixture'?{}:null}})},
  rpc:async name=>({data:name==='mochi_context_snapshot'?{character:{card:'Fixture dragon'},recent_messages:saved}:{tasks:[]}}),
  from:()=>({
   select(){return this},eq(){return this},order(){return this},limit(){return {data:[]}},
   insert(rows){saved.push(...rows.map(row=>({...row,created_at:new Date().toISOString()})));return {}}
  })
 };
 const scope={
  ...history,attachmentTurn,createClient:()=>mock,
  Deno:{serve:fn=>{handler=fn},env:{get:()=>'fixture'}},
  fetch:async(_,opts)=>{
   calls.push(JSON.parse(opts.body));
   return Response.json({choices:[{message:{content:'Your gilded corner intrigues me.'}}]});
  }
 };
 new Function(...Object.keys(scope),source)(...Object.values(scope));
 const send=async(body,token='fixture')=>(await handler(new Request('https://example.invalid',{
  method:'POST',headers:{origin:'https://goddessdawnie.github.io',authorization:'Bearer '+token},
  body:JSON.stringify(body)
 }))).status;
 const attachment={type:'text/plain',text:'fixture only'};
 assert.equal(await send({attachment},'invalid'),401);
 assert.equal(await send({attachment,mode:'tap'}),400);
 assert.equal(await send({attachment:{type:'image/jpeg',url:'https://example.invalid'}}),400);
 assert.equal(await send({attachment:{type:'image/jpeg',url:'data:image/jpeg;base64,AAAA'}}),400);
 assert.equal(await send({attachment:{...attachment,text:'é'.repeat(4097)}}),400);
 assert.equal(calls.length,0);
 assert.equal(await send({attachment,message:'What stands out?'}),200);
 assert.equal(calls[0].model,'deepseek-flash');
 assert.equal(calls[0].thinking.type,'disabled');
 assert.match(calls[0].messages[0].content,/Fixture dragon/);
 assert.match(calls[0].messages.at(-1).content,/fixture only/);
 assert.match(saved[0].content,/Text file.*What stands out/);
 assert.equal(await send({message:'Why?'}),200);
 assert.equal(calls[1].model,'deepseek-chat');
 assert.match(JSON.stringify(calls[1]),/gilded corner/);
 assert.doesNotMatch(JSON.stringify([saved,calls[1]]),/fixture only/);
});
