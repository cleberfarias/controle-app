import React from 'react';
import {render,screen} from '@testing-library/react';
import {PurchaseInstallments} from './PurchaseInstallments';
const row={id:'1',accountId:'test',account:'Cartão teste',date:'2026-12-01',description:'Compra teste',amountCents:-8000,billPayment:false,kind:'CREDIT',installment:{current:3,total:12}};
const mockDb={auth:{getUser:async()=>({data:{user:{id:'owner'}},error:null})},from:()=>({select:()=>({eq:()=>({eq:()=>({maybeSingle:async()=>({data:{month:'2026-12',synced_at:'2026-12-23T18:00:00Z',transactions:[row,{...row,id:'2',description:'Compra à vista',installment:undefined}]},error:null})})})})})};
jest.mock('../lib/supabase',()=>({getSupabaseClient:()=>mockDb}));
test('shows installment metadata from the selected month without listing single purchases',async()=>{
 render(<PurchaseInstallments month="2026-12"/>);
 expect(await screen.findByText('Compra teste')).toBeInTheDocument();
 expect(screen.getByText('Parcela 3/12 · 9 após esta')).toBeInTheDocument();
 expect(screen.getByText(/R\$\s*80,00/)).toBeInTheDocument();
 expect(screen.queryByText('Compra à vista')).not.toBeInTheDocument();
});
