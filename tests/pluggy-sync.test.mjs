import {test} from 'node:test';
import assert from 'node:assert/strict';
import {allowed,months,normalize,accountSummary,collectSnapshots,createHandler} from '../server/pluggy-sync.mjs';
const item='00000000-0000-0000-0000-000000000001'; const owner='00000000-0000-0000-0000-000000000002'; const acc='00000000-0000-0000-0000-000000000003'; const txid='00000000-0000-0000-0000-000000000004';
const secret='synthetic-test-secret-0123456789012345'; const env={PLUGGY_CLIENT_ID:'fixture-id',PLUGGY_CLIENT_SECRET:'fixture-secret',PLUGGY_ITEM_IDS:item,BANK_OWNER_USER_ID:owner,CRON_SECRET:secret,BANK_SYNC_ENABLED:'true',REACT_APP_SUPABASE_URL:'https://fixture.supabase.co',BANK_SUPABASE_SERVICE_ROLE_KEY:'fixture-server-only'};
const now=new Date('2026-12-23T12:00:00Z');
const request=(token)=>new Request('https://test.invalid/api/bank-sync',{headers:token?{authorization:'Bearer '+token}:{}});
const account={id:acc,itemId:item,type:'BANK',subtype:'CHECKING_ACCOUNT',currencyCode:'BRL',name:'Conta Teste',label:'Banco Teste'};
const transaction={id:txid,accountId:acc,type:'DEBIT',amount:-12.34,currencyCode:'BRL',date:'2026-12-01T00:00:00Z',description:'Mercado fictício',status:'POSTED'};
function fixture(opts={}){const calls=[];const fetcher=async(url,options)=>{calls.push({url,options});const u=new URL(url);let body;
 if(u.pathname==='/auth')body={apiKey:'fixture-ephemeral-key'};
 else if(u.pathname.startsWith('/items/'))body={id:item,status:opts.itemStatus||'UPDATED',executionStatus:opts.executionStatus||'SUCCESS',connector:{name:'Banco Teste'}};
 else if(u.pathname==='/accounts')body={results:[account],totalPages:1};
 else if(u.pathname==='/v2/transactions') {if(opts.failPage)return new Response('{}',{status:500});const month=u.searchParams.get('dateFrom').slice(0,7);body={results:month==='2026-12'?[transaction]:[],next:opts.loop?'?after=same':(!u.searchParams.get('after')&&month==='2026-12'?'?after=abc%3D':null)};}
 else if(u.pathname==='/rest/v1/bank_monthly_snapshots')return new Response(null,{status:opts.failWrite?500:201});else throw Error('unexpected URL');
 return new Response(JSON.stringify(body),{status:200});};return {calls,fetcher};}
test('cron auth fails closed and date uses Brasília',()=>{assert.equal(allowed(request(),secret),false);assert.equal(allowed(request('wrong'),secret),false);assert.equal(allowed(request(secret),secret),true);assert.equal(allowed(request(''),''),false);assert.deepEqual(months(new Date('2027-01-01T01:00:00Z')),['2026-11','2026-12']);});
test('bank debit and card debit direction, pending, currency and bill payment',()=>{assert.equal(normalize(account,transaction,'2026-12').amountCents,-1234);assert.equal(normalize({...account,type:'CREDIT'},{...transaction,amount:12.34},'2026-12').amountCents,-1234);assert.equal(normalize(account,{...transaction,status:'PENDING'},'2026-12'),null);assert.equal(normalize({...account,type:'CREDIT'},{...transaction,type:'CREDIT',amount:-12.34,providerCode:'PAGAMENTO_FATURA'},'2026-12').billPayment,true);assert.throws(()=>normalize(account,{...transaction,currencyCode:'USD'},'2026-12'));});
test('sync pages via cursor and deduplicates, only selected item',async()=>{const {fetcher,calls}=fixture();const rows=await collectSnapshots({env,fetcher,now});assert.equal(rows.length,2);assert.equal(rows[1].transactions.length,1);assert.equal(rows[1].accounts.length,1);assert.equal(rows[0].accounts.length,0);assert.equal(rows[1].user_id,owner);assert.ok(calls.some(c=>c.url.includes('after=abc%3D')));assert.ok(!calls.some(c=>c.url.includes('v2/items')));assert.ok(!JSON.stringify(rows).includes('fixture-secret'));});
test('disabled or unauthorized never call a provider',async()=>{const{fetcher,calls}=fixture();assert.equal((await createHandler({env,fetcher})(request('wrong'))).status,401);assert.equal((await createHandler({env:{...env,BANK_SYNC_ENABLED:'false'},fetcher})(request(secret))).status,503);assert.equal(calls.length,0);});
test('complete snapshots stored together; only status in response',async()=>{const{fetcher,calls}=fixture();const res=await createHandler({env,fetcher,clock:()=>now})(request(secret));assert.equal(res.status,200);assert.deepEqual(await res.json(),{ok:true,months:2});const write=calls.find(c=>c.url.includes('/rest/v1/'));assert.equal(JSON.parse(write.options.body).length,2);assert.equal(write.options.headers.apikey,env.BANK_SUPABASE_SERVICE_ROLE_KEY);assert.ok(!calls.filter(c=>c.url.includes('pluggy.ai')).some(c=>JSON.stringify(c.options).includes(env.BANK_SUPABASE_SERVICE_ROLE_KEY)));});
test('failed or partial connection, page error and cursor loop never overwrite',async()=>{for(const opts of [{itemStatus:'LOGIN_ERROR'},{executionStatus:'PARTIAL_SUCCESS'},{failPage:true},{loop:true}]){const{fetcher,calls}=fixture(opts);assert.equal((await createHandler({env,fetcher,clock:()=>now})(request(secret))).status,502);assert.ok(!calls.some(c=>c.url.includes('/rest/v1/')));}});

