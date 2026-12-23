import {getSupabaseClient} from './supabase';

export type PushStatus={enabled:boolean;showValues:boolean;lastStatus:string|null;lastSentDay:string|null};
export function supportsPush(){return typeof window!=='undefined'&&window.isSecureContext&&'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;}
export async function pushRequest<T>(request?:{action:'status'|'enable'|'disable'|'test';subscription:PushSubscription;showValues?:boolean}):Promise<T>{
 const db=getSupabaseClient();
 const {data}=await db?.auth.getSession()||{data:{session:null}};
 const token=data.session?.access_token;
 if(!token)throw Error('Entre na conta para ativar as notificações.');
 const controller=new AbortController();
 const timer=window.setTimeout(()=>controller.abort(),15000);
 try{
   const response=await fetch('/api/push-subscription',{method:request?'POST':'GET',cache:'no-store',signal:controller.signal,headers:{Authorization:'Bearer '+token,...(request?{'Content-Type':'application/json'}:{})},...(request?{body:JSON.stringify({...request,subscription:request.subscription.toJSON()})}:{})});
   if(!response.ok){if(response.status===429)throw Error('Aguarde um minuto para enviar outro teste.');if(response.status===409)throw Error('Este aparelho precisa ser cadastrado novamente ou o limite de aparelhos foi atingido.');throw Error('Não foi possível confirmar a notificação. Tente novamente.');}
   return await response.json() as T;
 }finally{window.clearTimeout(timer);}
}
export function keyBytes(key:string):Uint8Array{
 const base=(key+'='.repeat((4-key.length%4)%4)).replace(/-/g,'+').replace(/_/g,'/');
 const bytes=Uint8Array.from(atob(base),char=>char.charCodeAt(0));
 if(bytes.length!==65)throw Error('Chave de notificações inválida.');
 return bytes;
}
export async function preparePush(){
 if(!supportsPush())throw Error('Notificações indisponíveis neste navegador.');
 await navigator.serviceWorker.register('/push-sw.js',{scope:'/'});
 const registration=await new Promise<ServiceWorkerRegistration>((resolve,reject)=>{
   const timeout=window.setTimeout(()=>reject(Error('Não foi possível preparar as notificações.')),10000);
   navigator.serviceWorker.ready.then(value=>{window.clearTimeout(timeout);resolve(value);},error=>{window.clearTimeout(timeout);reject(error);});
 });
 return registration;
}
export async function disablePushOnLogout(){
 if(!supportsPush())return;
 const reg=await navigator.serviceWorker.getRegistration('/');
 const sub=await reg?.pushManager.getSubscription();
 if(!sub)return;
 // Cancel locally even when the server or session can no longer be reached.
 try{await Promise.race([pushRequest({action:'disable',subscription:sub}),new Promise((_,reject)=>window.setTimeout(()=>reject(Error()),3000))]);}catch{}
 try{await sub.unsubscribe();}catch{}
}
