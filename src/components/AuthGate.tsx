import React, { useEffect, useState } from 'react';
import { Session } from '@supabase/supabase-js';
import { getSupabaseClient } from '../lib/supabase';
import './AuthGate.css';
import {disablePushOnLogout} from '../lib/pushClient';

export function AuthGate({ children }: {children: React.ReactNode}) {
  const db = getSupabaseClient();
  const [session,setSession] = useState<Session|null>(null);
  const [ready,setReady] = useState(!db);
  const [owner,setOwner] = useState<string|null>(null);
  const [checking,setChecking] = useState(false);
  const [email,setEmail] = useState('');
  const [password,setPassword] = useState('');
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [retry,setRetry] = useState(0);
  const userId = session?.user.id;
  useEffect(()=>{
    if(!db)return;
    let live=true;
    const {data:{subscription}}=db.auth.onAuthStateChange((_event,s)=>{
      if(live){setSession(s);setReady(true);if(!s)setOwner(null);}
    });
    void db.auth.getSession().then(({data,error})=>{
      if(live){setSession(error?null:data.session);setReady(true);}
    }).catch(()=>{if(live){setReady(true);setError('Não foi possível verificar a sessão.');}});
    return ()=>{live=false;subscription.unsubscribe();};
  },[db]);
  useEffect(()=>{
    setOwner(null);
    if(!db||!userId){setChecking(false);return;}
    let live=true;setChecking(true);setError('');
    void (async()=>{
      try{
        const {data,error:authError}=await db.auth.getUser();
        if(authError||data.user?.id!==userId)throw Error();
        const {data:access,error:accessError}=await db.from('finance_owner_access').select('user_id').eq('user_id',userId).maybeSingle();
        if(accessError||access?.user_id!==userId)throw Error();
        if(live)setOwner(userId);
      }catch{if(live)setError('Esta conta não tem acesso ao Controle Financeiro ou a nuvem está indisponível.');}
      finally{if(live)setChecking(false);}
    })();
    return ()=>{live=false;};
  },[db,userId,retry]);
  async function login(e:React.FormEvent){
    e.preventDefault();if(!db)return;
    setBusy(true);setError('');
    try{const {error}=await db.auth.signInWithPassword({email:email.trim(),password});if(error)throw Error();}
    catch{setError('Não foi possível entrar. Confira o e-mail e a senha do Controle Financeiro.');}
    finally{setPassword('');setBusy(false);}
  }
  async function logout(){
    setOwner(null);setSession(null);setChecking(false);setError('');
    try{await disablePushOnLogout();}catch{}
    try{const result=await db?.auth.signOut({scope:'local'});if(result?.error)throw Error();}
    catch{setError('A sessão não foi encerrada corretamente. Feche o navegador se estiver em um dispositivo compartilhado.');}
  }
  if(ready&&userId&&owner===userId&&!checking)return <><div className="finance-auth-bar"><button type="button" onClick={()=>void logout()}>Sair da conta</button></div>{children}</>;
  return <main className="finance-lock"><section className="finance-login"><div className="finance-login-kicker">ACESSO PRIVADO</div><h1>Controle Financeiro</h1><p>Entre com a conta que você criou para proteger seus lançamentos.</p>
    {!db?<p role="alert">Conexão com o serviço de autenticação não configurada.</p>:!ready||checking?<p role="status">Verificando seu acesso…</p>:session?<div className="finance-login-actions"><button type="button" onClick={()=>setRetry(x=>x+1)}>Verificar acesso novamente</button><button type="button" onClick={()=>void logout()}>Usar outra conta</button></div>:<form onSubmit={login}>
    <label>E-mail<input type="email" autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)} required /></label>
    <label>Senha<input type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} required /></label>
    <button type="submit" disabled={busy}>{busy?'Entrando…':'Entrar'}</button></form>}
    {error&&<p role="alert">{error}</p>}
    <p className="finance-login-foot">Use a senha exclusiva do Controle Financeiro. Nunca informe a senha do seu banco.</p></section></main>;
}
