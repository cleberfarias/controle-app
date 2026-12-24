import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {validSubscription,createSubscriptionHandler,createDailyHandler,lowLimitCount} from '../server/push-notifications.mjs';
import summary from '../src/lib/dailySummary.js';
const {previousDay,dailySummary,isFreshForDay,isDailyCoverageConfirmed,summaryPayload}=summary;
const now=new Date('2027-01-01T14:30:00Z'), user='owner', secret='s'.repeat(40);
const env={BANK_OWNER_USER_ID:user,CRON_SECRET:secret};
function sub(endpoint='https://web.push.apple.com/test'){
 const key=Buffer.concat([Buffer.from([4]),randomBytes(64)]).toString('base64url');
 return {endpoint,keys:{p256dh:key,auth:randomBytes(16).toString('base64url')}};
}
const subscription=sub();
const request=(action,data={},token='owner-token')=>new Request('https://controle.example/api/push-subscription',{method:action?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(action?{body:JSON.stringify({action,subscription,...data})}:{})});
function fake({failMonth=null,throwMonth=null}={}){
 const tables={finance_owner_access:[{user_id:user}],finance_push_vapid:[],finance_push_subscriptions:[],bank_monthly_snapshots:[]};
 const sent=[],reads=[];
 const provider={generateVAPIDKeys:()=>({publicKey:'public-test',privateKey:'secret-test'}),sendNotification:async(sub,payload)=>{sent.push(JSON.parse(payload));return {statusCode:201};}};
 const db={auth:{getUser:async token=>({data:{user:{id:token==='owner-token'?user:'other'}},error:null})},from(table){
  let filters=[],equalities={},operation='select',values,settings={},head=false,limit=Infinity;
  const keyFields=['id','endpoint_hash'];
  let selected='';
  const q={
   select(fields,opts={}){selected=fields;head=opts.head||false;return q;},
   eq(key,v){equalities[key]=v;filters.push(r=>r[key]===v);return q;},
   or(condition){const [empty,lt]=condition.split(',');const field=empty.split('.')[0];const less=lt.slice(field.length+4);filters.push(r=>r[field]==null||r[field]<less);return q;},
   limit(n){limit=n;return q;},
   upsert(v,opts={}){operation='upsert';values=v;settings=opts;return q;},
   update(v){operation='update';values=v;return q;},
   delete(){operation='delete';return q;},
   maybeSingle(){return Promise.resolve(run(true));},
   single(){return Promise.resolve(run(true));},
   then(resolve,reject){return Promise.resolve(run(false)).then(resolve,reject);}
  };
  function run(single){
   if(operation==='select'){
    reads.push({table,selected,equalities});
    if(table==='bank_monthly_snapshots'&&equalities.month===throwMonth)throw Error('temporary_failure');
    if(table==='bank_monthly_snapshots'&&equalities.month===failMonth)return {data:null,error:new Error('temporary_failure')};
   }
   let list=tables[table].filter(r=>filters.every(f=>f(r))).slice(0,limit);
   if(operation==='upsert'){const key=keyFields.find(k=>k in values);let existing=tables[table].find(r=>r[key]===values[key]);if(!existing){existing={...values};tables[table].push(existing);}else if(!settings.ignoreDuplicates)Object.assign(existing,values);list=[existing];}
   if(operation==='update')list.forEach(r=>Object.assign(r,values));
   if(operation==='delete')tables[table]=tables[table].filter(r=>!list.includes(r));
   const project=r=>selected&&selected!=='*'?Object.fromEntries(selected.split(',').map(k=>[k,r[k]])):{...r};
   return {data:head?null:single?(list[0]?project(list[0]):null):list.map(project),count:list.length,error:null};
  }
  return q;
 }};
 return {tables,sent,reads,provider,db};
}

