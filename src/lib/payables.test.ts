import {defaultPlanningMonth,dueDate,getPayables,payablesTotals} from './payables';
import {AppState} from '../types';
const sample:AppState={mes:'2026-12',salario:0,beneficio:0,comissao:0,poupanca:0,investimento:0,fixas:[{id:1,nome:'Luz',valor:100,tipo:'variavel',venc:'dia 5',mesInicio:'2026-01',pagoMes:{}},{id:2,nome:'Água',valor:50,tipo:'fixa',venc:'dia 10',pagoMes:{'2027-01':true}},{id:3,nome:'Futura',valor:999,tipo:'fixa',venc:'15',mesInicio:'2027-02',pagoMes:{}}],parcs:[{id:4,nome:'Notebook',tipo:'parcelada',valorTotal:600,divisor:6,parcelaAtual:6,parcelasPagas:1,pagoMes:{'2026-12':true}},{id:5,nome:'Encerrada',tipo:'parcelada',valorTotal:10,divisor:1,parcelaAtual:1,parcelasPagas:1,pagoMes:{}}],recs:[],fin:{banco:'Teste',tipo:'Teste',sistema:'PRICE',valorFinanciado:1000,prazo:12,inicio:'2026-09',jurosAnual:12,jurosMensal:1,parcelaInicial:80,seguroInicial:5,taxaAdmin:2,indiceCorrecao:'Nenhum'},finPagas:{},finAmorts:[]};
test('planning defaults to next month late in the month; handles January rollover',()=>{expect(defaultPlanningMonth(new Date(2026,11,23))).toBe('2027-01');expect(defaultPlanningMonth(new Date(2027,0,3))).toBe('2027-01');expect(dueDate('2027-02','dia 31')).toBe('2027-02-28');});
test('includes only active fixed and installment commitments, excludes simulation and paid amount',()=>{const items=getPayables(sample,'2027-01');expect(items.map(i=>i.label)).toEqual(expect.arrayContaining(['Luz','Água','Notebook']));expect(items).toHaveLength(3);expect(items.find(i=>i.label==='Luz')?.due).toBe('2027-01-05');expect(payablesTotals(items)).toEqual({planned:25000,paid:5000,pending:20000});});
test('PRICE and SAC financing simulations never affect total',()=>{const a=payablesTotals(getPayables(sample,'2027-01'));const b=payablesTotals(getPayables({...sample,fin:{...sample.fin,sistema:'SAC',valorFinanciado:987654321}},'2027-01'));expect(a).toEqual(b);expect(a.planned).toBe(25000);});

test('linked card replaces only its due month and preserves divisor, paid state and manual estimate',()=>{
 const linked={...sample,parcs:[{...sample.parcs[0],valorTotal:600,divisor:2,bankCardId:'card',bankLinkStart:'2027-01'}]};
 const bank={month:'2026-12',synced_at:'2026-12-23T18:00:00Z',accounts:[{id:'card',label:'Test',kind:'CREDIT' as const,dueDate:'2027-01-10',billsAvailable:true,bills:[{dueDate:'2027-01-10',closingDate:null,totalCents:80001,minimumCents:1000}]}]};
 const item=(month:string,data=bank)=>getPayables(linked,month,data).find(x=>x.key==='par-4');
 expect(item('2027-01')).toMatchObject({amountCents:40001,due:'2027-01-10',bankSource:'bank',paid:false});
 expect(item('2027-02')).toMatchObject({amountCents:30000,bankSource:'estimate'});
 expect(item('2026-12')).toMatchObject({amountCents:30000,bankSource:'manual',paid:true});
 expect(item('2027-01',{...bank,accounts:[]})).toMatchObject({amountCents:30000,bankSource:'estimate'});
 expect(linked.parcs[0].valorTotal).toBe(600);
 const changed={...bank,accounts:[{...bank.accounts[0],bills:[{...bank.accounts[0].bills[0],totalCents:20000}]}]};
 expect(item('2027-01',changed)?.amountCents).toBe(10000);
 const zero={...bank,accounts:[{...bank.accounts[0],bills:[{...bank.accounts[0].bills[0],totalCents:0}]}]};
 expect(item('2027-01',zero)).toMatchObject({amountCents:0,bankSource:'bank'});
});
