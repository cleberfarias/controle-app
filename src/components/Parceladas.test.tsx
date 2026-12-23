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
 expect(screen.getByLabelText('Estimativa de Cartão A')).toHaveValue(400);
 expect(screen.getByText(/R\$\s*600,00/)).toBeInTheDocument();
 const selector=screen.getByLabelText('Fonte da fatura de Cartão B');
 expect(within(selector).getByRole('option',{name:'Banco A'})).toBeDisabled();
 fireEvent.change(selector,{target:{value:'b'}});
 expect(link).toHaveBeenCalledWith(2,'b','2027-01');
});
