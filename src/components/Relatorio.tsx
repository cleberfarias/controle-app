import React, { useEffect, useState } from 'react';
import { FileBarChart, ChevronDown, ChevronUp, CheckCircle2, Clock3 } from 'lucide-react';
import { GlassCard } from './GlassCard';
import { BillSnapshot, resolveParcelAmount } from '../lib/bankBills';
import { AppState } from '../types';
import { fmt, getAllMonths, getMonthReport, isFixaAtiva, isParcAtiva, isPago, isRecebido } from '../hooks/useFinanceData';
import './Relatorio.css';

const monthLabel = (mes:string) => new Date(mes+'-15T12:00:00').toLocaleDateString('pt-BR',{month:'long',year:'numeric'});
interface Props { state: AppState; mesAtual: string; bank?: BillSnapshot | null }
type Detail = { id:number; name:string; value:number; checked:boolean; estimate?:boolean; unknown?:boolean };

function DetailGroup({ title, records, total, received=false }: {title:string;records:Detail[];total:number;received?:boolean}) {
  return <section className="report-detail">
    <h4>{title}</h4>
    {!records.length ? <p className="report-empty">Nenhum registro neste mês.</p> : records.map(record=><div className="report-line" key={record.id}>
      <div className="report-line-name">
        {record.checked?<CheckCircle2 className="report-ok" size={15}/>:<Clock3 className="report-pending" size={15}/>}
        <div><strong>{record.name}</strong><small>{record.checked?(received?'Recebimento registrado':'Pagamento registrado'):'A confirmar'}{record.estimate?' · estimativa':''}</small></div>
      </div>
      <strong>{record.unknown?'Não informado':fmt(record.value)}</strong>
    </div>)}
    <div className="report-subtotal"><span>{received?'Subtotal recebido':'Subtotal pago'}</span><strong>{fmt(total)}</strong></div>
  </section>;
}

export const Relatorio: React.FC<Props> = ({ state, mesAtual, bank }) => {
  const months = Array.from(new Set([...getAllMonths(state), mesAtual])).filter(Boolean).sort().reverse();
  const [expanded, setExpanded] = useState<string | null>(mesAtual);
  useEffect(()=>setExpanded(mesAtual),[mesAtual]);
  return <GlassCard hover3d={false} delay={0.1} className="report-manager">
    <header className="report-heading"><small><FileBarChart size={15}/> HISTÓRICO DO CONTROLE</small><h2>Relatório mensal</h2><p>Veja os pagamentos e recebimentos que você marcou em cada mês.</p></header>
    <p className="report-warning" role="note">Os valores são reconstruídos com o cadastro atual e as faturas disponíveis. Alterações de valores, exclusões e faturas antigas indisponíveis podem modificar meses anteriores. Não é um extrato bancário nem um histórico fechado.</p>
    <div className="report-month-list">
      {months.map(mes=>{
        const report=getMonthReport(state,mes,bank);
        const fixed=state.fixas.filter(f=>isFixaAtiva(f,mes)||isPago(f,mes));
        const parcels=state.parcs.filter(p=>isParcAtiva(p,mes)||isPago(p,mes));
        const count=fixed.length+parcels.length;
        const paidCount=fixed.filter(f=>isPago(f,mes)).length+parcels.filter(p=>isPago(p,mes)).length;
        const open=expanded===mes;
        return <article className="report-month" key={mes}>
          <button type="button" className="report-month-header" aria-expanded={open} onClick={()=>setExpanded(open?null:mes)}>
            <span className="report-month-title">{monthLabel(mes)} {mes===mesAtual&&<small>Mês selecionado</small>}</span>
            {open?<ChevronUp size={18}/>:<ChevronDown size={18}/>}
          </button>
          <div className="report-month-summary">
            <div><small>Pago registrado</small><strong>{fmt(report.totalPago)}</strong></div>
            <div><small>Recebido registrado</small><strong className="report-ok">{fmt(report.totalRecs)}</strong></div>
            <div><small>Diferença registrada</small><strong className={report.totalRecs-report.totalPago<0?'report-negative':'report-ok'}>{fmt(report.totalRecs-report.totalPago)}</strong></div>
          </div>
          <div className="report-progress-summary"><span>{paidCount} de {count} contas marcadas como pagas</span><div className="report-progress" role="progressbar" aria-label={`Contas pagas em ${monthLabel(mes)}`} aria-valuemin={0} aria-valuemax={Math.max(1,count)} aria-valuenow={paidCount}><span style={{width:`${count?paidCount/count*100:0}%`}}/></div></div>
          {open&&<div className="report-details">
            <DetailGroup title="Contas fixas" records={fixed.map(f=>({id:f.id,name:f.nome||'Sem nome',value:f.valor,checked:isPago(f,mes),estimate:f.tipo==='variavel',unknown:!f.valor}))} total={report.totalFixas}/>
            <DetailGroup title="Parceladas / divididas" records={parcels.map(p=>{const value=resolveParcelAmount(p,mes,bank);return {id:p.id,name:p.nome||'Sem nome',value:value.share,checked:isPago(p,mes),estimate:value.source==='open'||value.source==='estimate'||(value.source==='manual'&&p.tipo==='dividida')};})} total={report.totalParcs}/>
            <DetailGroup title="A receber" received records={state.recs.map(r=>({id:r.id,name:r.cliente||'Sem nome',value:r.p1+r.p2,checked:isRecebido(r,mes)}))} total={report.totalRecs}/>
          </div>}
        </article>;
      })}
      {!months.length&&<p className="report-empty">Nenhum mês disponível. Selecione um mês de trabalho.</p>}
    </div>
  </GlassCard>;
};
