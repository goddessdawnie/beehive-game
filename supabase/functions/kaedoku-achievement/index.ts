import {createClient} from "https://esm.sh/@supabase/supabase-js@2.49.4";
import {canonicalLayout,validateGenerated} from "../../../js/kaedoku-generate.js";
import {rewardCoins} from "../../../js/kaedoku-logic.js";
import {puzzleBank} from "../../../js/kaedoku-puzzles.js";

const origin="https://goddessdawnie.github.io";
const headers={"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Access-Control-Allow-Methods":"POST,OPTIONS","Cache-Control":"no-store"};
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers});
// Generated 11×11 boards use the same owner-scoped reward receipt; the validator decodes a single base-36 region character.
const staticKeys=new Map(Object.entries(puzzleBank).map(([n,boards])=>[Number(n),new Set(boards.map(s=>canonicalLayout(Number(n),s)))]));
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
 if(req.method!=="POST")return reply({error:"Method not allowed"},405);
 const token=req.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
 if(!token)return reply({error:"Sign in required"},401);
 try{
  const url=Deno.env.get("SUPABASE_URL")!,anon=Deno.env.get("SUPABASE_ANON_KEY")!,service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const {data:{user},error:authError}=await createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false}}).auth.getUser(token);
  if(authError||!user)return reply({error:"Sign in required"},401);
  const reader=req.body?.getReader();if(!reader)return reply({error:"Missing board"},400);
  const parts:Uint8Array[]=[];let length=0;
  for(;;){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>4096){await reader.cancel();return reply({error:"Board too large"},413);}parts.push(value);}
  const bytes=new Uint8Array(length);let offset=0;for(const p of parts){bytes.set(p,offset);offset+=p.length;}
  let body;try{body=JSON.parse(new TextDecoder().decode(bytes));}catch{return reply({error:"Invalid JSON"},400);}
  const {n,layout,solution}=body??{},result=validateGenerated(n,layout,solution);
  if(!result||staticKeys.get(n)?.has(canonicalLayout(n,layout)))return reply({error:"Invalid generated puzzle solution"},400);
  const coins=rewardCoins(result.tier);if(!coins)return reply({error:"Not a rewarded difficulty"},400);
  const {data,error}=await createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}}).rpc("claim_generated_kaedoku",{p_owner:user.id,p_id:result.id,p_solution:result.solution,p_coins:coins});
  if(error){console.error("Kaedoku claim failed",error.code);return reply({error:"Could not record achievement"},503);}
  return reply(data);
 }catch{return reply({error:"Could not validate achievement"},503);}
});
