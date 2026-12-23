import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { Recebiveis } from './Recebiveis';
import { Recebivel } from '../types';
const recs:Recebivel[]=[
  {id:1,cliente:'Cliente A',aPagar:500,p1:100,p2:50,recebidoMes:{'2027-01':true}},
  {id:2,cliente:'Cliente B',aPagar:400,p1:200,p2:100,recebidoMes:{}}
];
const props={recs,mes:'2027-01',addRec:jest.fn(),removeRec:jest.fn(),updateRec:jest.fn(),toggleRecRecebido:jest.fn()};
test('separates all registered amounts from actual manual monthly confirmations',()=>{
 render(<Recebiveis {...props}/>);
 expect(screen.getByText('Recebido no mês').parentElement).toHaveTextContent(/150,00/);
 expect(screen.getByText('Parcelas a confirmar').parentElement).toHaveTextContent(/300,00/);
 expect(screen.getByText('Total dos registros').parentElement).toHaveTextContent(/900,00/);
 expect(screen.getByText('1 de 2 registros marcados como recebidos neste mês.')).toBeInTheDocument();
});
test('uses one editor and independently confirms receipt',()=>{
 const toggle=jest.fn();
 render(<Recebiveis {...props} toggleRecRecebido={toggle}/>);
 fireEvent.click(screen.getByRole('button',{name:'Editar Cliente A'}));
 expect(screen.getByLabelText('Cliente ou descrição')).toHaveValue('Cliente A');
 fireEvent.click(screen.getByRole('button',{name:'Editar Cliente B'}));
 expect(screen.getAllByLabelText('Cliente ou descrição')).toHaveLength(1);
 expect(screen.getByLabelText('Cliente ou descrição')).toHaveValue('Cliente B');
 fireEvent.click(screen.getByRole('button',{name:'Marcar Cliente B como recebido'}));
 expect(toggle).toHaveBeenCalledWith(2,true);
 fireEvent.click(screen.getByRole('button',{name:'Desmarcar recebimento de Cliente A'}));
 expect(toggle).toHaveBeenCalledWith(1,false);
});
