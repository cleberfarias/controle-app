import React, { useEffect, useMemo, useState } from 'react';
import { Session } from '@supabase/supabase-js';
import { ArrowLeftRight, RefreshCw, Search, ShieldCheck, WalletCards } from 'lucide-react';
import { getSupabaseClient } from '../lib/supabase';
import { suggestCategory } from '../lib/transactions';
import {balanceMatchesUsedLimit} from '../lib/bankBills';

import {BankTransaction as Row,installmentLabel} from '../lib/purchaseInstallments';
type CardBill={dueDate:string;closingDate:string|null;totalCents:number|null;minimumCents:number|null};
type Summary={id:string;label:string;kind:Row['kind'];balanceCents:number|null;creditLimitCents:number|null;availableCreditLimitCents:number|null;minimumPaymentCents:number|null;dueDate:string|null;closingDate:string|null;billsAvailable:boolean;bills:CardBill[]};
type Snapshot={month:string;transactions:Row[];accounts:Summary[];synced_at:string;family_active?:boolean;family_synced_at?:string|null;primary_synced_at?:string|null;primary_provider_synced_at?:string|null;family_provider_synced_at?:string|null};
const money=(cents:number)=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(cents/100);
const currentMonth=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit'}).format(new Date());
export function BankMovements(){
  const db=useMemo(getSupabaseClient,[]);
  const [session,setSession]=useState<Session|null>(null);
  const [ready,setReady]=useState(false);
  const [busy,setBusy]=useState(false);const [error,setError]=useState('');
  const [month,setMonth]=useState(currentMonth);const [snapshot,setSnapshot]=useState<Snapshot|null>(null);
  const [refresh,setRefresh]=useState(0);
  const [query,setQuery]=useState('');
  const [kind,setKind]=useState<'all'|Row['kind']>('all');
  const [account,setAccount]=useState('all');
  const [visibleCount,setVisibleCount]=useState(40);
  const [disableBusy,setDisableBusy]=useState(false);
  const [familyFeedback,setFamilyFeedback]=useState('');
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
    if(!ownerId||!db||!month){setBusy(false);return;}
    let active=true;setBusy(true);
    void (async()=>{
      try{
        const {data:userData,error:userError}=await db.auth.getUser();
        if(userError||userData.user?.id!==ownerId)throw Error('invalid_session');
        const {data,error:queryError}=await db.from('bank_all_monthly_snapshots').select('month,transactions,accounts,synced_at,family_active,family_synced_at,primary_synced_at,primary_provider_synced_at,family_provider_synced_at').eq('user_id',ownerId).eq('month',month).maybeSingle();
        if(queryError)throw Error('query_failed');
        if(active)setSnapshot(data as Snapshot|null);
      }catch {if(active)setError('Não foi possível consultar os extratos. Verifique sua sessão e a disponibilidade da nuvem.');}
      finally{if(active)setBusy(false);}
    })();
    return ()=>{active=false;};
  },[db,ownerId,month,refresh]);
  async function disableFamily(){
    if(!db||!ownerId||!window.confirm('Desativar compartilhamento do C6 familiar neste aplicativo? Seus outros bancos permanecem ativos.'))return;
    setDisableBusy(true);setFamilyFeedback('');
    try{const {data,error}=await db.from('finance_family_bank_access').update({active:false}).eq('user_id',ownerId).eq('active',true).select('active');if(error||!data?.length)throw Error();setFamilyFeedback('Compartilhamento desativado neste app. Revogue também na Carteira Passport da titular.');setRefresh(v=>v+1);window.dispatchEvent(new Event('family-bank-changed'));}catch{setFamilyFeedback('Não foi possível confirmar a desativação. Tente novamente.');}finally{setDisableBusy(false);}
  }
  const rows=snapshot?.transactions||[];
  const accounts=snapshot?.accounts||[];
  const displayMoney=(value:number|null|undefined)=>value==null?'Não informado':money(value);
  const displayDate=(value:string|null)=>value?value.split('-').reverse().join('/'):'Não informado';
  // Do not combine credit-card purchases and bank movements: bill settlement can otherwise be counted twice.
  const total=(kind:Row['kind'],debit:boolean,family=false)=>rows.filter(r=>r.accountId.startsWith('family:')===family&&r.kind===kind&&!r.billPayment&&(debit?r.amountCents<0:r.amountCents>0)).reduce((n,r)=>n+Math.abs(r.amountCents),0);
  const stale=snapshot?Date.now()-Date.parse(snapshot.synced_at)>36*3600*1000:false;
  const accountOptions=Array.from(new Map(rows.map(row=>[row.accountId,row.account])).entries());
  const normalize=(value:string)=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const searched=rows.filter(r=>(kind==='all'||r.kind===kind)&&(account==='all'||r.accountId===account)&&(!query.trim()||normalize([r.description,r.account,suggestCategory(r.description,r.amountCents),installmentLabel(r)||''].join(' ')).includes(normalize(query.trim()))));
  const filtered=[...searched].sort((a,b)=>b.date.localeCompare(a.date));
  const resetFilters=()=>{setQuery('');setKind('all');setAccount('all');setVisibleCount(40);};
  return <div className="import-card bank-movements" aria-label="Open Finance">
    <div className="movement-title"><div><div className="import-kicker"><ShieldCheck size={14}/> OPEN FINANCE · SOMENTE LEITURA</div><h2>Bancos conectados</h2><p>Importação diária. Nenhum pagamento é realizado pelo aplicativo.</p></div>
    {ready&&db&&session&&<button type="button" className="movement-refresh" aria-label="Atualizar visualização" onClick={()=>setRefresh(x=>x+1)} disabled={busy}><RefreshCw size={16}/> <span>Atualizar</span></button>}</div>
    {!ready?<p role="status">Verificando acesso…</p>:!db?<p className="import-note">Integração bancária ainda não configurada.</p>:!session?<p className="import-note">Entre na sua conta para consultar extratos.</p>:<>
      <div className="movement-toolbar">
        <label className="import-filter">Mês do extrato<input type="month" value={month} onChange={e=>{if(e.target.value){setMonth(e.target.value);resetFilters();}}}/></label>
        {snapshot&&<div className={`movement-sync ${stale?'is-stale':''}`}><span>{stale?'Dados antigos':'Extrato importado'}</span><small>Coleta do app: {new Date(snapshot.synced_at).toLocaleString('pt-BR')}</small><small>Atualização mais antiga: {snapshot.primary_provider_synced_at?new Date(snapshot.primary_provider_synced_at).toLocaleString('pt-BR'):'não informada'}</small></div>}
      </div>
      {busy?<p role="status">Consultando extrato…</p>:error?<p role="alert" className="import-error">{error}</p>:!snapshot?<p className="import-empty">Nenhum extrato importado para este mês. Aguarde a sincronização ou escolha outro mês.</p>:<>
        {stale&&<p className="movement-warning">Esta importação tem mais de 36 horas. Os valores podem estar desatualizados.</p>}
        {familyFeedback&&<p role="status" className="import-note">{familyFeedback}</p>}
        {snapshot.family_active&&<div className="import-note"><strong>C6 familiar · compartilhamento separado</strong><p>{snapshot.family_synced_at?'Última importação familiar: '+new Date(snapshot.family_synced_at).toLocaleString('pt-BR'):'Aguardando primeira importação.'}{snapshot.family_synced_at&&Date.now()-Date.parse(snapshot.family_synced_at)>36*3600*1000?' · dados antigos':''} Os totais pessoais e familiares ficam separados. Os dados familiares respeitam o escopo autorizado.</p><button type="button" disabled={disableBusy} onClick={()=>void disableFamily()}>Desativar compartilhamento familiar</button></div>}
        <h3>{snapshot.family_active?'Seus movimentos do mês':'Movimentos do mês'}</h3>
        <div className="import-totals"><div>Créditos em conta<strong>{money(total('BANK',false))}</strong></div><div>Débitos em conta<strong>{money(total('BANK',true))}</strong></div><div>Débitos no cartão<strong>{money(total('CREDIT',true))}</strong></div></div>
        {snapshot.family_active&&snapshot.family_synced_at&&<><h3>C6 familiar · movimentos do mês</h3><div className="import-totals"><div>Créditos em conta<strong>{money(total('BANK',false,true))}</strong></div><div>Débitos em conta<strong>{money(total('BANK',true,true))}</strong></div><div>Débitos no cartão<strong>{money(total('CREDIT',true,true))}</strong></div></div></>}
        <details className="movement-info"><summary>Como os totais são calculados?</summary><p>Totais das movimentações importadas neste mês, antes dos filtros. Bancos e cartões ficam separados; transferências podem aparecer dos dois lados. Pagamentos de fatura identificados não entram nesses totais. A ausência de movimentos não significa que o banco não tenha operações.</p></details>
        {accounts.length>0&&<details className="movement-accounts"><summary><WalletCards size={18}/><strong>Saldos e cartões</strong><span>{accounts.length} contas/cartões</span></summary><p className="movement-caption">Informados pelas instituições na importação, não em tempo real.</p><div className="bank-account-grid">{accounts.map(a=><article className="bank-account-card" key={a.id}><small>{a.kind==='BANK'?'CONTA BANCÁRIA':'CARTÃO DE CRÉDITO'}</small><h4>{a.label}</h4><span>{a.kind==='BANK'?'Saldo informado':balanceMatchesUsedLimit(a)?'Limite utilizado (não é a fatura)':'Saldo do cartão (não confirmado como fatura)'}</span><strong className={a.balanceCents==null?'bank-unknown':a.balanceCents<0?'bank-negative':''}>{displayMoney(a.balanceCents)}</strong>{a.kind==='CREDIT'&&<><div className="bank-credit-grid"><div>Limite total<strong>{displayMoney(a.creditLimitCents)}</strong></div><div>Limite disponível<strong>{displayMoney(a.availableCreditLimitCents)}</strong></div><div>Fechamento informado<strong>{displayDate(a.closingDate)}</strong></div><div>Vencimento informado<strong>{displayDate(a.dueDate)}</strong></div></div><details className="movement-info bank-bills"><summary>{a.bills.length?`Faturas informadas (${a.bills.length})`:'Faturas informadas'}</summary>{a.bills.length?a.bills.map((b,i)=><div className="bank-bill" key={b.dueDate+'-'+i}><span>Venc. {displayDate(b.dueDate)}</span><strong>{displayMoney(b.totalCents)}</strong></div>):<p>{a.billsAvailable?'Nenhuma fatura retornada.':'Instituição não disponibilizou faturas nesta importação.'}</p>}</details></>}</article>)}</div></details>}
        <div className="movement-subhead"><ArrowLeftRight size={18}/><h3>Movimentações bancárias</h3><span>{rows.length} importadas</span></div>
        {rows.length>0&&<div className="movement-filters"><label className="movement-search">Buscar movimentação<span><Search size={16}/><input value={query} onChange={e=>{setQuery(e.target.value);setVisibleCount(40);}} placeholder="Descrição, banco, categoria..."/></span></label><label>Tipo<select value={kind} onChange={e=>{setKind(e.target.value as 'all'|Row['kind']);setAccount('all');setVisibleCount(40);}}><option value="all">Todos</option><option value="BANK">Conta bancária</option><option value="CREDIT">Cartão de crédito</option></select></label><label>Conta ou cartão<select aria-label="Filtrar conta ou cartão" value={account} onChange={e=>{setAccount(e.target.value);setVisibleCount(40);}}><option value="all">Todos</option>{accountOptions.filter(([id])=>kind==='all'||rows.some(r=>r.accountId===id&&r.kind===kind)).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label></div>}
        {rows.length>0&&<div className="movement-filter-status"><span>{filtered.length} de {rows.length} movimentações</span>{(query||kind!=='all'||account!=='all')&&<button type="button" onClick={resetFilters}>Limpar filtros</button>}</div>}
        {!filtered.length?<p className="import-empty">{rows.length?'Nenhuma movimentação corresponde aos filtros.':'Nenhuma movimentação retornada nesta importação.'}</p>:<div className="import-list bank-ledger">{filtered.slice(0,visibleCount).map(r=><article className="bank-ledger-row" key={r.accountId+':'+r.id}>
          <div className="import-description"><strong>{r.description}</strong><small>{displayDate(r.date)} · {r.account}</small><span className="movement-meta"><span>{r.kind==='BANK'?'Conta':'Cartão'}</span><span>{r.billPayment?'Pagamento de fatura':suggestCategory(r.description,r.amountCents)+' · sugestão'}</span></span>{installmentLabel(r)&&<small>{installmentLabel(r)}</small>}</div>
          <strong className={r.amountCents<0?'import-negative':'import-positive'}>{money(r.amountCents)}</strong>
        </article>)}</div>}
        {visibleCount<filtered.length&&<button className="movement-more" type="button" onClick={()=>setVisibleCount(n=>n+40)}>Mostrar mais movimentações ({filtered.length-visibleCount} restantes)</button>}
      </>}
    </>}
  </div>;
}
