import { useState, useCallback, useEffect, useRef } from 'react';
import { AppState, ContaFixa, Parcelada, Recebivel, FinanciamentoConfig } from '../types';
import { BillSnapshot, resolveParcelAmount } from '../lib/bankBills';
import { loadFromCloud, saveToCloud, isCloudConfigured } from '../lib/supabase';

const STORAGE_KEY = 'fcv3';

function currentMonth(): string {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
}

const FIN_DEFAULT: FinanciamentoConfig = {
  banco: 'Caixa',
  tipo: 'Minha Casa Minha Vida',
  sistema: 'PRICE',
  valorFinanciado: 237700,
  prazo: 420,
  inicio: '2024-09',
  jurosAnual: 7.66,
  jurosMensal: 0.6383,
  parcelaInicial: 1629.91,
  seguroInicial: 43.13,
  taxaAdmin: 25,
  indiceCorrecao: 'TR',
};

const defaultState: AppState = {
  mes: '',
  salario: 0,
  beneficio: 0,
  comissao: 0,
  poupanca: 0,
  investimento: 0,
  fixas: [],
  parcs: [],
  recs: [],
  fin: { ...FIN_DEFAULT },
  finPagas: {},
  finAmorts: [],
};

function migrateState(raw: any): AppState {
  const s = { ...defaultState, ...raw };
  const mes = s.mes || currentMonth();

  s.fixas = (s.fixas || []).map((f: any) => {
    if (!f.pagoMes) {
      f.pagoMes = {};
      if (f.pago) f.pagoMes[mes] = true;
    }
    delete f.pago;
    return f;
  });

  s.parcs = (s.parcs || []).map((p: any) => {
    if (!p.pagoMes) {
      p.pagoMes = {};
      if (p.pago) p.pagoMes[mes] = true;
    }
    delete p.pago;
    return p;
  });

  s.recs = (s.recs || []).map((r: any) => {
    if (!r.recebidoMes) {
      r.recebidoMes = {};
      if (r.recebido) r.recebidoMes[mes] = true;
    }
    delete r.recebido;
    return r;
  });

  if (s.pctInvest !== undefined && s.investimento === undefined) {
    s.investimento = 0;
  }
  delete s.pctInvest;

  if (!s.fin) s.fin = { ...FIN_DEFAULT };
  if (!s.finPagas) s.finPagas = {};
  if (!s.finAmorts) s.finAmorts = [];

  return s as AppState;
}

function loadLocal(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return migrateState(JSON.parse(raw));
  } catch {}
  return { ...defaultState };
}

export function meuValParc(c: Parcelada): number {
  return c.valorTotal / (c.divisor || 1);
}

