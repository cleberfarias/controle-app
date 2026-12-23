import {BankTransaction} from './purchaseInstallments';
import { Parcelada } from '../types';
export type BankBill = {dueDate:string;closingDate:string|null;totalCents:number|null;minimumCents:number|null};
export type BillAccount = {id:string;label:string;kind:'BANK'|'CREDIT';dueDate:string|null;billsAvailable:boolean;bills:BankBill[];balanceCents?:number|null;creditLimitCents?:number|null;availableCreditLimitCents?:number|null};
export type BillSnapshot = {accounts:BillAccount[];synced_at:string;month:string;transactions?:BankTransaction[];primary_synced_at?:string|null;family_synced_at?:string|null;family_active?:boolean;primary_provider_synced_at?:string|null;family_provider_synced_at?:string|null};
export type BankBills = {latest:BillSnapshot|null;history?:BillSnapshot[];loading:boolean;error:boolean;refresh:()=>void};
export function resolveParcelAmount(parcel:Parcelada,month:string,latest?:BillSnapshot|null) {
  const manual = parcel.valorTotal, divisor = parcel.divisor || 1;
  const fallback = {total:manual,share:manual/divisor,due:null as string|null,source:'manual' as const};
  if(!parcel.bankCardId || (parcel.bankLinkStart && month < parcel.bankLinkStart)) return fallback;
  const account = latest?.accounts?.find(a=>a.id===parcel.bankCardId && a.kind==='CREDIT');
  const matches = (account?.bills||[]).filter(b=>b.dueDate?.startsWith(month+'-'));
  const bill = matches.length===1?matches[0]:null;
  if(!bill || bill.totalCents==null || !Number.isSafeInteger(bill.totalCents) || bill.totalCents<0)
    return {...fallback,source:'estimate' as const};
  return {total:bill.totalCents/100,share:Math.round(bill.totalCents/divisor)/100,due:bill.dueDate,source:'bank' as const};
}
