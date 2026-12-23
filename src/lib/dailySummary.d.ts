import {BankTransaction} from './purchaseInstallments';
export interface DailySummary { credits:number; debits:number; cardDebits:number; cardCredits:number; billPayments:number; count:number }
export function dayInBrazil(now?:Date):string;
export function previousDay(now?:Date):string;
export function dailySummary(rows:BankTransaction[]|undefined,day:string):DailySummary;
export function isFreshForDay(snapshot:{synced_at:string}|null|undefined,now?:Date):boolean;
export function isDailyCoverageConfirmed(snapshot:{synced_at:string|null;provider_synced_at?:string|null}|null|undefined,now?:Date):boolean;
export function brl(cents:number):string;
export function summaryPayload(day:string,summary:DailySummary|null,includeValues:boolean):{title:string;body:string;tag:string;url:string};
