import {useEffect,useState,useCallback} from 'react';
import {getSupabaseClient} from '../lib/supabase';
import {BankBills,BillSnapshot} from '../lib/bankBills';
export function useBankBills():BankBills {
  const [history,setHistory]=useState<BillSnapshot[]>([]);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState(false);
  const [version,setVersion]=useState(0);
  const [syncing,setSyncing]=useState(false);
  const [syncFeedback,setSyncFeedback]=useState('');
  const refresh=useCallback(()=>setVersion(v=>v+1),[]);
  const syncNow=useCallback(async()=>{
    if(syncing)return;
    setSyncing(true);setSyncFeedback('');
    try{
      const db=getSupabaseClient();
      const {data}=await db?.auth.getSession()||{data:{session:null}};
      const token=data.session?.access_token;
      if(!token)throw Error('Entre na sua conta para sincronizar.');
      const res=await fetch('/api/bank-refresh',{method:'POST',cache:'no-store',headers:{Authorization:'Bearer '+token}});
      if(res.status===429)throw Error('Aguarde 30 minutos entre coletas manuais. Até 4 por dia.');
      if(res.status===409)throw Error('A coleta automática ocorre pela manhã. Consulte após as 12h.');
      if(!res.ok)throw Error('Não foi possível concluir a coleta. Mantidos os últimos dados.');
      const result=await res.json();
      setSyncFeedback(result.personal==='failed'||result.family==='failed'?'Uma fonte não foi coletada; mantidos seus últimos dados.':'Coleta concluída. Os valores só mudam se o banco tiver disponibilizado dados novos.');
    }catch(e){setSyncFeedback(e instanceof Error?e.message:'Falha na consulta.');}
    finally{setSyncing(false);refresh();}
  },[refresh,syncing]);
  useEffect(()=>{
    const onVisible=()=>{if(document.visibilityState==='visible')refresh();};
    document.addEventListener('visibilitychange',onVisible);
    window.addEventListener('online',refresh);
    window.addEventListener('family-bank-changed',refresh);
    const timer=window.setInterval(()=>{if(document.visibilityState==='visible')refresh();},15*60*1000);
    return ()=>{document.removeEventListener('visibilitychange',onVisible);window.removeEventListener('online',refresh);window.removeEventListener('family-bank-changed',refresh);window.clearInterval(timer);};
  },[refresh]);
  useEffect(()=>{
    const db=getSupabaseClient();if(!db)return;
    let live=true;setLoading(true);setError(false);
    void(async()=>{
      try{
        const {data:auth,error:authError}=await db.auth.getUser();if(authError||!auth.user)throw Error();
        const {data,error}=await db.from('bank_all_monthly_snapshots').select('month,synced_at,accounts,transactions,primary_synced_at,family_synced_at,family_active,primary_provider_synced_at,family_provider_synced_at').eq('user_id',auth.user.id).order('month',{ascending:false}).limit(2);
        if(error)throw Error();if(live)setHistory((data||[]) as BillSnapshot[]);
      }catch{if(live){setHistory([]);setError(true);}}
      finally{if(live)setLoading(false);}
    })();
    return()=>{live=false;};
  },[version]);
  return {latest:history[0]||null,history,loading,error,refresh,syncNow,syncing,syncFeedback};
}
