import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createFamilyHandler,labelFamilyRows} from '../server/family-bank-sync.mjs';
const owner='00000000-0000-0000-0000-000000000001', primary='00000000-0000-0000-0000-000000000002', spouse='00000000-0000-0000-0000-000000000003', card='00000000-0000-0000-0000-000000000004',bank='00000000-0000-0000-0000-000000000005',txid='00000000-0000-0000-0000-000000000006';
const secret='fixture-secret-longer-than-32-characters';
const env={CRON_SECRET:secret,REACT_APP_SUPABASE_URL:'https://fixture.supabase.co',BANK_SUPABASE_SERVICE_ROLE_KEY:'service-only',BANK_OWNER_USER_ID:owner,PLUGGY_CLIENT_ID:'primary-id',PLUGGY_ITEM_IDS:primary,FAMILY_BANK_SYNC_ENABLED:'true',FAMILY_PLUGGY_CLIENT_ID:'family-id',FAMILY_PLUGGY_CLIENT_SECRET:'family-secret',FAMILY_PLUGGY_ITEM_ID:spouse};
const consent={scope:'credit',provider_item_id:spouse,consent_at:'2026-12-23T12:00:00Z'};
const key='fixture-ephemeral';
const now=new Date('2026-12-23T14:00:00Z');
const request=(auth=secret)=>new Request('https://test.invalid/api/family-bank-sync',{headers:{authorization:'Bearer '+auth}});
function fixture(opts={}){
 const calls=[];let checks=0;
 const fetcher=async(url,options)=>{
  calls.push({url,options});const u=new URL(url);let body;
  if(u.pathname==='/rest/v1/finance_family_bank_access'){checks++;body=opts.noConsent||opts.revoked&&checks>1?[]:[{...consent,scope:opts.scope||'credit',provider_item_id:opts.mismatchItem?primary:opts.changedItem&&checks>1?primary:spouse}];}
  else if(u.pathname==='/auth'){assert.deepEqual(JSON.parse(options.body),{clientId:'family-id',clientSecret:'family-secret'});body={apiKey:key};}
  else if(u.pathname.startsWith('/items/'))body={id:spouse,status:opts.status||'UPDATED',executionStatus:'SUCCESS',connector:{name:opts.connector||'C6 Bank (Open Finance)'}};
  else if(u.pathname==='/accounts')body={results:[{itemId:spouse,id:card,type:'CREDIT',subtype:'CREDIT_CARD',currencyCode:'BRL',name:'Card',creditData:{creditLimit:500}},{itemId:spouse,id:bank,type:'BANK',subtype:'CHECKING_ACCOUNT',currencyCode:'BRL',name:'Checking'}],totalPages:1};
  else if(u.pathname==='/bills')body={results:[],totalPages:1};
  else if(u.pathname==='/v2/transactions')body={results:u.searchParams.get('dateFrom').startsWith('2026-12')?[{accountId:u.searchParams.get('accountId'),id:txid,type:'DEBIT',amount:10,currencyCode:'BRL',date:'2026-12-20',status:'POSTED',description:'Synthetic'}]:[],next:null};
  else if(u.pathname==='/rest/v1/bank_family_monthly_snapshots')return new Response(null,{status:201});
  else throw Error('unexpected URL');
  return new Response(JSON.stringify(body),{status:200});
 };return {fetcher,calls};
}
test('family sync disabled and unauthorized have no remote calls',async()=>{
 const f=fixture();assert.equal((await createFamilyHandler({env,fetcher:f.fetcher})(request('wrong'))).status,401);
 assert.deepEqual(await (await createFamilyHandler({env:{...env,FAMILY_BANK_SYNC_ENABLED:'false'},fetcher:f.fetcher})(request())).json(),{ok:true,enabled:false});assert.equal(f.calls.length,0);
});
test('missing consent blocks every provider call even with valid config',async()=>{
 const f=fixture({noConsent:true});const result=await createFamilyHandler({env,fetcher:f.fetcher})(request());assert.equal(result.status,200);
 assert.deepEqual(await result.json(),{ok:true,enabled:false});assert.equal(f.calls.length,1);assert.ok(f.calls[0].url.includes('finance_family_bank_access'));
});
test('credit scope excludes bank accounts, isolated labels and consent version are stored separately',async()=>{
 const f=fixture();const result=await createFamilyHandler({env,fetcher:f.fetcher,clock:()=>now})(request());
 assert.equal(result.status,200);const rows=JSON.parse(f.calls.find(c=>c.url.includes('bank_family_monthly_snapshots')).options.body);
 assert.equal(rows.length,2);assert.equal(rows[1].accounts.length,1);assert.equal(rows[1].accounts[0].id,'family:'+card);assert.match(rows[1].accounts[0].label,/^Familiar/);assert.equal(rows[1].transactions[0].accountId,'family:'+card);assert.equal(rows[1].consent_at,consent.consent_at);
 assert.ok(!f.calls.some(c=>c.url.includes('accountId='+bank)));assert.ok(!f.calls.some(c=>c.url.includes('/rest/v1/bank_monthly_snapshots')));assert.ok(!JSON.stringify(rows).includes('family-secret'));
});
test('mismatched connector, duplicate primary ID or revoked consent never overwrite snapshots',async()=>{
 for(const opts of [{connector:'Outro banco'},{status:'LOGIN_ERROR'},{revoked:true}]){
  const f=fixture(opts);await createFamilyHandler({env,fetcher:f.fetcher,clock:()=>now})(request());assert.ok(!f.calls.some(c=>c.url.includes('bank_family_monthly_snapshots')));
 }
 const f=fixture();const res=await createFamilyHandler({env:{...env,FAMILY_PLUGGY_ITEM_ID:primary},fetcher:f.fetcher})(request());assert.equal(res.status,503);assert.ok(!f.calls.some(c=>c.url.includes('pluggy.ai')));
});
test('full scope supports both account types only when explicitly authorized',async()=>{
 const f=fixture({scope:'all'});assert.equal((await createFamilyHandler({env,fetcher:f.fetcher,clock:()=>now})(request())).status,200);
 const rows=JSON.parse(f.calls.find(c=>c.url.includes('bank_family_monthly_snapshots')).options.body);assert.equal(rows[1].accounts.length,2);
});
test('diagnostics report only an allowlisted stage, status and static reason; no secret or upstream detail',async()=>{
 const reports=[];const f=fixture({connector:'Outro banco'});
 const result=await createFamilyHandler({env,fetcher:f.fetcher,clock:()=>now,report:v=>reports.push(v)})(request());
 assert.equal(result.status,502);assert.deepEqual(reports,[{stage:'provider_item',status:200,reason:'unexpected_connector'}]);
 const other=fixture();
 const error=await createFamilyHandler({env,clock:()=>now,report:v=>reports.push(v),fetcher:async(u,o)=>{
  if(new URL(u).pathname==='/auth')throw Error('fixture secret and private response body');
  return other.fetcher(u,o);
 }})(request());
 assert.equal(error.status,502);
 assert.deepEqual(reports[1],{stage:'provider_auth',status:null,reason:'unexpected_failure'});
 assert.ok(!JSON.stringify(reports).includes('secret'));
 assert.deepEqual(await error.json(),{error:'family_sync_failed_previous_snapshot_preserved'});
});

