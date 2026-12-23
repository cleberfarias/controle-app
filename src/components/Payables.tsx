import React,{useEffect,useMemo,useState} from 'react';
import {AppState} from '../types';
import {getSupabaseClient} from '../lib/supabase';
import {defaultPlanningMonth,getPayables,monthAt,payablesTotals} from '../lib/payables';
import {TabId} from './TabBar';
import './Payables.css';
type Bill={dueDate:string;closingDate:string|null;totalCents:number|null;minimumCents:number|null};
type Account={id:string;label:string;kind:'BANK'|'CREDIT';dueDate:string|null;billsAvailable:boolean;bills:Bill[]};
type LatestSnapshot={accounts:Account[];synced_at:string;month:string};
const money=(cents:number)=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(cents/100);
const dateLabel=(s:string|null)=>s?s.split('-').reverse().join('/'):'Sem vencimento cadastrado';
const monthLabel=(m:string)=>m?new Date(`${m}-15T12:00:00`).toLocaleDateString('pt-BR',{month:'long',year:'numeric'}):'';
const sourceLabel={fixas:'Conta fixa',parc:'Parcela/compromisso'};
export function Payables({state,onOpenTab}:{state:AppState;onOpenTab:(t:TabId)=>void}){
  const [month,setMonth]=useState(defaultPlanningMonth);
  const [latest,setLatest]=useState<LatestSnapshot|null>(null);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState(false);
  const [refresh,setRefresh]=useState(0);
  const [showPaid,setShowPaid]=useState(false);
  const items=useMemo(()=>getPayables(state,month),[state,month]);
  const totals=payablesTotals(items);
  useEffect(()=>{
    const db=getSupabaseClient();if(!db)return;
    let live=true;setLoading(true);setError(false);
    void (async()=>{
      try{
        const {data:auth,error:authError}=await db.auth.getUser();if(authError||!auth.user)throw Error();
        const {data,error}=await db.from('bank_monthly_snapshots').select('month,synced_at,accounts').eq('user_id',auth.user.id).order('month',{ascending:false}).limit(1).maybeSingle();
        if(error)throw Error();if(live)setLatest(data as LatestSnapshot|null);
      }catch{if(live){setLatest(null);setError(true);}}
      finally{if(live)setLoading(false);}
    })();return ()=>{live=false;};
  },[refresh]);
  const cards=(latest?.accounts||[]).filter(a=>a.kind==='CREDIT');
  const bills=cards.flatMap(a=>(a.bills||[]).filter(b=>b.dueDate?.startsWith(month+'-')).map(b=>({...b,card:a.label,id:a.id+'-'+b.dueDate}))).sort((a,b)=>a.dueDate.localeCompare(b.dueDate));
  const emptyCards=cards.filter(a=>!(a.bills||[]).some(b=>b.dueDate?.startsWith(month+'-')));
  return <section className="payables-section" aria-label="A pagar">
    <div className="payables-card"><div className="payables-heading"><div><small>PLANEJAMENTO MENSAL</small><h2>O que tenho que pagar</h2><p>Escolha o mês para ver os compromissos cadastrados.</p></div><label>Mês<input type="month" aria-label="Mês a pagar" value={month} onChange={e=>e.target.value&&setMonth(e.target.value)}/></label></div>
    <div className="payables-quick"><button onClick={()=>setMonth(monthAt(0))}>Mês atual</button><button onClick={()=>setMonth(monthAt(1))}>Próximo mês</button></div>
    <div className="payables-kpis"><div className="payables-main"><small>PENDENTE PREVISTO · {monthLabel(month)}</small><strong>{money(totals.pending)}</strong><span>{items.filter(x=>!x.paid&&x.amountCents>0).length} compromissos com valor cadastrado</span></div><div><small>TOTAL PLANEJADO</small><strong>{money(totals.planned)}</strong></div><div><small>MARCADO COMO PAGO</small><strong>{money(totals.paid)}</strong></div></div>
    <p className="payables-note">O total vem exclusivamente de Contas fixas e Parceladas. Financiamento é apenas simulação. Faturas e extratos ficam separados para conferência, sem duplicar despesas.</p>
    </div>
    <div className="payables-card"><div className="payables-heading"><div><h3>Compromissos cadastrados</h3><p>Os vencimentos ausentes aparecem como não cadastrados.</p></div><label className="payables-toggle"><input type="checkbox" checked={showPaid} onChange={e=>setShowPaid(e.target.checked)}/>Mostrar pagos</label></div>
    {(['fixas','parc'] as const).map(kind=>{const group=items.filter(i=>i.kind===kind);const visible=group.filter(i=>showPaid||!i.paid);const sum=payablesTotals(group);return <div key={kind} className="payables-group"><div className="payables-heading"><h4>{kind==='fixas'?'Contas fixas':'Parceladas'}</h4><strong>{money(sum.pending)} pendente</strong></div>
    <div className="payables-list">{visible.map(i=><div className="payables-row" key={i.key}><div><strong>{i.label}</strong><small>{sourceLabel[i.kind]} · {i.due?dateLabel(i.due):'Sem vencimento cadastrado'}{i.estimated?' · estimativa':''}</small></div><div className="payables-right"><strong>{i.amountCents===0?'Valor não informado':money(i.amountCents)}</strong><span className={i.paid?'payables-paid':'payables-pending'}>{i.paid?'Pago':'Pendente no cadastro'}</span></div><button type="button" onClick={()=>onOpenTab(i.kind)}>Ver cadastro</button></div>)}</div>{!visible.length&&<p>{group.length?'Nenhum pendente.':'Nenhum compromisso cadastrado.'}</p>}</div>;})}
    </div>
    <div className="payables-card"><div className="payables-heading"><div><small>OPEN FINANCE</small><h3>Faturas informadas pelo banco</h3><p>Somente faturas com vencimento em {monthLabel(month)}. A informação de pagamento não é confirmada neste painel.</p></div><button type="button" disabled={loading} onClick={()=>setRefresh(x=>x+1)}>Atualizar visualização</button></div>
    {loading?<p role="status">Consultando faturas…</p>:error?<p role="alert">Não foi possível consultar as faturas agora.</p>:<>{latest&&<small>Última importação: {new Date(latest.synced_at).toLocaleString('pt-BR')}</small>}{!bills.length&&<p className="payables-note">Nenhuma fatura com vencimento neste mês foi informada ainda. Não significa que você não tenha valores a pagar.</p>}
    <div className="payables-list">{bills.map(b=><div key={b.id} className="payables-row"><div><strong>{b.card}</strong><small>Vence {dateLabel(b.dueDate)} · status de pagamento não confirmado</small></div><strong>{b.totalCents==null?'Valor não informado':money(b.totalCents)}</strong></div>)}</div>
    {!!emptyCards.length&&<details><summary>{emptyCards.length} cartão(ões) sem fatura informada neste mês</summary>{emptyCards.map(c=><div key={c.id} className="payables-row"><div><strong>{c.label}</strong><small>Último vencimento informado: {c.dueDate?dateLabel(c.dueDate):'não informado'}</small></div><span>Aguardando fatura</span></div>)}</details>}
    <p className="payables-note">Não some estes valores ao planejamento automaticamente: confira se o mesmo cartão já consta entre os compromissos cadastrados.</p></>}
    <button type="button" className="payables-link" onClick={()=>onOpenTab('mov')}>Ver saldos, limites e movimentações</button></div>
  </section>;
}
