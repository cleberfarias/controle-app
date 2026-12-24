import React,{useEffect,useRef,useState} from 'react';
import { Plus, CreditCard, Pencil, Check, ChevronUp, RefreshCw, Trash2, CalendarDays } from 'lucide-react';
import { GlassCard } from './GlassCard';
import { BankBills, BillAccount, balanceMatchesUsedLimit, getCardBalance, resolveParcelAmount } from '../lib/bankBills';
import { Parcelada } from '../types';
import { asCents } from '../lib/payables';
import {isDailyCoverageConfirmed} from '../lib/dailySummary';
import { fmt, isPago, isParcAtiva, isParcFutura, parcPagasAte, parcBaseFromPagas } from '../hooks/useFinanceData';
import './Parceladas.css';

interface Props {
  parcs: Parcelada[];
  mes: string;
  addParc: () => void;
  removeParc: (id: number) => void;
  updateParc: (id: number, field: string, value: any) => void;
  bank: BankBills;
  linkParcCard: (id:number,cardId:string,start:string)=>void;
  toggleParcPago: (id: number, checked: boolean) => void;
}

const pm=(v:string)=>parseFloat(v.replace(',','.'))||0;
const timestamp=(v:string|null|undefined)=>v&&Number.isFinite(Date.parse(v))?new Date(v).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}):'Não informado';
const monthLabel=(m:string)=>new Date(m+'-15T12:00:00').toLocaleDateString('pt-BR',{month:'short',year:'numeric'});
function PendingCardPurchases({card,month}:{card:BillAccount;month:string}){
 const coverage=card.pendingCoverage;
 if(!coverage)return <p className="parcel-pending-note">Compras em processamento: aguardando nova sincronização.</p>;
 const rows=(card.pendingCardTransactions||[]).filter(t=>t.status==='PENDING'&&!t.billPayment);
 const months=Array.from(new Set(rows.map(t=>t.date.slice(0,7)))).sort();
 const selected=rows.filter(t=>t.date.startsWith(month+'-')&&t.amountCents<0);
 const subtotal=selected.reduce((sum,t)=>sum-t.amountCents,0);
 return <details className="parcel-pending-list">
   <summary>{selected.length?monthLabel(month)+' · Compras pendentes: '+fmt(subtotal/100):rows.length?rows.length+' lançamento(s) em processamento':'Nenhum lançamento pendente disponibilizado'}</summary>
   <p>Datas dos lançamentos, não dos vencimentos das faturas. Inclui possíveis parcelas futuras; não soma novamente ao valor a pagar.</p>
   {!coverage.complete&&<p>Consulta parcial ou indisponível em parte do período.</p>}
   {!rows.length&&<p>Ausência de dados não significa fatura zerada.</p>}
   {months.map(month=>{
     const group=rows.filter(t=>t.date.startsWith(month+'-'));
     const purchases=group.filter(t=>t.amountCents<0).reduce((sum,t)=>sum-t.amountCents,0);
     const credits=group.filter(t=>t.amountCents>0).reduce((sum,t)=>sum+t.amountCents,0);
     return <div key={month} className="parcel-pending-month"><strong>{monthLabel(month)} · Compras {fmt(purchases/100)}</strong>{credits>0&&<small>Créditos pendentes: {fmt(credits/100)}</small>}
       {group.map(t=><div key={t.id} className="parcel-pending-row"><span>{t.description}<small>{t.date.split('-').reverse().join('/')}{t.installment?.current&&t.installment?.total?' · Parcela '+t.installment.current+'/'+t.installment.total:''}</small></span><b>{fmt(-t.amountCents/100)}</b></div>)}
     </div>;
   })}
 </details>;
}
export const Parceladas:React.FC<Props>=({parcs,mes,addParc,removeParc,updateParc,bank,linkParcCard,toggleParcPago})=>{
 const [editing,setEditing]=useState<number|null>(null);
 const [showFinished,setShowFinished]=useState(false);
 const [newIds,setNewIds]=useState<number[]|null>(null);
 const editorRef=useRef<HTMLDivElement|null>(null);
 const scrollNew=useRef(false);
 const active=parcs.filter(c=>isParcAtiva(c,mes));
 const total=active.reduce((s,c)=>s+asCents(resolveParcelAmount(c,mes,bank.latest).share),0)/100;
 const pending=active.filter(c=>!isPago(c,mes)).reduce((s,c)=>s+asCents(resolveParcelAmount(c,mes,bank.latest).share),0)/100;
 const cards=(bank.latest?.accounts||[]).filter(a=>a.kind==='CREDIT'&&(!a.id.startsWith('family:')||bank.latest?.family_active));
 const finished=parcs.filter(c=>!isParcAtiva(c,mes)&&!isParcFutura(c,mes));
 const visible=parcs.filter(c=>showFinished||!finished.some(f=>f.id===c.id)||editing===c.id);
 useEffect(()=>{
  if(newIds){
   const created=parcs.find(c=>!newIds.includes(c.id));
   if(created){scrollNew.current=true;setEditing(created.id);setNewIds(null);}
  }
 },[parcs,newIds]);
 useEffect(()=>{
  if(scrollNew.current&&editing!==null&&editorRef.current){
   scrollNew.current=false;
   editorRef.current.scrollIntoView?.({block:'nearest',behavior:'auto'});
   editorRef.current.querySelector<HTMLInputElement>('input')?.focus({preventScroll:true});
  }
 },[editing]);
 const add=()=>{setNewIds(parcs.map(p=>p.id));addParc();};
 return <GlassCard hover3d={false} delay={0.1} className="parcel-manager">
  <div className="parcel-heading">
   <div><small><CreditCard size={15}/> MEUS COMPROMISSOS</small><h2>Parceladas e divididas</h2><p>{monthLabel(mes)} · {active.length} contas ativas</p></div>
   <button type="button" className="parcel-primary" onClick={add}><Plus size={16}/> Adicionar</button>
  </div>
  <div className="parcel-totals">
   <div><small>Minha parte no mês</small><strong>{fmt(total)}</strong></div>
   <div><small>Falta pagar</small><strong>{fmt(pending)}</strong></div>
  </div>
  <div className="parcel-sync">
   <div><small>Faturas bancárias</small><span>{bank.error?'Erro na consulta · último registro disponível':bank.latest?'Importação: '+timestamp(bank.latest.primary_synced_at===undefined?bank.latest.synced_at:bank.latest.primary_synced_at):'Aguardando importação'}</span>{bank.latest&&<span>Dados do banco: {timestamp(bank.latest.primary_provider_synced_at)}{!isDailyCoverageConfirmed({synced_at:bank.latest.primary_synced_at===undefined?bank.latest.synced_at:bank.latest.primary_synced_at,provider_synced_at:bank.latest.primary_provider_synced_at},new Date())?' · atualização de hoje não confirmada':''}</span>}</div>
   <button type="button" className="parcel-secondary" disabled={bank.loading||bank.syncing} onClick={()=>bank.syncNow?void bank.syncNow():bank.refresh()}><RefreshCw size={15}/>{bank.syncing?'Sincronizando…':bank.loading?'Consultando':bank.syncNow?'Sincronizar agora':'Consultar dados'}</button>
  </div>
  {bank.syncFeedback&&<p role="status" className="parcel-pending-note">{bank.syncFeedback}</p>}
  {bank.syncNow&&<p className="parcel-pending-note">Busca novos dados disponíveis na integração. O banco pode atualizar em outro horário.</p>}
  {bank.latest?.family_active&&<div className="parcel-sync"><div><small>C6 familiar · fonte separada</small><span>Importação: {timestamp(bank.latest.family_synced_at)}</span><span>Dados do banco: {timestamp(bank.latest.family_provider_synced_at)}{!isDailyCoverageConfirmed({synced_at:bank.latest.family_synced_at??null,provider_synced_at:bank.latest.family_provider_synced_at},new Date())?' · atualização de hoje não confirmada':''}</span></div></div>}
  <div className="parcel-links">
   <a href="#compras-cartoes">Ver compras dos cartões ↓</a>
   <details className="parcel-help"><summary>Como funciona?</summary><p>Vincule uma fatura inteira ao cartão correspondente. Quando o banco disponibiliza um saldo de fatura distinguível do limite usado, ele atualiza o mês do vencimento até chegar a fatura fechada, sem mudar a divisão. Limite utilizado não é fatura. Quando o vencimento não é informado ou é de outro mês, a previsão manual permanece. A atualização é diária, não em tempo real. Para uma compra individual, mantenha Manual. Marcar como pago registra apenas o controle, sem movimentar dinheiro.</p></details>
  </div>
  <div className="parcel-list">
   {visible.length===0&&<p className="parcel-empty">Nenhuma conta ativa neste mês. Adicione uma conta ou consulte as quitadas.</p>}
   {visible.map(c=>{
    const value=resolveParcelAmount(c,mes,bank.latest);
    const divided=c.tipo==='dividida';
    const paid=isPago(c,mes);
    const activeNow=isParcAtiva(c,mes);
    const future=isParcFutura(c,mes);
    const closed=!activeNow&&!future;
    const paidCount=parcPagasAte(c,mes);
    const totalCount=c.parcelaAtual||0;
    const left=Math.max(0,totalCount-paidCount);
    const open=editing===c.id;
    const name=c.nome||'Nova conta';
    const card=cards.find(a=>a.id===c.bankCardId);
    const balance=getCardBalance(card);
    const ambiguous=balanceMatchesUsedLimit(card);
    const source=value.source==='bank'?'Fatura do banco':value.source==='open'?'Fatura em aberto · pode mudar':c.bankCardId&&value.source==='estimate'?'Estimativa · aguardando fatura':c.bankCardId?'Manual neste mês':'Manual';
    return <article key={c.id} className={`parcel-list-item ${paid||closed?'parcel-settled':''} ${open?'parcel-open':''}`}>
     <div className="parcel-row-top">
      <div className="parcel-identity"><h3>{name}</h3><span>{divided?`Dividida · ${c.divisor||1} pessoa(s)`:totalCount>0?`${Math.max(0,paidCount)}/${totalCount} pagas · ${left} restante(s)`:'Parcelada · sem nº total'}</span></div>
      <div className="parcel-money"><small>Minha parte</small><strong>{fmt(value.share)}</strong></div>
     </div>
     {!divided&&totalCount>0&&<div className="parcel-progress" role="progressbar" aria-label={`Parcelas pagas de ${name}`} aria-valuemin={0} aria-valuemax={totalCount} aria-valuenow={Math.min(totalCount,Math.max(0,paidCount))}><span style={{width:`${Math.min(100,Math.max(0,paidCount/totalCount*100))}%`}}/></div>}
     <div className="parcel-meta">
      <span className={value.source==='bank'?'parcel-chip verified':c.bankCardId?'parcel-chip estimate':'parcel-chip'}>{source}</span>
      {value.due&&<span className="parcel-due"><CalendarDays size={13}/> Venc. {value.due.split('-').reverse().join('/')}</span>}
      {future&&<span className="parcel-chip">Inicia {monthLabel(c.mesInicio!)}</span>}
     </div>
     {activeNow&&card&&(!c.bankLinkStart||mes>=c.bankLinkStart)&&<div className="parcel-bank-balance">
       <div><small>{value.source==='open'?'Fatura em aberto · total do cartão':ambiguous?'Limite utilizado (não é a fatura)':'Saldo informado pelo banco (não confirmado como fatura)'}</small><strong>{balance?fmt(balance.totalCents/100):'Não informado'}</strong></div>
       {!ambiguous&&<span>{balance?.due?'Venc. informado: '+balance.due.split('-').reverse().join('/'):'Vencimento não informado'}{balance?.closing?' · Fechamento informado: '+balance.closing.split('-').reverse().join('/'):''}</span>}
       {ambiguous?<small>{value.source==='bank'?'Fatura fechada disponível acima.':'Fatura deste mês ainda não informada pelo banco; mantida sua estimativa.'} O limite utilizado pode incluir parcelas futuras.</small>:value.source!=='open'&&<small>Saldo de referência; não somado novamente ao mês.</small>}
       {value.source==='open'&&<small>Valor parcial, atualizado na sincronização diária até a fatura fechada.</small>}
     </div>}
     {activeNow&&card&&(!c.bankLinkStart||mes>=c.bankLinkStart)&&<PendingCardPurchases card={card} month={mes}/>}
     <div className="parcel-actions">
      <button type="button" className="parcel-secondary" aria-expanded={open} aria-label={open?`Fechar edição de ${name}`:`Editar ${name}`} onClick={()=>setEditing(open?null:c.id)}>{open?<ChevronUp size={15}/>:<Pencil size={15}/>} {open?'Fechar':'Editar'}</button>
      {closed?<span className="parcel-status done"><Check size={15}/> Quitada</span>:future?<span className="parcel-status">Futura</span>:<button type="button" aria-label={paid?`Desmarcar pagamento de ${name}`:`Marcar ${name} como paga`} className={paid?'parcel-secondary paid':'parcel-pay'} onClick={()=>toggleParcPago(c.id,!paid)}>{paid?<Check size={16}/>:null}{paid?'Pago · desfazer':'Marcar pago'}</button>}
     </div>
     {open&&<div className="parcel-editor" ref={editorRef}>
      <div className="parcel-editor-heading"><strong>Editar compromisso</strong><small>Alterações salvas automaticamente</small></div>
      <div className="parcel-fields">
       <label className="parcel-full">Nome<input type="text" value={c.nome} placeholder="Ex.: C6, Nubank…" onChange={e=>updateParc(c.id,'nome',e.target.value)}/></label>
       <label className="parcel-full">Fonte da fatura<select aria-label={`Fonte da fatura de ${c.nome||'conta'}`} value={c.bankCardId||''} onChange={e=>linkParcCard(c.id,e.target.value,mes)}><option value="">Manual</option>{c.bankCardId&&!card&&<option value={c.bankCardId}>Cartão vinculado indisponível</option>}{cards.map(a=><option key={a.id} value={a.id} disabled={parcs.some(p=>p.id!==c.id&&p.bankCardId===a.id)}>{a.label}</option>)}</select>{c.bankCardId&&<small>Vinculado desde {c.bankLinkStart||'o cadastro'}</small>}</label>
       <label>Tipo<select value={c.tipo} onChange={e=>updateParc(c.id,'tipo',e.target.value)}><option value="dividida">Dividida</option><option value="parcelada">Parcelada</option></select></label>
       <label>{c.bankCardId?'Estimativa manual (R$)':'Valor total (R$)'}<input type="number" inputMode="decimal" aria-label={`Estimativa de ${c.nome||'conta'}`} value={c.valorTotal||''} placeholder="0,00" onChange={e=>updateParc(c.id,'valorTotal',pm(e.target.value))}/></label>
       <label>{divided?'Pessoas':'Divisor'}<input type="number" inputMode="numeric" value={c.divisor||1} min={1} max={60} onChange={e=>updateParc(c.id,'divisor',pm(e.target.value))}/></label>
       <div className="parcel-field-summary"><small>Valor usado no mês</small><strong>{fmt(value.total)}</strong><small>Minha parte: {fmt(value.share)}</small></div>
       {!divided&&<><label>Nº de parcelas<input type="number" inputMode="numeric" value={c.parcelaAtual||''} min={1} onChange={e=>updateParc(c.id,'parcelaAtual',pm(e.target.value))}/></label><label>Parcelas pagas<input type="number" inputMode="numeric" value={paidCount} min={0} onChange={e=>updateParc(c.id,'parcelasPagas',parcBaseFromPagas(c,mes,pm(e.target.value)))}/></label></>}
       <label className="parcel-full">Primeiro mês (opcional)<input type="month" aria-label={`Primeiro mês de ${name}`} value={c.mesInicio||''} onChange={e=>updateParc(c.id,'mesInicio',e.target.value)}/>{c.mesInicio&&<button type="button" className="parcel-clear" onClick={()=>updateParc(c.id,'mesInicio','')}>Limpar primeiro mês</button>}</label>
      </div>
      <div className="parcel-edit-footer"><button type="button" className="parcel-danger" onClick={()=>{if(window.confirm(`Excluir "${name}" do controle financeiro?`)){removeParc(c.id);setEditing(null);}}}><Trash2 size={15}/> Excluir conta</button><button type="button" className="parcel-primary" onClick={()=>setEditing(null)}><Check size={16}/> Concluir</button></div>
     </div>}
    </article>;
   })}
  </div>
  {!!finished.length&&<button type="button" className="parcel-show-finished" onClick={()=>{setShowFinished(v=>!v);if(showFinished&&finished.some(f=>f.id===editing))setEditing(null);}}>{showFinished?'Ocultar quitadas':`Mostrar ${finished.length} quitada(s)`}</button>}
 </GlassCard>;
};
