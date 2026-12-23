import React from 'react';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { ContasFixas } from './ContasFixas';
import { ContaFixa } from '../types';

const first: ContaFixa = { id: 1, nome: 'Seguro', valor: 100, tipo: 'fixa', venc: 'dia 10', pagoMes: { '2027-01': true } };
const second: ContaFixa = { id: 2, nome: 'Água', valor: 45.50, tipo: 'variavel', venc: 'dia 31', pagoMes: {} };
const future: ContaFixa = { ...first, id: 3, nome: 'Academia', valor: 500, mesInicio: '2027-02' };
const defaults = { fixas: [first, second, future], mes: '2027-01', addFixa: jest.fn(), removeFixa: jest.fn(), updateFixa: jest.fn(), toggleFixaPago: jest.fn() };

test('shows active monthly totals and hides future bills from totals and initial ledger', () => {
  render(<ContasFixas {...defaults} />);
  expect(screen.getByText('Total previsto').parentElement).toHaveTextContent(/145,50/);
  expect(screen.getByText('Falta pagar').parentElement).toHaveTextContent(/45,50/);
  expect(screen.getByText('1 de 2 contas marcadas como pagas').parentElement).toHaveTextContent(/100,00/);
  expect(screen.getByText('31/01/2027')).toBeInTheDocument();
  expect(screen.queryByText('Academia')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Mostrar 1 conta(s) futura(s)' }));
  expect(screen.getByText('Academia')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Marcar Academia como paga' })).not.toBeInTheDocument();
  expect(screen.getByText('Total previsto').parentElement).toHaveTextContent(/145,50/);
});

test('keeps editing explicit and monthly payment independently accessible', () => {
  const toggle = jest.fn(), update = jest.fn();
  render(<ContasFixas {...defaults} toggleFixaPago={toggle} updateFixa={update} />);
  expect(screen.queryByLabelText('Valor mensal de Seguro')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Editar Seguro' }));
  expect(screen.getByLabelText('Valor mensal de Seguro')).toHaveValue(100);
  fireEvent.click(screen.getByRole('button', { name: 'Editar Água' }));
  expect(screen.queryByLabelText('Valor mensal de Seguro')).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Valor mensal de Água'), { target: { value: '55.50' } });
  expect(update).toHaveBeenCalledWith(2, 'valor', 55.5);
  fireEvent.click(screen.getByRole('button', { name: 'Marcar Água como paga' }));
  fireEvent.click(screen.getByRole('button', { name: 'Desmarcar pagamento de Seguro' }));
  expect(toggle).toHaveBeenCalledWith(2, true, '2027-01');
  expect(toggle).toHaveBeenCalledWith(1, false, '2027-01');
});

test('labels unfilled amounts without presenting them as known zero bills', () => {
  render(<ContasFixas {...defaults} fixas={[{ ...first, valor: 0 }]} />);
  expect(screen.getByText('Não informado')).toBeInTheDocument();
  expect(screen.getByText(/1 conta sem valor informado/)).toBeInTheDocument();
});

test('opens new account editor and requires confirmation to remove a record', () => {
  const remove = jest.fn(), add = jest.fn();
  const view = render(<ContasFixas {...defaults} removeFixa={remove} addFixa={add}/>);
  fireEvent.click(screen.getByRole('button', { name: 'Adicionar' }));
  expect(add).toHaveBeenCalled();
  view.rerender(<ContasFixas {...defaults} fixas={[...defaults.fixas, { ...first, id: 4, nome: '', pagoMes: {}, valor: 0 }]} removeFixa={remove} addFixa={add}/>);
  const article = screen.getByRole('heading', { name: 'Nova conta' }).closest('article')!;
  expect(within(article).getByLabelText('Nome')).toHaveFocus();
  const confirm = jest.spyOn(window, 'confirm').mockReturnValue(false);
  fireEvent.click(within(article).getByRole('button', { name: 'Excluir conta' }));
  expect(remove).not.toHaveBeenCalled();
  confirm.mockReturnValue(true);
  fireEvent.click(within(article).getByRole('button', { name: 'Excluir conta' }));
  expect(remove).toHaveBeenCalledWith(4);
  confirm.mockRestore();
});
