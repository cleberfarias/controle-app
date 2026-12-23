import React from 'react';
import {render,screen,fireEvent} from '@testing-library/react';
import {Payables} from './Payables';
import {useBankBills} from '../hooks/useBankBills';
function View({state}:{state:AppState}){const bank=useBankBills();return <Payables state={state} onOpenTab={jest.fn()} bank={bank}/>;}
import {AppState} from '../types';
const mockDb={auth:{getUser:async()=>({data:{user:{id:'owner'}},error:null})},from:()=>({select:()=>({eq:()=>({order:()=>({limit:async()=>({data:[{month:'2026-12',synced_at:'2026-12-23T18:00:00Z',accounts:[{id:'card',kind:'CREDIT',label:'Cartão teste',dueDate:'2027-01-10',billsAvailable:true,bills:[{dueDate:'2027-01-10',totalCents:15000,closingDate:'2026-12-30',minimumCents:1000}]}]}],error:null})})})})})};
jest.mock('../lib/supabase',()=>({getSupabaseClient:()=>mockDb}));
const state:AppState={mes:'2026-12',salario:0,beneficio:0,comissao:0,poupanca:0,investimento:0,fixas:[{id:1,nome:'Conta teste',valor:200,tipo:'fixa',venc:'dia 5',pagoMes:{}},{id:2,nome:'Conta paga',valor:100,tipo:'fixa',venc:'dia 7',pagoMes:{'2027-01':true}}],parcs:[],recs:[],fin:{banco:'',tipo:'',sistema:'SAC',valorFinanciado:0,prazo:0,inicio:'',jurosAnual:0,jurosMensal:0,parcelaInicial:0,seguroInicial:0,taxaAdmin:0,indiceCorrecao:'Nenhum'},finPagas:{},finAmorts:[]};
test('January shows bank bill separately and does not add it to planned pending total',async()=>{render(<View state={state}/>);fireEvent.change(screen.getByLabelText('Mês a pagar'),{target:{value:'2027-01'}});await screen.findAllByText('Cartão teste');expect(screen.getAllByText(/R\$\s*200,00/).length).toBeGreaterThan(0);expect(screen.getAllByText(/R\$\s*150,00/)[0]).toBeInTheDocument();expect(screen.queryByText('Conta paga')).not.toBeInTheDocument();fireEvent.click(screen.getByLabelText('Mostrar pagos'));expect(screen.getByText('Conta paga')).toBeInTheDocument();expect(screen.queryByText(/R\$\s*450,00/)).not.toBeInTheDocument();});

test('January linked bill replaces the manual value without counting it twice',async()=>{
 const linked={...state,parcs:[{id:3,nome:'Meu cartão',tipo:'dividida' as const,valorTotal:400,divisor:2,parcelaAtual:1,parcelasPagas:0,pagoMes:{},bankCardId:'card',bankLinkStart:'2027-01'}]};
 render(<View state={linked}/>);fireEvent.change(screen.getByLabelText('Mês a pagar'),{target:{value:'2027-01'}});
 await screen.findAllByText('Cartão teste');
 expect(screen.getAllByText(/R\$\s*275,00/).length).toBeGreaterThan(0);
 expect(screen.getByText(/Parcela\/compromisso · 10\/01\/2027 · fatura do banco/)).toBeInTheDocument();
 expect(screen.queryByText(/R\$\s*425,00/)).not.toBeInTheDocument();
});

test('marks payment for the selected month instead of the stored working month',()=>{
 const toggle=jest.fn();render(<Payables state={state} onOpenTab={jest.fn()} bank={{latest:null,loading:false,error:false,refresh:jest.fn()}} onTogglePaid={toggle}/>);
 fireEvent.change(screen.getByLabelText('Mês a pagar'),{target:{value:'2027-01'}});
 fireEvent.click(screen.getByRole('button',{name:'Marcar pago'}));
 expect(toggle).toHaveBeenCalledWith('fixas',1,true,'2027-01');
});
