import React, { useEffect, useMemo, useState } from 'react';
import { createClient, Session, SupabaseClient } from '@supabase/supabase-js';
import { suggestCategory } from '../lib/transactions';

const url=process.env.REACT_APP_SUPABASE_URL||'';
const key=process.env.REACT_APP_SUPABASE_ANON_KEY||'';
let client:SupabaseClient|null=null;
function getBankClient(){
  if(!client && url && key)client=createClient(url,key,{auth:{storageKey:'controle-bank-auth-v1',persistSession:true,detectSessionInUrl:false}});
  return client;
}
type Row={id:string;accountId:string;account:string;date:string;description:string;amountCents:number;billPayment:boolean;kind:'BANK'|'CREDIT'};
type Snapshot={month:string;transactions:Row[];synced_at:string};
const money=(cents:number)=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(cents/100);
const currentMonth=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit'}).format(new Date());
export function BankMovements(){
  const db=useMemo(getBankClient,[]);
  const [session,setSession]=useState<Session|null>(null);
  const [ready,setReady]=useState(false);
  const [email,setEmail]=useState('');const [password,setPassword]=useState('');
  const [busy,setBusy]=useState(false);const [error,setError]=useState('');
  const [month,setMonth]=useState(currentMonth);const [snapshot,setSnapshot]=useState<Snapshot|null>(null);
  const [refresh,setRefresh]=useState(0);
  useEffect(()=>{
    if(!db){setReady(true);return;}
    let active=true;
    const {data:{subscription}}=db.auth.onAuthStateChange((_event,s)=>{if(active){setSession(s);setReady(true);if(!s)setSnapshot(null);}});
    db.auth.getSession().then(({data})=>{if(active){setSession(data.session);setReady(true);}}).catch(()=>{if(active)setReady(true);});
    return ()=>{active=false;subscription.unsubscribe();};
  },[db]);
  const ownerId=session?.user.id;
  useEffect(()=>{
    setSnapshot(null);setError('');
    if(!ownerId||!db||!month)return;
    let active=true;setBusy(true);
    void (async()=>{
      try{
        const {data:userData,error:userError}=await db.auth.getUser();
        if(userError||userData.user?.id!==ownerId)throw Error('invalid_session');
        const {data,error:queryError}=await db.from('bank_monthly_snapshots').select('month,transactions,synced_at').eq('user_id',ownerId).eq('month',month).maybeSingle();
        if(queryError)throw Error('query_failed');
        if(active)setSnapshot(data as Snapshot|null);
      }catch {if(active)setError('Não foi possível consultar os extratos. Verifique sua sessão e a disponibilidade da nuvem.');}
      finally{if(active)setBusy(false);}
    })();
    return ()=>{active=false;};
  },[db,ownerId,month,refresh]);
  async function login(e:React.FormEvent){
    e.preventDefault();if(!db)return;setBusy(true);setError('');
    try{const {error:authError}=await db.auth.signInWithPassword({email:email.trim(),password});if(authError)throw Error();}
    catch{setError('Não foi possível entrar. Confira seu acesso ao Controle Financeiro.');}
    finally{setPassword('');setBusy(false);}
  }
  async function logout(){
    setSnapshot(null);setSession(null);setError('');setBusy(false);
    if(db){try{await db.auth.signOut({scope:'local'});}catch{setError('Sessão encerrada nesta tela. Feche o aplicativo se estiver em um dispositivo compartilhado.');}}
  }
  const rows=snapshot?.transactions||[];
  // Do not combine credit-card purchases and bank movements: bill settlement can otherwise be counted twice.
  const total=(kind:Row['kind'],debit:boolean)=>rows.filter(r=>r.kind===kind&&!r.billPayment&&(debit?r.amountCents<0:r.amountCents>0)).reduce((n,r)=>n+Math.abs(r.amountCents),0);
  const stale=snapshot?Date.now()-Date.parse(snapshot.synced_at)>36*3600*1000:false;
  return <div className="import-card" aria-label="Open Finance">
    <div className="import-kicker">OPEN FINANCE · SOMENTE LEITURA</div><h3>Bancos conectados</h3>
    <p>Extratos sincronizados diariamente após a configuração. Não alteram seu planejamento e não permitem pagamentos.</p>
    {!ready?<p role="status">Verificando acesso…</p>:!db?<p>Integração bancária ainda não configurada.</p>:!session?<form className="import-fields" onSubmit={login}>
      <p>Entre com a conta exclusiva do Controle Financeiro. Não use a senha do banco.</p>
      <label>E-mail<input type="email" autoComplete="username" required value={email} onChange={e=>setEmail(e.target.value)}/></label>
      <label>Senha do Controle Financeiro<input type="password" autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)}/></label>
      <button className="import-primary" disabled={busy} type="submit">Entrar para ver extratos</button>
    </form>:<>
      <div className="import-actions"><button type="button" onClick={()=>setRefresh(x=>x+1)} disabled={busy}>Atualizar visualização</button><button type="button" onClick={()=>void logout()}>Sair dos extratos</button></div>
      <label className="import-filter">Mês do extrato<input type="month" value={month} onChange={e=>setMonth(e.target.value)}/></label>
      {busy?<p role="status">Consultando extrato…</p>:!snapshot?<p>Nenhum extrato sincronizado para este mês. Aguarde a configuração e a primeira sincronização.</p>:<>
        <p>Última importação: {new Date(snapshot.synced_at).toLocaleString('pt-BR')}{stale?' · Dados podem estar desatualizados.':''}</p>
        <div className="import-totals"><div>Créditos em conta<strong>{money(total('BANK',false))}</strong></div><div>Débitos em conta<strong>{money(total('BANK',true))}</strong></div><div>Compras e débitos no cartão<strong>{money(total('CREDIT',true))}</strong></div></div>
        <p className="import-note">Totais separados por tipo de conta; transferências podem aparecer nos dois lados. Pagamentos de fatura identificados não entram nos totais. Categorias são sugestões.</p>
        <div className="import-list">{rows.map(r=><div className="import-row saved" key={r.accountId+':'+r.id}>
          <div className="import-description"><strong>{r.description}</strong><small>{r.date.split('-').reverse().join('/')} · {r.account}</small><small>{r.billPayment?'Pagamento de fatura':suggestCategory(r.description,r.amountCents)}</small></div>
          <strong className={r.amountCents<0?'import-negative':'import-positive'}>{money(r.amountCents)}</strong>
        </div>)}</div>
      </>}
    </>}
    {error&&<p role="alert" className="import-error">{error}</p>}
  </div>;
}
