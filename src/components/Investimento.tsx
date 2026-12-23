import React from 'react';
import { TrendingUp, PiggyBank } from 'lucide-react';
import { GlassCard } from './GlassCard';
import { fmt } from '../hooks/useFinanceData';
import './Parceladas.css';
import './FinanceSimulation.css';

interface Props {
  entrada: number;
  invest: number;
  totFix: number;
  totParc: number;
  poupanca: number;
  poupancaTotal: number;
  passar: number;
  saudePct: number;
}

export const Investimento: React.FC<Props> = ({ entrada, invest, totFix, totParc, poupanca, poupancaTotal, passar, saudePct }) => {
  const msg = entrada <= 0 ? 'Informe sua renda no orçamento para calcular a margem.' :
    saudePct >= 40 ? 'Ótima sobra mensal prevista.' :
    saudePct >= 20 ? 'Boa margem de folga no mês.' :
    saudePct >= 5 ? 'Orçamento com pouca folga.' :
    'Atenção: margem de folga muito pequena.';
  const tone = saudePct >= 30 ? 'positive' : saudePct >= 10 ? 'caution' : 'negative';
  const margin = Math.min(100, Math.max(0, saudePct));

  return (
    <GlassCard hover3d={false} delay={0.1} className="parcel-manager finance-simulation investment-ledger">
      <div className="parcel-heading">
        <div><small><PiggyBank size={15}/> MINHA RESERVA</small><h2>Investimento</h2><p>Planejamento mensal · valores do orçamento</p></div>
      </div>
      <div className="parcel-totals">
        <div><small>Guardar no mês</small><strong>{fmt(invest)}</strong></div>
        <div><small>Reserva projetada</small><strong>{fmt(poupancaTotal)}</strong><small>Se o aporte for realizado</small></div>
      </div>
      <div className="simulation-ledger">
        <div className="resumo-row"><span>Poupança atual (informada)</span><span>{fmt(poupanca)}</span></div>
      </div>
      <section className="simulation-section">
        <h3><TrendingUp size={17}/> Composição do mês</h3>
        <div className="simulation-ledger">
          <div className="resumo-row"><span>Salário + benefício + comissão</span><span>{fmt(entrada)}</span></div>
          <div className="resumo-row"><span>(−) Contas fixas</span><span>{fmt(totFix)}</span></div>
          <div className="resumo-row"><span>(−) Parceladas / divididas</span><span>{fmt(totParc)}</span></div>
          <div className="resumo-row"><span>(−) Guardar no mês</span><span>{fmt(invest)}</span></div>
          <div className="resumo-row resumo-total"><span>Sobra prevista para o mês</span><span className={passar < 0 ? 'val-red' : 'val-amber'}>{fmt(passar)}</span></div>
        </div>
      </section>
      <section className="simulation-section">
        <div className="simulation-margin"><h3>Margem de folga</h3><strong className={tone}>{entrada > 0 ? saudePct+'%' : '—'}</strong></div>
        {entrada > 0 && <div className="parcel-progress" role="progressbar" aria-label="Margem de folga calculada" aria-valuemin={0} aria-valuemax={100} aria-valuenow={margin}><span className={tone} style={{width:margin+'%'}}/></div>}
        <p className="simulation-note">{msg}</p>
        <p className="simulation-note">Esta projeção não realiza aportes nem altera seu saldo bancário. Para mudar o valor a guardar ou a reserva, edite o orçamento.</p>
      </section>
    </GlassCard>
  );
};
