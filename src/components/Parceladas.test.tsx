import React from 'react';
import {render,screen,fireEvent,within} from '@testing-library/react';
import {Parceladas} from './Parceladas';
import {Parcelada} from '../types';
import {BankBills} from '../lib/bankBills';
const first:Parcelada={id:1,nome:'Cartão A',tipo:'dividida',valorTotal:400,divisor:2,parcelaAtual:1,parcelasPagas:0,pagoMes:{},bankCardId:'a',bankLinkStart:'2027-01'};
const second:Parcelada={...first,id:2,nome:'Cartão B',bankCardId:undefined};
const bank:BankBills={latest:{month:'2026-12',synced_at:'2026-12-23T18:00:00Z',accounts:[{id:'a',label:'Banco A',kind:'CREDIT',dueDate:'2027-01-10',billsAvailable:true,bills:[{dueDate:'2027-01-10',totalCents:60000,minimumCents:null,closingDate:null}]},{id:'b',label:'Banco B',kind:'CREDIT',dueDate:null,billsAvailable:false,bills:[]}]},loading:false,error:false,refresh:jest.fn()};
test('renders automatic bill with manual estimate preserved, disallows duplicate card and links once selected',()=>{
 const link=jest.fn();
 render(<Parceladas parcs={[first,second]} mes="2027-01" addParc={jest.fn()} removeParc={jest.fn()} updateParc={jest.fn()} toggleParcPago={jest.fn()} bank={bank} linkParcCard={link}/>);
 expect(screen.queryByLabelText('Estimativa de Cartão A')).not.toBeInTheDocument();
 fireEvent.click(screen.getByRole('button',{name:'Editar Cartão A'}));
 expect(screen.getByLabelText('Estimativa de Cartão A')).toHaveValue(400);
 expect(screen.getByText(/R\$\s*600,00/)).toBeInTheDocument();
 fireEvent.click(screen.getByRole('button',{name:'Editar Cartão B'}));
 expect(screen.queryByLabelText('Estimativa de Cartão A')).not.toBeInTheDocument();
 const selector=screen.getByLabelText('Fonte da fatura de Cartão B');
 expect(within(selector).getByRole('option',{name:'Banco A'})).toBeDisabled();
 fireEvent.change(selector,{target:{value:'b'}});
 expect(link).toHaveBeenCalledWith(2,'b','2027-01');
});

test('keeps manual payment directly available without opening an editor',()=>{const toggle=jest.fn();render(<Parceladas parcs={[first]} mes="2027-01" addParc={jest.fn()} removeParc={jest.fn()} updateParc={jest.fn()} toggleParcPago={toggle} bank={bank} linkParcCard={jest.fn()}/>);fireEvent.click(screen.getByRole('button',{name:'Marcar Cartão A como paga'}));expect(toggle).toHaveBeenCalledWith(1,true);expect(screen.queryByLabelText('Estimativa de Cartão A')).not.toBeInTheDocument();});
test('keeps completed accounts accessible without crowding the active list',()=>{
 const done={...second,tipo:'parcelada' as const,parcelaAtual:2,parcelasPagas:2};
 render(<Parceladas parcs={[first,done]} mes="2027-01" addParc={jest.fn()} removeParc={jest.fn()} updateParc={jest.fn()} toggleParcPago={jest.fn()} bank={bank} linkParcCard={jest.fn()}/>);
 expect(screen.queryByText('Cartão B')).not.toBeInTheDocument();
 fireEvent.click(screen.getByRole('button',{name:'Mostrar 1 quitada(s)'}));
 expect(screen.getByText('Cartão B')).toBeInTheDocument();
 expect(screen.getByText('Quitada')).toBeInTheDocument();
});

test('displays an unverified card balance as reference, never as the invoice or divided share',()=>{
 const open:BankBills={...bank,latest:{...bank.latest!,accounts:[{...bank.latest!.accounts[0],balanceCents:80000,bills:[]}]}};
 const props={parcs:[first],mes:'2027-01',addParc:jest.fn(),removeParc:jest.fn(),updateParc:jest.fn(),toggleParcPago:jest.fn(),bank:open,linkParcCard:jest.fn()};
 const {rerender}=render(<Parceladas {...props}/>);
 expect(screen.getByText('Estimativa · aguardando fatura')).toBeInTheDocument();
 expect(within(screen.getByText('Minha parte').parentElement!).getByText(/R\$\s*200,00/)).toBeInTheDocument();
 expect(screen.getByText('Saldo informado pelo banco (não confirmado como fatura)')).toBeInTheDocument();
 expect(screen.getByText(/R\$\s*800,00/)).toBeInTheDocument();
 expect(screen.getByText('Venc. informado: 10/01/2027')).toBeInTheDocument();
 rerender(<Parceladas {...props} mes="2027-02"/>);
 expect(screen.getByText('Estimativa · aguardando fatura')).toBeInTheDocument();
 expect(screen.getByText('Saldo de referência; não somado novamente ao mês.')).toBeInTheDocument();
});

test('labels used credit separately and retains estimate when open bill is ambiguous',()=>{
 const uncertain:BankBills={...bank,latest:{...bank.latest!,accounts:[{...bank.latest!.accounts[0],balanceCents:123456,creditLimitCents:300000,availableCreditLimitCents:176544,bills:[]}]}};
 render(<Parceladas parcs={[first]} mes="2027-01" addParc={jest.fn()} removeParc={jest.fn()} updateParc={jest.fn()} toggleParcPago={jest.fn()} bank={uncertain} linkParcCard={jest.fn()}/>);
 expect(screen.getByText('Limite utilizado (não é a fatura)')).toBeInTheDocument();
 expect(screen.getByText('Estimativa · aguardando fatura')).toBeInTheDocument();
 expect(screen.queryByText('Fatura em aberto · pode mudar')).not.toBeInTheDocument();
});

test('pending purchases are accessible separately from the payable estimate',()=>{
 const pending:BankBills={...bank,latest:{...bank.latest!,accounts:[{...bank.latest!.accounts[0],bills:[],pendingCoverage:{from:'2026-11',to:'2027-01',complete:true},pendingCardTransactions:[{id:'fixture',accountId:'a',account:'Banco A',kind:'CREDIT',date:'2027-01-12',description:'Compra fictícia',amountCents:-12345,billPayment:false,status:'PENDING',installment:{current:2,total:4}}]}]}};
 render(<Parceladas parcs={[first]} mes="2027-01" addParc={jest.fn()} removeParc={jest.fn()} updateParc={jest.fn()} toggleParcPago={jest.fn()} bank={pending} linkParcCard={jest.fn()}/>);
 expect(screen.getByText(/Compras pendentes: R\$\s*123,45/)).toBeInTheDocument();
 expect(screen.getByText('Estimativa · aguardando fatura')).toBeInTheDocument();
 expect(screen.getByText('Compra fictícia')).toBeInTheDocument();
 expect(screen.getByText(/Parcela 2\/4/)).toBeInTheDocument();
});
