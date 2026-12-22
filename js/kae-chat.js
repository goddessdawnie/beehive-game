// Kae chat presentation and transport controller. Browser-only, no extra storage.
// DOM-safe Markdown, chat history and copy buttons remain identical to the
// previously accepted behavior; the caller supplies the authenticated client.
export function createKaeChatUI({db,el,notice,endpoint,apiKey}){
let chatBusy=false;
async function copyChatMessage(content,button){try{if(!navigator.clipboard?.writeText)throw Error('Clipboard unavailable');await navigator.clipboard.writeText(content);button.textContent='Copied ✓'}catch{button.textContent='Copy failed';notice('Unable to copy this message. Check browser clipboard permissions.')}setTimeout(()=>{if(button.isConnected)button.textContent='⧉ Copy'},1800)}
// Render a deliberately small Markdown subset using DOM nodes, never HTML injection.
function renderChatMarkdown(raw){
 const out=document.createDocumentFragment(), source=String(raw??'');
 const markers=[['***','strong','em'],['**','strong'],['~~','s'],['*','em'],['`','code']];
 function append(parent,text){if(text)parent.append(document.createTextNode(text))}
 function parse(text,parent){
  let i=0,plain='';
  while(i<text.length){
   if(text[i]==='\\' && i+1<text.length && '*~`\\'.includes(text[i+1])){plain+=text[i+1];i+=2;continue}
   const entry=markers.find(([mark])=>text.startsWith(mark,i));
   if(!entry){plain+=text[i++];continue}
   const [mark,...tags]=entry;let end=-1;
   for(let j=i+mark.length;j<=text.length-mark.length;j++){
    if(text.startsWith(mark,j) && (j===0 || text[j-1]!=='\\')){end=j;break}
   }
   if(end<0){plain+=mark;i+=mark.length;continue}
   append(parent,plain);plain='';
   const outer=document.createElement(tags[0]);
   const inner=tags.length>1?outer.appendChild(document.createElement(tags[1])):outer;
   if(mark==='`')append(inner,text.slice(i+mark.length,end));
   else parse(text.slice(i+mark.length,end),inner);
   parent.append(outer);i=end+mark.length;
  }
  append(parent,plain);
 }
 parse(source,out);return out;
}
async function loadChat(){const r=await db.from('mochi_messages').select('role,content,created_at').order('created_at',{ascending:false}).limit(30);if(r.error){notice(r.error.message);return}const log=el('chatlog');log.replaceChildren();for(const m of (r.data||[]).sort((a,b)=>{const time=new Date(a.created_at)-new Date(b.created_at);return time||((a.role==='user'?0:1)-(b.role==='user'?0:1))})){const line=document.createElement('p');line.className='chat-line';const who=document.createElement('strong');who.textContent=m.role==='mochi'?'Kae: ':'You: ';line.append(who);const copy=document.createElement('button');copy.type='button';copy.className='chat-copy';copy.textContent='⧉ Copy';copy.setAttribute('aria-label',m.role==='mochi'?'Copy Kae message':'Copy your message');copy.onclick=()=>void copyChatMessage(m.content,copy);line.append(copy);line.append(renderChatMarkdown(m.content));log.append(line)}if(!r.data?.length){const p=document.createElement('p');p.className='muted';p.textContent='Kae is awaiting an audience. He insists he is not waiting.';log.append(p)}log.scrollTop=log.scrollHeight}
function placeholderReply(input){const s=input.toLowerCase();if(/hello|hi|hey|morning/.test(s))return 'There you are, peasant. The lamp has been conspiring in your absence.';if(/litter|clean|trash|chore/.test(s))return 'At last, an attempt to restore order to my estate. I shall supervise from the hoard.';if(/sorry|busy|tired/.test(s))return 'I shall file that excuse under barely plausible. Sit down, tiny human.';return 'I have opinions, naturally. Continue, servant. The dragon is listening.'}
const chatText=el('chattext');function sizeChatComposer(){chatText.style.height='auto';chatText.style.height=Math.min(chatText.scrollHeight,240)+'px'}chatText.addEventListener('input',sizeChatComposer);chatText.addEventListener('keydown',e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)&&!e.isComposing){e.preventDefault();el('chat').requestSubmit()}});
const picker=el('chat-file'), photo=el('chat-photo'), feedback=el('chatfeedback');
const add=el('chat-add'), remove=el('chat-remove'), submit=el('chat').querySelector('button');
let attachment, generation=0;
function clearAttachment(){
  generation++;
  attachment=undefined;
  picker.value='';
  photo.removeAttribute('src');
  el('chat-note').textContent='';
  el('chat-preview').hidden=true;
  chatText.required=true;
}
async function prepare(file){
  if(file.type==='text/plain'||(!file.type&&/\.txt$/i.test(file.name))){
    if(file.size>8192)throw Error('Choose a text file up to 8 KB.');
    const text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
    if(!text.trim()||text.includes('\0'))throw Error('Choose a nonempty UTF-8 text file.');
    return {type:'text/plain',text};
  }
  if(!['image/jpeg','image/png','image/webp'].includes(file.type))
    throw Error('Choose JPEG, PNG, WebP or a .txt file.');
  if(file.size>16*1024*1024)throw Error('Choose a photo up to 16 MB.');
  const bitmap=await createImageBitmap(file,{imageOrientation:'from-image'});
  try{
    const scale=Math.min(1,1600/Math.max(bitmap.width,bitmap.height));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(bitmap.width*scale));
    canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='white';
    ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
    for(const quality of [.86,.68,.48]){
      const url=canvas.toDataURL('image/jpeg',quality);
      if(url.startsWith('data:image/jpeg;base64,')&&url.length<=2100000)return {type:'image/jpeg',url};
    }
    throw Error('Try a smaller photo.');
  }finally{bitmap.close()}
}
add.onclick=()=>picker.click();
remove.onclick=()=>{clearAttachment();feedback.textContent=''};
picker.onchange=async()=>{
  const file=picker.files[0];
  if(!file||chatBusy)return;
  clearAttachment();
  const current=generation;
  add.disabled=submit.disabled=true;
  feedback.textContent='Preparing…';
  try{
    const ready=await prepare(file);
    if(current!==generation)return;
    attachment=ready;
    photo.hidden=!ready.url;
    if(ready.url)photo.src=ready.url;
    el('chat-note').textContent=ready.text?.slice(0,180)||'';
    el('chat-preview').hidden=false;
    chatText.required=false;
    feedback.textContent='';
  }catch(error){
    feedback.textContent=error.constructor===Error?error.message:'Cannot read this file. Try a photo or UTF-8 text.';
  }finally{add.disabled=submit.disabled=false}
};
el('chat').onsubmit=async e=>{
  e.preventDefault();
  const message=chatText.value.trim();
  if(chatBusy||submit.disabled||(!message&&!attachment))return;
  chatBusy=submit.disabled=add.disabled=remove.disabled=chatText.readOnly=true;
  submit.textContent='Kae is considering…';
  feedback.textContent='';
  try{
    const {data:{session},error}=await db.auth.getSession();
    if(error||!session)throw Error('Please sign in again');
    const response=await fetch(endpoint,{method:'POST',
      headers:{'Content-Type':'application/json','Authorization':'Bearer '+session.access_token,'apikey':apiKey},
      body:JSON.stringify({message,attachment})});
    const result=await response.json();
    if(!response.ok)throw Error(result.error||'Kae is unavailable');
    clearAttachment();
    chatText.value='';
    sizeChatComposer();
    await loadChat();
  }catch(error){
    feedback.textContent=(error.message||'Conversation failed')+' Check chat before retrying.';
  }finally{
    chatBusy=submit.disabled=add.disabled=remove.disabled=chatText.readOnly=false;
    submit.textContent='Send';
  }
};
async function kaeInitiate(mode,itemId){if(mode!=='gift'||chatBusy)return;chatBusy=true;const feedback=el('chatfeedback');feedback.textContent='Kae is inspecting his new possession…';try{const {data:{session}}=await db.auth.getSession();if(!session)throw Error('Please sign in again');const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+session.access_token,'apikey':apiKey},body:JSON.stringify({mode,item_id:itemId})});const result=await response.json();if(!response.ok)throw Error(result.error||'Kae is unavailable');if(!result.skipped)await loadChat();feedback.textContent=''}catch(error){feedback.textContent=error.message||'Kae is unavailable'}finally{chatBusy=false}}
return {loadChat,kaeInitiate,clearAttachment,isBusy:()=>chatBusy};
}
