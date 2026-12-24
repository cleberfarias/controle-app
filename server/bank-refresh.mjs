import {createClient} from '@supabase/supabase-js';
import {createHandler} from './pluggy-sync.mjs';
import {createFamilyHandler} from './family-bank-sync.mjs';
const reply=(status,body)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
function dbFor(env){
 const url=env.REACT_APP_SUPABASE_URL,key=env.BANK_SUPABASE_SERVICE_ROLE_KEY;
 if(!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url||'')||!key||!env.BANK_OWNER_USER_ID)return null;
 return createClient(url,key,{auth:{autoRefreshToken:false,persistSession:false,detectSessionInUrl:false}});
}
export function createRefreshHandler({env=process.env,makeDb=dbFor,clock=()=>new Date(),primary=createHandler,family=createFamilyHandler}={}){
 return async function POST(request){
  if(request.method!=='POST')return reply(405,{error:'method_not_allowed'});
  const token=request.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1];
  if(!token||token.length>10000)return reply(401,{error:'unauthorized'});
  const db=makeDb(env);
  if(!db||!env.CRON_SECRET||env.CRON_SECRET.length<32)return reply(503,{error:'refresh_unavailable'});
  try{
   const {data,error}=await db.auth.getUser(token);
   if(error||data?.user?.id!==env.BANK_OWNER_USER_ID)return reply(401,{error:'unauthorized'});
   const id=data.user.id;
   const {data:access,error:accessError}=await db.from('finance_owner_access').select('user_id').eq('user_id',id).maybeSingle();
   if(accessError||access?.user_id!==id)return reply(401,{error:'unauthorized'});
   // Avoid overlapping a regular collection. Neither refresh endpoint triggers an upstream bank refresh.
   const hour=Number(new Intl.DateTimeFormat('en-GB',{timeZone:'America/Sao_Paulo',hour:'2-digit',hourCycle:'h23'}).format(clock()));
   if(hour>=9&&hour<12)return reply(409,{error:'daily_sync_window'});
   const {data:claimed,error:claimError}=await db.rpc('claim_finance_bank_refresh',{p_user_id:id});
   if(claimError)return reply(503,{error:'refresh_unavailable'});
   if(claimed!==true)return reply(429,{error:'refresh_cooldown'});
   const requestFor=()=>new Request('https://controle-app-one.vercel.app/api/bank-sync',{headers:{Authorization:'Bearer '+env.CRON_SECRET}});
   const [p,f]=await Promise.allSettled([primary({env,clock})(requestFor()),family({env,clock})(requestFor())]);
   const result={personal:'failed',family:'failed'};
   if(p.status==='fulfilled'&&p.value.ok)result.personal='imported';
   if(f.status==='fulfilled'&&f.value.ok){
    try{const body=await f.value.json();result.family=body.enabled===false?'skipped':'imported';}catch{}
   }
   const ok=result.personal==='imported'||result.family==='imported';
   return reply(ok?200:502,{...result});
  }catch{return reply(502,{error:'refresh_failed'});}
 };
}
