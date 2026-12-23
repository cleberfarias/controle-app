import React, { useEffect, useRef, useState } from 'react';
import { Plus, Inbox, Pencil, Check, ChevronUp, Trash2 } from 'lucide-react';
import { GlassCard } from './GlassCard';
import { Recebivel } from '../types';
import { fmt, isRecebido } from '../hooks/useFinanceData';
import { asCents } from '../lib/payables';
import './Parceladas.css';
import './Recebiveis.css';

interface Props {
  recs: Recebivel[];
  mes: string;
  addRec: () => void;
  removeRec: (id: number) => void;
  updateRec: (id: number, field: string, value: any) => void;
  toggleRecRecebido: (id: number, checked: boolean) => void;
}

const cents = (c: Recebivel) => asCents(c.p1) + asCents(c.p2);
const pm = (v: string) => parseFloat(v.replace(',', '.')) || 0;

export const Recebiveis: React.FC<Props> = ({ recs, mes, addRec, removeRec, updateRec, toggleRecRecebido }) => {
  const [editing, setEditing] = useState<number | null>(null);
  const [newIds, setNewIds] = useState<number[] | null>(null);
  const editor = useRef<HTMLDivElement>(null);
  const focusNew = useRef(false);
  const received = recs.filter(c => isRecebido(c, mes));
  const total = recs.reduce((s, c) => s + cents(c), 0);
  const receivedTotal = received.reduce((s, c) => s + cents(c), 0);
  const registeredTotal = recs.reduce((s, c) => s + asCents(c.aPagar), 0);
  const month = new Date(mes + '-15T12:00:00').toLocaleDateString('pt-BR', { month:'long', year:'numeric' });

  useEffect(() => {
    if (newIds) {
      const created = recs.find(c => !newIds.includes(c.id));
      if (created) { focusNew.current = true; setEditing(created.id); setNewIds(null); }
    }
  }, [recs, newIds]);
  useEffect(() => {
    if (focusNew.current && editor.current) {
      focusNew.current = false;
      editor.current.scrollIntoView?.({ block:'nearest', behavior:'auto' });
      editor.current.querySelector<HTMLInputElement>('input')?.focus({ preventScroll:true });
    }
  }, [editing]);

  return <GlassCard hover3d={false} delay={0.1} className="parcel-manager receivables-manager">
    <div className="parcel-heading">
      <div><small><Inbox size={15}/> MINHAS ENTRADAS</small><h2>A receber</h2><p>{month} · {recs.length} registros</p></div>
      <button type="button" className="parcel-primary" onClick={() => { setNewIds(recs.map(c => c.id)); addRec(); }}><Plus size={16}/> Adicionar</button>
    </div>
    <div className="parcel-totals">
      <div><small>Parcelas cadastradas</small><strong>{fmt(total / 100)}</strong></div>
      <div><small>Recebido no mês</small><strong>{fmt(receivedTotal / 100)}</strong></div>
    </div>
    <div className="receivables-summary">
      <div><span>Parcelas a confirmar</span><strong>{fmt((total - receivedTotal) / 100)}</strong></div>
      <div><span>Total dos registros</span><strong>{fmt(registeredTotal / 100)}</strong></div>
      <p>{received.length} de {recs.length} registros marcados como recebidos neste mês.</p>
      <div className="parcel-progress" role="progressbar" aria-label="Registros recebidos no mês" aria-valuemin={0} aria-valuemax={Math.max(1,recs.length)} aria-valuenow={received.length}><span style={{width:`${recs.length ? received.length/recs.length*100 : 0}%`}}/></div>
    </div>
    <div className="parcel-list">
      {!recs.length && <p className="parcel-empty">Nenhum recebível cadastrado. Adicione um cliente ou uma venda.</p>}
      {recs.map(c => {
        const name = c.cliente || 'Novo recebível';
        const checked = isRecebido(c, mes);
        const open = editing === c.id;
        return <article key={c.id} className={`parcel-list-item ${checked?'parcel-settled':''} ${open?'parcel-open':''}`}>
          <div className="parcel-row-top">
            <div className="parcel-identity"><h3>{name}</h3><span>Total cadastrado: {fmt(c.aPagar)}</span></div>
            <div className="parcel-money"><small>Parcelas cadastradas</small><strong>{fmt(cents(c)/100)}</strong></div>
          </div>
          <div className="receivable-parts"><span>1ª parcela <strong>{fmt(c.p1)}</strong></span><span>2ª parcela <strong>{fmt(c.p2)}</strong></span></div>
          {!checked && <div className="parcel-meta"><span className="parcel-chip estimate">A confirmar neste mês</span></div>}
          <div className="parcel-actions">
            <button type="button" className="parcel-secondary" aria-expanded={open} aria-label={open?`Fechar edição de ${name}`:`Editar ${name}`} onClick={()=>setEditing(open?null:c.id)}>{open?<ChevronUp size={15}/>:<Pencil size={15}/>} {open?'Fechar':'Editar'}</button>
            <button type="button" className={checked?'parcel-secondary paid':'parcel-pay'} aria-label={checked?`Desmarcar recebimento de ${name}`:`Marcar ${name} como recebido`} onClick={()=>toggleRecRecebido(c.id,!checked)}>{checked&&<Check size={16}/>} {checked?'Recebido · desfazer':'Marcar recebido'}</button>
          </div>
          {open && <div className="parcel-editor" ref={editor}>
            <div className="parcel-editor-heading"><strong>Editar recebível</strong><small>Alterações salvas automaticamente</small></div>
            <div className="parcel-fields">
              <label className="parcel-full">Cliente ou descrição<input type="text" value={c.cliente} placeholder="Ex.: Cliente, venda..." onChange={e=>updateRec(c.id,'cliente',e.target.value)}/></label>
              <label className="parcel-full">Total cadastrado (R$)<input type="number" inputMode="decimal" value={c.aPagar||''} placeholder="0,00" onChange={e=>updateRec(c.id,'aPagar',pm(e.target.value))}/></label>
              <label>1ª parcela (R$)<input type="number" inputMode="decimal" value={c.p1||''} placeholder="0,00" onChange={e=>updateRec(c.id,'p1',pm(e.target.value))}/></label>
              <label>2ª parcela (R$)<input type="number" inputMode="decimal" value={c.p2||''} placeholder="0,00" onChange={e=>updateRec(c.id,'p2',pm(e.target.value))}/></label>
            </div>
            <div className="parcel-edit-footer"><button type="button" className="parcel-danger" onClick={()=>{if(window.confirm(`Excluir "${name}" do controle financeiro?`)){removeRec(c.id);setEditing(null);}}}><Trash2 size={15}/> Excluir registro</button><button type="button" className="parcel-primary" onClick={()=>setEditing(null)}><Check size={16}/> Concluir</button></div>
          </div>}
        </article>;
      })}
    </div>
    <p className="receivables-note">O recebimento é confirmado manualmente para o mês selecionado. O total cadastrado e as duas parcelas são campos independentes; o app não movimenta dinheiro.</p>
  </GlassCard>;
};
