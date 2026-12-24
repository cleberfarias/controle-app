import React from 'react';
import {render,screen,within} from '@testing-library/react';
import {CardLimits} from './CardLimits';
import {BankBills,BillAccount,BillSnapshot} from '../lib/bankBills';
const now=new Date('2026-12-23T17:00:00Z');
const fresh='2026-12-23T13:00:00Z';
const stale='2026-12-22T13:00:00Z';
const card=(id:string,label:string,total:number|null,available:number|null):BillAccount=>({id,label,kind:'CREDIT',creditLimitCents:total,availableCreditLimitCents:available,billsAvailable:false,bills:[],dueDate:null});
const latest=(accounts:BillAccount[], extra:Partial<BillSnapshot>={}):BillSnapshot=>({month:'2026-12',synced_at:fresh,primary_synced_at:fresh,family_synced_at:fresh,primary_provider_synced_at:fresh,family_provider_synced_at:fresh,family_active:true,accounts,...extra});
const bank=(snapshot:BillSnapshot|null,extra:Partial<BankBills>={}):BankBills=>({latest:snapshot,loading:false,error:false,refresh:jest.fn(),...extra});
test('sorts urgent cards first, includes exact threshold, over-limit and separates family',()=>{
 render(<CardLimits now={now} bank={bank(latest([card('a','Saudável',10000,5000),card('b','Limite exato',10000,2000),card('c','Acima do limite',10000,-1500),card('family:x','Familiar · C6 Bank · Cartão',10000,9000)]))}/>);
 const articles=screen.getAllByRole('article');
 expect(within(articles[0]).getByText('Acima do limite')).toBeInTheDocument();
 expect(within(articles[0]).getByText('Limite excedido')).toBeInTheDocument();
 expect(within(articles[0]).getByRole('progressbar')).toHaveAttribute('aria-valuenow','100');
 expect(within(articles[0]).getByRole('progressbar')).toHaveAttribute('aria-valuetext','115,0% utilizado');
 expect(within(articles[1]).getByText('Limite baixo')).toBeInTheDocument();
 expect(within(articles[1]).getByText('20,0% livre')).toBeInTheDocument();
 expect(within(articles[2]).queryByText('Limite baixo')).not.toBeInTheDocument();
 expect(within(articles[3]).getByText('C6 Bank · Cartão')).toBeInTheDocument();
 expect(screen.getByText('Familiar · C6')).toBeInTheDocument();
 expect(screen.getByText(/Não entram nos avisos pessoais/)).toBeInTheDocument();
 expect(screen.getByText(/3 cartões · 2 com limite baixo/)).toBeInTheDocument();
});
test('unknown and inconsistent limit combinations never get a usage bar or false safety',()=>{
 render(<CardLimits now={now} bank={bank(latest([card('a','Sem limite',null,0),card('b','Sem disponível',10000,null),card('c','Maior que total',10000,20000),card('d','Zero',0,0)]))}/>);
 expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
 expect(screen.getAllByText('Dados incompletos')).toHaveLength(4);
 expect(screen.getAllByText('Não calculado')).toHaveLength(4);
 expect(screen.queryByText(/Limite baixo$/)).not.toBeInTheDocument();
});
test('stale personal data warns without marking current low, while fresh family is independent',()=>{
 render(<CardLimits now={now} bank={bank(latest([card('a','Pessoal antigo',10000,500),card('family:x','Familiar · C6',10000,1500)],{primary_provider_synced_at:stale}))}/>);
 expect(screen.getByText(/Último registro: Limite baixo/)).toBeInTheDocument();
 expect(screen.getByRole('progressbar',{name:'Limite utilizado: Pessoal antigo'})).toHaveAttribute('aria-valuetext','95,0% utilizado na última importação');
 expect(screen.getByRole('progressbar',{name:'Limite utilizado: C6'})).toHaveAttribute('aria-valuetext','85,0% utilizado');
 expect(screen.getByText(/Atualização de hoje não confirmada/)).toBeInTheDocument();
 expect(screen.getByText('Atualização de hoje confirmada')).toBeInTheDocument();
});
test('unknown provider timestamp is not freshness and no family room without consent',()=>{
 render(<CardLimits now={now} bank={bank(latest([card('a','Pessoal',10000,100),card('family:x','Familiar · C6',10000,100)],{primary_provider_synced_at:null,family_active:false}))}/>);
 expect(screen.getByText(/Dados do banco: Não informado/)).toBeInTheDocument();
 expect(screen.queryByText('Familiar · C6')).not.toBeInTheDocument();
 expect(screen.getAllByRole('article')).toHaveLength(1);
});
test('empty, loading and error states remain explicit',()=>{
 const {rerender}=render(<CardLimits bank={bank(null,{loading:true})}/>);
 expect(screen.getByRole('status')).toHaveTextContent('Consultando cartões');
 rerender(<CardLimits bank={bank(null,{error:true})}/>);
 expect(screen.getByRole('alert')).toHaveTextContent('Não foi possível consultar os limites');
 rerender(<CardLimits bank={bank(null)}/>);
 expect(screen.getByText(/Ainda não há dados importados/)).toBeInTheDocument();
});
