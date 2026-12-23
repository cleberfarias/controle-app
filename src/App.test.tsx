import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { AppContent } from './App';

test('opens the existing financial control and exposes the movements tab', async () => {
  render(<AppContent />);
  expect(screen.getByText('Controle Financeiro')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'Movimentações'}));
  expect(await screen.findByRole('heading',{name:'Importar extrato manual'})).toBeInTheDocument();
});

test('keeps working month across dashboard, commitments, report and budget without rewriting saved preference', async () => {
  const initial={mes:'2026-12',fixas:[
    {id:1,nome:'Conta futura',valor:50,tipo:'fixa',venc:'dia 5',mesInicio:'2027-02',pagoMes:{}},
    {id:2,nome:'Internet',valor:100,tipo:'fixa',venc:'dia 10',pagoMes:{}}
  ],parcs:[{id:3,nome:'Cartão teste',tipo:'dividida',valorTotal:100,divisor:3,parcelaAtual:1,parcelasPagas:0,pagoMes:{}}],recs:[{id:4,cliente:'Cliente teste',aPagar:150,p1:80,p2:20,recebidoMes:{}}]};
  localStorage.setItem('fcv3',JSON.stringify(initial));
  const view=render(<AppContent />);
  try{
    fireEvent.change(screen.getByLabelText('Mês a pagar'),{target:{value:'2027-02'}});
    expect(screen.getByText('Conta futura')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button',{name:'Contas fixas'}));
    await screen.findByRole('heading',{name:'Conta futura'});
    expect(screen.getByLabelText('Mês de trabalho')).toHaveValue('2027-02');
    expect(screen.getByRole('heading',{name:'Conta futura'})).toBeInTheDocument();
    expect(screen.getByText('Total previsto').parentElement).toHaveTextContent(/150,00/);
    expect(JSON.parse(localStorage.getItem('fcv3')!).mes).toBe('2026-12');
    fireEvent.click(screen.getByRole('button',{name:'Marcar Conta futura como paga'}));
    expect(JSON.parse(localStorage.getItem('fcv3')!).fixas[0].pagoMes).toEqual({'2027-02':true});
    fireEvent.click(screen.getByRole('button',{name:'Parceladas'}));
    await screen.findByRole('heading',{name:'Parceladas e divididas'});
    expect(screen.getByLabelText('Mês de trabalho')).toHaveValue('2027-02');
    fireEvent.click(screen.getByRole('button',{name:'Marcar Cartão teste como paga'}));
    expect(JSON.parse(localStorage.getItem('fcv3')!).parcs[0].pagoMes).toEqual({'2027-02':true});
    fireEvent.click(screen.getByRole('button',{name:'A receber'}));
    await screen.findByRole('heading',{name:'A receber'});
    fireEvent.click(screen.getByRole('button',{name:'Marcar Cliente teste como recebido'}));
    expect(JSON.parse(localStorage.getItem('fcv3')!).recs[0].recebidoMes).toEqual({'2027-02':true});
    fireEvent.click(screen.getByRole('button',{name:'Relatório'}));
    await screen.findByRole('heading',{name:'Relatório mensal'});
    expect(screen.getByText('2 de 3 contas marcadas como pagas')).toBeInTheDocument();
    expect(screen.getAllByText(/R\$\s*83,33/).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button',{name:'Editar orçamento'}));
    expect(screen.getByLabelText('Mês do orçamento')).toHaveValue('2027-02');
    fireEvent.change(screen.getByLabelText('Mês do orçamento'),{target:{value:'2027-03'}});
    expect(screen.getByLabelText('Mês de trabalho')).toHaveValue('2027-03');
    fireEvent.click(screen.getByRole('button',{name:'Visão geral'}));
    expect(await screen.findByLabelText('Mês a pagar')).toHaveValue('2027-03');
    expect(JSON.parse(localStorage.getItem('fcv3')!).mes).toBe('2026-12');
  }finally {view.unmount();localStorage.clear();}
});
