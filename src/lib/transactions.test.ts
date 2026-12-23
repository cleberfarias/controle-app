import { duplicateStatus, mergeTransactions, parseAmount, parseDate, parseStatement, suggestCategory, totals } from './transactions';

test('parses BRL values and rejects ambiguous/invalid dates and currency amounts', () => {
  expect(parseAmount('-1.234,56')).toBe(-123456);
  expect(parseAmount('1234.56')).toBe(123456);
  expect(parseAmount('1.234')).toBeUndefined();
  expect(parseAmount('12.3456')).toBeUndefined();
  expect(parseDate('29/02/2024')).toBe('2024-02-29');
  expect(parseDate('29/02/2026')).toBeUndefined();
});
test('CSV handles quotes, decimal comma, valid debit/credit and invalid line', () => {
  const result=parseStatement('Data;Descrição;Valor;ID\r\n23/12/2026;"Mercado; bairro";-12,50;A\r\n23/12/2026;Salario;1000,00;B\r\n31/02/2026;Inválido;2;C','Banco A','csv');
  expect(result.transactions.map(t=>[t.amountCents,t.category])).toEqual([[-1250,'Alimentação'],[100000,'Receita']]);
  expect(result.issues).toHaveLength(1);
});
test('CSV card sign is explicitly invertible; commas and quotes supported', () => {
  const result=parseStatement('date,title,amount\n2026-12-23,"Netflix, assinatura",29.90','Cartão','csv',true);
  expect(result.transactions[0]).toMatchObject({amountCents:-2990,category:'Lazer'});
});
test('OFX SGML extracts FITID and avoids duplicate imports',()=>{
  const ofx='<OFX><CURDEF>BRL<BANKTRANLIST><STMTTRN><DTPOSTED>20261223000000[-3:BRT]<TRNAMT>-17.12<FITID>abc<NAME>Padaria</STMTTRN></BANKTRANLIST></OFX>';
  const first=parseStatement(ofx,'Conta 1','ofx').transactions;
  const second=parseStatement(ofx,'Conta 1','ofx').transactions;
  expect(first[0]).toMatchObject({date:'2026-12-23',amountCents:-1712,externalId:'abc'});
  expect(duplicateStatus(second[0],first)).toBe('exact');
  expect(mergeTransactions(first,second)).toHaveLength(1);
  expect(duplicateStatus(parseStatement(ofx,'Conta 2','ofx').transactions[0],first)).toBe('none');
  expect(()=>parseStatement(ofx.replace('BRL','USD'),'Conta 1','ofx')).toThrow();
});
test('identical no-ID rows are preserved as separate occurrences, reimport is deduped',()=>{
  const csv='data,descricao,valor\n2026-12-23,Padaria,-10.00\n2026-12-23,Padaria,-10.00';
  const batch=parseStatement(csv,'Conta','csv').transactions;
  expect(batch[0].key).not.toBe(batch[1].key);
  expect(mergeTransactions([],batch)).toHaveLength(2);
  expect(mergeTransactions(batch,batch)).toHaveLength(2);
  const changed=parseStatement(csv+'\n2026-12-23,Padaria,-10.00','Conta','csv').transactions;
  expect(duplicateStatus(changed[2],batch)).toBe('possible');
});
test('transfer suggestions not counted as consumption, all values in integer cents',()=>{
  expect(suggestCategory('Pix enviado',-10000)).toBe('Outros');
  expect(suggestCategory('Transferência entre minhas contas',-10000)).toBe('Transferência');
  const batch=parseStatement('data,descricao,valor\n2026-12-23,Salario,1000\n2026-12-23,Padaria,-15.90\n2026-12-23,Transferência entre contas,-100','Conta','csv').transactions;
  expect(totals(batch)).toEqual({income:100000,expense:1590,transfers:-10000});
});
