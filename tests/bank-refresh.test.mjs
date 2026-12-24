import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRefreshHandler} from '../server/bank-refresh.mjs';
const id='00000000-0000-0000-0000-000000000001';
const env={CRON_SECRET:'synthetic-secret-longer-than-32-characters',BANK_OWNER_USER_ID:id};
const req=(token='token',method='POST')=>new Request('https://example.invalid/api/bank-refresh',{method,headers:token?{Authorization:'Bearer '+token}:{}});
const fixture=({valid=true,claimed=true,access=true,hour='2026-12-24T19:00:00Z',familyOn=true,personalOk=true}={})=>{
 const calls=[];
 const db={auth:{getUser:async(token)=>{calls.push('auth');return {data:{user:{id:valid?id:'other'}},error:null}}},from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:access?{user_id:id}:null,error:null})})})}),rpc:async(name,args)=>{calls.push('claim');assert.equal(name,'claim_finance_bank_refresh');assert.deepEqual(args,{p_user_id:id});return {data:claimed,error:null}}};
 const primary=()=>async(request)=>{calls.push('primary');assert.equal(request.headers.get('authorization'),'Bearer '+env.CRON_SECRET);return new Response('{}',{status:personalOk?200:502});};
 const family=()=>async()=>{calls.push('family');return new Response(JSON.stringify({enabled:familyOn}),{status:200});};
 return {handler:createRefreshHandler({env,makeDb:()=>db,clock:()=>new Date(hour),primary,family}),calls};
};
test('only authenticated owner can manually refresh; no provider call before atomic claim',async()=>{
 for(const opts of [{valid:false},{access:false}]){
  const f=fixture(opts);assert.equal((await f.handler(req())).status,401);assert.ok(!f.calls.includes('claim'));assert.ok(!f.calls.includes('primary'));
 }
 const unauth=fixture();assert.equal((await unauth.handler(req(''))).status,401);assert.equal(unauth.calls.length,0);
 const wrongMethod=fixture();assert.equal((await wrongMethod.handler(req('token','GET'))).status,405);assert.equal(wrongMethod.calls.length,0);
 const cooldown=fixture({claimed:false});assert.equal((await cooldown.handler(req())).status,429);assert.deepEqual(cooldown.calls,['auth','claim']);
});
test('blocks overlapping scheduled collection and never exposes credentials or data',async()=>{
 const scheduled=fixture({hour:'2026-12-24T13:00:00Z'});assert.equal((await scheduled.handler(req())).status,409);assert.deepEqual(scheduled.calls,['auth']);
 const both=fixture();const res=await both.handler(req());assert.equal(res.status,200);assert.deepEqual(await res.json(),{personal:'imported',family:'imported'});assert.deepEqual(both.calls,['auth','claim','primary','family']);
 const familyOff=fixture({familyOn:false});assert.deepEqual(await (await familyOff.handler(req())).json(),{personal:'imported',family:'skipped'});
 const failed=fixture({personalOk:false});assert.deepEqual(await (await failed.handler(req())).json(),{personal:'failed',family:'imported'});
});
