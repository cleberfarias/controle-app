import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import App from './App';

test('opens the existing financial control and exposes the movements tab', async () => {
  render(<App />);
  expect(screen.getByText('Controle Financeiro')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'Movimentações'}));
  expect(await screen.findByRole('heading',{name:'Extratos e cartões'})).toBeInTheDocument();
});