test('Passport MeuPluggy proxy accepted only for exact consent-bound C6 item and labelled as C6',async()=>{
 const f=fixture({connector:'MeuPluggy',scope:'all'});
 const result=await createFamilyHandler({env,fetcher:f.fetcher,clock:()=>now})(request());
 assert.equal(result.status,200);
 const rows=JSON.parse(f.calls.find(c=>c.url.includes('bank_family_monthly_snapshots')).options.body);
 assert.equal(rows[1].accounts.length,2);
 assert.ok(rows[1].accounts.every(a=>a.label.startsWith('Familiar · C6 Bank · ')));
 assert.ok(rows[1].transactions.every(t=>t.account.startsWith('Familiar · C6 Bank · ')));
 const mismatch=fixture({connector:'MeuPluggy',mismatchItem:true});
 assert.equal((await createFamilyHandler({env,fetcher:mismatch.fetcher,clock:()=>now})(request())).status,503);
 assert.ok(!mismatch.calls.some(c=>c.url.includes('pluggy.ai')));
 const changed=fixture({connector:'MeuPluggy',changedItem:true});
 assert.deepEqual(await (await createFamilyHandler({env,fetcher:changed.fetcher,clock:()=>now})(request())).json(),{ok:true,enabled:false});
 assert.ok(!changed.calls.some(c=>c.url.includes('bank_family_monthly_snapshots')));
});

test('family pending card transactions keep family account IDs without escaping consent namespace',()=>{
 const tx={id:txid,accountId:card,account:'MeuPluggy · Card',status:'PENDING'};
 const [row]=labelFamilyRows([{accounts:[{id:card,label:'MeuPluggy · Card',pendingCardTransactions:[tx]}],transactions:[]}]);
 assert.equal(row.accounts[0].pendingCardTransactions[0].accountId,'family:'+card);
 assert.equal(row.accounts[0].pendingCardTransactions[0].account,'Familiar · C6 Bank · Card');
 assert.equal(row.transactions.length,0);
});
