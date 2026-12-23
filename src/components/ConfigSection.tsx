import React from 'react';
import { Settings, ChevronRight } from 'lucide-react';
import { GlassCard } from './GlassCard';
import { AppState } from '../types';
import { fmt } from '../hooks/useFinanceData';
import './Parceladas.css';
import './ConfigSection.css';

interface Props {
  state: AppState;
  updateConfig: (partial: Partial<AppState>) => void;
}

const pm = (v:string) => parseFloat(v.replace(',','.')) || 0;
export const ConfigSection: React.FC<Props> = ({state, updateConfig}) => {
  const fields: { key:'salario'|'beneficio'|'comissao'|'poupanca'|'investimento'; label:string }[] = [
    {key:'salario',label:'Salário base (R$)'},{key:'beneficio',label:'Benefício (R$)'},{key:'comissao',label:'Comissão / bônus (R$)'},
    {key:'poupanca',label:'Poupança atual (R$)'},{key:'investimento',label:'Aporte previsto no mês (R$)'}
  ];
  return <GlassCard delay={0.1} hover3d={false} className="parcel-manager budget-editor">
    <div className="parcel-heading"><div><small><Settings size={15}/> PLANEJAMENTO</small><h2>Editar orçamento</h2><p>Valores cadastrados para calcular sua previsão mensal.</p></div></div>
    <div className="budget-preview"><div><small>Entradas previstas</small><strong>{fmt(state.salario+state.beneficio+state.comissao)}</strong></div><ChevronRight size={16}/><div><small>Aporte previsto</small><strong>{fmt(state.investimento)}</strong></div></div>
    <div className="parcel-fields budget-fields">
      <label className="parcel-full">Mês do orçamento<input type="month" aria-label="Mês do orçamento" value={state.mes||new Date().toISOString().slice(0,7)} onChange={e=>e.target.value&&updateConfig({mes:e.target.value})}/></label>
      {fields.map(f=><label key={f.key}>{f.label}<input type="number" inputMode="decimal" value={state[f.key]||''} placeholder="0,00" onChange={e=>updateConfig({[f.key]:pm(e.target.value)})}/></label>)}
    </div>
    <p className="budget-editor-note">O orçamento é cadastrado manualmente e não representa o saldo bancário. As alterações são salvas automaticamente.</p>
  </GlassCard>;
};
