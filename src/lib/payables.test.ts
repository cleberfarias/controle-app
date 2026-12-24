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

test('unverified balance never replaces the forecast; explicit bill preserves the manual split',()=>{
 const linked={...sample,parcs:[{...sample.parcs[0],valorTotal:600,divisor:2,bankCardId:'card',bankLinkStart:'2027-01'}]};
 const account={id:'card',label:'Test',kind:'CREDIT' as const,dueDate:'2027-01-10',balanceCents:35001,billsAvailable:true,bills:[] as {dueDate:string;closingDate:string|null;totalCents:number|null;minimumCents:number|null}[]};
 const bank={month:'2026-12',synced_at:'2026-12-23T18:00:00Z',accounts:[account]};
 const item=(m:string,data=bank)=>getPayables(linked,m,data).find(i=>i.key==='par-4');
 expect(item('2027-01')).toMatchObject({amountCents:30000,bankSource:'estimate',estimated:true,due:null});
 expect(item('2027-02')).toMatchObject({amountCents:30000,bankSource:'estimate'});
 expect(item('2027-01',{...bank,accounts:[{...account,balanceCents:45000}]})).toMatchObject({amountCents:30000,bankSource:'estimate'});
 expect(item('2027-01',{...bank,accounts:[{...account,bills:[{dueDate:'2027-01-10',closingDate:'2027-01-03',totalCents:48000,minimumCents:null}]}]})).toMatchObject({amountCents:24000,bankSource:'bank',estimated:false});
 expect(item('2027-01',{...bank,accounts:[{...account,balanceCents:0}]})).toMatchObject({amountCents:30000,bankSource:'estimate'});
 for(const date of [null,'2026-12-10','2027-01-99','2027-02-10']){
  expect(item('2027-01',{...bank,accounts:[{...account,dueDate:date as string}]})).toMatchObject({amountCents:30000,bankSource:'estimate'});
 }
 expect(item('2027-01',{...bank,accounts:[{...account,balanceCents:-100}]})).toMatchObject({bankSource:'estimate'});
 expect(linked.parcs[0].valorTotal).toBe(600);
});

test('a balance matching used credit must never become the amount due; a closed bill still wins',()=>{
 const linked={...sample,parcs:[{...sample.parcs[0],valorTotal:2000,divisor:1,bankCardId:'card',bankLinkStart:'2027-01'}]};
 const account={id:'card',label:'Test',kind:'CREDIT' as const,dueDate:'2027-01-10',balanceCents:123456,creditLimitCents:300000,availableCreditLimitCents:176544,billsAvailable:true,bills:[]};
 const bank={month:'2026-12',synced_at:'2026-12-24T12:00:00Z',accounts:[account]};
 expect(getPayables(linked,'2027-01',bank).find(i=>i.key==='par-4')).toMatchObject({amountCents:200000,bankSource:'estimate'});
 for(const limits of [{creditLimitCents:undefined,availableCreditLimitCents:undefined},{creditLimitCents:300000,availableCreditLimitCents:210000},{creditLimitCents:300000,availableCreditLimitCents:null}]){
  expect(getPayables(linked,'2027-01',{...bank,accounts:[{...account,...limits}]}).find(i=>i.key==='par-4')).toMatchObject({amountCents:200000,bankSource:'estimate'});
 }
 const final={...bank,accounts:[{...account,bills:[{dueDate:'2027-01-10',closingDate:null,totalCents:109876,minimumCents:null}]}]};
 expect(getPayables(linked,'2027-01',final).find(i=>i.key==='par-4')).toMatchObject({amountCents:109876,bankSource:'bank'});
});