test('account balance and card limits distinguish zero from unavailable; bills stay separate',()=>{const s=accountSummary({...account,type:'CREDIT',balance:149.09,creditData:{creditLimit:1000,availableCreditLimit:0,balanceDueDate:'2026-12-31T00:00:00Z'}},'Cartão fictício',[{totalAmount:350,totalAmountCurrencyCode:'BRL',dueDate:'2026-12-30',minimumPaymentAmount:25}],true);assert.equal(s.balanceCents,14909);assert.equal(s.creditLimitCents,100000);assert.equal(s.availableCreditLimitCents,0);assert.equal(s.minimumPaymentCents,null);assert.equal(s.bills[0].totalCents,35000);assert.equal(s.dueDate,'2026-12-31');assert.equal(accountSummary(account,'Conta fictícia').balanceCents,null);});

test('keeps only provider installment metadata for posted card purchases',()=>{
 const card={...account,type:'CREDIT'};
 const purchase={...transaction,amount:99.99,creditCardMetadata:{installmentNumber:3,totalInstallments:12,cardNumber:'sensitive-not-stored'}};
 const row=normalize(card,purchase,'2026-12');
 assert.deepEqual(row.installment,{current:3,total:12});
 assert.equal(row.amountCents,-9999);
 assert.ok(!JSON.stringify(row).includes('sensitive-not-stored'));
 assert.equal(normalize(account,purchase,'2026-12').installment,undefined);
 assert.equal(normalize(card,{...purchase,type:'CREDIT'},'2026-12').installment,undefined);
 assert.equal(normalize(card,{...purchase,status:'PENDING'},'2026-12'),null);
 assert.deepEqual(normalize(card,{...purchase,creditCardMetadata:{totalInstallments:12,paymentType:'INSTALLMENT'}},'2026-12').installment,{current:null,total:12});
 assert.deepEqual(normalize(card,{...purchase,creditCardMetadata:{installmentNumber:13,totalInstallments:12}},'2026-12').installment,{current:null,total:12});
 assert.equal(normalize(card,{...purchase,creditCardMetadata:{installmentNumber:1,totalInstallments:1}},'2026-12').installment,undefined);
});

test('least recently updated bank determines coverage; unknown item makes aggregate unknown',async()=>{
 const second='00000000-0000-0000-0000-000000000099';
 const acc2='00000000-0000-0000-0000-000000000098';
 const selected={...env,PLUGGY_ITEM_IDS:item+','+second};
 for(const missing of [false,true]){
  const fetcher=async(url,options)=>{
   const u=new URL(url);let body;
   if(u.pathname==='/auth')body={apiKey:'test'};
   else if(u.pathname.startsWith('/items/')){const id=u.pathname.split('/').pop();body={id,status:'UPDATED',executionStatus:'SUCCESS',connector:{name:'test'},lastUpdatedAt:id===item?'2026-12-23T10:00:00Z':missing?undefined:'2026-12-22T17:00:00Z'};}
   else if(u.pathname==='/accounts') {const id=u.searchParams.get('itemId');body={results:[{...account,itemId:id,id:id===item?acc:acc2}],totalPages:1};}
   else if(u.pathname==='/v2/transactions')body={results:[],next:null};
   else throw Error('unexpected');
   return new Response(JSON.stringify(body),{status:200});
  };
  const rows=await collectSnapshots({env:selected,fetcher,now});
  assert.equal(rows[1].synced_at,now.toISOString());
  assert.equal(rows[1].provider_synced_at,missing?null:'2026-12-22T17:00:00.000Z');
 }
});

test('pending card purchases from current and next month are isolated from posted cash-flow',async()=>{
 const card={...account,type:'CREDIT',subtype:'CREDIT_CARD'};
 const pending={...transaction,status:'PENDING',amount:20,creditCardMetadata:{installmentNumber:2,totalInstallments:4,cardNumber:'not-retained'}};
 const future={...pending,id:'00000000-0000-0000-0000-000000000088',date:'2027-01-12T00:00:00Z'};
 const fetcher=async(url)=>{
  const u=new URL(url);let body;
  if(u.pathname==='/auth')body={apiKey:'test'};
  else if(u.pathname.startsWith('/items/'))body={id:item,status:'UPDATED',executionStatus:'SUCCESS',connector:{name:'test'}};
  else if(u.pathname==='/accounts')body={results:[card],totalPages:1};
  else if(u.pathname==='/bills')body={results:[],totalPages:1};
  else if(u.pathname==='/v2/transactions'){const month=u.searchParams.get('dateFrom').slice(0,7);body={results:month==='2026-12'?[pending]:month==='2027-01'?[future]:[],next:null};}
  else throw Error('unexpected');
  return new Response(JSON.stringify(body));
 };
 const rows=await collectSnapshots({env,fetcher,now});
 assert.equal(rows[1].transactions.length,0);
 const data=rows[1].accounts[0];
 assert.equal(data.pendingCardTransactions.length,2);
 assert.equal(data.pendingCardTransactions[0].date,'2027-01-12');
 assert.equal(data.pendingCardTransactions[0].status,'PENDING');
 assert.deepEqual(data.pendingCoverage,{from:'2026-11',to:'2027-01',complete:true});
 assert.ok(!JSON.stringify(data).includes('not-retained'));
});
