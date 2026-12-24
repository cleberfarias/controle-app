import {BankTransaction} from './purchaseInstallments';
import { Parcelada } from '../types';
export type BankBill = {dueDate:string;closingDate:string|null;totalCents:number|null;minimumCents:number|null};
export type PendingCardTransaction = BankTransaction & {status:'PENDING';billPostDate?:string};
export type BillAccount = {id:string;label:string;kind:'BANK'|'CREDIT';dueDate:string|null;closingDate?:string|null;billsAvailable:boolean;bills:BankBill[];balanceCents?:number|null;creditLimitCents?:number|null;availableCreditLimitCents?:number|null;pendingCardTransactions?:PendingCardTransaction[];pendingCoverage?:{from:string;to:string;complete:boolean}};
export type BillSnapshot = {accounts:BillAccount[];synced_at:string;month:string;transactions?:BankTransaction[];primary_synced_at?:string|null;family_synced_at?:string|null;family_active?:boolean;primary_provider_synced_at?:string|null;family_provider_synced_at?:string|null};
export type BankBills = {latest:BillSnapshot|null;history?:BillSnapshot[];loading:boolean;error:boolean;refresh:()=>void;syncNow?:()=>Promise<void>;syncing?:boolean;syncFeedback?:string};
export type BillSource = 'bank'|'open'|'estimate'|'manual';
const validAmount=(v:number|null|undefined):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const validDate=(v:string|null|undefined):v is string=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;

export function getCardBalance(account?:BillAccount) {
  if(account?.kind!=='CREDIT'||!validAmount(account.balanceCents))return null;
  return {totalCents:account.balanceCents,due:validDate(account.dueDate)?account.dueDate:null,closing:validDate(account.closingDate)?account.closingDate:null};
}
// Some Passport/Open Finance institutions report used credit as account.balance.
export function balanceMatchesUsedLimit(account?:BillAccount):boolean {
  if(account?.kind!=='CREDIT'||!validAmount(account.balanceCents)||!validAmount(account.creditLimitCents)||account.creditLimitCents<=0||
    typeof account.availableCreditLimitCents!=='number'||!Number.isSafeInteger(account.availableCreditLimitCents)||account.availableCreditLimitCents>account.creditLimitCents)return false;
  return account.balanceCents===account.creditLimitCents-account.availableCreditLimitCents;
}
// An amount indistinguishable from used credit is not a reliable open bill.
// Match the reported due month only; never assign an unknown/old due date to next month.
// A returned bill is authoritative and supersedes the changing balance.
export function resolveCardBill(account:BillAccount|undefined,month:string){
  if(account?.kind!=='CREDIT')return null;
  const matches=(account.bills||[]).filter(b=>validDate(b.dueDate)&&b.dueDate.startsWith(month+'-'));
  if(matches.length){
    const bill=matches.length===1?matches[0]:null;
    return bill&&validAmount(bill.totalCents)?{totalCents:bill.totalCents,due:bill.dueDate,source:'bank' as const}:null;
  }
  const balance=getCardBalance(account);
  if(!balanceMatchesUsedLimit(account)&&balance?.due?.startsWith(month+'-'))return {totalCents:balance.totalCents,due:balance.due,source:'open' as const};
  return null;
}
export function resolveParcelAmount(parcel:Parcelada,month:string,latest?:BillSnapshot|null) {
  const manual = parcel.valorTotal, divisor = parcel.divisor || 1;
  const fallback = {total:manual,share:manual/divisor,due:null as string|null,source:'manual' as const};
  if(!parcel.bankCardId || (parcel.bankLinkStart && month < parcel.bankLinkStart)) return fallback;
  const account = latest?.accounts?.find(a=>a.id===parcel.bankCardId && a.kind==='CREDIT'&&(!a.id.startsWith('family:')||latest.family_active));
  const bill=resolveCardBill(account,month);
  if(!bill)return {...fallback,source:'estimate' as const};
  return {total:bill.totalCents/100,share:Math.round(bill.totalCents/divisor)/100,due:bill.due,source:bill.source};
}