test('supports approved push hosts and rejects spoofed origins, internal IP and invalid keys',()=>{
 assert.equal(validSubscription(subscription),true);
 assert.equal(validSubscription(sub('https://web.push.apple.com.evil.test/p')),false);
 assert.equal(validSubscription(sub('https://127.0.0.1/p')),false);
 assert.equal(validSubscription(sub('http://web.push.apple.com/p')),false);
 assert.equal(validSubscription({...subscription,keys:{...subscription.keys,auth:'invalid'}}),false);
});
test('previous day in Brasilia crosses month boundary and excludes bill settlements from spending',()=>{
 assert.equal(previousDay(now),'2026-12-31');
 assert.equal(previousDay(new Date('2027-01-01T02:30:00Z')),'2026-12-30');
 const base={kind:'BANK',accountId:'a',date:'2026-12-31',billPayment:false};
 const rows=[{...base,id:'1',amountCents:10000},{...base,id:'2',amountCents:-2500},{...base,id:'3',amountCents:-5000,billPayment:true},{...base,id:'4',kind:'CREDIT',amountCents:-2300},{...base,id:'5',kind:'CREDIT',amountCents:350},{...base,id:'1',amountCents:10000},{...base,id:'6',date:'2026-12-30',amountCents:9999}];
 assert.deepEqual(dailySummary(rows,'2026-12-31'),{credits:10000,debits:2500,cardDebits:2300,cardCredits:350,billPayments:5000,count:5});
 assert.equal(isFreshForDay({synced_at:'2027-01-01T12:00:00Z'},now),true);
 assert.equal(isFreshForDay({synced_at:'2026-12-31T15:00:00Z'},now),false);
 assert.equal(isDailyCoverageConfirmed({synced_at:'2027-01-01T12:00:00Z',provider_synced_at:'2026-12-31T15:00:00Z'},now),false);
 assert.equal(isDailyCoverageConfirmed({synced_at:'2027-01-01T12:00:00Z',provider_synced_at:'2027-01-01T11:00:00Z'},now),true);
 assert.ok(!summaryPayload('2026-12-31',dailySummary(rows,'2026-12-31'),false).body.includes('R$'));
 assert.ok(summaryPayload('2026-12-31',dailySummary(rows,'2026-12-31'),true).body.includes('R$'));
 assert.match(summaryPayload('2026-12-31',null,true).body,/não está confirmada/);
});
test('applies owner-only authorization, stable key pair, voluntary device subscription and generic test',async()=>{
 const f=fake(), handler=createSubscriptionHandler({env,makeDb:()=>f.db,provider:f.provider,clock:()=>now});
 assert.equal((await handler(request(null,{},'wrong'))).status,401);
 const pub=await (await handler(request(null))).json();assert.deepEqual(pub,{publicKey:'public-test'});assert.ok(!JSON.stringify(pub).includes('secret-test'));
 await handler(request(null));assert.equal(f.tables.finance_push_vapid.length,1);
 assert.deepEqual(await (await handler(request('status'))).json(),{enabled:false,showValues:false,lastStatus:null,lastSentDay:null});
 assert.equal((await handler(request('enable',{subscription:sub('https://evil.test/')}))).status,400);
 const enabled=await (await handler(request('enable'))).json();assert.equal(enabled.enabled,true);assert.equal(enabled.showValues,false);
 assert.equal((await handler(request('test'))).status,200);
 assert.equal((await handler(request('test'))).status,429);
 assert.equal(f.sent.length,1);assert.ok(!f.sent[0].body.includes('R$'));
 assert.equal((await handler(request('enable',{showValues:true}))).status,200);
 assert.equal((await (await handler(request('status'))).json()).showValues,true);
 assert.equal((await handler(request('disable'))).status,200);assert.equal(f.tables.finance_push_subscriptions.length,0);
});
test('daily job is authenticated, sends only after subscription, checks freshness and avoids duplicate sends',async()=>{
 const f=fake(), handler=createSubscriptionHandler({env,makeDb:()=>f.db,provider:f.provider,clock:()=>now});
 const dailyHandler=createDailyHandler({env,makeDb:()=>f.db,provider:f.provider,clock:()=>now});
 const cron=()=>new Request('https://controle.example/api/daily-notification',{headers:{Authorization:'Bearer '+secret}});
 assert.equal((await dailyHandler(new Request('https://controle.example/api/daily-notification'))).status,401);
 assert.equal((await (await dailyHandler(cron())).json()).sent,0);
 await handler(request('enable',{showValues:true}));
 f.tables.bank_monthly_snapshots.push({user_id:user,month:'2026-12',synced_at:'2027-01-01T12:00:00Z',provider_synced_at:'2027-01-01T10:00:00Z',transactions:[{date:'2026-12-31',kind:'BANK',accountId:'a',id:'x',amountCents:12345}]});
 const result=await (await dailyHandler(cron())).json();
 assert.equal(result.sent,1);assert.equal(result.sourceFresh,true);assert.equal(result.day,'2026-12-31');assert.ok(f.sent[0].body.includes('123,45'));
 assert.equal((await (await dailyHandler(cron())).json()).sent,0);assert.equal(f.sent.length,1);
});
test('fresh app import with stale upstream sends a warning rather than balances or zero',async()=>{
 const f=fake(), handler=createSubscriptionHandler({env,makeDb:()=>f.db,provider:f.provider,clock:()=>now});
 await handler(request('enable',{showValues:true}));
 f.tables.bank_monthly_snapshots.push({user_id:user,month:'2026-12',synced_at:'2027-01-01T12:00:00Z',provider_synced_at:'2026-12-31T12:00:00Z',transactions:[{date:'2026-12-31',kind:'BANK',accountId:'a',id:'secret',amountCents:12345}]});
 const result=await (await createDailyHandler({env,makeDb:()=>f.db,provider:f.provider,clock:()=>now})(new Request('https://controle.example/api/daily-notification',{headers:{Authorization:'Bearer '+secret}}))).json();
 assert.equal(result.sourceFresh,false);assert.match(f.sent[0].body,/não está confirmada/);assert.ok(!f.sent[0].body.includes('R$'));
});

