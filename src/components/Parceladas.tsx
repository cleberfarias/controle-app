import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Plus, X, CreditCard } from 'lucide-react';
import { GlassCard } from './GlassCard';
import { BankBills, resolveParcelAmount } from '../lib/bankBills';
import { Parcelada } from '../types';
import { fmt, isPago, isParcAtiva, isParcFutura, parcPagasAte, parcBaseFromPagas } from '../hooks/useFinanceData';

interface Props {
  parcs: Parcelada[];
  mes: string;
  addParc: () => void;
  removeParc: (id: number) => void;
  updateParc: (id: number, field: string, value: any) => void;
  bank:BankBills;
  linkParcCard:(id:number,cardId:string,start:string)=>void;
  toggleParcPago: (id: number, checked: boolean) => void;
}

export const Parceladas: React.FC<Props> = ({ parcs, mes, addParc, removeParc, updateParc, bank, linkParcCard, toggleParcPago }) => {
  const total = parcs.filter(c => isParcAtiva(c, mes)).reduce((s, c) => s + resolveParcelAmount(c, mes, bank.latest).share, 0);
  const cards=(bank.latest?.accounts||[]).filter(a=>a.kind==='CREDIT');
  const pm = (v: string) => parseFloat(v.replace(',', '.')) || 0;

  return (
    <GlassCard hover3d={false} delay={0.1}>
      <div className="section-header">
        <div className="section-title">
          <CreditCard size={18} />
          Parceladas / Divididas
          <span className="badge-3d">{parcs.length}</span>
        </div>
        <motion.button
          className="btn-add-3d"
          onClick={addParc}
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.95 }}
        >
          <Plus size={16} /> Adicionar
        </motion.button>
      </div>

      <p className="hint-text">
        Contas <strong>divididas</strong>: informe o total e o numero de pessoas.
        Contas <strong>parceladas</strong>: informe o valor da parcela, o total de parcelas e quantas já foram pagas.
        Ao marcar <strong>Pago?</strong>, a contagem avança no mês seguinte; quando todas forem pagas, a conta sai do total.
        Use <strong>1º mês</strong> para contas que só começam a ser pagas mais adiante.
      </p>

      <div className="hint-text">
        <strong>Fatura automática:</strong> vincule cada conta que representa uma fatura inteira ao cartão correspondente.
        O valor do banco substitui a estimativa somente no mês do vencimento, mantendo sua divisão e a marcação de pagamento.
        Sem fatura, permanece o valor manual. Não vincule compras individuais.
        <button type="button" className="btn-add-3d" disabled={bank.loading} onClick={bank.refresh}>Atualizar faturas</button>
        {bank.latest && <span> Última importação: {new Date(bank.latest.synced_at).toLocaleString('pt-BR')}{Date.now()-Date.parse(bank.latest.synced_at)>36*3600*1000?' (pode estar desatualizada)':''}.</span>}
        {bank.error && <span> Faturas indisponíveis, usando estimativas.</span>}
      </div>
      {parcs.length === 0 ? (
        <div className="empty-state">
          <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 200 }}>
            <CreditCard size={48} strokeWidth={1} style={{ opacity: 0.3 }} />
          </motion.div>
          <p>Nenhuma conta parcelada/dividida.</p>
        </div>
      ) : (
        <div className="table-wrap responsive-finance-table">
          <table>
            <thead>
              <tr>
                <th>Nome</th>
                <th>Tipo</th>
                <th>Total (R$)</th>
                <th>Div/Parc</th>
                <th>Meu valor</th>
                <th>Nº parcelas</th>
                <th>Pagas</th>
                <th>1º mês</th>
                <th>Pago?</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              <AnimatePresence>
                {parcs.map(c => {
                  const value = resolveParcelAmount(c,mes,bank.latest);
                  const mv = value.share;
                  const isDi = c.tipo === 'dividida';
                  const pago = isPago(c, mes);
                  const ativa = isParcAtiva(c, mes);
                  const futura = isParcFutura(c, mes);
                  const pagas = parcPagasAte(c, mes);
                  const faltam = Math.max(0, (c.parcelaAtual || 0) - pagas);
                  return (
                    <motion.tr
                      key={c.id}
                      initial={{ opacity: 0, x: -20 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: 20 }}
                      className={futura ? 'row-future' : !ativa ? 'row-done' : pago ? 'row-paid' : ''}
                      title={futura ? `Passa a contar a partir de ${c.mesInicio}` : ''}
                    >
                      <td data-label="Nome e cartão">
                        <input type="text" value={c.nome} placeholder="Ex: C6, Nubank..." onChange={e => updateParc(c.id, 'nome', e.target.value)} />
                        <label className="hint-text" style={{display:'block',marginTop:6}}>
                          Fonte da fatura
                          <select aria-label={`Fonte da fatura de ${c.nome||'conta'}`} value={c.bankCardId||''} onChange={e=>linkParcCard(c.id,e.target.value,mes)}>
                            <option value="">Manual</option>
                            {c.bankCardId&&!cards.some(a=>a.id===c.bankCardId)&&<option value={c.bankCardId}>Cartão vinculado indisponível</option>}
                            {cards.map(a=><option key={a.id} value={a.id} disabled={parcs.some(p=>p.id!==c.id&&p.bankCardId===a.id)}>{a.label}</option>)}
                          </select>
                        </label>
                        {c.bankCardId&&<small className="muted-cell">Automático desde {c.bankLinkStart||'o cadastro'}</small>}
                      </td>
                      <td data-label="Tipo">
                        <select value={c.tipo} onChange={e => updateParc(c.id, 'tipo', e.target.value)}>
                          <option value="dividida">Dividida</option>
                          <option value="parcelada">Parcelada</option>
                        </select>
                      </td>
                      <td data-label="Valor total">
                        {value.source==='bank'&&<strong>{fmt(value.total)}</strong>}
                        {c.bankCardId&&<small style={{display:'block'}}>Estimativa manual</small>}
                        <input type="number" aria-label={`Estimativa de ${c.nome||'conta'}`} value={c.valorTotal || ''} placeholder="Total" onChange={e => updateParc(c.id, 'valorTotal', pm(e.target.value))} />
                        {value.source==='bank'&&<small style={{display:'block'}}>Fatura do banco · vence {value.due?.split('-').reverse().join('/')}</small>}
                        {value.source==='estimate'&&<small style={{display:'block'}}>Aguardando fatura do mês</small>}
                      </td>
                      <td data-label="Divisor">
                        <div className="divisor-cell">
                          <input type="number" value={c.divisor || 2} min={1} max={60} onChange={e => updateParc(c.id, 'divisor', pm(e.target.value))} />
                          <span className={`tag-3d ${isDi ? 'tag-div' : 'tag-par'}`}>{isDi ? 'pessoas' : 'x'}</span>
                        </div>
                      </td>
                      <td data-label="Minha parte" className="highlight-value">
                        {ativa ? fmt(mv) : futura ? fmt(mv) : <span className="tag-3d tag-done">Quitada</span>}
                      </td>
                      <td data-label="Nº parcelas">
                        {isDi ? <span className="muted-cell">Todo mês</span> : (
                          <input type="number" value={c.parcelaAtual || ''} placeholder="10" min={1} onChange={e => updateParc(c.id, 'parcelaAtual', pm(e.target.value))} />
                        )}
                      </td>
                      <td data-label="Pagas">
                        {isDi ? <span className="muted-cell">—</span> : (
                          <div className="pagas-cell">
                            <input type="number" value={pagas} min={0} onChange={e => updateParc(c.id, 'parcelasPagas', parcBaseFromPagas(c, mes, pm(e.target.value)))} />
                            {(c.parcelaAtual || 0) > 0 && (
                              <span className="pagas-hint">{faltam > 0 ? `faltam ${faltam}` : 'quitada'}</span>
                            )}
                          </div>
                        )}
                      </td>
                      <td data-label="1º mês">
                        <input type="month" value={c.mesInicio || ''} style={{ maxWidth: 130 }} onChange={e => updateParc(c.id, 'mesInicio', e.target.value)} />
                      </td>
                      <td data-label="Pago?" className="center">
                        <label className="checkbox-3d">
                          <input type="checkbox" checked={pago} disabled={!ativa && !pago} onChange={e => toggleParcPago(c.id, e.target.checked)} />
                          <span className="checkmark" />
                        </label>
                      </td>
                      <td data-label="Excluir">
                        <motion.button className="btn-del-3d" onClick={() => removeParc(c.id)} whileHover={{ scale: 1.1, rotate: 90 }} whileTap={{ scale: 0.9 }}>
                          <X size={14} />
                        </motion.button>
                      </td>
                    </motion.tr>
                  );
                })}
              </AnimatePresence>
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={4}><strong>Total (minha parte)</strong></td>
                <td className="highlight-value">{fmt(total)}</td>
                <td colSpan={5}></td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </GlassCard>
  );
};
