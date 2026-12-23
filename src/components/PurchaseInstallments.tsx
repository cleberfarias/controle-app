import React,{useEffect,useState} from 'react';
import {getSupabaseClient} from '../lib/supabase';
import {BankTransaction,installmentLabel} from '../lib/purchaseInstallments';
import {fmt} from '../hooks/useFinanceData';
import './Transactions.css';

// This panel is a detail of the card charges, not a new planning entry.
export function PurchaseInstallments({month}:{month:string}){
  const [snapshot,setSnapshot]=useState<{month:string;transactions:BankTransaction[];synced_at:string;family_active?:boolean;family_synced_at?:string|null}|null>(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState(false),[refresh,setRefresh]=useState(0);
  useEffect(()=>{
    let live=true;const db=getSupabaseClient();
    setSnapshot(null);setError(false);
    if(!db||!month){setBusy(false);return;}
    setBusy(true);
    void(async()=>{
      try{
        const {data:auth,error:authError}=await db.auth.getUser();if(authError||!auth.user)throw Error();
        const {data,error}=await db.from('bank_all_monthly_snapshots').select('month,transactions,synced_at,family_active,family_synced_at').eq('user_id',auth.user.id).eq('month',month).maybeSingle();
        if(error)throw Error();if(live)setSnapshot(data);
      }catch{if(live)setError(true);}
      finally{if(live)setBusy(false);}
    })();return()=>{live=false;};
  },[month,refresh]);
  const rows=(snapshot?.month===month?snapshot.transactions:[]).filter(r=>installmentLabel(r)!==null);
  return <section id="compras-cartoes" className="import-card" aria-label="Compras parceladas dos cartões">
    <div className="import-kicker">OPEN FINANCE · DETALHAMENTO</div>
    <h3>Compras parceladas dos cartões</h3>
    <p>Parcelas identificadas no extrato de {month.split('-').reverse().join('/')}. A quantidade após esta parcela não confirma pagamento. Os valores fazem parte das faturas e não são somados novamente ao planejamento.</p>
    <div className="import-actions"><button type="button" disabled={busy} onClick={()=>setRefresh(v=>v+1)}>Atualizar compras</button></div>
    {busy?<p role="status">Consultando compras…</p>:error?<p role="alert">Não foi possível consultar as compras.</p>:<>
      {snapshot?.synced_at&&<p>Última importação: {new Date(snapshot.synced_at).toLocaleString('pt-BR')}</p>}
      {snapshot?.family_active&&<p className="movement-caption">C6 familiar: {snapshot.family_synced_at?new Date(snapshot.family_synced_at).toLocaleString('pt-BR'):'aguardando importação'}</p>}
      {!rows.length?<p className="import-note">Nenhuma compra com dados de parcelamento retornada para este mês. Isso não significa ausência de compras parceladas: depende da informação enviada pelo banco e da próxima sincronização.</p>:<div className="import-list">
        {rows.map(r=><article className="import-row saved" key={r.accountId+':'+r.id}>
          <div className="import-description"><strong>{r.description}</strong><small>{r.account} · {r.date.split('-').reverse().join('/')}</small><small>{installmentLabel(r)}</small></div>
          <strong>{fmt(Math.abs(r.amountCents)/100)}</strong>
        </article>)}
      </div>}
    </>}
  </section>;
}
