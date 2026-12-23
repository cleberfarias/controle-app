export type PurchaseInstallment={current:number|null;total:number|null};
export type BankTransaction={id:string;accountId:string;account:string;date:string;description:string;amountCents:number;billPayment:boolean;kind:'BANK'|'CREDIT';installment?:PurchaseInstallment};
export function installmentLabel(row:BankTransaction):string|null{
  const m=row.installment;
  if(row.kind!=='CREDIT'||row.billPayment||row.amountCents>=0||!m)return null;
  if(typeof m.current==='number'&&typeof m.total==='number'&&Number.isSafeInteger(m.current)&&Number.isSafeInteger(m.total)&&m.current>=1&&m.total>1&&m.current<=m.total)
    return `Parcela ${m.current}/${m.total} · ${m.total-m.current} após esta`;
  if(typeof m.total==='number'&&Number.isSafeInteger(m.total)&&m.total>1)return `${m.total} parcelas · posição não informada`;
  return 'Compra parcelada · quantidade não informada';
}
