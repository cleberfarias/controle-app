import {BankTransaction,installmentLabel} from './purchaseInstallments';
const row:BankTransaction={id:'sample',accountId:'card',account:'Test',date:'2026-12-01',description:'Test purchase',amountCents:-10000,billPayment:false,kind:'CREDIT',installment:{current:3,total:12}};
test('shows current and subsequent installment count, not paid status',()=>{
 expect(installmentLabel(row)).toBe('Parcela 3/12 · 9 após esta');
 expect(installmentLabel({...row,installment:{current:12,total:12}})).toBe('Parcela 12/12 · 0 após esta');
 expect(installmentLabel({...row,installment:{current:null,total:12}})).toBe('12 parcelas · posição não informada');
 expect(installmentLabel({...row,installment:undefined})).toBeNull();
 expect(installmentLabel({...row,billPayment:true})).toBeNull();
 expect(installmentLabel({...row,kind:'BANK'})).toBeNull();
});
