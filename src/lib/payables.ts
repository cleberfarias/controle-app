import { AppState } from '../types';
import { isFixaAtiva, isParcAtiva } from '../hooks/useFinanceData';
import {BillSnapshot,BillSource,resolveParcelAmount} from './bankBills';
export type PlannedItem = {key:string;label:string;kind:'fixas'|'parc';amountCents:number;paid:boolean;due:string|null;estimated:boolean;bankSource?:BillSource};
export const asCents=(v:number)=>Number.isFinite(v)?Math.round(v*100):0;
export function monthAt(delta=0,now=new Date()){
  const date=new Date(now.getFullYear(),now.getMonth()+delta,1);
  return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}`;
}
export function defaultPlanningMonth(now=new Date()) { return monthAt(now.getDate()>=20?1:0,now); }
export function dueDate(month:string,raw:string):string|null{
  const s=(raw||'').trim();const match=s.match(/^(?:dia\s*)?(\d{1,2})$/i);
  if(match && Number(match[1])>=1){const [year,mo]=month.split('-').map(Number);const maxDay=new Date(year,mo,0).getDate();return `${month}-${String(Math.min(Number(match[1]),maxDay)).padStart(2,'0')}`;}
  if(/^\d{4}-\d{2}-\d{2}$/.test(s)&&s.startsWith(month+'-')&&Number.isFinite(Date.parse(s)))return s;
  return null;
}
export function getPayables(state:AppState,month:string,bank?:BillSnapshot|null):PlannedItem[]{
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))return [];
  const fix:PlannedItem[]=state.fixas.filter(f=>isFixaAtiva(f,month)).map(f=>({key:`fix-${f.id}`,label:f.nome||'Conta fixa',kind:'fixas',amountCents:asCents(f.valor),paid:!!f.pagoMes?.[month],due:dueDate(month,f.venc),estimated:f.tipo==='variavel'}));
  const parcels:PlannedItem[]=state.parcs.filter(p=>isParcAtiva(p,month)).map(p=>{const value=resolveParcelAmount(p,month,bank);return {key:`par-${p.id}`,label:p.nome||'Parcela',kind:'parc',amountCents:asCents(value.share),paid:!!p.pagoMes?.[month],due:value.due,estimated:value.source==='open'||value.source==='estimate'||(value.source==='manual'&&p.tipo==='dividida'),bankSource:value.source};});
  // Financing is a simulation, never an additional payable.
  return [...fix,...parcels].sort((a,b)=>Number(a.paid)-Number(b.paid)||(a.due||'9999').localeCompare(b.due||'9999')||b.amountCents-a.amountCents);
}
export function payablesTotals(items:PlannedItem[]){
  return {planned:items.reduce((a,b)=>a+b.amountCents,0),paid:items.filter(x=>x.paid).reduce((a,b)=>a+b.amountCents,0),pending:items.filter(x=>!x.paid).reduce((a,b)=>a+b.amountCents,0)};
}
