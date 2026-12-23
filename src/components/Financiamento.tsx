import React, { useState, useMemo, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  FileText, BarChart3, Table, Calculator, Plus, Trash2, Info, Pencil, Check,
  ChevronLeft, ChevronRight, Home, Landmark, Clock,
  DollarSign, PiggyBank, Target,
} from 'lucide-react';
import { GlassCard } from './GlassCard';
import { FinanciamentoConfig, AmortizacaoExtra } from '../types';
import { fmt } from '../hooks/useFinanceData';
import './Parceladas.css';
import './FinanceSimulation.css';

interface ScheduleItem {
  num: number;
  dataVenc: string;
  parcela: number;
  juros: number;
  amort: number;
  seguro: number;
  taxa: number;
  total: number;
  saldoAntes: number;
  saldoApos: number;
  status: 'paga' | 'aberta' | 'atrasada';
}

interface Props {
  fin: FinanciamentoConfig;
  finPagas: Record<number, boolean>;
  finAmorts: AmortizacaoExtra[];
  updateFin: (partial: Partial<FinanciamentoConfig>) => void;
  toggleFinPaga: (num: number, checked: boolean) => void;
  addAmort: () => void;
  removeAmort: (id: number) => void;
  updateAmort: (id: number, field: string, value: any) => void;
}

type SubTab = 'cadastro' | 'resumo' | 'historico' | 'simulador';

const subTabs: { id: SubTab; label: string; icon: React.FC<any> }[] = [
  { id: 'cadastro', label: 'Cadastro', icon: FileText },
  { id: 'resumo', label: 'Resumo', icon: BarChart3 },
  { id: 'historico', label: 'Histórico', icon: Table },
  { id: 'simulador', label: 'Simulador', icon: Calculator },
];

export function gerarSchedule(fin: FinanciamentoConfig, finPagas: Record<number, boolean>, finAmorts: AmortizacaoExtra[]): ScheduleItem[] {
  if (!fin.valorFinanciado || !fin.prazo || !fin.jurosMensal) return [];
  const r = fin.jurosMensal / 100;
  const n = fin.prazo;
  let saldo = fin.valorFinanciado;
  const fator = Math.pow(1 + r, n);
  let currentPmt = saldo * (r * fator) / (fator - 1);
  const schedule: ScheduleItem[] = [];
  const [anoIni, mesIni] = (fin.inicio || '2024-09').split('-').map(Number);
  const amorts = finAmorts.filter(a => a.aposParcela > 0 && a.valor > 0).sort((a, b) => a.aposParcela - b.aposParcela);
  const hoje = new Date();

  for (let i = 1; i <= n && saldo > 0.01; i++) {
    const juros = saldo * r;
    const amort = Math.min(currentPmt, saldo + juros) - juros;
    const seguro = fin.seguroInicial || 0;
    const taxa = fin.taxaAdmin || 0;
    const total = currentPmt + seguro + taxa;
    const mesAtual = ((mesIni - 1 + (i - 1)) % 12) + 1;
    const anoAtual = anoIni + Math.floor((mesIni - 1 + (i - 1)) / 12);
    const dataVenc = anoAtual + '-' + String(mesAtual).padStart(2, '0') + '-02';
    const saldoAntes = saldo;
    saldo = Math.max(0, saldo - amort);
    const dataP = new Date(anoAtual, mesAtual - 1, 2);
    const isPago = finPagas[i];
    let status: 'paga' | 'aberta' | 'atrasada' = 'aberta';
    if (isPago) status = 'paga';
    else if (dataP < hoje) status = 'atrasada';

    schedule.push({ num: i, dataVenc, parcela: currentPmt, juros, amort, seguro, taxa, total, saldoAntes, saldoApos: saldo, status });

    for (const am of amorts) {
      if (am.aposParcela === i && saldo > 0.01) {
        const va = Math.min(am.valor, saldo);
        saldo = Math.max(0, saldo - va);
        const restante = n - i;
        if (am.estrategia === 'parcela' && restante > 0) {
          const fn = Math.pow(1 + r, restante);
          currentPmt = saldo * (r * fn) / (fn - 1);
        }
      }
    }
    if (saldo <= 0.01) break;
  }
  return schedule;
}

