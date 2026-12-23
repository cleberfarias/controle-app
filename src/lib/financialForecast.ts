import {AppState,Parcelada} from '../types';
import {BillSnapshot} from './bankBills';
import {getPayables,payablesTotals,monthAt} from './payables';
import {isParcAtiva} from '../hooks/useFinanceData';
import {BankTransaction,installmentLabel} from './purchaseInstallments';

export function shiftMonth(month:string,delta:number){
  const [year,m]=month.split('-').map(Number);
  return monthAt(delta,new Date(year,m-1,1));
}
/** Scenario only: assume each active installment payment is made on time, without saving a change. */
export function forecastPlan(state:AppState,start:string,bank:BillSnapshot|null,months=8){
  let simulated={...state,parcs:state.parcs.map(p=>({...p,pagoMes:{...p.pagoMes}}))};
  return Array.from({length:months},(_,offset)=>{
    const month=shiftMonth(start,offset);
    const items=getPayables(simulated,month,bank);
    const fixed=payablesTotals(items.filter(i=>i.kind==='fixas')).planned;
    const parcels=payablesTotals(items.filter(i=>i.kind==='parc')).planned;
    simulated={...simulated,parcs:simulated.parcs.map(p=>isParcAtiva(p,month)?{...p,pagoMes:{...p.pagoMes,[month]:true}}:p)};
    return {month,fixed,parcels,total:fixed+parcels};
  });
}
export function manualEnd(p:Parcelada,start:string):string|null{
  if(p.tipo==='dividida'||!p.parcelaAtual)return null;
  const first=p.mesInicio&&p.mesInicio>start?p.mesInicio:start;
  const simulated={...p,pagoMes:{...p.pagoMes}};
  let last:null|string=null;
  for(let offset=0;offset<Math.min(p.parcelaAtual+1,600);offset++){
    const m=shiftMonth(first,offset);
    if(!isParcAtiva(simulated,m))return last;
    last=m;simulated.pagoMes[m]=true;
  }
  return null;
}
export function observedEnd(rows:BankTransaction[],accountId:string):string|null{
  // No attempt to group separate purchases or estimate bill due dates.
  const ends=rows.filter(r=>r.accountId===accountId&&installmentLabel(r)&&r.installment?.current&&r.installment?.total
    &&r.installment.current>=1&&r.installment.total>=r.installment.current&&/^\d{4}-\d{2}-\d{2}$/.test(r.date))
    .map(r=>shiftMonth(r.date.slice(0,7),r.installment!.total!-r.installment!.current!));
  return ends.sort().pop()||null;
}
