import { timingSafeEqual } from 'node:crypto';
const BASE = 'https://api.pluggy.ai';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const noCache = {'Cache-Control':'no-store', 'Content-Type':'application/json'};
const reply = (status, body) => new Response(JSON.stringify(body), {status,headers:noCache});
export function allowed(request, secret) {
  if (!secret || secret.length < 32) return false;
  const actual = Buffer.from(request.headers.get('authorization') || '');
  const expected = Buffer.from(`Bearer ${secret}`);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
export function months(now = new Date()) {
  const current = new Intl.DateTimeFormat('sv-SE', {timeZone:'America/Sao_Paulo', year:'numeric', month:'2-digit'}).format(now);
  const [y,m] = current.split('-').map(Number);
  const previous = new Date(Date.UTC(y,m-2,1)).toISOString().slice(0,7);
  return [previous,current];
}
function period(month) {
  if (!MONTH.test(month)) throw Error('invalid_month');
  const [y,m] = month.split('-').map(Number);
  return [month+'-01', new Date(Date.UTC(y,m,0)).toISOString().slice(0,10)];
}
export function normalize(account, tx, month, pendingCard = false) {
  // The API's type is the direction from the account holder's perspective.
  // Credit-card signs are inverted compared with bank accounts.
  if (tx.accountId !== account.id || !uuid.test(tx.id || '')) throw Error('invalid_transaction');
  if (pendingCard ? account.type!=='CREDIT'||tx.status!=='PENDING' : tx.status!=='POSTED') return null; // keep scheduled entries out of realized cash flow
  const date = typeof tx.date === 'string' ? tx.date.slice(0,10) : '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !date.startsWith(month+'-')) throw Error('invalid_transaction_date');
  const currency = tx.currencyCode || account.currencyCode;
  const amount = currency === 'BRL' ? tx.amount : (account.currencyCode === 'BRL' ? tx.amountInAccountCurrency : undefined);
  if (typeof amount !== 'number' || !Number.isFinite(amount) || !['DEBIT','CREDIT'].includes(tx.type)) throw Error('unsupported_currency_or_direction');
  const magnitude = Math.round(Math.abs(amount)*100);
  if (!Number.isSafeInteger(magnitude)) throw Error('invalid_amount');
  const description = String(tx.description || 'Sem descrição').slice(0,240);
  // Card bill payments/refunds are not new income; only known bill payments are classified here.
  const bill = tx.providerCode === 'PAGAMENTO_FATURA' || /pagamento (de |da )?fatura/i.test(description) || (account.type === 'CREDIT' && /pagamento recebido/i.test(description));
  const row={id:tx.id, accountId:account.id, account:account.label, date, description, amountCents:tx.type==='DEBIT' ? -magnitude:magnitude, billPayment:bill, kind:account.type};
  // Preserve only explicit installment counts from the provider; never infer paid status.
  if(account.type==='CREDIT' && tx.type==='DEBIT' && !bill){
    const m=tx.creditCardMetadata||{};
    const current=m.installmentNumber, total=m.totalInstallments;
    if(Number.isSafeInteger(current)&&Number.isSafeInteger(total)&&current>=1&&total>1&&current<=total){
      row.installment={current,total};
    }else if(m.paymentType==='INSTALLMENT'||(Number.isSafeInteger(total)&&total>1)){
      row.installment={current:null,total:Number.isSafeInteger(total)&&total>1?total:null};
    }
  }
  if(pendingCard){row.status='PENDING';const postDate=day(tx.creditCardMetadata?.billPostDate);if(postDate)row.billPostDate=postDate;}
  return row;
}
const cents = value => typeof value === 'number' && Number.isFinite(value) && Number.isSafeInteger(Math.round(value*100)) ? Math.round(value*100):null;
const day = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)?value.slice(0,10):null;
export function accountSummary(account,label,bills=[],billsAvailable=false){
  const credit=account.creditData||{};
  return {id:account.id,label,kind:account.type,balanceCents:cents(account.balance),
    creditLimitCents:account.type==='CREDIT'?cents(credit.creditLimit):null,
    availableCreditLimitCents:account.type==='CREDIT'?cents(credit.availableCreditLimit):null,
    minimumPaymentCents:account.type==='CREDIT'?cents(credit.minimumPayment):null,
    dueDate:day(credit.balanceDueDate),closingDate:day(credit.balanceCloseDate),
    billsAvailable,bills:bills.filter(b=>b.totalAmountCurrencyCode==='BRL'&&day(b.dueDate)).map(b=>({dueDate:day(b.dueDate),closingDate:day(b.billClosingDate),totalCents:cents(b.totalAmount),minimumCents:cents(b.minimumPaymentAmount)})).sort((a,b)=>b.dueDate.localeCompare(a.dueDate)).slice(0,3)};
}
async function json(fetcher,url,options) {
  const res=await fetcher(url,{...options,signal:AbortSignal.timeout(10000),redirect:'error'});
  if(!res.ok) throw Error('remote_request_failed');
  return res.json();
}
export async function collectSnapshots({fetcher=fetch, env=process.env, now=new Date(), accountScope='all', connectorFilter=null} = {}) {
  const itemIds=[...new Set((env.PLUGGY_ITEM_IDS||'').split(',').map(s=>s.trim()).filter(Boolean))];
  if(!env.PLUGGY_CLIENT_ID || !env.PLUGGY_CLIENT_SECRET || !uuid.test(env.BANK_OWNER_USER_ID||'') || !itemIds.length || itemIds.length>5 || itemIds.some(id=>!uuid.test(id))) throw Error('not_configured');
  const auth=await json(fetcher, BASE+'/auth',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({clientId:env.PLUGGY_CLIENT_ID,clientSecret:env.PLUGGY_CLIENT_SECRET})});
  if(typeof auth.apiKey!=='string'||!auth.apiKey) throw Error('bad_api_key');
  const headers={'X-API-KEY':auth.apiKey};
  const accounts=new Map();
  const summaries=new Map();
  // Collection time is not the upstream refresh time. If any selected item is unknown, coverage is unknown.
  const providerUpdates=[];
  for(const itemId of itemIds){
    // Fail closed on lost consent, errors or partial pages. Never overwrite last good snapshot.
    const item=await json(fetcher,BASE+'/items/'+itemId,{headers});
    if(item.id!==itemId || item.status!=='UPDATED' || item.executionStatus!=='SUCCESS' || item.error) throw Error('item_unavailable');
    if(connectorFilter&&!connectorFilter(String(item.connector?.name||''))) throw Error('unexpected_connector');
    const stamp=typeof item.lastUpdatedAt==='string'?Date.parse(item.lastUpdatedAt):NaN;
    providerUpdates.push(Number.isFinite(stamp)&&stamp<=now.getTime()+60000?stamp:null);
    const page=await json(fetcher,BASE+'/accounts?'+new URLSearchParams({itemId,pageSize:'500'}),{headers});
    if(!Array.isArray(page.results) || page.totalPages>1) throw Error('accounts_page_incomplete');
    for(const a of page.results){
      if(!uuid.test(a.id||'') || a.itemId!==itemId) throw Error('account_mismatch');
      if(a.currencyCode!=='BRL' || !(a.type==='BANK'||(a.type==='CREDIT'&&a.subtype==='CREDIT_CARD'))) continue;
      if(accountScope==='credit'&&a.type!=='CREDIT')continue;
      const bank=String(item.connector?.name||'Instituição').slice(0,80);
      const name=String(a.marketingName||a.name||'Conta').slice(0,80);
      const label=`${bank} · ${name}`;
      accounts.set(a.id,{id:a.id,type:a.type,currencyCode:a.currencyCode,label});
      let bills=[],billsAvailable=false;
      if(a.type==='CREDIT'){
        try{const billPage=await json(fetcher,BASE+'/bills?'+new URLSearchParams({accountId:a.id,pageSize:'500'}),{headers});
          if(Array.isArray(billPage.results)&&!(billPage.totalPages>1)){bills=billPage.results;billsAvailable=true;}
        }catch{/* Some institutions do not expose bills via consent. Keep balance/transactions; label availability. */}
      }
      summaries.set(a.id,accountSummary(a,label,bills,billsAvailable));
    }
  }
  if(!accounts.size || accounts.size>25) throw Error('no_or_too_many_accounts');
  const rows=[];
  const periods=months(now);
  const pending=new Map([...accounts.values()].filter(a=>a.type==='CREDIT').map(a=>[a.id,new Map()]));
  const incomplete=new Set();
  const posted=new Set();
  const provider_synced_at=providerUpdates.length===itemIds.length&&providerUpdates.every(v=>v!==null)?new Date(Math.min(...providerUpdates)).toISOString():null;
  for(const month of periods){
    const [dateFrom,dateTo]=period(month);
    const entries=new Map();
    for(const account of accounts.values()){
      let after='';let done=false; const cursors=new Set();
      for(let i=0;i<10;i++){
        const params=new URLSearchParams({accountId:account.id,dateFrom,dateTo});if(after)params.set('after',after);
        const page=await json(fetcher,BASE+'/v2/transactions?'+params,{headers});
        if(!Array.isArray(page.results)||!(page.next===null||typeof page.next==='string'))throw Error('invalid_page');
        for(const tx of page.results){
          const row=normalize(account,tx,month);if(row){entries.set(row.accountId+':'+row.id,row);posted.add(row.accountId+':'+row.id);}
          if(pending.has(account.id)&&tx.status==='PENDING'){
            try{const p=normalize(account,tx,month,true);if(p)pending.get(account.id).set(p.id,p);}catch{incomplete.add(account.id);}
          }
        }
        if(page.next===null){done=true;break;}
        after=new URLSearchParams(page.next.startsWith('?')?page.next.slice(1):page.next).get('after')||'';
        if(!after || cursors.has(after))throw Error('invalid_cursor');cursors.add(after);
      }
      if(!done)throw Error('transaction_page_limit');
    }
    if(entries.size>15000)throw Error('too_many_transactions');
    rows.push({user_id:env.BANK_OWNER_USER_ID,month,accounts:month===periods[1]?[...summaries.values()]:[],transactions:[...entries.values()].sort((a,b)=>b.date.localeCompare(a.date)),synced_at:now.toISOString(),provider_synced_at});
  }
  // Also check the next calendar month for pending card launches/instalments.
  // Do not fetch scheduled bank debits, and do not replace posted snapshots on an optional future-window failure.
  const [y,m]=periods[1].split('-').map(Number);
  const nextMonth=new Date(Date.UTC(y,m,1)).toISOString().slice(0,7);
  const [dateFrom,dateTo]=period(nextMonth);
  for(const account of accounts.values()){
    if(!pending.has(account.id))continue;
    const future=new Map();
    let after='',done=false;const cursors=new Set();
    try{
      for(let i=0;i<5;i++){
        const params=new URLSearchParams({accountId:account.id,dateFrom,dateTo});if(after)params.set('after',after);
        const page=await json(fetcher,BASE+'/v2/transactions?'+params,{headers});
        if(!Array.isArray(page.results)||!(page.next===null||typeof page.next==='string'))throw Error('invalid_page');
        for(const tx of page.results){
          if(tx.status!=='PENDING')continue;
          const p=normalize(account,tx,nextMonth,true);if(p)future.set(p.id,p);
        }
        if(page.next===null){done=true;break;}
        after=new URLSearchParams(page.next.startsWith('?')?page.next.slice(1):page.next).get('after')||'';
        if(!after||cursors.has(after))throw Error('invalid_cursor');cursors.add(after);
      }
      if(!done)throw Error('transaction_page_limit');
      for(const [id,p] of future)pending.get(account.id).set(id,p);
    }catch{incomplete.add(account.id);}
    const values=[...pending.get(account.id).values()].filter(p=>!posted.has(p.accountId+':'+p.id));
    const summary=summaries.get(account.id);
    summary.pendingCoverage={from:periods[0],to:nextMonth,complete:!incomplete.has(account.id)&&values.length<=500};
    summary.pendingCardTransactions=values.slice(0,500).sort((a,b)=>b.date.localeCompare(a.date));
  }
  return rows;
}
export function createHandler({fetcher=fetch,env=process.env,clock=()=>new Date()}={}) {
  return async function GET(request) {
    if(!allowed(request,env.CRON_SECRET))return reply(401,{error:'unauthorized'});
    if(env.BANK_SYNC_ENABLED!=='true')return reply(503,{error:'sync_disabled'});
    // Explicit project URL, not user-controlled; no service-role key sent to Pluggy.
    const base=env.REACT_APP_SUPABASE_URL||''; const key=env.BANK_SUPABASE_SERVICE_ROLE_KEY;
    if(!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(base)||!key)return reply(503,{error:'database_not_configured'});
    try{
      const rows=await collectSnapshots({fetcher,env,now:clock()});
      const response=await fetcher(base+'/rest/v1/bank_monthly_snapshots?on_conflict=user_id,month',{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),headers:{apikey:key,Authorization:`Bearer ${key}`,'Content-Type':'application/json',Prefer:'resolution=merge-duplicates,return=minimal'},body:JSON.stringify(rows)});
      if(!response.ok)throw Error('snapshot_write_failed');
      return reply(200,{ok:true,months:rows.length});
    }catch{
      // Do not expose provider responses, account numbers, tokens or descriptions in logs/errors.
      return reply(502,{error:'sync_failed_previous_snapshot_preserved'});
    }
  };
}
