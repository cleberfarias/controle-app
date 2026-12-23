import React from 'react';
import {render,screen,fireEvent,waitFor} from '@testing-library/react';
import {DailyDigest} from './DailyDigest';
import {BankBills} from '../lib/bankBills';
import {previousDay} from '../lib/dailySummary';
import * as client from '../lib/pushClient';

jest.mock('../lib/pushClient',()=>({supportsPush:jest.fn(),preparePush:jest.fn(),pushRequest:jest.fn(),keyBytes:jest.fn()}));
const bank:BankBills={latest:null,loading:false,error:false,refresh:jest.fn()};
const day=previousDay();
function fixture():BankBills{
 return {...bank,latest:{month:day.slice(0,7),synced_at:new Date().toISOString(),accounts:[],transactions:[
  {id:'1',accountId:'a',account:'Teste',date:day,description:'Entrada',amountCents:10000,kind:'BANK',billPayment:false},
  {id:'2',accountId:'a',account:'Teste',date:day,description:'Saída',amountCents:-2500,kind:'BANK',billPayment:false},
  {id:'3',accountId:'a',account:'Teste',date:day,description:'Pagamento de fatura',amountCents:-5000,kind:'BANK',billPayment:true},
  {id:'4',accountId:'b',account:'Teste',date:day,description:'Compra',amountCents:-1500,kind:'CREDIT',billPayment:false}
 ]}};
}
beforeEach(()=>{jest.clearAllMocks();});
test('daily summary separates movements and avoids counting bill payments as new expense',()=>{
 (client.supportsPush as jest.Mock).mockReturnValue(false);
 render(<DailyDigest bank={fixture()}/>);
 expect(screen.getByText('Entradas em conta').parentElement).toHaveTextContent(/100,00/);
 expect(screen.getByText('Saídas sem faturas').parentElement).toHaveTextContent(/25,00/);
 expect(screen.getByText('Compras no cartão').parentElement).toHaveTextContent(/15,00/);
 expect(screen.getByText('Movimento líquido em conta').parentElement).toHaveTextContent(/25,00/);
 fireEvent.click(screen.getByRole('button',{name:'Notificações diárias'}));
 expect(screen.getByText(/Adicionar à Tela de Início/)).toBeInTheDocument();
 expect(client.preparePush).not.toHaveBeenCalled();
});
test('does not present missing import as zero or subscribe automatically',()=>{
 (client.supportsPush as jest.Mock).mockReturnValue(true);
 render(<DailyDigest bank={bank}/>);
 expect(screen.getByText(/Nenhum valor será presumido/)).toBeInTheDocument();
 expect(client.preparePush).not.toHaveBeenCalled();
});
test('only activates after user action and hides amounts by default',async()=>{
 const fakeSub={toJSON:()=>({})};
 const reg={pushManager:{getSubscription:jest.fn().mockResolvedValueOnce(null).mockResolvedValue(fakeSub),subscribe:jest.fn().mockResolvedValue(fakeSub)}};
 (client.supportsPush as jest.Mock).mockReturnValue(true);
 (client.preparePush as jest.Mock).mockResolvedValue(reg);
 (client.keyBytes as jest.Mock).mockReturnValue(new Uint8Array(65));
 (client.pushRequest as jest.Mock).mockResolvedValueOnce({publicKey:'key'}).mockResolvedValue({enabled:true,showValues:false});
 const notification=Object.getOwnPropertyDescriptor(window,'Notification');
 Object.defineProperty(window,'Notification',{configurable:true,value:{requestPermission:jest.fn().mockResolvedValue('granted')}});
 try{
  render(<DailyDigest bank={fixture()}/>);
  fireEvent.click(screen.getByRole('button',{name:'Notificações diárias'}));
  await waitFor(()=>expect(screen.getByRole('button',{name:'Ativar neste aparelho'})).toBeEnabled());
  expect(screen.getByRole('checkbox')).not.toBeChecked();
  expect(window.Notification.requestPermission).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button',{name:'Ativar neste aparelho'}));
  await screen.findByText('Notificações ativadas neste aparelho.');
  expect(client.pushRequest).toHaveBeenCalledWith({action:'enable',subscription:fakeSub,showValues:false});
 }finally{if(notification)Object.defineProperty(window,'Notification',notification);else delete (window as any).Notification;}
});
test('shared C6 charges never leak into the personal notification summary',()=>{
 (client.supportsPush as jest.Mock).mockReturnValue(false);
 const data=fixture();
 data.latest={...data.latest!,family_active:true,transactions:[...data.latest!.transactions!,{id:'family-1',accountId:'family:card',account:'C6 familiar',date:day,description:'Compra familiar',amountCents:-99999,kind:'CREDIT',billPayment:false}]};
 render(<DailyDigest bank={data}/>);
 expect(screen.getByText('Compras no cartão').parentElement).toHaveTextContent(/15,00/);
 expect(screen.queryByText(/999,99/)).not.toBeInTheDocument();
});

test('fresh collection and unconfirmed source shows a partial-data warning',()=>{
 (client.supportsPush as jest.Mock).mockReturnValue(false);
 const data=fixture();data.latest={...data.latest!,primary_provider_synced_at:null};
 render(<DailyDigest bank={data}/>);
 expect(screen.getByText(/valores importados podem estar incompletos/)).toBeInTheDocument();
});
