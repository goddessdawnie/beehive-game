import {createClient} from "https://esm.sh/@supabase/supabase-js@2.49.4";
import {generateTaskPull} from "../_shared/task-pull.js";
const cors={"Access-Control-Allow-Origin":"https://goddessdawnie.github.io","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Access-Control-Allow-Methods":"POST,OPTIONS","Cache-Control":"no-store"};
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:cors});
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
 if(req.method!=="POST")return reply({error:"Method not allowed"},405);
 const token=req.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
 if(!token)return reply({error:"Sign in required"},401);
 try{
  const url=Deno.env.get("SUPABASE_URL")!,anon=Deno.env.get("SUPABASE_ANON_KEY")||Deno.env.get("SUPABASE_PUBLISHABLE_KEY")!,service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const db=createClient(url,anon,{global:{headers:{Authorization:"Bearer "+token}},auth:{persistSession:false,autoRefreshToken:false}});
  const {data:{user},error:authError}=await db.auth.getUser(token);
  if(authError||!user)return reply({error:"Sign in required"},401);
  const raw=await req.text();if(raw.length>1024)return reply({error:"Invalid menu"},400);
  const {game,instance,version}=JSON.parse(raw);
  if(!["nonogram","pixel-paint","gem-vault","kaedoku","wordle-helper","hex-wumpus"].includes(game)||typeof instance!=="string"||instance.length<1||instance.length>128||!Number.isInteger(version)||version<0)return reply({error:"Invalid menu"},400);
  const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
  const args={p_owner:user.id,p_game:game,p_instance:instance,p_version:version};
  const begin=await admin.rpc("task_pull_begin",args);
  if(begin.error||!begin.data)return reply({error:"Menu unavailable"},409);
  if(!begin.data.reserved)return reply(begin.data);
  const choices=await generateTaskPull(db,user.id,{apiKey:Deno.env.get("DEEPSEEK_API_KEY"),count:begin.data.slots.length,policy:"boost",pref:begin.data.location,candidates:begin.data.candidates,history:begin.data.history,avoid:begin.data.task_offers,seed:crypto.getRandomValues(new Uint32Array(1))[0]}).catch(()=>null);
  const done=await admin.rpc("task_pull_finish",{...args,p_items:choices??[]});
  if(done.error||!done.data)return reply({error:"Menu unavailable"},409);
  return reply(done.data);
 }catch{return reply({error:"Task pull unavailable"},503);}
});
