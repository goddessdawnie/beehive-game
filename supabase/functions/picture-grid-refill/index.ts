import {createClient} from "https://esm.sh/@supabase/supabase-js@2.49.4";
import {gatherPictureBatch} from "./atlas.js";
const headers={"Access-Control-Allow-Origin":"https://goddessdawnie.github.io","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Access-Control-Allow-Methods":"POST,OPTIONS","Cache-Control":"no-store"};
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers});
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
 if(req.method!=="POST")return reply({error:"Method not allowed"},405);
 const token=req.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
 if(!token)return reply({error:"Sign in required"},401);
 try{
  const url=Deno.env.get("SUPABASE_URL")!,anon=Deno.env.get("SUPABASE_ANON_KEY")||Deno.env.get("SUPABASE_PUBLISHABLE_KEY")!,service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const userDb=createClient(url,anon,{global:{headers:{Authorization:"Bearer "+token}},auth:{persistSession:false,autoRefreshToken:false}});
  const {data:{user},error:authError}=await userDb.auth.getUser(token);
  if(authError||!user)return reply({error:"Sign in required"},401);
  // The only caller-provided choice is a supported game adapter.
  const stream=req.body?.getReader();if(!stream)return reply({error:"Invalid request"},400);
  const parts:Uint8Array[]=[];let size=0;
  for(;;){const {done,value}=await stream.read();if(done)break;size+=value.length;if(size>512){await stream.cancel();return reply({error:"Invalid request"},400);}parts.push(value);}
  let body;try{body=JSON.parse(await new Blob(parts).text());}catch{return reply({error:"Invalid request"},400);}
  if(!["nonogram","pixel-paint"].includes(body?.game))return reply({error:"Unsupported picture game"},400);
  const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:lease,error}=await admin.rpc("picture_grid_reserve_refill",{p_owner:user.id,p_game:body.game});
  if(error)return reply({error:"Could not check picture supply"},503);
  if(!lease?.reserved)return reply({started:false,reason:lease?.reason});
  const run=async()=>{
   let batch:{grids:unknown[];advance:boolean}={grids:[],advance:false};
   try{batch=await gatherPictureBatch(lease.offset);}catch{console.warn("Picture source temporarily unavailable");}
   const result=await admin.rpc("picture_grid_finish_refill",{p_token:lease.token,p_grids:batch.grids,p_advance:batch.advance});
   if(result.error)console.warn("Picture refill could not finish");
  };
  // A page close must not cancel the already reserved import.
  // @ts-ignore Supabase EdgeRuntime is provided by the hosted runtime.
  EdgeRuntime.waitUntil(run().catch(()=>console.warn("Picture refill interrupted")));
  return reply({started:true});
 }catch{return reply({error:"Could not start picture refill"},503);}
});