export const Financiamento: React.FC<Props> = ({ fin, finPagas, finAmorts, updateFin, toggleFinPaga, addAmort, removeAmort, updateAmort }) => {
  const [subTab, setSubTab] = useState<SubTab>('cadastro');
  const [histPage, setHistPage] = useState(0);
  const [simValor, setSimValor] = useState('');
  const [simOrigem, setSimOrigem] = useState<'proprio' | 'fgts'>('proprio');
  const [simEstrategia, setSimEstrategia] = useState<'prazo' | 'parcela'>('prazo');
  const [simFreq, setSimFreq] = useState<'unico' | 'mensal'>('mensal');
  const [simResult, setSimResult] = useState<React.ReactNode | null>(null);
  const [editingAmort, setEditingAmort] = useState<number | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<number | null>(null);
  const pendingIds = useRef<number[] | null>(null);
  const supported = fin.sistema === 'PRICE';
  const usable = supported && Number.isFinite(fin.valorFinanciado) && fin.valorFinanciado > 0 &&
    Number.isFinite(fin.prazo) && fin.prazo > 0 && Number.isFinite(fin.jurosMensal) && fin.jurosMensal > 0 &&
    /^\d{4}-(0[1-9]|1[0-2])$/.test(fin.inicio);
  useEffect(() => { setSimResult(null); }, [fin, finAmorts, simValor, simFreq, simEstrategia, simOrigem]);
  useEffect(() => {
    if (pendingIds.current) {
      const created = finAmorts.find(a => !pendingIds.current!.includes(a.id));
      if (created) { setEditingAmort(created.id); pendingIds.current = null; }
    }
  }, [finAmorts]);

  const schedule = useMemo(() => usable ? gerarSchedule(fin, finPagas, finAmorts) : [], [fin, finPagas, finAmorts, usable]);

  // Calcula parcela atual automaticamente pela data
  const parcelaAtual = useMemo(() => {
    if (!fin.inicio) return 0;
    const [anoIni, mesIni] = fin.inicio.split('-').map(Number);
    const hoje = new Date();
    const diff = (hoje.getFullYear() - anoIni) * 12 + (hoje.getMonth() + 1 - mesIni) + 1;
    return Math.max(1, Math.min(diff, fin.prazo));
  }, [fin.inicio, fin.prazo]);

  const pagas = useMemo(() => schedule.filter(p => p.status === 'paga'), [schedule]);
  const totalPago = pagas.reduce((s, p) => s + p.total, 0);
  const totalJuros = pagas.reduce((s, p) => s + p.juros, 0);
  const totalAmort = pagas.reduce((s, p) => s + p.amort, 0);
  const totalSeg = pagas.reduce((s, p) => s + p.seguro + p.taxa, 0);
  const ultimaPaga = pagas.length > 0 ? pagas[pagas.length - 1] : null;
  const saldoAtual = ultimaPaga ? ultimaPaga.saldoApos : fin.valorFinanciado;
  const restantes = schedule.length - pagas.length;
  const pctPago = schedule.length > 0 ? Math.round((pagas.length / schedule.length) * 100) : 0;

  const nM = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
  const ultima = schedule[schedule.length - 1];
  const prevQuit = ultima ? (() => { const [y, m] = ultima.dataVenc.split('-'); return nM[parseInt(m) - 1] + '/' + y; })() : '-';

  const totalProj = schedule.reduce((s, p) => s + p.total, 0);
  const totalJurosProj = schedule.reduce((s, p) => s + p.juros, 0);
  const totalSegProj = schedule.reduce((s, p) => s + p.seguro + p.taxa, 0);

  const perPage = 12;
  const totalPages = Math.max(1, Math.ceil(schedule.length / perPage));
  const safePage = Math.min(histPage, totalPages - 1);
  const pageItems = schedule.slice(safePage * perPage, (safePage + 1) * perPage);

  // Saldo devedor estimado na parcela atual
  const saldoHoje = useMemo(() => {
    const item = schedule.find(p => p.num === parcelaAtual);
    return item ? item.saldoApos : fin.valorFinanciado;
  }, [schedule, parcelaAtual, fin.valorFinanciado]);

  // Parcela mensal calculada
  const pmtCalculado = useMemo(() => {
    const r = fin.jurosMensal / 100;
    const n = fin.prazo;
    if (!r || !n) return 0;
    const fator = Math.pow(1 + r, n);
    return fin.valorFinanciado * (r * fator) / (fator - 1);
  }, [fin.valorFinanciado, fin.jurosMensal, fin.prazo]);

  function simular() {
    const valor = parseFloat(simValor) || 0;
    if (!usable || parcelaAtual >= fin.prazo) return;
    if (!Number.isFinite(valor) || valor <= 0) {
      setSimResult(<p className="val-red" style={{ marginTop: 12 }}>Informe um valor extra maior que zero.</p>);
      return;
    }
    const r = fin.jurosMensal / 100;
    const n = fin.prazo;
    const fator = Math.pow(1 + r, n);
    const pmtOrig = fin.valorFinanciado * (r * fator) / (fator - 1);
    const segTaxa = (fin.seguroInicial || 0) + (fin.taxaAdmin || 0);

    // Calcula saldo na parcela atual
    let saldoInicio = fin.valorFinanciado;
    for (let i = 1; i <= parcelaAtual && saldoInicio > 0; i++) saldoInicio -= (pmtOrig - saldoInicio * r);
    const saldoAntes = saldoInicio;
    const restAntes = n - parcelaAtual;

    // === CENARIO SEM AMORTIZAR: total que pagaria normalmente ===
    const totalSem = restAntes * (pmtOrig + segTaxa);

    if (simFreq === 'mensal') {
      // ── PAGAMENTO EXTRA TODO MES ──
      // Simula mes a mes: paga PMT normal + extra, ate quitar
      let saldo = saldoAntes;
      let meses = 0;
      let totalJurosCom = 0;

      while (saldo > 0.01 && meses < restAntes + 500) {
        const juros = saldo * r;
        const amortNormal = Math.min(pmtOrig - juros, saldo);
        saldo -= amortNormal;
        const amortExtra = Math.min(valor, saldo);
        saldo -= amortExtra;
        totalJurosCom += juros;
        meses++;
      }

      // Cenario sem amortizar (mes a mes tambem, para juros exatos)
      let saldoSem = saldoAntes;
      let mesesSem = 0;
      let totalJurosSem = 0;
      while (saldoSem > 0.01 && mesesSem < restAntes + 100) {
        const juros = saldoSem * r;
        const amort = Math.min(pmtOrig - juros, saldoSem);
        saldoSem -= amort;
        totalJurosSem += juros;
        mesesSem++;
      }

      const mesesEcon = mesesSem - meses;
      const jurosEcon = Math.max(0, totalJurosSem - totalJurosCom);
      const totalExtroPago = meses * valor;

      // Data de quitacao estimada
      const [anoIni, mesIni] = (fin.inicio || '2024-09').split('-').map(Number);
      const mesQuit = ((mesIni - 1 + parcelaAtual + meses - 1) % 12) + 1;
      const anoQuit = anoIni + Math.floor((mesIni - 1 + parcelaAtual + meses - 1) / 12);
      const nMeses = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
      const dataQuit = nMeses[mesQuit - 1] + '/' + anoQuit;

      const mesQuitSem = ((mesIni - 1 + parcelaAtual + mesesSem - 1) % 12) + 1;
      const anoQuitSem = anoIni + Math.floor((mesIni - 1 + parcelaAtual + mesesSem - 1) / 12);
      const dataQuitSem = nMeses[mesQuitSem - 1] + '/' + anoQuitSem;

      setSimResult(
        <GlassCard delay={0} hover3d={false} className="sim-result-card">
          <div className="section-header"><div className="section-title"><Target size={18} /> Resultado — {fmt(valor)}/mês extra</div></div>
          <p className="hint-text" style={{ marginBottom: 12 }}>
            Pagando {fmt(pmtOrig)} (parcela) + {fmt(valor)} (extra) = <strong style={{ color: 'var(--text-primary)' }}>{fmt(pmtOrig + valor)}/mês</strong>
          </p>
          <div className="resumo-table">
            <div className="resumo-row"><span>Saldo estimado do contrato original</span><span style={{ fontWeight: 600 }}>{fmt(saldoAntes)}</span></div>
            <div className="resumo-row" style={{ borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: 12, marginTop: 4 }}>
              <span>Juros que pagaria sem amortizar</span><span className="val-red">{fmt(totalJurosSem)}</span>
            </div>
            <div className="resumo-row">
              <span>Juros pagando {fmt(valor)}/mês extra</span><span className="val-green">{fmt(totalJurosCom)}</span>
            </div>
            <div className="resumo-row" style={{ borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: 12, marginTop: 4 }}>
              <span>Sem amortizar, quita em</span><span>{mesesSem} meses ({(mesesSem / 12).toFixed(1)} anos) — {dataQuitSem}</span>
            </div>
            <div className="resumo-row">
              <span>Com {fmt(valor)}/mês extra, quita em</span>
              <span className="val-green">{meses} meses ({(meses / 12).toFixed(1)} anos) — {dataQuit}</span>
            </div>
            <div className="resumo-row"><span>Meses a menos</span><span className="val-green">{mesesEcon} meses ({(mesesEcon / 12).toFixed(1)} anos)</span></div>
            <div className="resumo-row"><span>Aporte extra nominal (sem ajuste da última parcela)</span><span>{fmt(totalExtroPago)} em {meses} meses</span></div>
            <div className="resumo-row resumo-total"><span>Economia estimada em juros</span><span className="val-green total-big">{fmt(jurosEcon)}</span></div>
          </div>
        </GlassCard>
      );

    } else {
      // ── PAGAMENTO UNICO ──
      const novoSaldo = Math.max(0, saldoAntes - valor);

      if (simEstrategia === 'prazo') {
        let novoPrazo = 0;
        if (pmtOrig > novoSaldo * r) novoPrazo = Math.ceil(-Math.log(1 - (novoSaldo * r) / pmtOrig) / Math.log(1 + r));
        const mesesEcon = restAntes - novoPrazo;
        const totalCom = novoPrazo * (pmtOrig + segTaxa) + valor;
        const jurosEcon = Math.max(0, totalSem - totalCom);
        setSimResult(
          <GlassCard delay={0} hover3d={false} className="sim-result-card">
            <div className="section-header"><div className="section-title"><Target size={18} /> Resultado — Pagamento único de {fmt(valor)}</div></div>
            <p className="hint-text" style={{ marginBottom: 12 }}>Cenário de amortização única de {fmt(valor)}, mantendo a parcela e reduzindo o prazo estimado.</p>
            <div className="resumo-table">
              <div className="resumo-row"><span>Saldo estimado do contrato original</span><span style={{ fontWeight: 600 }}>{fmt(saldoAntes)}</span></div>
              <div className="resumo-row"><span>Valor extra informado</span><span className="val-green">{fmt(valor)}</span></div>
              <div className="resumo-row"><span>Novo saldo devedor</span><span style={{ fontWeight: 600 }}>{fmt(novoSaldo)}</span></div>
              <div className="resumo-row" style={{ borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: 12, marginTop: 4 }}><span>Parcela mensal (mantida)</span><span>{fmt(pmtOrig)}</span></div>
              <div className="resumo-row"><span>Prazo sem amortizar</span><span>{restAntes} meses ({(restAntes / 12).toFixed(1)} anos)</span></div>
              <div className="resumo-row"><span>Novo prazo</span><span className="val-green">{novoPrazo} meses ({(novoPrazo / 12).toFixed(1)} anos)</span></div>
              <div className="resumo-row"><span>Meses economizados</span><span className="val-green">{mesesEcon} meses ({(mesesEcon / 12).toFixed(1)} anos)</span></div>
              <div className="resumo-row resumo-total"><span>Redução estimada do desembolso</span><span className="val-green total-big">{fmt(jurosEcon)}</span></div>
            </div>
          </GlassCard>
        );
      } else {
        const fn = Math.pow(1 + r, restAntes);
        const novoPmt = novoSaldo * (r * fn) / (fn - 1);
        const reducao = pmtOrig - novoPmt;
        const totalCom = restAntes * (novoPmt + segTaxa) + valor;
        const jurosEcon = Math.max(0, totalSem - totalCom);
        setSimResult(
          <GlassCard delay={0} hover3d={false} className="sim-result-card">
            <div className="section-header"><div className="section-title"><Target size={18} /> Resultado — Pagamento único de {fmt(valor)}</div></div>
            <p className="hint-text" style={{ marginBottom: 12 }}>Cenário de amortização única de {fmt(valor)}, mantendo o prazo e reduzindo a parcela estimada.</p>
            <div className="resumo-table">
              <div className="resumo-row"><span>Saldo estimado do contrato original</span><span style={{ fontWeight: 600 }}>{fmt(saldoAntes)}</span></div>
              <div className="resumo-row"><span>Valor extra informado</span><span className="val-green">{fmt(valor)}</span></div>
              <div className="resumo-row"><span>Novo saldo devedor</span><span style={{ fontWeight: 600 }}>{fmt(novoSaldo)}</span></div>
              <div className="resumo-row" style={{ borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: 12, marginTop: 4 }}><span>Parcela atual</span><span>{fmt(pmtOrig)}</span></div>
              <div className="resumo-row"><span>Nova parcela</span><span className="val-green">{fmt(novoPmt)}</span></div>
              <div className="resumo-row"><span>Redução mensal estimada</span><span className="val-green">{fmt(reducao)}</span></div>
              <div className="resumo-row"><span>Prazo (mantido)</span><span>{restAntes} meses</span></div>
              <div className="resumo-row resumo-total"><span>Redução estimada do desembolso</span><span className="val-green total-big">{fmt(jurosEcon)}</span></div>
            </div>
          </GlassCard>
        );
      }
    }
  }

  const projectionUnavailable = !supported ? 'O sistema SAC ainda não é calculado. Cadastre seus dados, mas não use projeções PRICE como se fossem SAC.' : 'Preencha valor financiado, prazo, juros mensais e primeiro mês válidos na aba Cadastro.';
  return (
    <div className="finance-simulation">
      <GlassCard hover3d={false} delay={0} className="parcel-manager simulation-intro">
        <div className="parcel-heading"><div><small><Home size={15}/> APENAS SIMULAÇÃO</small><h2>Financiamento</h2><p>Organize o contrato e explore cenários sem alterar suas contas do mês.</p></div></div>
        <p className="simulation-warning"><Info size={17}/><span>Modelo simplificado PRICE: não aplica TR/IPCA nem reflete saldo real do banco. Os resultados são apenas estimativas; juros, seguro e taxas podem variar no contrato.</span></p>
      </GlassCard>
      {/* Sub-tab bar */}
      <div className="fin-subtab-bar" role="group" aria-label="Seções de financiamento">
        {subTabs.map(tab => (
          <motion.button
            key={tab.id}
            type="button" aria-pressed={subTab === tab.id}
            className={`fin-subtab ${subTab === tab.id ? 'active' : ''}`}
            onClick={() => setSubTab(tab.id)}
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.97 }}
          >
            <tab.icon size={14} />
            <span>{tab.label}</span>
          </motion.button>
        ))}
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={subTab}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.25 }}
        >

          {/* ─── CADASTRO ─── */}
          {subTab === 'cadastro' && (
            <div>
              <GlassCard delay={0.1} hover3d={false}>
                <div className="section-header">
                  <div className="section-title"><Landmark size={18} /> Dados do contrato</div>
                </div>
                <div className="config-grid">
                  <div className="field-3d">
                    <label htmlFor="fin-control-1">Banco</label>
                    <input id="fin-control-1" value={fin.banco} onChange={e => updateFin({ banco: e.target.value })} />
                  </div>
                  <div className="field-3d">
                    <label htmlFor="fin-control-2">Tipo</label>
                    <input id="fin-control-2" value={fin.tipo} onChange={e => updateFin({ tipo: e.target.value })} />
                  </div>
                  <div className="field-3d">
                    <label htmlFor="fin-control-3">Sistema</label>
                    <select id="fin-control-3" value={fin.sistema} onChange={e => updateFin({ sistema: e.target.value as any })}>
                      <option value="PRICE">PRICE</option>
                      <option value="SAC">SAC</option>
                    </select>
                  </div>
                  <div className="field-3d">
                    <label htmlFor="fin-control-4">Valor financiado (R$)</label>
                    <input id="fin-control-4" type="number" value={fin.valorFinanciado || ''} step="0.01" onChange={e => updateFin({ valorFinanciado: parseFloat(e.target.value) || 0 })} />
                  </div>
                  <div className="field-3d">
                    <label htmlFor="fin-control-5">Prazo (meses)</label>
                    <input id="fin-control-5" type="number" value={fin.prazo || ''} min="1" onChange={e => updateFin({ prazo: parseInt(e.target.value) || 0 })} />
                  </div>
                  <div className="field-3d">
                    <label htmlFor="fin-control-6">1ª parcela (mês/ano)</label>
                    <input id="fin-control-6" type="month" value={fin.inicio} onChange={e => updateFin({ inicio: e.target.value })} />
                  </div>
                  <div className="field-3d">
                    <label htmlFor="fin-control-7">Juros nominal (% a.a.)</label>
                    <input id="fin-control-7" type="number" value={fin.jurosAnual || ''} step="0.01" onChange={e => updateFin({ jurosAnual: parseFloat(e.target.value) || 0 })} />
                  </div>
                  <div className="field-3d">
                    <label htmlFor="fin-control-8">Juros mensal (% a.m.)</label>
                    <input id="fin-control-8" type="number" value={fin.jurosMensal || ''} step="0.0001" onChange={e => updateFin({ jurosMensal: parseFloat(e.target.value) || 0 })} />
                  </div>
                  <div className="field-3d">
                    <label htmlFor="fin-control-9">Parcela inicial (R$)</label>
                    <input id="fin-control-9" type="number" value={fin.parcelaInicial || ''} step="0.01" onChange={e => updateFin({ parcelaInicial: parseFloat(e.target.value) || 0 })} />
                  </div>
                  <div className="field-3d">
                    <label htmlFor="fin-control-10">Seguro inicial (R$)</label>
                    <input id="fin-control-10" type="number" value={fin.seguroInicial || ''} step="0.01" onChange={e => updateFin({ seguroInicial: parseFloat(e.target.value) || 0 })} />
                  </div>
                  <div className="field-3d">
                    <label htmlFor="fin-control-11">Taxa administrativa (R$)</label>
                    <input id="fin-control-11" type="number" value={fin.taxaAdmin || ''} step="0.01" onChange={e => updateFin({ taxaAdmin: parseFloat(e.target.value) || 0 })} />
                  </div>
                  <div className="field-3d">
                    <label htmlFor="fin-control-12">Índice de correção</label>
                    <select id="fin-control-12" value={fin.indiceCorrecao} onChange={e => updateFin({ indiceCorrecao: e.target.value as any })}>
                      <option value="TR">TR</option>
                      <option value="IPCA">IPCA</option>
                      <option value="Nenhum">Nenhum</option>
                    </select>
                  </div>
                </div>
              </GlassCard>

              <GlassCard delay={0.2} hover3d={false} style={{ marginTop: 16 }}>
                <div className="section-header">
                  <div className="section-title"><Info size={18} /> Como a estimativa é calculada</div>
                </div>
                <div className="fin-rules">
                  <p>No PRICE, as parcelas amortizam a dívida desde o primeiro mês, com juros maiores no início.</p>
                  <p>Seguro e taxa administrativa são incluídos como valores constantes e não reduzem a dívida.</p>
                  <p>A taxa mensal informada é usada no cálculo. A parcela inicial, a taxa anual e o índice de correção ficam como dados do cadastro.</p>
                  <p>Atrasos, recálculos contratuais e correção monetária não são reproduzidos pelo modelo.</p>
                </div>
              </GlassCard>
            </div>
          )}

          {/* ─── RESUMO ─── */}
          {(subTab === 'resumo' || subTab === 'historico') && !usable && <GlassCard hover3d={false}><p className="simulation-warning">{projectionUnavailable}</p><button className="simulation-button" onClick={() => setSubTab('cadastro')}>Editar cadastro</button></GlassCard>}
          {subTab === 'resumo' && usable && (
            <div>
              <GlassCard hover3d={false} className="parcel-manager">
                <div className="parcel-heading"><div><small><BarChart3 size={15}/> RESUMO DO MODELO</small><h2>Estimativa do financiamento</h2><p>Com base nas parcelas marcadas manualmente.</p></div></div>
                <div className="parcel-totals">
                  <div><small>Saldo estimado</small><strong>{fmt(saldoAtual)}</strong></div>
                  <div><small>Quitação prevista</small><strong>{prevQuit}</strong></div>
                </div>
                <div className="simulation-ledger">
                  {[
                    ['Total das parcelas marcadas', fmt(totalPago)],
                    ['Juros das parcelas marcadas', fmt(totalJuros)],
                    ['Amortização das parcelas marcadas', fmt(totalAmort)],
                    ['Seguro + taxas', fmt(totalSeg)],
                    ['Parcelas restantes', String(restantes)],
                  ].map(([label,value]) => <div className="resumo-row" key={label}><span>{label}</span><span>{value}</span></div>)}
                </div>
                <div className="health-section" style={{ marginTop: 0 }}>
                  <div className="health-header">
                    <span>Parcelas marcadas: {pagas.length} de {schedule.length}</span>
                    <motion.span key={pctPago} initial={{ scale: 1.3 }} animate={{ scale: 1 }} style={{ fontWeight: 600, color: '#6366f1' }}>
                      {pctPago}%
                    </motion.span>
                  </div>
                  <div className="health-bar-bg">
                    <motion.div
                      className="health-bar-fill"
                      initial={{ width: 0 }}
                      animate={{ width: `${pctPago}%` }}
                      transition={{ duration: 1, ease: [0.16, 1, 0.3, 1] }}
                      style={{ background: 'linear-gradient(90deg, #6366f1, #8b5cf6)' }}
                    />
                  </div>
                </div>

                <div className="resumo-table" style={{ marginTop: 20 }}>
                  <div className="resumo-row"><span>Valor financiado</span><span style={{ fontWeight: 600 }}>{fmt(fin.valorFinanciado)}</span></div>
                  <div className="resumo-row"><span>Total projetado das parcelas</span><span className="val-red">{fmt(totalProj)}</span></div>
                  <div className="resumo-row"><span>Juros projetados</span><span className="val-red">{fmt(totalJurosProj)}</span></div>
                  <div className="resumo-row"><span>Seguro + taxas projetados</span><span className="val-amber">{fmt(totalSegProj)}</span></div>
                </div>
              </GlassCard>
            </div>
          )}

          {/* ─── HISTORICO ─── */}
          {subTab === 'historico' && usable && (
            <GlassCard delay={0.1} hover3d={false}>
              <div className="section-header">
                <div className="section-title"><Table size={18} /> Histórico de parcelas estimadas</div>
              </div>
              <p className="simulation-note">Estas marcações são somente do modelo, não confirmam pagamentos no banco. Deslize a tabela para ver todas as colunas.</p>
              <div className="fin-hist-nav">
                <motion.button className="btn-nav" type="button" aria-label="Página anterior" disabled={safePage === 0} onClick={() => setHistPage(safePage - 1)} whileTap={{ scale: 0.9 }}>
                  <ChevronLeft size={16} />
                </motion.button>
                <span className="fin-hist-label">
                  Parcelas {safePage * perPage + 1}–{Math.min((safePage + 1) * perPage, schedule.length)} de {schedule.length}
                </span>
                <motion.button className="btn-nav" type="button" aria-label="Próxima página" disabled={safePage === totalPages - 1} onClick={() => setHistPage(safePage + 1)} whileTap={{ scale: 0.9 }}>
                  <ChevronRight size={16} />
                </motion.button>
                <select
                  className="fin-hist-select" aria-label="Ano de parcelas"
                  value={safePage}
                  onChange={e => setHistPage(parseInt(e.target.value))}
                >
                  {Array.from({ length: totalPages }, (_, i) => (
                    <option key={i} value={i}>Ano {i + 1} ({i * perPage + 1}–{Math.min((i + 1) * perPage, schedule.length)})</option>
                  ))}
                </select>
              </div>
              <div className="table-wrap simulation-history" tabIndex={0} aria-label="Tabela de parcelas; deslize para ver todas as colunas">
                <table>
                  <thead>
                    <tr>
                      <th>N</th><th>Vencimento</th><th>Total</th><th>Juros</th><th>Amortiz.</th>
                      <th>Seguro</th><th>Taxa</th><th>Saldo após</th><th>Status</th><th>Pago?</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pageItems.map(p => {
                      const [y, m, d] = p.dataVenc.split('-');
                      const statusCls = p.status === 'paga' ? 'val-green' : p.status === 'atrasada' ? 'val-red' : '';
                      const statusLabel = p.status === 'paga' ? 'Marcada paga' : p.status === 'atrasada' ? 'Vencida sem marcação' : 'Aberta';
                      return (
                        <tr key={p.num} className={p.status === 'paga' ? 'row-paid' : ''}>
                          <td>{p.num}</td>
                          <td>{d}/{m}/{y}</td>
                          <td>{fmt(p.total)}</td>
                          <td>{fmt(p.juros)}</td>
                          <td>{fmt(p.amort)}</td>
                          <td>{fmt(p.seguro)}</td>
                          <td>{fmt(p.taxa)}</td>
                          <td>{fmt(p.saldoApos)}</td>
                          <td><span className={statusCls} style={{ fontWeight: 500, fontSize: 11, textTransform: 'uppercase' }}>{statusLabel}</span></td>
                          <td>
                            <label className="checkbox-3d">
                              <input type="checkbox" aria-label={p.status === 'paga' ? `Desmarcar parcela ${p.num}` : `Marcar parcela ${p.num} como paga`} checked={p.status === 'paga'} onChange={e => toggleFinPaga(p.num, e.target.checked)} />
                              <span className="checkmark" />
                            </label>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {schedule.length === 0 && (
                <div className="empty-state"><Table size={32} /><p>Preencha os dados do contrato na aba Cadastro.</p></div>
              )}
            </GlassCard>
          )}

          {/* ─── SIMULADOR ─── */}
          {subTab === 'simulador' && (
            <div>
              {!usable ? <GlassCard hover3d={false}><p className="simulation-warning">{projectionUnavailable}</p><button className="simulation-button" onClick={() => setSubTab('cadastro')}>Editar cadastro</button></GlassCard> : <GlassCard delay={0.1} hover3d={false}>
                <div className="section-header">
                  <div className="section-title"><Calculator size={18} /> Simulador de amortização extra</div>
                </div>

                {/* Situacao atual do usuario */}
                <div className="sim-status">
                  <div className="sim-status-item">
                    <Clock size={16} color="#6366f1" />
                    <span>Parcela pela data: <strong>{parcelaAtual}</strong> de {fin.prazo} ({fin.prazo - parcelaAtual} restantes)</span>
                  </div>
                  <div className="sim-status-item">
                    <DollarSign size={16} color="#ef4444" />
                    <span>Saldo estimado no histórico: <strong>{fmt(saldoHoje)}</strong></span>
                  </div>
                  <div className="sim-status-item">
                    <Target size={16} color="#f59e0b" />
                    <span>Parcela mensal estimada: <strong>{fmt(pmtCalculado)}</strong> + seguro/taxa</span>
                  </div>
                </div>

                <div className="sim-divider" />

                <p className="hint-text" style={{ marginBottom: 4 }}>
                  Além da parcela normal do mês, quanto deseja pagar a mais?
                </p>
                <p className="hint-text" style={{ marginBottom: 16, fontSize: 11 }}>
                  Cenário hipotético da parcela de {fmt(pmtCalculado)} mais o valor extra. O cálculo parte do contrato original, sem considerar amortizações já registradas.
                </p>

                <div className="config-grid" style={{ marginBottom: 16 }}>
                  <div className="field-3d">
                    <label htmlFor="fin-control-13">Valor extra (R$)</label>
                    <input id="fin-control-13" type="number" value={simValor} step="0.01" placeholder="1000" onChange={e => setSimValor(e.target.value)} />
                  </div>
                  <div className="field-3d">
                    <label htmlFor="fin-control-14">Frequência</label>
                    <select id="fin-control-14" value={simFreq} onChange={e => setSimFreq(e.target.value as any)}>
                      <option value="mensal">Todo mês</option>
                      <option value="unico">Pagamento único</option>
                    </select>
                  </div>
                  {simFreq === 'unico' && (
                    <div className="field-3d">
                      <label htmlFor="fin-control-15">Objetivo</label>
                    <select id="fin-control-15" value={simEstrategia} onChange={e => setSimEstrategia(e.target.value as any)}>
                        <option value="prazo">Quitar antes (manter parcela)</option>
                        <option value="parcela">Pagar menos por mês (manter prazo)</option>
                      </select>
                    </div>
                  )}
                  <div className="field-3d">
                    <label htmlFor="fin-control-16">Origem do dinheiro</label>
                    <select id="fin-control-16" value={simOrigem} onChange={e => setSimOrigem(e.target.value as any)}>
                      <option value="proprio">Dinheiro próprio</option>
                      <option value="fgts">FGTS</option>
                    </select>
                  </div>
                </div>
                <motion.button className="simulation-button" type="button" disabled={parcelaAtual >= fin.prazo} onClick={simular} whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.97 }}>
                  <Calculator size={16} /> Ver resultado
                </motion.button>
                {parcelaAtual >= fin.prazo && <p className="simulation-note">Sem prazo restante para simular neste cadastro.</p>}
                {simResult && <div role="status" style={{ marginTop: 16 }}>{simResult}</div>}
              </GlassCard>}

              <GlassCard delay={0.2} hover3d={false} className="parcel-manager" style={{ marginTop: 16 }}>
                <div className="parcel-heading">
                  <div><small><PiggyBank size={15}/> DADOS DO MODELO</small><h2>Amortizações registradas</h2><p>{finAmorts.length} registro(s) · afetam histórico e resumo da simulação</p></div>
                  <button type="button" className="parcel-primary" onClick={() => {pendingIds.current=finAmorts.map(a=>a.id); addAmort();}}><Plus size={16}/> Registrar</button>
                </div>
                <div className="parcel-list">
                  {finAmorts.length === 0 && <p className="parcel-empty">Nenhuma amortização extra registrada.</p>}
                  {finAmorts.map(a => {
                    const open=editingAmort===a.id;
                    return <article key={a.id} className={`parcel-list-item ${open?'parcel-open':''}`}>
                      <div className="parcel-row-top">
                        <div className="parcel-identity"><h3>{a.data || 'Nova amortização'}</h3><span>{a.origem==='fgts'?'FGTS':'Dinheiro próprio'} · {a.estrategia==='prazo'?'Reduzir prazo':'Reduzir parcela'}</span><span>Após parcela {a.aposParcela || 'não informada'}</span></div>
                        <div className="parcel-money"><small>Valor registrado</small><strong>{fmt(a.valor)}</strong></div>
                      </div>
                      <div className="parcel-actions"><button type="button" className="parcel-secondary" aria-label={open?'Fechar edição de amortização':`Editar amortização ${a.data||''}`} aria-expanded={open} onClick={()=>{setEditingAmort(open?null:a.id);setConfirmRemove(null);}}><Pencil size={15}/>{open?'Fechar':'Editar'}</button></div>
                      {open && <div className="parcel-editor">
                        <div className="parcel-editor-heading"><strong>Editar amortização</strong><small>Alterações salvas automaticamente</small></div>
                        <div className="parcel-fields">
                          <label>Data<input value={a.data} placeholder="01/2025" onChange={e=>updateAmort(a.id,'data',e.target.value)}/></label>
                          <label>Valor (R$)<input type="number" inputMode="decimal" value={a.valor||''} step="0.01" onChange={e=>updateAmort(a.id,'valor',parseFloat(e.target.value)||0)}/></label>
                          <label>Origem<select value={a.origem} onChange={e=>updateAmort(a.id,'origem',e.target.value)}><option value="proprio">Próprio</option><option value="fgts">FGTS</option></select></label>
                          <label>Estratégia<select value={a.estrategia} onChange={e=>updateAmort(a.id,'estrategia',e.target.value)}><option value="prazo">Reduzir prazo</option><option value="parcela">Reduzir parcela</option></select></label>
                          <label className="parcel-full">Após parcela<input type="number" inputMode="numeric" value={a.aposParcela||''} min="1" step="1" onChange={e=>updateAmort(a.id,'aposParcela',parseInt(e.target.value)||0)}/></label>
                        </div>
                        {confirmRemove===a.id ? <div className="simulation-remove-confirm" role="group" aria-label="Confirmar exclusão"><p>Excluir este registro da simulação?</p><div className="parcel-edit-footer"><button type="button" className="parcel-secondary" autoFocus onClick={()=>setConfirmRemove(null)}>Cancelar</button><button type="button" className="parcel-danger" onClick={()=>{removeAmort(a.id);setEditingAmort(null);setConfirmRemove(null);}}>Excluir registro</button></div></div> :
                          <div className="parcel-edit-footer"><button type="button" className="parcel-danger" onClick={()=>setConfirmRemove(a.id)}><Trash2 size={15}/> Excluir</button><button type="button" className="parcel-primary" onClick={()=>setEditingAmort(null)}><Check size={16}/> Concluir</button></div>}
                      </div>}
                    </article>;
                  })}
                </div>
              </GlassCard>
            </div>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
};
