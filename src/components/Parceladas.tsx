import React,{useEffect,useRef,useState} from 'react';
import { Plus, CreditCard, Pencil, Check, ChevronUp, RefreshCw, Trash2, CalendarDays } from 'lucide-react';
import { GlassCard } from './GlassCard';
import { BankBills, resolveParcelAmount } from '../lib/bankBills';
import { Parcelada } from '../types';
import { asCents } from '../lib/payables';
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
const monthLabel=(m:string)=>new Date(m+'-15T12:00:00').toLocaleDateString('pt-BR',{month:'short',year:'numeric'});
export const Parceladas:React.FC<Props>=({parcs,mes,addParc,removeParc,updateParc,bank,linkParcCard,toggleParcPago})=>{
 const [editing,setEditing]=useState<number|null>(null);
 const [showFinished,setShowFinished]=useState(false);
 const [newIds,setNewIds]=useState<number[]|null>(null);
 const editorRef=useRef<HTMLDivElement|null>(null);
 const scrollNew=useRef(false);
 const active=parcs.filter(c=>isParcAtiva(c,mes));
 const total=active.reduce((s,c)=>s+asCents(resolveParcelAmount(c,mes,bank.latest).share),0)/100;
 const pending=active.filter(c=>!isPago(c,mes)).reduce((s,c)=>s+asCents(resolveParcelAmount(c,mes,bank.latest).share),0)/100;
 const cards=(bank.latest?.accounts||[]).filter(a=>a.kind==='CREDIT');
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
   <div><small>Faturas bancárias</small><span>{bank.error?'Indisponíveis · usando estimativas':bank.latest?`Atualizado em ${new Date(bank.latest.synced_at).toLocaleString('pt-BR')}${Date.now()-Date.parse(bank.latest.synced_at)>36*3600*1000?' · dados antigos':''}`:'Aguardando importação'}</span></div>
   <button type="button" className="parcel-secondary" disabled={bank.loading} onClick={bank.refresh}><RefreshCw size={15}/>{bank.loading?'Consultando':'Atualizar'}</button>
  </div>
  {bank.latest?.family_active&&<div className="parcel-sync"><div><small>C6 familiar · fonte separada</small><span>{bank.latest.family_synced_at?new Date(bank.latest.family_synced_at).toLocaleString('pt-BR')+(Date.now()-Date.parse(bank.latest.family_synced_at)>36*3600*1000?' · dados antigos':''):'Aguardando primeira importação'}</span></div></div>}
  <div className="parcel-links">
   <a href="#compras-cartoes">Ver compras dos cartões ↓</a>
   <details className="parcel-help"><summary>Como funciona?</summary><p>Vincule uma fatura inteira ao cartão correspondente. A fatura do mês substitui a estimativa sem mudar a divisão. Para uma compra individual, mantenha Manual. Marcar como pago registra apenas o controle, sem movimentar dinheiro.</p></details>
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
    const source=value.source==='bank'?'Fatura do banco':c.bankCardId&&value.source==='estimate'?'Estimativa · aguardando fatura':c.bankCardId?'Manual neste mês':'Manual';
    return <article key={c.id} className={`parcel-list-item ${paid||closed?'parcel-settled':''} ${open?'parcel-open':''}`}>
     <div className="parcel-row-top">
      <div className="parcel-identity"><h3>{name}</h3><span>{divided?`Dividida · ${c.divisor||1} pessoa(s)`:totalCount>0?`${Math.max(0,paidCount)}/${totalCount} pagas · ${left} restante(s)`:'Parcelada · sem nº total'}</span></div>
      <div className="parcel-money"><small>Minha parte</small><strong>{fmt(value.share)}</strong></div>
     </div>
     {!divided&&totalCount>0&&<div className="parcel-progress" role="progressbar" aria-label={`Parcelas pagas de ${name}`} aria-valuemin={0} aria-valuemax={totalCount} aria-valuenow={Math.min(totalCount,Math.max(0,paidCount))}><span style={{width:`${Math.min(100,Math.max(0,paidCount/totalCount*100))}%`}}/></div>}
     <div className="parcel-meta">
      <span className={value.source==='bank'?'parcel-chip verified':c.bankCardId?'parcel-chip estimate':'parcel-chip'}>{source}</span>
      {value.due&&<span className="parcel-due"><CalendarDays size={13}/> {value.due.split('-').reverse().join('/')}</span>}
      {future&&<span className="parcel-chip">Inicia {monthLabel(c.mesInicio!)}</span>}
     </div>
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
