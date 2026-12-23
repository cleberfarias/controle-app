import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { Financiamento, gerarSchedule } from './Financiamento';
import { Investimento } from './Investimento';
import { FinanciamentoConfig, AmortizacaoExtra } from '../types';

const fin:FinanciamentoConfig={
  banco:'Banco de exemplo',tipo:'Imóvel',sistema:'PRICE',valorFinanciado:120000,prazo:240,
  inicio:'2025-01',jurosAnual:12,jurosMensal:1,parcelaInicial:1300,seguroInicial:20,taxaAdmin:15,indiceCorrecao:'TR'
};
const setup = (override: Partial<FinanciamentoConfig> = {}, amorts:AmortizacaoExtra[] = []) => {
 const props={fin:{...fin,...override},finPagas:{1:true},finAmorts:amorts,updateFin:jest.fn(),toggleFinPaga:jest.fn(),addAmort:jest.fn(),removeAmort:jest.fn(),updateAmort:jest.fn()};
 render(<Financiamento {...props}/>);
 return props;
};

test('PRICE preserves calculation and provides labeled contract controls',()=>{
 const props=setup();
 expect(screen.getByText(/Modelo simplificado PRICE/)).toBeInTheDocument();
 expect(screen.getByLabelText('Sistema')).toHaveValue('PRICE');
 fireEvent.change(screen.getByLabelText('Prazo (meses)'),{target:{value:'180'}});
 expect(props.updateFin).toHaveBeenCalledWith({prazo:180});
 const first=gerarSchedule(fin,{},[])[0];
 const pmt=fin.valorFinanciado*.01*Math.pow(1.01,240)/(Math.pow(1.01,240)-1);
 expect(first.total).toBeCloseTo(pmt+35,5);
});

test('SAC shows an explicit unsupported state instead of PRICE projections, but keeps record editing',async()=>{
 const props=setup({sistema:'SAC'},[{id:1,data:'06/2025',valor:1000,origem:'proprio',estrategia:'prazo',aposParcela:6}]);
 fireEvent.click(screen.getByRole('button',{name:'Resumo'}));
 expect(await screen.findByText(/O sistema SAC ainda não é calculado/)).toBeInTheDocument();
 expect(screen.queryByText('Saldo estimado')).not.toBeInTheDocument();
 fireEvent.click(screen.getByRole('button',{name:'Simulador'}));
 await screen.findByText('Amortizações registradas');
 expect(screen.queryByRole('button',{name:'Ver resultado'})).not.toBeInTheDocument();
 fireEvent.click(screen.getByRole('button',{name:'Editar amortização 06/2025'}));
 fireEvent.change(screen.getByLabelText('Valor (R$)'),{target:{value:'1500'}});
 expect(props.updateAmort).toHaveBeenCalledWith(1,'valor',1500);
 fireEvent.click(screen.getByRole('button',{name:'Excluir'}));
 expect(props.removeAmort).not.toHaveBeenCalled();
 fireEvent.click(screen.getByRole('button',{name:'Cancelar'}));
 expect(props.removeAmort).not.toHaveBeenCalled();
});

test('one-time scenario labels reduction honestly and does not mutate financial records',async()=>{
 const props=setup();
 fireEvent.click(screen.getByRole('button',{name:'Simulador'}));
 const input=await screen.findByLabelText('Valor extra (R$)');
 fireEvent.change(input,{target:{value:'2000'}});
 fireEvent.change(screen.getByLabelText('Frequência'),{target:{value:'unico'}});
 fireEvent.click(screen.getByRole('button',{name:'Ver resultado'}));
 expect(await screen.findByText('Redução estimada do desembolso')).toBeInTheDocument();
 expect(props.updateFin).not.toHaveBeenCalled();
 expect(props.addAmort).not.toHaveBeenCalled();
 fireEvent.change(input,{target:{value:'3000'}});
 expect(screen.queryByText('Redução estimada do desembolso')).not.toBeInTheDocument();
});

test('investment identifies planned values without asserting real balances',()=>{
 render(<Investimento entrada={4000} invest={500} totFix={1000} totParc={1000} poupanca={1000} poupancaTotal={1500} passar={1500} saudePct={37}/>);
 expect(screen.getByText('Reserva projetada')).toBeInTheDocument();
 expect(screen.getByText('Sobra prevista para o mês')).toBeInTheDocument();
 expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow','37');
 expect(screen.getByText(/não realiza aportes/)).toBeInTheDocument();
});
