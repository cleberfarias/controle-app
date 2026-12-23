import React, { useEffect, useRef, useState } from 'react';
import { Plus, ListChecks, Pencil, Check, ChevronUp, Trash2, CalendarDays } from 'lucide-react';
import { GlassCard } from './GlassCard';
import { ContaFixa } from '../types';
import { fmt, isPago, isFixaAtiva } from '../hooks/useFinanceData';
import { asCents, dueDate } from '../lib/payables';
import './Parceladas.css';
import './ContasFixas.css';

interface Props {
  fixas: ContaFixa[];
  mes: string;
  addFixa: () => void;
  removeFixa: (id: number) => void;
  updateFixa: (id: number, field: string, value: any) => void;
  toggleFixaPago: (id: number, checked: boolean, month?: string) => void;
}

const monthLabel = (month: string) => new Date(month + '-15T12:00:00').toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });

export const ContasFixas: React.FC<Props> = ({ fixas, mes, addFixa, removeFixa, updateFixa, toggleFixaPago }) => {
  const [editing, setEditing] = useState<number | null>(null);
  const [showFuture, setShowFuture] = useState(false);
  const [newIds, setNewIds] = useState<number[] | null>(null);
  const editor = useRef<HTMLDivElement>(null);
  const focusNew = useRef(false);

  const active = fixas.filter(c => isFixaAtiva(c, mes));
  const future = fixas.filter(c => !isFixaAtiva(c, mes));
  const paid = active.filter(c => isPago(c, mes));
  const total = active.reduce((s, c) => s + asCents(c.valor), 0);
  const paidTotal = paid.reduce((s, c) => s + asCents(c.valor), 0);
  const missing = active.filter(c => !c.valor).length;
  const visible = [...active].sort((a, b) => (dueDate(mes, a.venc) || '9999').localeCompare(dueDate(mes, b.venc) || '9999'));
  const visibleFuture = future.filter(c => showFuture || editing === c.id);

  useEffect(() => {
    if (newIds) {
      const created = fixas.find(c => !newIds.includes(c.id));
      if (created) {
        focusNew.current = true;
        setEditing(created.id);
        setNewIds(null);
      }
    }
  }, [fixas, newIds]);

  useEffect(() => {
    if (focusNew.current && editor.current) {
      focusNew.current = false;
      editor.current.scrollIntoView?.({ block: 'nearest', behavior: 'auto' });
      editor.current.querySelector<HTMLInputElement>('input')?.focus({ preventScroll: true });
    }
  }, [editing]);

  const renderAccount = (c: ContaFixa) => {
    const name = c.nome || 'Nova conta';
    const open = editing === c.id;
    const isFuture = !isFixaAtiva(c, mes);
    const isPaid = !isFuture && isPago(c, mes);
    const due = dueDate(mes, c.venc);
    const dueLabel = due ? due.split('-').reverse().join('/') : c.venc?.trim() || 'Vencimento não informado';
    return <article key={c.id} className={`parcel-list-item ${isPaid ? 'parcel-settled' : ''} ${open ? 'parcel-open' : ''}`}>
      <div className="parcel-row-top">
        <div className="parcel-identity"><h3>{name}</h3><span>{c.tipo === 'variavel' ? 'Variável · estimativa' : 'Fixa · mensal'}</span></div>
        <div className="parcel-money"><small>Valor mensal</small><strong>{c.valor ? fmt(c.valor) : 'Não informado'}</strong></div>
      </div>
      <div className="parcel-meta fixa-meta">
        <span className="parcel-due"><CalendarDays size={14}/>{dueLabel}</span>
        {isFuture ? <span className="parcel-chip">Inicia em {monthLabel(c.mesInicio!)}</span> : !isPaid && <span className="parcel-chip estimate">Pendente</span>}
      </div>
      <div className="parcel-actions">
        <button type="button" className="parcel-secondary" aria-expanded={open} aria-label={open ? `Fechar edição de ${name}` : `Editar ${name}`} onClick={() => setEditing(open ? null : c.id)}>{open ? <ChevronUp size={15}/> : <Pencil size={15}/>} {open ? 'Fechar' : 'Editar'}</button>
        {isFuture ? <span className="parcel-status">Futura</span> : <button type="button" aria-label={isPaid ? `Desmarcar pagamento de ${name}` : `Marcar ${name} como paga`} className={isPaid ? 'parcel-secondary paid' : 'parcel-pay'} onClick={() => toggleFixaPago(c.id, !isPaid, mes)}>{isPaid && <Check size={16}/>} {isPaid ? 'Pago · desfazer' : 'Marcar pago'}</button>}
      </div>
      {open && <div className="parcel-editor" ref={editor}>
        <div className="parcel-editor-heading"><strong>Editar conta fixa</strong><small>Alterações salvas automaticamente</small></div>
        <div className="parcel-fields">
          <label className="parcel-full">Nome<input type="text" value={c.nome} placeholder="Ex.: Internet, água..." onChange={e => updateFixa(c.id, 'nome', e.target.value)}/></label>
          <label>Valor mensal (R$)<input type="number" inputMode="decimal" aria-label={`Valor mensal de ${name}`} value={c.valor || ''} placeholder="0,00" onChange={e => updateFixa(c.id, 'valor', parseFloat(e.target.value.replace(',', '.')) || 0)}/></label>
          <label>Tipo<select value={c.tipo} onChange={e => updateFixa(c.id, 'tipo', e.target.value)}><option value="fixa">Fixa</option><option value="variavel">Variável</option></select></label>
          <label className="parcel-full">Vencimento<input type="text" value={c.venc} placeholder="Ex.: dia 10" onChange={e => updateFixa(c.id, 'venc', e.target.value)}/><small>Informe o dia habitual do pagamento.</small></label>
          <label className="parcel-full">Primeiro mês (opcional)<input type="month" aria-label={`Primeiro mês de ${name}`} value={c.mesInicio || ''} onChange={e => updateFixa(c.id, 'mesInicio', e.target.value)}/>{c.mesInicio && <button type="button" className="parcel-clear" onClick={() => updateFixa(c.id, 'mesInicio', '')}>Limpar primeiro mês</button>}</label>
        </div>
        <div className="parcel-edit-footer"><button type="button" className="parcel-danger" onClick={() => { if (window.confirm(`Excluir "${name}" do controle financeiro?`)) { removeFixa(c.id); setEditing(null); } }}><Trash2 size={15}/> Excluir conta</button><button type="button" className="parcel-primary" onClick={() => setEditing(null)}><Check size={16}/> Concluir</button></div>
      </div>}
    </article>;
  };

  return <GlassCard hover3d={false} delay={0.1} className="parcel-manager fixa-manager">
    <div className="parcel-heading">
      <div><small><ListChecks size={15}/> MEUS COMPROMISSOS</small><h2>Contas fixas</h2><p>{monthLabel(mes)} · {active.length} contas ativas</p></div>
      <button type="button" className="parcel-primary" onClick={() => { setNewIds(fixas.map(c => c.id)); addFixa(); }}><Plus size={16}/> Adicionar</button>
    </div>
    <div className="parcel-totals">
      <div><small>Total previsto</small><strong>{fmt(total / 100)}</strong></div>
      <div><small>Falta pagar</small><strong>{fmt((total - paidTotal) / 100)}</strong></div>
    </div>
    <div className="fixa-paid-summary">
      <div><span>{paid.length} de {active.length} contas marcadas como pagas</span><strong>{fmt(paidTotal / 100)}</strong></div>
      <div className="parcel-progress" role="progressbar" aria-label="Contas pagas no mês" aria-valuemin={0} aria-valuemax={Math.max(1, active.length)} aria-valuenow={paid.length}><span style={{ width: `${active.length ? paid.length / active.length * 100 : 0}%` }}/></div>
      {!!missing && <p>{missing} {missing === 1 ? 'conta sem valor informado' : 'contas sem valor informado'} · total pode estar incompleto.</p>}
    </div>
    <div className="parcel-list">
      {!visible.length && <p className="parcel-empty">Nenhuma conta ativa neste mês. Adicione uma conta ou consulte as futuras.</p>}
      {visible.map(renderAccount)}
      {visibleFuture.map(renderAccount)}
    </div>
    {!!future.length && <button type="button" className="parcel-show-finished" aria-expanded={showFuture} onClick={() => { setShowFuture(v => !v); if (showFuture && future.some(c => c.id === editing)) setEditing(null); }}>{showFuture ? 'Ocultar contas futuras' : `Mostrar ${future.length} conta(s) futura(s)`}</button>}
    <p className="fixa-note">Marcar como pago registra apenas o controle do mês, sem movimentar dinheiro.</p>
  </GlassCard>;
};
