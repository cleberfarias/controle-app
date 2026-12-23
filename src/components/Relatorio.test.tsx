import React from 'react';
import {render,screen,fireEvent} from '@testing-library/react';
import {Relatorio} from './Relatorio';
import {AppState,Parcelada} from '../types';
const p:Parcelada={id:3,nome:'Cartão quitado',tipo:'parcelada',valorTotal:100,divisor:1,parcelaAtual:1,parcelasPagas:1,pagoMes:{}};
const state:AppState={mes:'2027-01',salario:0,beneficio:0,comissao:0,poupanca:0,investimento:0,
 fixas:[{id:1,nome:'Conta paga',tipo:'fixa',valor:100,venc:'',pagoMes:{'2027-01':true,'2026-12':true}},{id:2,nome:'Conta futura',tipo:'fixa',valor:500,venc:'',mesInicio:'2027-02',pagoMes:{}},{id:5,nome:'Conta a pagar',tipo:'fixa',valor:25,venc:'',pagoMes:{}}],
 parcs:[p,{...p,id:4,nome:'Parcela paga histórica',pagoMes:{'2027-01':true}}],recs:[],
 fin:{banco:'',tipo:'',sistema:'PRICE',valorFinanciado:0,prazo:0,inicio:'',jurosAnual:0,jurosMensal:0,parcelaInicial:0,seguroInicial:0,taxaAdmin:0,indiceCorrecao:'Nenhum'},finPagas:{},finAmorts:[]};
test('shows active or marked payments only and warns past amounts are reconstructed',()=>{
 render(<Relatorio state={state} mesAtual="2027-01"/>);
 expect(screen.getByText(/reconstruídos com o cadastro atual/)).toBeInTheDocument();
 expect(screen.getByText('2 de 3 contas marcadas como pagas')).toBeInTheDocument();
 expect(screen.queryByText('Conta futura')).not.toBeInTheDocument();
 expect(screen.queryByText('Cartão quitado')).not.toBeInTheDocument();
 expect(screen.getByText('Parcela paga histórica')).toBeInTheDocument();
 fireEvent.click(screen.getByRole('button',{name:/dezembro de 2026/}));
 expect(screen.getByText('1 de 2 contas marcadas como pagas')).toBeInTheDocument();
 expect(screen.queryByText('Parcela paga histórica')).not.toBeInTheDocument();
});
