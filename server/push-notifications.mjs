import {createHash} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import * as webpush from 'web-push';
import daily from '../src/lib/dailySummary.js';
import {allowed} from './pluggy-sync.mjs';
const {dayInBrazil,previousDay,dailySummary,isDailyCoverageConfirmed,summaryPayload}=daily;
const TABLE='finance_push_subscriptions';
const KEY_TABLE='finance_push_vapid';
const subject='https://controle-app-one.vercel.app/';
const headers={'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const reply=(status,body)=>new Response(JSON.stringify(body),{status,headers});
const digest=endpoint=>createHash('sha256').update(endpoint).digest('hex');

export function validSubscription(sub){
  if(!sub||typeof sub.endpoint!=='string'||sub.endpoint.length>2048||sub.endpoint.length<10)return false;
  try{
    const u=new URL(sub.endpoint), h=u.hostname;
    const allowedHost=h==='fcm.googleapis.com'||h==='updates.push.services.mozilla.com'||h==='web.push.apple.com'||h.endsWith('.push.apple.com')||h.endsWith('.notify.windows.com');
    if(u.protocol!=='https:'||u.port||u.username||u.password||u.hash||!allowedHost)return false;
    if(typeof sub.keys?.p256dh!=='string'||typeof sub.keys?.auth!=='string'||!/^[-_A-Za-z0-9]+={0,2}$/.test(sub.keys.p256dh)||!/^[-_A-Za-z0-9]+={0,2}$/.test(sub.keys.auth))return false;
    const publicKey=Buffer.from(sub.keys.p256dh,'base64url'), auth=Buffer.from(sub.keys.auth,'base64url');
    return publicKey.length===65&&publicKey[0]===4&&auth.length===16;
  }catch{return false;}
}
function dbFor(env){
  const url=env.REACT_APP_SUPABASE_URL, key=env.BANK_SUPABASE_SERVICE_ROLE_KEY;
  if(!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url||'')||!key||!env.BANK_OWNER_USER_ID)return null;
  return createClient(url,key,{auth:{autoRefreshToken:false,persistSession:false,detectSessionInUrl:false}});
}
async function owner(db,env,request){
  const token=request.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1];
  if(!token||token.length>10000)return null;
  const {data,error}=await db.auth.getUser(token);
  if(error||data?.user?.id!==env.BANK_OWNER_USER_ID)return null;
  const {data:access,error:accessError}=await db.from('finance_owner_access').select('user_id').eq('user_id',data.user.id).maybeSingle();
  return !accessError&&access?.user_id===data.user.id?data.user.id:null;
}
async function vapid(db, provider=webpush){
  async function read(){
    const {data,error}=await db.from(KEY_TABLE).select('public_key,private_key').eq('id','default').maybeSingle();
    if(error)throw Error('key_read_failed');
    return data;
  }
  let row=await read();
  if(!row){
    const keys=provider.generateVAPIDKeys();
    const {error}=await db.from(KEY_TABLE).upsert({id:'default',public_key:keys.publicKey,private_key:keys.privateKey},{onConflict:'id',ignoreDuplicates:true});
    if(error)throw Error('key_initialization_failed');
    row=await read();
  }
  if(!row?.public_key||!row?.private_key)throw Error('key_unavailable');
  return {publicKey:row.public_key,privateKey:row.private_key,subject};
}
function publicStatus(row){
  return {enabled:!!row,showValues:row?.show_values===true,lastStatus:row?.last_status||null,lastSentDay:row?.last_sent_day||null};
}
async function send(provider,keys,sub,payload){
  if(!validSubscription(sub))throw Error('invalid_subscription');
  return provider.sendNotification(sub,JSON.stringify(payload),{vapidDetails:keys,TTL:6*3600,urgency:'normal',timeout:10000});
}
export function createSubscriptionHandler({env=process.env,makeDb=dbFor,provider=webpush,clock=()=>new Date()}={}){
  return async function handler(request){
    const db=makeDb(env);
    if(!db)return reply(503,{error:'notifications_unavailable'});
    try{
      const userId=await owner(db,env,request);
      if(!userId)return reply(401,{error:'unauthorized'});
      if(request.method==='GET'){
        const keys=await vapid(db,provider);
        return reply(200,{publicKey:keys.publicKey});
      }
      if(request.method!=='POST')return reply(405,{error:'method_not_allowed'});
      const raw=await request.text();if(raw.length>10000)return reply(413,{error:'request_too_large'});
      let body;try{body=JSON.parse(raw);}catch{return reply(400,{error:'invalid_request'});}
      if(!validSubscription(body?.subscription)||!['status','enable','disable','test'].includes(body.action))return reply(400,{error:'invalid_subscription'});
      const sub={endpoint:body.subscription.endpoint,keys:{p256dh:body.subscription.keys.p256dh,auth:body.subscription.keys.auth}};
      const hash=digest(sub.endpoint);
      const {data:existing,error}=await db.from(TABLE).select('endpoint_hash,show_values,last_sent_day,last_status,last_test_at').eq('endpoint_hash',hash).eq('user_id',userId).maybeSingle();
      if(error)throw Error('subscription_read_failed');
      if(body.action==='status')return reply(200,publicStatus(existing));
      if(body.action==='disable'){
        const {error:removeError}=await db.from(TABLE).delete().eq('endpoint_hash',hash).eq('user_id',userId);
        if(removeError)throw Error('subscription_remove_failed');return reply(200,{enabled:false});
      }
      if(body.action==='enable'){
        if(!existing){
          const {count,error:countError}=await db.from(TABLE).select('endpoint_hash',{count:'exact',head:true}).eq('user_id',userId);
          if(countError)throw Error('subscription_count_failed');if((count||0)>=10)return reply(409,{error:'device_limit'});
        }
        // Authentication and owner allowlist applied above; only the authenticated owner's endpoint can be registered.
        const {data,error:writeError}=await db.from(TABLE).upsert({endpoint_hash:hash,user_id:userId,subscription:sub,show_values:body.showValues===true,updated_at:clock().toISOString()},{onConflict:'endpoint_hash'}).select('show_values,last_sent_day,last_status').single();
        if(writeError)throw Error('subscription_save_failed');
        return reply(200,publicStatus(data));
      }
      if(!existing)return reply(409,{error:'not_registered'});
      const cutoff=new Date(clock().getTime()-60000).toISOString();
      const {data:claim,error:claimError}=await db.from(TABLE).update({last_test_at:clock().toISOString()}).eq('endpoint_hash',hash).eq('user_id',userId).or('last_test_at.is.null,last_test_at.lt.'+cutoff).select('endpoint_hash');
      if(claimError)throw Error('test_claim_failed');if(!claim?.length)return reply(429,{error:'test_rate_limited'});
      const keys=await vapid(db,provider);
      try{await send(provider,keys,sub,{title:'Controle Financeiro',body:'Notificação de teste. Seus avisos estão ativados.',tag:'controle-teste',url:'/'});
        return reply(200,{accepted:true});
      }catch(e){
        if([404,410].includes(e?.statusCode))await db.from(TABLE).delete().eq('endpoint_hash',hash).eq('user_id',userId);
        return reply(502,{error:'push_not_accepted'});
      }
    }catch{return reply(502,{error:'notifications_unavailable'});}
  };
}

