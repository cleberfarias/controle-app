import React,{useMemo,useState} from 'react';
import {AppState} from '../types';
import {BankBills} from '../lib/bankBills';
import {defaultPlanningMonth,getPayables,monthAt,payablesTotals} from '../lib/payables';
import {FinanceForecast,CardOverview} from './FinanceOverview';
import {TabId} from './TabBar';
import {DailyDigest} from './DailyDigest';
import {CardLimits} from './CardLimits';
import './Payables.css';
const money=(cents:number)=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(cents/100);
const dateLabel=(s:string|null)=>s?s.split('-').reverse().join('/'):'Sem vencimento cadastrado';
const monthLabel=(m:string)=>m?new Date(`${m}-15T12:00:00`).toLocaleDateString('pt-BR',{month:'long',year:'numeric'}):'';
const sourceLabel={fixas:'Conta fixa',parc:'Parcela/compromisso'};
export function Payables({state,onOpenTab,bank,onTogglePaid,onOpenConfig,selectedMonth,onMonthChange}:{state:AppState;onOpenTab:(t:TabId,m?:string)=>void;bank:BankBills;onTogglePaid?:(kind:'fixas'|'parc',id:number,paid:boolean,month:string)=>void;onOpenConfig?:()=>void;selectedMonth?:string;onMonthChange?:(month:string)=>void}){
  const [localMonth,setLocalMonth]=useState(defaultPlanningMonth);
  const month=selectedMonth||localMonth;
  const setMonth=(next:string)=>{if(onMonthChange)onMonthChange(next);else setLocalMonth(next);};
  const {latest}=bank;
  const [showPaid,setShowPaid]=useState(false);
  const items=useMemo(()=>getPayables(state,month,latest),[state,month,latest]);
  const totals=payablesTotals(items);
  const income=state.salario+state.beneficio+state.comissao;
  const remaining=income*100-totals.planned-state.investimento*100;
  const unknown=items.filter(x=>!x.paid&&x.amountCents===0&&x.bankSource!=='bank'&&x.bankSource!=='open').length;
  return <section className="payables-section" aria-label="A pagar">
    <div className="payables-card"><div className="payables-heading"><div><small>MINHA VIDA FINANCEIRA</small><h2>Visão geral</h2><p>Planeje o mês, acompanhe seus compromissos e evite surpresas.</p></div><label>Mês<input type="month" aria-label="Mês a pagar" value={month} onChange={e=>e.target.value&&setMonth(e.target.value)}/></label></div>
    <div className="payables-quick"><button onClick={()=>setMonth(monthAt(0))}>Mês atual</button><button onClick={()=>setMonth(monthAt(1))}>Próximo mês</button></div>
    <div className="payables-kpis"><div className="payables-main"><small>FALTA PAGAR · {monthLabel(month)}</small><strong>{money(totals.pending)}</strong><span>{items.filter(x=>!x.paid&&x.amountCents>0).length} compromissos com valor cadastrado{unknown? ` · ${unknown} sem valor`:''}</span></div><div><small>TOTAL PLANEJADO</small><strong>{money(totals.planned)}</strong></div><div><small>MARCADO COMO PAGO</small><strong>{money(totals.paid)}</strong></div></div>
    <div className="budget-line"><div><small>Entradas previstas</small><strong>{money(income*100)}</strong></div><div><small>Reserva do mês</small><strong>{money(state.investimento*100)}</strong></div><div><small>Saldo previsto após compromissos</small><strong className={remaining<0?'negative-balance':'positive-balance'}>{income>0?money(remaining):'Informe a renda'}</strong></div>{onOpenConfig&&<button onClick={onOpenConfig}>Editar orçamento</button>}</div>
    <p className="payables-note">Contas fixas + parceladas, sem duplicar faturas. Financiamento é apenas simulação.</p>
    <nav className="dashboard-jumps" aria-label="Atalhos do painel"><a href="#compromissos">Contas a pagar ↓</a><a href="#previsao">Próximos meses ↓</a><a href="#limites">Limites ↓</a><a href="#cartoes">Cartões e faturas ↓</a></nav>
    </div>
    <CardLimits bank={bank}/>
    <DailyDigest bank={bank}/>
    <div id="compromissos" className="payables-card"><div className="payables-heading"><div><h3>Compromissos cadastrados</h3><p>Os vencimentos ausentes aparecem como não cadastrados.</p></div><label className="payables-toggle"><input type="checkbox" checked={showPaid} onChange={e=>setShowPaid(e.target.checked)}/>Mostrar pagos</label></div>
    {(['fixas','parc'] as const).map(kind=>{const group=items.filter(i=>i.kind===kind);const visible=group.filter(i=>showPaid||!i.paid);const sum=payablesTotals(group);return <div key={kind} className="payables-group"><div className="payables-heading"><h4>{kind==='fixas'?'Contas fixas':'Parceladas'}</h4><strong>{money(sum.pending)} pendente</strong></div>
    <div className="payables-list">{visible.map(i=><div className="payables-row" key={i.key}><div><strong>{i.label}</strong><small>{sourceLabel[i.kind]} · {i.due?dateLabel(i.due):'Sem vencimento cadastrado'}{i.bankSource==='bank'?' · fatura do banco':i.bankSource==='open'?' · fatura em aberto (pode mudar)':i.bankSource==='estimate'?' · estimativa (aguardando fatura)':i.estimated?' · estimativa':''}</small></div><div className="payables-right"><strong>{i.amountCents===0&&i.bankSource!=='bank'&&i.bankSource!=='open'?'Valor não informado':money(i.amountCents)}</strong><span className={i.paid?'payables-paid':'payables-pending'}>{i.paid?'Pago':'Pendente no cadastro'}</span></div><div className="payable-actions">{onTogglePaid&&<button type="button" className={i.paid?'':'pay-button'} disabled={i.amountCents===0&&i.bankSource!=='bank'&&i.bankSource!=='open'} onClick={()=>onTogglePaid(i.kind,Number(i.key.split('-')[1]),!i.paid,month)}>{i.paid?'Desmarcar':'Marcar pago'}</button>}<button type="button" onClick={()=>onOpenTab(i.kind,month)}>Ver cadastro</button></div></div>)}</div>{!visible.length&&<p>{group.length?'Nenhum pendente.':'Nenhum compromisso cadastrado.'}</p>}</div>;})}
    </div>
    <FinanceForecast state={state} month={month} bank={bank}/>
    <CardOverview state={state} month={month} bank={bank} onOpenTab={onOpenTab}/>
  </section>;
}
