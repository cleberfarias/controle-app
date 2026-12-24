import React from 'react';
import {AppState} from '../types';
import {BankBills,resolveParcelAmount,resolveCardBill} from '../lib/bankBills';
import {forecastPlan,manualEnd,observedEnd,shiftMonth} from '../lib/financialForecast';
import {defaultPlanningMonth} from '../lib/payables';
import {TabId} from './TabBar';
import {ArrowUpRight,CalendarDays,CreditCard,Wallet} from 'lucide-react';

const money=(cents:number|null|undefined)=>cents==null?'Não informado':new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(cents/100);
const monthText=(month:string)=>new Date(month+'-15T12:00:00').toLocaleDateString('pt-BR',{month:'short',year:'numeric'}).replace('.','');
export function FinanceForecast({state,month,bank}:{state:AppState;month:string;bank:BankBills}){
 const rows=forecastPlan(state,month,bank.latest);
 const max=Math.max(1,...rows.map(r=>r.total));
 return <section id="previsao" className="payables-card trend-card">
   <div className="payables-heading"><div><small><CalendarDays size={14}/> PLANEJAMENTO</small><h3>Quanto vou comprometer nos próximos 8 meses?</h3><p>Cenário se todos os compromissos forem pagos em dia, sem novas despesas. Não altera o cadastro.</p></div></div>
   <div className="chart-legend"><span><i className="bar-fixed"/> Contas fixas</span><span><i className="bar-parc"/> Parceladas</span></div>
   <div className="forecast-bars">{rows.map(r=><div key={r.month} className="forecast-row"><span>{monthText(r.month)}</span><span className="bar-track"><i className="bar-fixed" style={{width:`${Math.max(0,r.fixed/max*100)}%`}}/><i className="bar-parc" style={{width:`${Math.max(0,r.parcels/max*100)}%`}}/></span><strong>{money(r.total)}</strong></div>)}</div>
   <p className="payables-note">As barras usam o cadastro, atualizado com faturas disponíveis. Compras ainda não lançadas e divergências entre faturas e cadastro não estão incluídas.</p>
 </section>;
}
export function CardOverview({state,month,bank,onOpenTab}:{state:AppState;month:string;bank:BankBills;onOpenTab:(t:TabId,m?:string)=>void}){
 const {latest,loading,error,refresh}=bank;
 const cards=(latest?.accounts||[]).filter(a=>a.kind==='CREDIT'&&(!a.id.startsWith('family:')||latest?.family_active));
 const accounts=(latest?.accounts||[]).filter(a=>a.kind==='BANK'&&!a.id.startsWith('family:'));
 const familyAccounts=latest?.family_active?(latest.accounts||[]).filter(a=>a.kind==='BANK'&&a.id.startsWith('family:')):[];
 const transactions=(bank.history||[]).flatMap(s=>s.transactions||[]);
 const balances=accounts.filter(a=>typeof a.balanceCents==='number');
 const familyBalances=familyAccounts.filter(a=>typeof a.balanceCents==='number');
 const months=[month,shiftMonth(month,1),shiftMonth(month,2)];
 const planningStart=defaultPlanningMonth();
 const start=month<planningStart?month:planningStart;
 return <section id="cartoes" className="payables-card cards-overview">
   <div className="payables-heading"><div><small><CreditCard size={14}/> OPEN FINANCE</small><h3>Seus bancos e cartões</h3><p>Faturas por vencimento e previsão de término por compra. Limites no painel acima. Valores separados do total a pagar.</p></div><button type="button" disabled={loading} onClick={refresh}>Atualizar dados</button></div>
   {loading&&!latest?<p role="status">Consultando bancos…</p>:error?<p role="alert">Não foi possível consultar os bancos. O planejamento usa valores manuais.</p>:<>
   {latest&&<div className="bank-sync-line">Importado em {new Date(latest.synced_at).toLocaleString('pt-BR')}{Date.now()-Date.parse(latest.synced_at)>36*3600*1000?' · Dados desatualizados':''}</div>}
   {!!accounts.length&&<div className="bank-balance-line"><Wallet size={22}/><div><small>Saldo pessoal informado ({balances.length}/{accounts.length} contas)</small><strong>{balances.length?money(balances.reduce((sum,a)=>sum+(a.balanceCents||0),0)):'Não informado'}</strong></div><button onClick={()=>onOpenTab('mov')}>Extratos <ArrowUpRight size={14}/></button></div>}
   {!!familyAccounts.length&&<div className="bank-balance-line"><Wallet size={22}/><div><small>Saldo familiar informado ({familyBalances.length}/{familyAccounts.length} contas)</small><strong>{familyBalances.length?money(familyBalances.reduce((sum,a)=>sum+(a.balanceCents||0),0)):'Não informado'}</strong></div><button onClick={()=>onOpenTab('mov')}>Extratos <ArrowUpRight size={14}/></button></div>}
   {!cards.length&&<p className="payables-note">Nenhum cartão conectado retornou dados.</p>}
   <div className="overview-card-grid">{cards.map(a=>{
    const linked=state.parcs.find(p=>p.bankCardId===a.id);
    const lastObserved=observedEnd(transactions,a.id);
    const lastManual=linked?manualEnd(linked,start):null;
    const latestBill=[...(a.bills||[])].sort((x,y)=>y.dueDate.localeCompare(x.dueDate))[0];
    const mismatch=!!lastObserved&&!!lastManual&&lastObserved>lastManual;
    return <article key={a.id} className="overview-bank-card">
      <div className="card-title"><div><small>{linked?'CARTÃO VINCULADO':'CARTÃO NÃO VINCULADO'}</small><h4>{linked?.nome||a.label}</h4>{linked&&<span>{a.label}</span>}</div><CreditCard size={19}/></div>
      <div className="card-months">{months.map(m=>{
       const bill=resolveCardBill(a,m);
       const real=bill?.totalCents??null;
       const predicted=linked&&(linked.tipo==='dividida'||!linked.parcelaAtual||(lastManual!=null&&m<=lastManual))&&(!linked.mesInicio||m>=linked.mesInicio)?Math.round(resolveParcelAmount(linked,m,bank.latest).share*100):null;
       return <div key={m}><span>{monthText(m)}</span><strong>{real!=null?money(real):predicted!=null?money(predicted):'—'}</strong><small className={real!=null?'bank-real':'bank-estimate'}>{real!=null?(bill?.source==='open'?'Saldo parcial informado':'Fatura real'):predicted!=null?'Minha estimativa':'Não informada'}</small></div>;
      })}</div>
      {latestBill&&<div className="last-bill">Última fatura: {money(latestBill.totalCents)} · {latestBill.dueDate.split('-').reverse().join('/')}</div>}
      <div className="card-end"><div><small>Última compra parcelada identificada</small><strong>{lastObserved?monthText(lastObserved):'Não informada pelo banco'}</strong></div>{lastManual&&<div><small>Fim previsto no cadastro</small><strong>{monthText(lastManual)}</strong></div>}</div>
      {mismatch&&<p className="card-warning">O extrato indica parcelas além do seu cadastro. Revise o compromisso.</p>}
      <button className="card-action" type="button" onClick={()=>onOpenTab('parc',month)}>{linked?'Conferir parcelamento':'Vincular em Parceladas'} <ArrowUpRight size={14}/></button>
    </article>;
   })}</div>
   <p className="payables-note">O término identificado é a projeção do mês do lançamento (não a data exata do vencimento). Limite utilizado não é fatura. Fatura não informada não significa valor zero. O banco não confirma pagamento aqui.</p>
   </>}
 </section>;
}
