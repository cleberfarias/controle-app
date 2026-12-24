import React from 'react';
import {CreditCard} from 'lucide-react';
import {BankBills,BillAccount,BillSnapshot} from '../lib/bankBills';
import {isDailyCoverageConfirmed,brl} from '../lib/dailySummary';
import './CardLimits.css';

const familyCard=(card:BillAccount)=>card.id.startsWith('family:');
const amount=(cents:number|null|undefined)=>typeof cents==='number'&&Number.isSafeInteger(cents)?brl(cents):'Não informado';
const timestamp=(value:string|null|undefined)=>{
 const time=value?new Date(value):null;
 return time&&Number.isFinite(time.getTime())?time.toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}):'Não informado';
};

function limitStatus(card:BillAccount){
 const total=card.creditLimitCents, available=card.availableCreditLimitCents;
 if(typeof total!=='number'||!Number.isSafeInteger(total)||total<=0||typeof available!=='number'||!Number.isSafeInteger(available)||available>total)return null;
 const used=total-available;
 if(!Number.isSafeInteger(used))return null;
 return {used,availablePercent:available/total*100,usedPercent:used/total*100,low:available<=Math.floor(total/5),exceeded:available<0};
}
const percent=(value:number)=>new Intl.NumberFormat('pt-BR',{maximumFractionDigits:1,minimumFractionDigits:1}).format(value)+'%';

function LimitCard({card,fresh}:{card:BillAccount;fresh:boolean}){
 const status=limitStatus(card);
 const badge=!status?'Dados incompletos':status.exceeded?'Limite excedido':status.low?'Limite baixo':null;
 const low=!!status?.low;
 const state=low?(fresh?'low':'uncertain'):!status||!fresh?'uncertain':'normal';
 const label=card.label.replace(/^Familiar · /,'');
 return <article className={'limit-card limit-card--'+state}>
   <div className="limit-card-heading"><h5>{label}</h5>{badge&&<span className="limit-badge">{!fresh&&status?'Último registro: ':''}{badge}</span>}</div>
   <div className="limit-primary"><div><small>Disponível</small><strong>{amount(card.availableCreditLimitCents)}</strong></div>{status&&<span>{percent(status.availablePercent)} livre</span>}</div>
   {status?<div className="limit-meter" role="progressbar" aria-label={'Limite utilizado: '+label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.max(0,Math.min(100,status.usedPercent))} aria-valuetext={percent(status.usedPercent)+' utilizado'+(fresh?'':' na última importação')}>
     <span style={{width:Math.max(0,Math.min(100,status.usedPercent))+'%'}}/>
     <i aria-hidden="true"/>
   </div>:<div className="limit-meter limit-meter--unknown" aria-hidden="true"/>}
   <div className="limit-secondary"><div><small>Limite total</small><strong>{amount(card.creditLimitCents)}</strong></div><div><small>Utilizado</small><strong>{status?amount(status.used):'Não calculado'}</strong></div></div>
   {status?<small className="limit-used-pct">{percent(status.usedPercent)} utilizado</small>:<small className="limit-used-pct">Percentual indisponível: os valores do banco estão ausentes ou inconsistentes.</small>}
 </article>;
}

function LimitGroup({cards,family,snapshot,now}:{cards:BillAccount[];family:boolean;snapshot:BillSnapshot;now:Date}){
 const synced=family?snapshot.family_synced_at:snapshot.primary_synced_at===undefined?snapshot.synced_at:snapshot.primary_synced_at;
 const provider=family?snapshot.family_provider_synced_at:snapshot.primary_provider_synced_at;
 const fresh=isDailyCoverageConfirmed({synced_at:synced??null,provider_synced_at:provider},now);
 const ordered=[...cards].sort((a,b)=>(limitStatus(a)?.availablePercent??Infinity)-(limitStatus(b)?.availablePercent??Infinity));
 const low=cards.filter(a=>limitStatus(a)?.low).length;
 return <div className={'limit-source'+(family?' limit-source--family':'')}>
   <div className="limit-source-heading"><h4>{family?'Familiar · C6':'Cartões pessoais'}</h4>
   <span className={'limit-source-summary'+(low&&fresh?' limit-source-summary--low':'')}>{cards.length} {cards.length===1?'cartão':'cartões'}{low>0?' · '+low+' '+(fresh?'com limite baixo':'com limite baixo no último registro'):''}</span></div>
   <p className={'limit-sync'+(fresh?'':' limit-sync--uncertain')}>{fresh?'Atualização de hoje confirmada':'Atualização de hoje não confirmada. Os valores podem estar desatualizados.'} <span>Dados do banco: {timestamp(provider)} · Importação: {timestamp(synced)}.</span></p>
   {cards.length>0?<div className="limit-grid">{ordered.map(card=><LimitCard key={card.id} card={card} fresh={fresh}/>)}</div>:<p className="payables-note">Nenhum cartão desta fonte retornou limites.</p>}
   {family&&<p className="limit-family-note">Dados familiares separados dos seus cartões. Não entram nos avisos pessoais do celular.</p>}
 </div>;
}

export function CardLimits({bank,now=new Date()}:{bank:BankBills;now?:Date}){
 const {latest,loading,error,refresh}=bank;
 const cards=(latest?.accounts||[]).filter(a=>a.kind==='CREDIT');
 const personal=cards.filter(a=>!familyCard(a));
 const family=latest?.family_active?cards.filter(familyCard):[];
 return <section id="limites" className="payables-card limits-overview" aria-labelledby="limits-title">
   <div className="payables-heading"><div><small><CreditCard size={14}/> CRÉDITO DISPONÍVEL</small><h3 id="limits-title">Limites dos cartões</h3><p>Acompanhe o limite livre e o utilizado. Atenção a 20% ou menos disponível.</p></div><button type="button" disabled={loading} onClick={refresh}>Consultar dados</button></div>
   {loading&&!latest?<p role="status">Consultando cartões…</p>:error?<p role="alert">Não foi possível consultar os limites. Tente novamente para conferir os últimos dados.</p>:!latest?<p className="payables-note">Ainda não há dados importados de cartões.</p>:<>
    <LimitGroup cards={personal} family={false} snapshot={latest} now={now}/>
    {latest.family_active&&<LimitGroup cards={family} family snapshot={latest} now={now}/>}
   </>}
   <p className="limit-footnote">Limite não é saldo nem valor a pagar. Os dados são importados diariamente, não em tempo real. Consultar relê a última importação.</p>
 </section>;
}
