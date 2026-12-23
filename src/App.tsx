import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { DollarSign, Cloud, CloudOff, Loader2 } from 'lucide-react';
import { useBankBills } from './hooks/useBankBills';
import { defaultPlanningMonth } from './lib/payables';
import { useFinanceData } from './hooks/useFinanceData';
import { ConfigSection } from './components/ConfigSection';
import { TabBar, TabId } from './components/TabBar';
import { ContasFixas } from './components/ContasFixas';
import { PurchaseInstallments } from './components/PurchaseInstallments';
import { Parceladas } from './components/Parceladas';
import { Recebiveis } from './components/Recebiveis';
import { Investimento } from './components/Investimento';
import { Relatorio } from './components/Relatorio';
import { Financiamento } from './components/Financiamento';
import { Transactions } from './components/Transactions';
import { Payables } from './components/Payables';
import './App.css';
import { AppState } from './types';
import { AuthGate } from './components/AuthGate';

const MONTH_NAMES = [
  'Janeiro','Fevereiro','Marco','Abril','Maio','Junho',
  'Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'
];

function getMesLabel(mes: string): string {
  if (!mes) return '';
  const [y, mo] = mes.split('-');
  return (MONTH_NAMES[parseInt(mo) - 1] || mo) + ' ' + y;
}

