import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { TextDecoder, TextEncoder } from 'util';
import { Transactions } from './Transactions';

beforeAll(()=>{Object.defineProperty(window,'TextDecoder',{value:TextDecoder,configurable:true});});
beforeEach(()=>localStorage.clear());
function csvFile(){
  const file=new File(['ignored'],'extrato.csv',{type:'text/csv'});
  Object.defineProperty(file,'arrayBuffer',{value:async()=>new TextEncoder().encode('data,descricao,valor,id\n2026-12-23,Padaria,-15.90,A\n2026-12-23,Salario,1000.00,B').buffer});
  return file;
}
test('imports only confirmed transactions, preserves old data, and blocks duplicate reimport',async()=>{
  localStorage.setItem('fcv3','existing-synthetic-state');
  const {unmount}=render(<Transactions/>);
  expect(screen.getByRole('button',{name:'Abrir importação manual'})).toHaveAttribute('aria-expanded','false');
  fireEvent.click(screen.getByRole('button',{name:'Abrir importação manual'}));
  fireEvent.change(screen.getByLabelText('Conta ou cartão'),{target:{value:'Conta teste'}});
  fireEvent.change(screen.getByLabelText('Arquivo OFX ou CSV'),{target:{files:[csvFile()]}});
  expect(await screen.findByText('Revise antes de importar')).toBeInTheDocument();
  expect(localStorage.getItem('controle-transactions-v1')).toBeNull();
  fireEvent.change(screen.getByLabelText('Categoria de Padaria'),{target:{value:'Compras'}});
  fireEvent.click(screen.getByRole('button',{name:'Confirmar 2 lançamento(s)'}));
  expect(screen.getByText('2 lançamento(s) importado(s).')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'Recolher importação manual'}));
  expect(screen.getByText('2 lançamento(s) importado(s).')).toBeVisible();
  expect(localStorage.getItem('fcv3')).toBe('existing-synthetic-state');
  expect(JSON.parse(localStorage.getItem('controle-transactions-v1')!)).toHaveLength(2);
  expect(screen.getByLabelText('Categoria salva de Padaria')).toHaveValue('Compras');
  fireEvent.change(screen.getByLabelText('Buscar lançamentos manuais'),{target:{value:'salario'}});
  expect(screen.queryByLabelText('Categoria salva de Padaria')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'Limpar filtros'}));
  expect(screen.getByLabelText('Categoria salva de Padaria')).toBeInTheDocument();
  unmount();render(<Transactions/>);
  fireEvent.click(screen.getByRole('button',{name:'Abrir importação manual'}));
  expect(screen.getByLabelText('Categoria salva de Padaria')).toHaveValue('Compras');
  fireEvent.change(screen.getByLabelText('Conta ou cartão'),{target:{value:'Conta teste'}});
  fireEvent.change(screen.getByLabelText('Arquivo OFX ou CSV'),{target:{files:[csvFile()]}});
  expect(await screen.findByText('Revise antes de importar')).toBeInTheDocument();
  expect(screen.getByRole('button',{name:'Confirmar 0 lançamento(s)'})).toBeDisabled();
  expect(screen.getAllByText('Já importado ou ID repetido')).toHaveLength(2);
});
test('malformed storage is not overwritten',()=>{
  localStorage.setItem('controle-transactions-v1','invalid');
  render(<Transactions/>);
  expect(screen.getByRole('alert')).toBeInTheDocument();
  expect(screen.getByLabelText('Arquivo OFX ou CSV')).toBeDisabled();
  expect(localStorage.getItem('controle-transactions-v1')).toBe('invalid');
});
