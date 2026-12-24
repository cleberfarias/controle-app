import {allowed,collectSnapshots} from './pluggy-sync.mjs';
const reply=(status,body)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Keep external IDs isolated from personal connections, and make origin visible everywhere.
// The institution was established by the sole selected C6 item in verified Passport.
const familyLabel=label=>'Familiar · '+label.replace(/^MeuPluggy · /,'C6 Bank · ');
export function labelFamilyRows(rows){
  return rows.map(row=>({...row,
    accounts:row.accounts.map(a=>({...a,id:'family:'+a.id,label:familyLabel(a.label),...(a.pendingCardTransactions?{pendingCardTransactions:a.pendingCardTransactions.map(t=>({...t,accountId:'family:'+t.accountId,account:familyLabel(t.account)}))}:{})})),
    transactions:row.transactions.map(t=>({...t,accountId:'family:'+t.accountId,account:familyLabel(t.account)}))
  }));
}
// Never log URLs, IDs, response payloads, credentials or errors from upstream.
const safeReasons=new Set(['consent_check_failed','snapshot_write_failed','not_configured','bad_api_key','item_unavailable','unexpected_connector','accounts_page_incomplete','account_mismatch','no_or_too_many_accounts','invalid_transaction','invalid_transaction_date','unsupported_currency_or_direction','invalid_amount','invalid_page','invalid_cursor','transaction_page_limit','too_many_transactions','remote_request_failed']);
function stageFor(url){
  const path=new URL(url).pathname;
  if(path==='/auth')return 'provider_auth';
  if(path.startsWith('/items/'))return 'provider_item';
  if(path==='/accounts')return 'provider_accounts';
  if(path==='/bills')return 'provider_bills';
  if(path==='/v2/transactions')return 'provider_transactions';
  if(path==='/rest/v1/finance_family_bank_access')return 'consent';
  if(path==='/rest/v1/bank_family_monthly_snapshots')return 'snapshot_write';
  return 'other';
}
export function createFamilyHandler({env=process.env,fetcher=fetch,clock=()=>new Date(),report=(diagnostic)=>console.warn('family_sync_diagnostic',diagnostic)}={}){
 return async function GET(request){
   if(!allowed(request,env.CRON_SECRET))return reply(401,{error:'unauthorized'});
   if(env.FAMILY_BANK_SYNC_ENABLED!=='true')return reply(200,{ok:true,enabled:false});
   const base=env.REACT_APP_SUPABASE_URL,key=env.BANK_SUPABASE_SERVICE_ROLE_KEY,user=env.BANK_OWNER_USER_ID;
   if(!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(base||'')||!key||!uuid.test(user||''))return reply(503,{error:'database_not_configured'});
   let stage='start',status=null;
   const trackedFetch=async(url,options)=>{
     stage=stageFor(url);status=null;
     const res=await fetcher(url,options);
     status=Number.isInteger(res.status)?res.status:null;
     return res;
   };
   try{
     const headers={apikey:key,Authorization:'Bearer '+key};
     const consentUrl=base+'/rest/v1/finance_family_bank_access?user_id=eq.'+encodeURIComponent(user)+'&active=eq.true&select=scope,consent_at,provider_item_id';
     const response=await trackedFetch(consentUrl,{headers,redirect:'error',signal:AbortSignal.timeout(10000)});
     if(!response.ok)throw Error('consent_check_failed');
     const consents=await response.json();
     // No consent row means no provider call and no data access.
     if(!Array.isArray(consents)||consents.length!==1||!['credit','all'].includes(consents[0].scope)||!consents[0].consent_at)return reply(200,{ok:true,enabled:false});
     const id=(env.FAMILY_PLUGGY_ITEM_ID||'').trim();
     const primary=(env.PLUGGY_ITEM_IDS||'').split(',').map(s=>s.trim());
     if(!uuid.test(id)||consents[0].provider_item_id!==id||primary.includes(id)||!env.FAMILY_PLUGGY_CLIENT_ID||!env.FAMILY_PLUGGY_CLIENT_SECRET||env.FAMILY_PLUGGY_CLIENT_ID===env.PLUGGY_CLIENT_ID)return reply(503,{error:'family_configuration_invalid'});
     const scoped={PLUGGY_CLIENT_ID:env.FAMILY_PLUGGY_CLIENT_ID,PLUGGY_CLIENT_SECRET:env.FAMILY_PLUGGY_CLIENT_SECRET,PLUGGY_ITEM_IDS:id,BANK_OWNER_USER_ID:user};
     const rows=labelFamilyRows(await collectSnapshots({fetcher:trackedFetch,env:scoped,now:clock(),accountScope:consents[0].scope,// Passport's official proxy connector uses the name MeuPluggy for the exact
       // consent-bound Item, not the underlying institution. Never allow arbitrary aliases.
       connectorFilter:name=>/\bC6\b/i.test(name)||name==='MeuPluggy'}));
     // Recheck consent before write, so withdrawal during collection cannot repopulate accessible data.
     const recheck=await trackedFetch(consentUrl,{headers,redirect:'error',signal:AbortSignal.timeout(10000)});
     if(!recheck.ok)throw Error('consent_check_failed');
     const after=await recheck.json();
     if(!Array.isArray(after)||after.length!==1||after[0].consent_at!==consents[0].consent_at||after[0].scope!==consents[0].scope||after[0].provider_item_id!==id)return reply(200,{ok:true,enabled:false});
     const saved=await trackedFetch(base+'/rest/v1/bank_family_monthly_snapshots?on_conflict=user_id,month',{method:'POST',headers:{...headers,'Content-Type':'application/json',Prefer:'resolution=merge-duplicates,return=minimal'},body:JSON.stringify(rows.map(row=>({...row,consent_at:consents[0].consent_at}))),redirect:'error',signal:AbortSignal.timeout(10000)});
     if(!saved.ok)throw Error('snapshot_write_failed');
     return reply(200,{ok:true,enabled:true,months:rows.length});
   }catch(err){
     const reason=safeReasons.has(err?.message)?err.message:'unexpected_failure';
     report({stage,status,reason});
     return reply(502,{error:'family_sync_failed_previous_snapshot_preserved'});
   }
 };
}