export function AppContent() {
  const bank=useBankBills();
  const [workingMonth,setWorkingMonth]=useState(defaultPlanningMonth);
  const {
    state, mes, cloudStatus, cloudError, hasPending, retryNow, updateConfig,
    addFixa, removeFixa, updateFixa, toggleFixaPago,
    addParc, removeParc, updateParc, linkParcCard, toggleParcPago,
    addRec, removeRec, updateRec, toggleRecRecebido,
    updateFin, toggleFinPaga, addAmort, removeAmort, updateAmort,
    computed,
  } = useFinanceData(bank.latest,workingMonth);

  const [activeTab, setActiveTab] = useState<TabId>('pay');
  const [configOpen,setConfigOpen]=useState(false);
  const openTab=(t:TabId,month?:string)=>{if(month)setWorkingMonth(month);setActiveTab(t);};
  const updateBudget=(partial:Partial<AppState>)=>{const {mes:nextMonth,...financial}=partial;if(nextMonth)setWorkingMonth(nextMonth);if(Object.keys(financial).length)updateConfig(financial);};

  const mesLabel = getMesLabel(mes);
  useEffect(()=>{if(new URLSearchParams(window.location.search).get('resumo')==='diario'){const id=window.setTimeout(()=>document.getElementById('resumo-diario')?.scrollIntoView?.({block:'start',behavior:'auto'}),400);return()=>window.clearTimeout(id);}},[]);

  return (
    <div>
      <div className="app-bg">
        <div className="orb orb-1" />
        <div className="orb orb-2" />
        <div className="orb orb-3" />
        <div className="grid-pattern" />
      </div>

      <motion.header
        className="app-header"
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6 }}
      >
        <motion.div
          className="header-icon"
          whileHover={{ rotateY: 15, scale: 1.1 }}
          transition={{ type: 'spring', stiffness: 300 }}
        >
          <DollarSign size={24} color="white" />
        </motion.div>
        <div style={{ flex: 1 }}>
          <div className="header-title">Controle Financeiro</div>
          <div className="header-sub">{activeTab==='pay'?'Visão geral das finanças':mesLabel}</div>
        </div>
        <button
          type="button"
          className={'cloud-status' + (cloudStatus === 'error' ? ' cloud-status-error' : '')}
          onClick={cloudStatus === 'error' ? retryNow : undefined}
          title={
            cloudStatus === 'synced' ? 'Tudo salvo na nuvem' :
            cloudStatus === 'loading' ? 'Carregando dados da nuvem...' :
            cloudStatus === 'saving' || cloudStatus === 'pending' ? 'Enviando alterações para a nuvem...' :
            cloudStatus === 'error' ? `Erro na nuvem: ${cloudError || 'desconhecido'}. Toque para tentar de novo.` :
            'Nuvem não configurada — dados apenas neste aparelho'
          }
        >
          {cloudStatus === 'synced' && <Cloud size={16} className="cloud-ok" />}
          {(cloudStatus === 'loading' || cloudStatus === 'saving' || cloudStatus === 'pending') && <Loader2 size={16} className="cloud-loading" />}
          {(cloudStatus === 'error' || cloudStatus === 'no-config') && <CloudOff size={16} className="cloud-off" />}
          <span className="cloud-label">
            {cloudStatus === 'synced' ? 'Salvo' :
             cloudStatus === 'loading' ? 'Carregando...' :
             cloudStatus === 'saving' || cloudStatus === 'pending' ? 'Salvando...' :
             cloudStatus === 'error' ? (hasPending ? 'Não salvo' : 'Offline') :
             'Local'}
          </span>
        </button>
      </motion.header>

      {cloudStatus === 'error' && (
        <div className="cloud-banner" role="alert">
          {hasPending
            ? 'Sem conexão com a nuvem. Suas alterações estão guardadas só neste aparelho e serão enviadas automaticamente quando a conexão voltar.'
            : 'Sem conexão com a nuvem. Os dados exibidos podem estar desatualizados — evite fazer alterações até voltar.'}
          <button type="button" onClick={retryNow}>Tentar agora</button>
        </div>
      )}

      <main className="app-content">
        <TabBar activeTab={activeTab} setActiveTab={setActiveTab} />
        {activeTab!=='pay'&&<div className="month-toolbar"><label>Mês de trabalho <input type="month" aria-label="Mês de trabalho" value={mes} onChange={e=>e.target.value&&setWorkingMonth(e.target.value)}/></label><button onClick={()=>setConfigOpen(v=>!v)} aria-expanded={configOpen}>{configOpen?'Ocultar orçamento':'Editar orçamento'}</button></div>}
        {configOpen&&<ConfigSection state={{...state,mes}} updateConfig={updateBudget} />}
        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 16, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.98 }}
            transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
          >
            {activeTab === 'pay' && <Payables state={state} onOpenTab={openTab} bank={bank} selectedMonth={mes} onMonthChange={setWorkingMonth} onOpenConfig={()=>setConfigOpen(v=>!v)} onTogglePaid={(kind,id,paid,month)=>kind==='fixas'?toggleFixaPago(id,paid,month):toggleParcPago(id,paid,month)} />}
            {activeTab === 'fixas' && (
              <ContasFixas
                fixas={state.fixas}
                mes={mes}
                addFixa={addFixa}
                removeFixa={removeFixa}
                updateFixa={updateFixa}
                toggleFixaPago={(id,checked)=>toggleFixaPago(id,checked,mes)}
              />
            )}
            {activeTab === 'parc' && (
              <>
              <Parceladas
                parcs={state.parcs}
                mes={mes}
                addParc={addParc}
                removeParc={removeParc}
                updateParc={updateParc}
                bank={bank}
                linkParcCard={linkParcCard}
                toggleParcPago={(id,checked)=>toggleParcPago(id,checked,mes)}
              />
              <PurchaseInstallments month={mes} />
              </>
            )}
            {activeTab === 'rec' && (
              <Recebiveis
                recs={state.recs}
                mes={mes}
                addRec={addRec}
                removeRec={removeRec}
                updateRec={updateRec}
                toggleRecRecebido={(id,checked)=>toggleRecRecebido(id,checked,mes)}
              />
            )}
            {activeTab === 'inv' && (
              <Investimento
                entrada={computed.entrada}
                invest={computed.invest}
                totFix={computed.totFix}
                totParc={computed.totParc}
                poupanca={state.poupanca}
                poupancaTotal={computed.poupancaTotal}
                passar={computed.passar}
                saudePct={computed.saudePct}
              />
            )}
            {activeTab === 'fin' && (
              <Financiamento
                fin={state.fin}
                finPagas={state.finPagas}
                finAmorts={state.finAmorts}
                updateFin={updateFin}
                toggleFinPaga={toggleFinPaga}
                addAmort={addAmort}
                removeAmort={removeAmort}
                updateAmort={updateAmort}
              />
            )}
            {activeTab === 'mov' && <Transactions />}
            {activeTab === 'rel' && (
              <Relatorio state={state} mesAtual={mes} bank={bank.latest} />
            )}
          </motion.div>
        </AnimatePresence>
      </main>
    </div>
  );
}

export default function App() {
  return <AuthGate><AppContent /></AuthGate>;
}