export function fmt(v: number): string {
  return 'R$ ' + Number(v || 0).toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function countPaidMonths(pagoMes: Record<string, boolean>, mes: string, inclusive: boolean): number {
  return Object.entries(pagoMes || {}).filter(([m, v]) => v && (inclusive ? m <= mes : m < mes)).length;
}

/** Parcelas pagas até o mês informado (inclusive): valor-base digitado + meses marcados como pagos. */
export function parcPagasAte(c: Parcelada, mes: string): number {
  return (c.parcelasPagas || 0) + countPaidMonths(c.pagoMes, mes, true);
}

/** Converte o número de "pagas" digitado no mês atual de volta para o valor-base armazenado. */
export function parcBaseFromPagas(c: Parcelada, mes: string, pagas: number): number {
  return pagas - countPaidMonths(c.pagoMes, mes, true);
}

/**
 * Parceladas ficam ativas enquanto ainda faltam parcelas no início do mês.
 * Divididas são recorrentes e sempre ativas. Sem total de parcelas informado, fica ativa.
 */
export function isParcFutura(c: Parcelada, mes: string): boolean {
  return !!c.mesInicio && mes < c.mesInicio;
}

export function isParcAtiva(c: Parcelada, mes: string): boolean {
  if (isParcFutura(c, mes)) return false;
  if (c.tipo === 'dividida') return true;
  const total = c.parcelaAtual || 0;
  if (total <= 0) return true;
  const pagasAntes = (c.parcelasPagas || 0) + countPaidMonths(c.pagoMes, mes, false);
  return pagasAntes < total;
}

export function isPago(item: ContaFixa | Parcelada, mes: string): boolean {
  return !!item.pagoMes[mes];
}

export function isFixaAtiva(fixa: ContaFixa, mes: string): boolean {
  return !fixa.mesInicio || fixa.mesInicio <= mes;
}

export function isRecebido(item: Recebivel, mes: string): boolean {
  return !!item.recebidoMes[mes];
}

export function getAllMonths(state: AppState): string[] {
  const months = new Set<string>();
  if (state.mes) months.add(state.mes);
  state.fixas.forEach(f => Object.keys(f.pagoMes).forEach(m => months.add(m)));
  state.parcs.forEach(p => Object.keys(p.pagoMes).forEach(m => months.add(m)));
  state.recs.forEach(r => Object.keys(r.recebidoMes).forEach(m => months.add(m)));
  return Array.from(months).sort().reverse();
}

export interface MonthReport {
  mes: string;
  fixasPagas: { nome: string; valor: number }[];
  parcsPagas: { nome: string; valor: number }[];
  recsRecebidos: { cliente: string; valor: number }[];
  totalFixas: number;
  totalParcs: number;
  totalRecs: number;
  totalPago: number;
}

export function getMonthReport(state: AppState, mes: string, bank?: BillSnapshot|null): MonthReport {
  const fixasPagas = state.fixas
    .filter(f => f.pagoMes[mes])
    .map(f => ({ nome: f.nome || 'Sem nome', valor: f.valor }));

  const parcsPagas = state.parcs
    .filter(p => p.pagoMes[mes])
    .map(p => ({ nome: p.nome || 'Sem nome', valor: resolveParcelAmount(p, mes, bank).share }));

  const recsRecebidos = state.recs
    .filter(r => r.recebidoMes[mes])
    .map(r => ({ cliente: r.cliente || 'Sem nome', valor: (Math.round(r.p1 * 100) + Math.round(r.p2 * 100)) / 100 }));

  const totalFixas = fixasPagas.reduce((s, i) => s + Math.round(i.valor * 100), 0) / 100;
  const totalParcs = parcsPagas.reduce((s, i) => s + Math.round(i.valor * 100), 0) / 100;
  const totalRecs = recsRecebidos.reduce((s, i) => s + Math.round(i.valor * 100), 0) / 100;

  return {
    mes,
    fixasPagas,
    parcsPagas,
    recsRecebidos,
    totalFixas,
    totalParcs,
    totalRecs,
    totalPago: totalFixas + totalParcs,
  };
}

const AUTH_SYNC_KEY = 'fcv3_authenticated_initial_sync_v1';
const BACKUP_KEY = 'fcv3_before_authenticated_sync_v1';
const PENDING_KEY = 'fcv3_pending'; // ISO time of the last local edit not yet confirmed by the cloud
const RETRY_MS = 15000;
const SAVE_DEBOUNCE_MS = 800;

function readLS(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}

function writeLS(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {}
}

function hasMeaningfulData(s: AppState): boolean {
  return s.fixas.length > 0 || s.parcs.length > 0 || s.recs.length > 0 || s.salario > 0;
}

export type CloudStatus = 'loading' | 'saving' | 'pending' | 'synced' | 'error' | 'no-config';

export function useFinanceData(bank?:BillSnapshot|null, viewMonth?:string) {
  const [state, setState] = useState<AppState>(loadLocal);
  const [cloudStatus, setCloudStatus] = useState<CloudStatus>(isCloudConfigured() ? 'loading' : 'no-config');
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [hasPending, setHasPending] = useState<boolean>(() => !!readLS(PENDING_KEY));

  const stateRef = useRef(state);
  const active = useRef(true);
  const cloudReady = useRef(false); // true once the cloud copy was loaded successfully
  const saving = useRef(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const retryTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const mes = viewMonth || state.mes || currentMonth();

  const fail = (e: unknown, retry: () => void) => {
    setCloudStatus('error');
    setCloudError(e instanceof Error ? e.message : String(e));
    if (retryTimer.current) clearTimeout(retryTimer.current);
    retryTimer.current = setTimeout(retry, RETRY_MS);
  };

  // Push pending local changes to the cloud. Only runs after the cloud copy was loaded,
  // so stale local data can never overwrite newer cloud data.
  const flushRef = useRef<() => Promise<void>>(async () => {});
  flushRef.current = async () => {
    if (!active.current || !isCloudConfigured() || !cloudReady.current || saving.current) return;
    const pendingAt = readLS(PENDING_KEY);
    if (!pendingAt) return;

    if (saveTimer.current) clearTimeout(saveTimer.current);
    saving.current = true;
    setCloudStatus('saving');
    try {
      await saveToCloud(stateRef.current, pendingAt);
      saving.current = false;
      if (!active.current) return;
      setCloudError(null);
      if (readLS(PENDING_KEY) === pendingAt) {
        writeLS(PENDING_KEY, null);
        setHasPending(false);
        setCloudStatus('synced');
      } else {
        // more edits happened while saving
        flushRef.current();
      }
    } catch (e) {
      saving.current = false;
      if (!active.current) return;
      fail(e, () => flushRef.current());
    }
  };

  // Load the cloud copy and reconcile with local changes (newest wins).
  const syncRef = useRef<() => Promise<void>>(async () => {});
  syncRef.current = async () => {
    if (!active.current || !isCloudConfigured() || saving.current) return;
    try {
      const row = await loadFromCloud();
      if (!active.current) return;
      const pendingAt = readLS(PENDING_KEY);
      const cloudAt = row?.updatedAt ? Date.parse(row.updatedAt) : 0;
      if (!readLS(AUTH_SYNC_KEY)) {
        // Safeguard the device copy before the first authenticated reconciliation.
        const existing = readLS(STORAGE_KEY);
        if (existing && !readLS(BACKUP_KEY)) {
          // A backup failure must stop reconciliation rather than discard local data.
          localStorage.setItem(BACKUP_KEY, JSON.stringify({ data: JSON.parse(existing), pendingAt }));
        }
        if (row && pendingAt && cloudAt < Date.parse(pendingAt) && !window.confirm('Há alterações locais mais recentes. Enviar a cópia deste aparelho à nuvem? A cópia local foi preservada. Se escolher cancelar, nenhuma alteração será enviada.')) {
          cloudReady.current = false;
          setCloudStatus('error');
          setCloudError('Sincronização inicial aguardando sua confirmação.');
          return;
        }
        localStorage.setItem(AUTH_SYNC_KEY, '1');
      }
      cloudReady.current = true;
      setCloudError(null);

      if (row && (!pendingAt || cloudAt >= Date.parse(pendingAt))) {
        const migrated = migrateState(row.data);
        stateRef.current = migrated;
        setState(migrated);
        writeLS(STORAGE_KEY, JSON.stringify(migrated));
        writeLS(PENDING_KEY, null);
        setHasPending(false);
        setCloudStatus('synced');
      } else if (pendingAt) {
        await flushRef.current();
      } else if (!row && hasMeaningfulData(stateRef.current)) {
        writeLS(PENDING_KEY, new Date().toISOString());
        setHasPending(true);
        await flushRef.current();
      } else {
        setCloudStatus('synced');
      }
    } catch (e) {
      if (!active.current) return;
      fail(e, () => (cloudReady.current ? flushRef.current() : syncRef.current()));
    }
  };

  // Initial load + resync when the app comes back to the foreground or the network returns
  useEffect(() => {
    active.current = true;
    if (!isCloudConfigured()) return;
    syncRef.current();

    const onVisible = () => {
      if (document.visibilityState === 'hidden') {
        flushRef.current(); // save right away when the app is closed/minimized
      } else if (readLS(PENDING_KEY) && cloudReady.current) {
        flushRef.current();
      } else {
        syncRef.current(); // pick up changes made on another device
      }
    };
    const onOnline = () => (cloudReady.current && readLS(PENDING_KEY) ? flushRef.current() : syncRef.current());

    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onOnline);
    const onPageHide = () => flushRef.current();
    window.addEventListener('pagehide', onPageHide);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('pagehide', onPageHide);
      if (retryTimer.current) clearTimeout(retryTimer.current);
      if (saveTimer.current) clearTimeout(saveTimer.current);
      cloudReady.current = false;
      active.current = false;
    };
  }, []);

  // Persist locally on every change; schedule a cloud save when there are pending edits
  useEffect(() => {
    stateRef.current = state;
    writeLS(STORAGE_KEY, JSON.stringify(state));
    if (!isCloudConfigured() || !readLS(PENDING_KEY)) return;
    if (cloudReady.current && !saving.current) setCloudStatus('pending');
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => flushRef.current(), SAVE_DEBOUNCE_MS);
  }, [state]);

  // Every user edit goes through here so it is marked as pending until the cloud confirms it
  const mutate = useCallback((fn: (prev: AppState) => AppState) => {
    writeLS(PENDING_KEY, new Date().toISOString());
    setHasPending(true);
    setState(fn);
  }, []);

  const retryNow = useCallback(() => {
    if (retryTimer.current) clearTimeout(retryTimer.current);
    if (cloudReady.current) flushRef.current(); else syncRef.current();
  }, []);

  const updateConfig = useCallback((partial: Partial<AppState>) => {
    mutate(prev => ({ ...prev, ...partial }));
  }, [mutate]);

  const addFixa = useCallback(() => {
    mutate(prev => ({
      ...prev,
      fixas: [...prev.fixas, { id: Date.now(), nome: '', valor: 0, tipo: 'fixa', venc: '', mesInicio: '', pagoMes: {} }],
    }));
  }, [mutate]);

  const removeFixa = useCallback((id: number) => {
    mutate(prev => ({ ...prev, fixas: prev.fixas.filter(c => c.id !== id) }));
  }, [mutate]);

  const updateFixa = useCallback((id: number, field: string, value: any) => {
    mutate(prev => ({
      ...prev,
      fixas: prev.fixas.map(c => c.id === id ? { ...c, [field]: value } : c),
    }));
  }, [mutate]);

  const toggleFixaPago = useCallback((id: number, checked: boolean, targetMonth?:string) => {
    mutate(prev => {
      const m = targetMonth || prev.mes || currentMonth();
      return {
        ...prev,
        fixas: prev.fixas.map(c =>
          c.id === id ? { ...c, pagoMes: { ...c.pagoMes, [m]: checked } } : c
        ),
      };
    });
  }, [mutate]);

  const addParc = useCallback(() => {
    mutate(prev => ({
      ...prev,
      parcs: [...prev.parcs, { id: Date.now(), nome: '', tipo: 'dividida', valorTotal: 0, divisor: 2, parcelaAtual: 1, parcelasPagas: 0, mesInicio: '', pagoMes: {} }],
    }));
  }, [mutate]);

  const removeParc = useCallback((id: number) => {
    mutate(prev => ({ ...prev, parcs: prev.parcs.filter(c => c.id !== id) }));
  }, [mutate]);

  const updateParc = useCallback((id: number, field: string, value: any) => {
    mutate(prev => ({
      ...prev,
      parcs: prev.parcs.map(c => c.id === id ? { ...c, [field]: value } : c),
    }));
  }, [mutate]);

  const linkParcCard = useCallback((id:number, cardId:string, start:string) => {
    mutate(prev => {
      if(cardId && prev.parcs.some(p=>p.id!==id && p.bankCardId===cardId)) return prev;
      return {...prev,parcs:prev.parcs.map(p=>p.id===id?{...p,bankCardId:cardId||undefined,bankLinkStart:cardId?start:undefined}:p)};
    });
  },[mutate]);

  const toggleParcPago = useCallback((id: number, checked: boolean, targetMonth?:string) => {
    mutate(prev => {
      const m = targetMonth || prev.mes || currentMonth();
      return {
        ...prev,
        parcs: prev.parcs.map(c =>
          c.id === id ? { ...c, pagoMes: { ...c.pagoMes, [m]: checked } } : c
        ),
      };
    });
  }, [mutate]);

  const addRec = useCallback(() => {
    mutate(prev => ({
      ...prev,
      recs: [...prev.recs, { id: Date.now(), cliente: '', aPagar: 0, p1: 0, p2: 0, recebidoMes: {} }],
    }));
  }, [mutate]);

  const removeRec = useCallback((id: number) => {
    mutate(prev => ({ ...prev, recs: prev.recs.filter(c => c.id !== id) }));
  }, [mutate]);

  const updateRec = useCallback((id: number, field: string, value: any) => {
    mutate(prev => ({
      ...prev,
      recs: prev.recs.map(c => c.id === id ? { ...c, [field]: value } : c),
    }));
  }, [mutate]);

  const toggleRecRecebido = useCallback((id: number, checked: boolean, targetMonth?:string) => {
    mutate(prev => {
      const m = targetMonth || prev.mes || currentMonth();
      return {
        ...prev,
        recs: prev.recs.map(c =>
          c.id === id ? { ...c, recebidoMes: { ...c.recebidoMes, [m]: checked } } : c
        ),
      };
    });
  }, [mutate]);

  const updateFin = useCallback((partial: Partial<FinanciamentoConfig>) => {
    mutate(prev => ({ ...prev, fin: { ...prev.fin, ...partial } }));
  }, [mutate]);

  const toggleFinPaga = useCallback((num: number, checked: boolean) => {
    mutate(prev => {
      const next = { ...prev.finPagas };
      if (checked) next[num] = true; else delete next[num];
      return { ...prev, finPagas: next };
    });
  }, [mutate]);

  const addAmort = useCallback(() => {
    mutate(prev => ({
      ...prev,
      finAmorts: [...prev.finAmorts, { id: Date.now(), data: '', valor: 0, origem: 'proprio' as const, estrategia: 'prazo' as const, aposParcela: 0 }],
    }));
  }, [mutate]);

  const removeAmort = useCallback((id: number) => {
    mutate(prev => ({ ...prev, finAmorts: prev.finAmorts.filter(a => a.id !== id) }));
  }, [mutate]);

  const updateAmort = useCallback((id: number, field: string, value: any) => {
    mutate(prev => ({
      ...prev,
      finAmorts: prev.finAmorts.map(a => a.id === id ? { ...a, [field]: value } : a),
    }));
  }, [mutate]);

  const entrada = state.salario + state.beneficio + state.comissao;
  const invest = state.investimento;
  const totFix = state.fixas.filter(c => isFixaAtiva(c, mes)).reduce((s, c) => s + Math.round(c.valor * 100), 0) / 100;
  const totParc = state.parcs.filter(c => isParcAtiva(c, mes)).reduce((s, c) => s + Math.round(resolveParcelAmount(c, mes, bank).share * 100), 0) / 100;
  const totGast = totFix + totParc;
  const passar = entrada - totGast - invest;
  const totRec = state.recs.reduce((s, c) => s + c.p1 + c.p2, 0);
  const poupancaTotal = state.poupanca + invest;
  const saudePct = entrada > 0 ? Math.min(100, Math.round(Math.max(0, passar / entrada) * 100)) : 0;

  return {
    state,
    mes,
    cloudStatus,
    cloudError,
    hasPending,
    retryNow,
    updateConfig,
    addFixa, removeFixa, updateFixa, toggleFixaPago,
    addParc, removeParc, updateParc, linkParcCard, toggleParcPago,
    addRec, removeRec, updateRec, toggleRecRecebido,
    updateFin, toggleFinPaga, addAmort, removeAmort, updateAmort,
    computed: { entrada, invest, totFix, totParc, totGast, passar, totRec, poupancaTotal, saudePct },
  };
}
