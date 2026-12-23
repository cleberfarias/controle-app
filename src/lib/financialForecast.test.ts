import {forecastPlan,manualEnd,observedEnd,shiftMonth} from './financialForecast';
import {AppState,Parcelada} from '../types';
import {BankTransaction} from './purchaseInstallments';
const p:Parcelada={id:1,nome:'Compra',tipo:'parcelada',valorTotal:200,divisor:1,parcelaAtual:3,parcelasPagas:1,pagoMes:{}};
const state:AppState={mes:'2027-01',salario:0,beneficio:0,comissao:0,poupanca:0,investimento:0,fixas:[{id:2,nome:'Luz',tipo:'fixa',valor:100,venc:'5',pagoMes:{}}],parcs:[p],recs:[],fin:{banco:'',tipo:'',sistema:'PRICE',valorFinanciado:100000,prazo:300,inicio:'2026-01',jurosAnual:10,jurosMensal:1,parcelaInicial:1000,seguroInicial:0,taxaAdmin:0,indiceCorrecao:'Nenhum'},finPagas:{},finAmorts:[]};
test('forecast decreases on assumed monthly payments without mutating data or including financing',()=>{
 expect(forecastPlan(state,'2027-01',null,3)).toEqual([{month:'2027-01',fixed:10000,parcels:20000,total:30000},{month:'2027-02',fixed:10000,parcels:20000,total:30000},{month:'2027-03',fixed:10000,parcels:0,total:10000}]);
 expect(p.pagoMes).toEqual({});
 expect(manualEnd(p,'2027-01')).toBe('2027-02');
 expect(manualEnd({...p,mesInicio:'2027-03'},'2027-01')).toBe('2027-04');
 expect(manualEnd({...p,tipo:'dividida'},'2027-01')).toBeNull();
});
test('uses latest identified posting projection, never sums duplicate observations',()=>{
 const row:BankTransaction={id:'1',accountId:'card',account:'test',date:'2026-11-10',description:'test',amountCents:-5000,billPayment:false,kind:'CREDIT',installment:{current:1,total:5}};
 expect(observedEnd([row,{...row,id:'2',date:'2026-12-10',installment:{current:2,total:5}}],'card')).toBe('2027-03');
 expect(observedEnd([row],'other')).toBeNull();
 expect(shiftMonth('2026-12',1)).toBe('2027-01');
});
