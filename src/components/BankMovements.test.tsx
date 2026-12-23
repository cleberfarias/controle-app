import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
const mockGetSession=jest.fn();const mockGetUser=jest.fn();const mockSignIn=jest.fn();const mockSignOut=jest.fn();const mockSelect=jest.fn();let mockListener:any;
const mockUnsubscribe=jest.fn();
jest.mock('../lib/supabase',()=>({getSupabaseClient:()=>mockDb}));
const mockDb={auth:{getSession:mockGetSession,getUser:mockGetUser,signInWithPassword:mockSignIn,signOut:mockSignOut,onAuthStateChange: (fn:any)=>{mockListener=fn;return {data:{subscription:{unsubscribe:mockUnsubscribe}}};}},from:()=>({select:mockSelect})};
const { BankMovements }=require('./BankMovements');
const session={user:{id:'owner-1'}};
beforeEach(()=>{jest.clearAllMocks();mockGetSession.mockResolvedValue({data:{session:null}});mockGetUser.mockResolvedValue({data:{user:session.user},error:null});mockSignIn.mockResolvedValue({error:null});mockSignOut.mockResolvedValue({error:null});mockSelect.mockReturnValue({eq:()=>({eq:()=>({maybeSingle:async()=>({data:{month:'2026-12',synced_at:new Date().toISOString(),accounts:[{id:'card',label:'Cartão fictício',kind:'CREDIT',balanceCents:12500,creditLimitCents:100000,availableCreditLimitCents:87500,dueDate:null,closingDate:null,billsAvailable:false,bills:[]}],transactions:[{id:'tx',accountId:'acc',account:'Banco Teste',date:'2026-12-01',description:'Compra fictícia',amountCents:-100,billPayment:false,kind:'BANK'}]},error:null})})})});});
test('does not query snapshots before login',async()=>{render(<BankMovements/>);await screen.findByText('Entre na sua conta para consultar extratos.');expect(mockSelect).not.toHaveBeenCalled();expect(screen.queryByText('Compra fictícia')).not.toBeInTheDocument();});
test('authenticated user sees snapshot',async()=>{mockGetSession.mockResolvedValue({data:{session}});render(<BankMovements/>);await screen.findByText('Compra fictícia');expect(screen.getByText('Cartão fictício')).toBeInTheDocument();expect(screen.getByText('Limite disponível')).toBeInTheDocument();expect(mockGetUser).toHaveBeenCalled();});
test('an unverified user never queries financial rows',async()=>{mockGetSession.mockResolvedValue({data:{session}});mockGetUser.mockResolvedValue({data:{user:{id:'other'}},error:null});render(<BankMovements/>);await screen.findByRole('alert');expect(mockSelect).not.toHaveBeenCalled();});

test('search and type filters affect rows without altering month totals',async()=>{
  mockGetSession.mockResolvedValue({data:{session}});
  render(<BankMovements/>);
  await screen.findByText('Compra fictícia');
  expect(screen.getByText('1 de 1 movimentações')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Buscar movimentação'),{target:{value:'compra ficticia'}});
  expect(screen.getByText('Compra fictícia')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Tipo'),{target:{value:'CREDIT'}});
  expect(screen.queryByText('Compra fictícia')).not.toBeInTheDocument();
  expect(screen.getByText('Débitos em conta').parentElement).toHaveTextContent(/1,00/);
  fireEvent.click(screen.getByRole('button',{name:'Limpar filtros'}));
  expect(screen.getByText('Compra fictícia')).toBeInTheDocument();
});
test('family statement labels and totals remain separate from personal bank totals',async()=>{
  mockGetSession.mockResolvedValue({data:{session}});
  const stamp=new Date().toISOString();
  mockSelect.mockReturnValue({eq:()=>({eq:()=>({maybeSingle:async()=>({data:{
    month:'2026-12',synced_at:stamp,family_synced_at:stamp,family_active:true,accounts:[],transactions:[
      {id:'1',accountId:'a',account:'Pessoal',date:'2026-12-01',description:'Débito pessoal',amountCents:-1000,kind:'CREDIT',billPayment:false},
      {id:'2',accountId:'family:b',account:'Familiar · C6',date:'2026-12-01',description:'Débito familiar',amountCents:-2000,kind:'CREDIT',billPayment:false}
    ]},error:null})})})});
  render(<BankMovements/>);
  await screen.findByText('Débito familiar');
  expect(screen.getByText('C6 familiar · compartilhamento separado')).toBeInTheDocument();
  const cards=screen.getAllByText('Débitos no cartão');
  expect(cards[0].parentElement).toHaveTextContent(/10,00/);
  expect(cards[1].parentElement).toHaveTextContent(/20,00/);
  expect(screen.getByRole('button',{name:'Desativar compartilhamento familiar'})).toBeInTheDocument();
});