test('fresh app import without provider timestamps is unconfirmed even with no movements',async()=>{
 const f=fake(), handler=createSubscriptionHandler({env,makeDb:()=>f.db,provider:f.provider,clock:()=>now});
 await handler(request('enable',{showValues:true}));
 f.tables.bank_monthly_snapshots.push({user_id:user,month:'2026-12',synced_at:'2027-01-01T12:00:00Z',provider_synced_at:null,transactions:[]});
 const result=await (await createDailyHandler({env,makeDb:()=>f.db,provider:f.provider,clock:()=>now})(new Request('https://controle.example/api/daily-notification',{headers:{Authorization:'Bearer '+secret}}))).json();
 assert.equal(result.sourceFresh,false);assert.match(f.sent[0].body,/não está confirmada/);assert.ok(!f.sent[0].body.includes('Nenhuma movimentação'));
});

test('web push library produces encrypted payload using valid P-256 test keys without contacting a service',async()=>{
 const provider=await import('web-push');
 const {createECDH}=await import('node:crypto');
 const curve=createECDH('prime256v1');curve.generateKeys();
 const endpoint={endpoint:'https://web.push.apple.com/test-only',keys:{p256dh:curve.getPublicKey().toString('base64url'),auth:randomBytes(16).toString('base64url')}};
 const keys=provider.generateVAPIDKeys();
 const plain='synthetic-payload';
 const request=provider.generateRequestDetails(endpoint,plain,{vapidDetails:{subject:'https://controle-app-one.vercel.app/',...keys},TTL:60});
 assert.equal(request.method,'POST');assert.ok(request.headers.Authorization);assert.ok(Buffer.isBuffer(request.body));assert.ok(!request.body.includes(plain));
});

