import {useEffect,useState,useCallback} from 'react';
import {getSupabaseClient} from '../lib/supabase';
import {BankBills,BillSnapshot} from '../lib/bankBills';
export function useBankBills():BankBills {
  const [history,setHistory]=useState<BillSnapshot[]>([]);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState(false);
  const [version,setVersion]=useState(0);
  const refresh=useCallback(()=>setVersion(v=>v+1),[]);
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
  return {latest:history[0]||null,history,loading,error,refresh};
}
