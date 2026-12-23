import React, { useEffect, useMemo, useState } from 'react';
import { Session } from '@supabase/supabase-js';
import { getSupabaseClient } from '../lib/supabase';
import { suggestCategory } from '../lib/transactions';

type Row={id:string;accountId:string;account:string;date:string;description:string;amountCents:number;billPayment:boolean;kind:'BANK'|'CREDIT'};
type CardBill={dueDate:string;closingDate:string|null;totalCents:number|null;minimumCents:number|null};
type Summary={id:string;label:string;kind:Row['kind'];balanceCents:number|null;creditLimitCents:number|null;availableCreditLimitCents:number|null;minimumPaymentCents:number|null;dueDate:string|null;closingDate:string|null;billsAvailable:boolean;bills:CardBill[]};
type Snapshot={month:string;transactions:Row[];accounts:Summary[];synced_at:string};
const money=(cents:number)=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(cents/100);
const currentMonth=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit'}).format(new Date());
export function BankMovements(){
  const db=useMemo(getSupabaseClient,[]);
  const [session,setSession]=useState<Session|null>(null);
  const [ready,setReady]=useState(false);
  const [busy,setBusy]=useState(false);const [error,setError]=useState('');
  const [month,setMonth]=useState(currentMonth);const [snapshot,setSnapshot]=useState<Snapshot|null>(null);
  const [refresh,setRefresh]=useState(0);
  useEffect(()=>{
    if(!db){setReady(true);return;}
    let active=true;
    const {data:{subscription}}=db.auth.onAuthStateChange((_event,s)=>{if(active){setSession(s);setReady(true);if(!s)setSnapshot(null);}});
    db.auth.getSession().then(({data})=>{if(active){setSession(data.session);setReady(true);}}).catch(()=>{if(active)setReady(true);});
    return ()=>{active=false;subscription.unsubscribe();};
  },[db]);
  const ownerId=session?.user.id;
  useEffect(()=>{
    setSnapshot(null);setError('');
    if(!ownerId||!db||!month)return;
    let active=true;setBusy(true);
    void (async()=>{
      try{
        const {data:userData,error:userError}=await db.auth.getUser();
        if(userError||userData.user?.id!==ownerId)throw Error('invalid_session');
        const {data,error:queryError}=await db.from('bank_monthly_snapshots').select('month,transactions,accounts,synced_at').eq('user_id',ownerId).eq('month',month).maybeSingle();
        if(queryError)throw Error('query_failed');
        if(active)setSnapshot(data as Snapshot|null);
      }catch {if(active)setError('Não foi possível consultar os extratos. Verifique sua sessão e a disponibilidade da nuvem.');}
      finally{if(active)setBusy(false);}
    })();
    return ()=>{active=false;};
  },[db,ownerId,month,refresh]);
  const rows=snapshot?.transactions||[];
  const accounts=snapshot?.accounts||[];
  const displayMoney=(value:number|null|undefined)=>value==null?'Não informado':money(value);
  const displayDate=(value:string|null)=>value?value.split('-').reverse().join('/'):'Não informado';
  // Do not combine credit-card purchases and bank movements: bill settlement can otherwise be counted twice.
  const total=(kind:Row['kind'],debit:boolean)=>rows.filter(r=>r.kind===kind&&!r.billPayment&&(debit?r.amountCents<0:r.amountCents>0)).reduce((n,r)=>n+Math.abs(r.amountCents),0);
  const stale=snapshot?Date.now()-Date.parse(snapshot.synced_at)>36*3600*1000:false;
  return <div className="import-card" aria-label="Open Finance">
    <div className="import-kicker">OPEN FINANCE · SOMENTE LEITURA</div><h3>Bancos conectados</h3>
    <p>Extratos sincronizados diariamente após a configuração. Faturas vinculadas em Parceladas atualizam seu planejamento. A integração não permite pagamentos.</p>
    {!ready?<p role="status">Verificando acesso…</p>:!db?<p>Integração bancária ainda não configurada.</p>:!session?<p>Entre na sua conta para consultar extratos.</p>:<>
      <div className="import-actions"><button type="button" onClick={()=>setRefresh(x=>x+1)} disabled={busy}>Atualizar visualização</button></div>
      <label className="import-filter">Mês do extrato<input type="month" value={month} onChange={e=>setMonth(e.target.value)}/></label>
      {busy?<p role="status">Consultando extrato…</p>:!snapshot?<p>Nenhum extrato sincronizado para este mês. Aguarde a configuração e a primeira sincronização.</p>:<>
        <p>Última importação: {new Date(snapshot.synced_at).toLocaleString('pt-BR')}{stale?' · Dados podem estar desatualizados.':''}</p>
        {accounts.length>0&&<><h3>Saldos e cartões</h3><p className="import-note">Valores informados pelas instituições na última importação; não representam saldo em tempo real.</p><div className="bank-account-grid">{accounts.map(a=><article className="bank-account-card" key={a.id}><small>{a.kind==='BANK'?'CONTA BANCÁRIA':'CARTÃO DE CRÉDITO'}</small><h4>{a.label}</h4><span>{a.kind==='BANK'?'Saldo informado':'Saldo informado do cartão'}</span><strong>{displayMoney(a.balanceCents)}</strong>{a.kind==='CREDIT'&&<><div className="bank-credit-grid"><div>Limite total<strong>{displayMoney(a.creditLimitCents)}</strong></div><div>Limite disponível<strong>{displayMoney(a.availableCreditLimitCents)}</strong></div><div>Fechamento<strong>{displayDate(a.closingDate)}</strong></div><div>Vencimento<strong>{displayDate(a.dueDate)}</strong></div></div><h5>Faturas informadas</h5>{a.bills.length?a.bills.map((b,i)=><div className="bank-bill" key={b.dueDate+'-'+i}><span>Venc. {displayDate(b.dueDate)}</span><strong>{displayMoney(b.totalCents)}</strong></div>):<p className="import-note">{a.billsAvailable?'Nenhuma fatura retornada.':'Instituição não disponibilizou faturas nesta importação.'}</p>}</>}</article>)}</div></>}
        <div className="import-totals"><div>Créditos em conta<strong>{money(total('BANK',false))}</strong></div><div>Débitos em conta<strong>{money(total('BANK',true))}</strong></div><div>Compras e débitos no cartão<strong>{money(total('CREDIT',true))}</strong></div></div>
        <p className="import-note">Totais separados por tipo de conta; transferências podem aparecer nos dois lados. Pagamentos de fatura identificados não entram nos totais. Categorias são sugestões.</p>
        <div className="import-list">{rows.map(r=><div className="import-row saved" key={r.accountId+':'+r.id}>
          <div className="import-description"><strong>{r.description}</strong><small>{r.date.split('-').reverse().join('/')} · {r.account}</small><small>{r.billPayment?'Pagamento de fatura':suggestCategory(r.description,r.amountCents)}</small></div>
          <strong className={r.amountCents<0?'import-negative':'import-positive'}>{money(r.amountCents)}</strong>
        </div>)}</div>
      </>}
    </>}
    {error&&<p role="alert" className="import-error">{error}</p>}
  </div>;
}