const fresh={synced_at:'2027-01-01T12:00:00Z',provider_synced_at:'2027-01-01T10:00:00Z'};
const card=(id,availableCreditLimitCents,creditLimitCents=10000,kind='CREDIT')=>({id,label:'Secret bank card name',kind,creditLimitCents,availableCreditLimitCents});
const cron=()=>new Request('https://controle.example/api/daily-notification',{headers:{Authorization:'Bearer '+secret}});
test('low-limit threshold is inclusive; known zero and negative available are low; malformed, inconsistent, family and bank rows are excluded',()=>{
 const accounts=[card('threshold',2000),card('above',2001),card('empty',0),card('over',-50),
   card('family:low',0),card('bank',0,10000,'BANK'),card('zero-total',0,0),
   card('missing-available',null),card('missing-total',0,null),card('string-available','0'),
   card('oversized-available',10001),card('unsafe-total',0,Number.MAX_SAFE_INTEGER+1),
   card('fraction',1.5),card('tiny-floor',2,9),card('tiny-low',1,9),card('threshold',2000)];
 assert.equal(lowLimitCount({...fresh,accounts},now),4);
 assert.equal(lowLimitCount({...fresh,accounts,provider_synced_at:null},now),0);
 assert.equal(lowLimitCount({...fresh,accounts,synced_at:'2026-12-31T12:00:00Z'},now),0);
 assert.equal(lowLimitCount({...fresh,accounts,provider_synced_at:'2026-12-31T12:00:00Z'},now),0);
 assert.equal(lowLimitCount({...fresh,accounts,provider_synced_at:'2027-01-01T15:00:00Z'},now),0);
 assert.equal(lowLimitCount({...fresh,accounts:null},now),0);
});
test('rollover combines current personal low-limit warning with previous-day digest and protects generic lock-screen content',async()=>{
 const f=fake(),enable=createSubscriptionHandler({env,makeDb:()=>f.db,provider:f.provider,clock:()=>now});
 await enable(request('enable'));
 await enable(request('enable',{subscription:sub('https://web.push.apple.com/test-values'),showValues:true}));
 f.tables.bank_monthly_snapshots.push(
  {user_id:user,month:'2026-12',...fresh,transactions:[{date:'2026-12-31',kind:'BANK',accountId:'a',id:'x',amountCents:12345}],accounts:[]},
  {user_id:user,month:'2027-01',...fresh,accounts:[card('personal-low-a',2000),card('personal-low-b',-10),card('family:secret',0),card('above',2001)]}
 );
 const handler=createDailyHandler({env,makeDb:()=>f.db,provider:f.provider,clock:()=>now});
 assert.equal((await (await handler(cron())).json()).sent,2);
 assert.equal(f.sent.length,2);
 const [generic,optIn]=f.sent;
 assert.match(generic.title,/Limite baixo/);
 assert.match(generic.body,/limite de cartão pessoal baixo/);
 assert.match(generic.body,/resumo diário/);
 assert.doesNotMatch(generic.body,/R\$|20%|2 cartões|Secret bank|personal-low|family:/);
 assert.match(optIn.body,/2 cartões pessoais com até 20% disponível/);
 assert.match(optIn.body,/123,45/);
 assert.doesNotMatch(optIn.body,/Secret bank|personal-low|family:|3 cartões/);
 assert.equal(optIn.tag,'controle-diario-2026-12-31');
 assert.deepEqual(f.reads.filter(x=>x.table==='bank_monthly_snapshots').map(x=>x.equalities.month),['2026-12','2027-01']);
 assert.equal((await (await handler(cron())).json()).sent,0);
 assert.equal(f.sent.length,2);
});
test('same-month daily digest reuses the single personal snapshot; family-only low and unconfirmed amounts do not alter payload',async()=>{
 const clock=()=>new Date('2027-01-02T14:30:00Z');
 const f=fake(), enable=createSubscriptionHandler({env,makeDb:()=>f.db,provider:f.provider,clock});
 await enable(request('enable'));
 const transactions=[{date:'2027-01-01',kind:'BANK',accountId:'a',id:'x',amountCents:12345}];
 f.tables.bank_monthly_snapshots.push({user_id:user,month:'2027-01',synced_at:'2027-01-02T12:00:00Z',provider_synced_at:'2027-01-02T10:00:00Z',transactions,accounts:[card('family:low',0),card('unknown',null),card('not-low',3000)]});
 const handler=createDailyHandler({env,makeDb:()=>f.db,provider:f.provider,clock});
 assert.equal((await (await handler(cron())).json()).sent,1);
 assert.deepEqual(f.sent[0],summaryPayload('2027-01-01',dailySummary(transactions,'2027-01-01'),false));
 assert.equal(f.reads.filter(x=>x.table==='bank_monthly_snapshots').length,1);
});
test('a missing, stale, erroring or rejected rollover limit lookup does not suppress the fresh daily digest',async()=>{
 for(const kind of ['missing','stale','error','throw']){
  const f=fake(kind==='error'?{failMonth:'2027-01'}:kind==='throw'?{throwMonth:'2027-01'}:{});
  const enable=createSubscriptionHandler({env,makeDb:()=>f.db,provider:f.provider,clock:()=>now});
  await enable(request('enable'));
  const transactions=[{date:'2026-12-31',kind:'BANK',accountId:'a',id:'x',amountCents:12345}];
  f.tables.bank_monthly_snapshots.push({user_id:user,month:'2026-12',...fresh,transactions});
  if(kind==='stale')f.tables.bank_monthly_snapshots.push({user_id:user,month:'2027-01',...fresh,provider_synced_at:'2026-12-31T12:00:00Z',accounts:[card('low',0)]});
  const response=await createDailyHandler({env,makeDb:()=>f.db,provider:f.provider,clock:()=>now})(cron());
  assert.equal(response.status,200);
  assert.equal((await response.json()).sent,1);
  assert.deepEqual(f.sent[0],summaryPayload('2026-12-31',dailySummary(transactions,'2026-12-31'),false));
 }
});