// Current-month personal card summaries only. No inference from transaction
// values or balances, and no family card can trigger a personal notification.
export function lowLimitCount(snapshot,now=new Date()){
  if(!isDailyCoverageConfirmed(snapshot,now)||!Array.isArray(snapshot?.accounts))return 0;
  const eligible=new Set();
  for(const card of snapshot.accounts){
    if(card?.kind!=='CREDIT'||typeof card.id!=='string'||!card.id||card.id.startsWith('family:'))continue;
    const limit=card.creditLimitCents,available=card.availableCreditLimitCents;
    // An explicitly reported negative availability means the credit limit
    // was exceeded. Unknown or inconsistent amounts are not classified.
    if(!Number.isSafeInteger(limit)||limit<=0||!Number.isSafeInteger(available)||available>limit)continue;
    if(available<=Math.floor(limit/5))eligible.add(card.id);
  }
  return eligible.size;
}
function combinedPayload(date,summary,showValues,lowCount){
  const payload=summaryPayload(date,summary,showValues);
  if(!lowCount)return payload;
  // Never place account names, balances or card identifiers on the lock screen.
  const warning=showValues===true
    ?('Limite baixo: '+(lowCount===1?'1 cartão pessoal':lowCount+' cartões pessoais')+' com até 20% disponível. Confira no app.')
    :'Atenção: limite de cartão pessoal baixo. Confira no app.';
  return {...payload,title:'Controle Financeiro · Limite baixo',body:warning+' '+payload.body};
}
export function createDailyHandler({env=process.env,makeDb=dbFor,provider=webpush,clock=()=>new Date()}={}){
  return async function GET(request){
    if(!allowed(request,env.CRON_SECRET))return reply(401,{error:'unauthorized'});
    const db=makeDb(env);
    if(!db)return reply(503,{error:'notifications_unavailable'});
    try{
      const userId=env.BANK_OWNER_USER_ID;
      const {data:access,error:accessError}=await db.from('finance_owner_access').select('user_id').eq('user_id',userId).maybeSingle();
      if(accessError||access?.user_id!==userId)return reply(503,{error:'owner_unavailable'});
      const {data:devices,error:devicesError}=await db.from(TABLE).select('endpoint_hash,subscription,show_values,last_sent_day').eq('user_id',userId).limit(10);
      if(devicesError)throw Error('subscriptions_unavailable');
      if(!devices?.length)return reply(200,{ok:true,devices:0,sent:0});
      const now=clock(), date=previousDay(now);
      const pending=devices.filter(d=>!d.last_sent_day||d.last_sent_day<date);
      if(!pending.length)return reply(200,{ok:true,devices:devices.length,sent:0});
      const digestMonth=date.slice(0,7), currentMonth=dayInBrazil(now).slice(0,7);
      const sameMonth=digestMonth===currentMonth;
      const {data:snapshot,error:snapshotError}=await db.from('bank_monthly_snapshots').select('synced_at,provider_synced_at,transactions'+(sameMonth?',accounts':'')).eq('user_id',userId).eq('month',digestMonth).maybeSingle();
      if(snapshotError)throw Error('snapshot_unavailable');
      const summary=isDailyCoverageConfirmed(snapshot,now)&&Array.isArray(snapshot?.transactions)?dailySummary(snapshot.transactions,date):null;
      let limitSnapshot=sameMonth?snapshot:null;
      if(!sameMonth){
        // At a month boundary, the previous month keeps transaction history
        // but has no card summaries. A failure here must not stop the digest.
        try{
          const {data,error}=await db.from('bank_monthly_snapshots').select('synced_at,provider_synced_at,accounts').eq('user_id',userId).eq('month',currentMonth).maybeSingle();
          if(!error)limitSnapshot=data;
        }catch{/* Skip the limit warning; preserve the existing daily digest. */}
      }
      const lowCount=lowLimitCount(limitSnapshot,now);
      const keys=await vapid(db,provider);
      let sent=0,failed=0;
      for(const device of pending){
        // Claim the day atomically before the send, preventing duplicate notifications on retries.
        const {data:claim,error:claimError}=await db.from(TABLE).update({last_sent_day:date,last_status:'sending'}).eq('endpoint_hash',device.endpoint_hash).eq('user_id',userId).or('last_sent_day.is.null,last_sent_day.lt.'+date).select('endpoint_hash');
        if(claimError){failed++;continue;}if(!claim?.length)continue;
        let status='failed';
        try{
          await send(provider,keys,device.subscription,combinedPayload(date,summary,device.show_values,lowCount));
          status='accepted';sent++;
        }catch(e){failed++;if([404,410].includes(e?.statusCode)){await db.from(TABLE).delete().eq('endpoint_hash',device.endpoint_hash).eq('user_id',userId);continue;}}
        await db.from(TABLE).update({last_status:status}).eq('endpoint_hash',device.endpoint_hash).eq('user_id',userId);
      }
      return reply(200,{ok:failed===0,day:date,sent,failed,sourceFresh:summary!==null});
    }catch{return reply(502,{error:'notification_job_failed'});}
  };
}
