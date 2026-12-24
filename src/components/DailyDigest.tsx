import React,{useEffect,useState} from 'react';
import { Bell, ChevronDown, ChevronUp, CalendarDays } from 'lucide-react';
import {BankBills} from '../lib/bankBills';
import {previousDay,dailySummary,isDailyCoverageConfirmed,brl} from '../lib/dailySummary';
import {keyBytes,preparePush,pushRequest,PushStatus,supportsPush} from '../lib/pushClient';
import './DailyDigest.css';

const initial:PushStatus={enabled:false,showValues:false,lastStatus:null,lastSentDay:null};
export function DailyDigest({bank}:{bank:BankBills}){
 const day=previousDay();
 const snapshot=(bank.history||[bank.latest]).find(s=>s?.month===day.slice(0,7));
 const summary=snapshot&&snapshot.primary_synced_at!==null&&Array.isArray(snapshot.transactions)?dailySummary(snapshot.transactions.filter(t=>!t.accountId.startsWith('family:')),day):null;
 const readyData=!!summary&&isDailyCoverageConfirmed(snapshot?{synced_at:snapshot.primary_synced_at===null?null:snapshot.primary_synced_at||snapshot.synced_at,provider_synced_at:snapshot.primary_provider_synced_at}:null);
 const [open,setOpen]=useState(false);
 const [reg,setReg]=useState<ServiceWorkerRegistration|null>(null);
 const [key,setKey]=useState<Uint8Array|null>(null);
 const [status,setStatus]=useState<PushStatus>(initial);
 const [details,setDetails]=useState(false);
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 const [error,setError]=useState('');
 const supported=supportsPush();
 useEffect(()=>{
  if(!open||!supported)return;
  let live=true;setBusy(true);setError('');
  void(async()=>{
   try{
    const [registration,{publicKey}]=await Promise.all([preparePush(),pushRequest<{publicKey:string}>()]);
    const bytes=keyBytes(publicKey);
    const sub=await registration.pushManager.getSubscription();
    const state=sub?await pushRequest<PushStatus>({action:'status',subscription:sub}):initial;
    if(live){setReg(registration);setKey(bytes);setStatus(state);setDetails(state.showValues);}
   }catch(e){if(live)setError(e instanceof Error?e.message:'Falha ao preparar notificações.');}
   finally{if(live)setBusy(false);}
  })();
  return()=>{live=false;};
 },[open,supported]);

 async function enable(){
  if(!reg||!key)return;
  setBusy(true);setMessage('');setError('');
  try{
   // Direct interaction is required on iOS; key and worker were prepared before the click.
   const permission=await Notification.requestPermission();
   if(permission!=='granted')throw Error('Permissão não concedida. Você pode alterá-la nos ajustes de notificações do aparelho.');
   let sub=await reg.pushManager.getSubscription();
   if(!sub)sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
   const result=await pushRequest<PushStatus>({action:'enable',subscription:sub,showValues:details});
   setStatus(result);setMessage('Notificações ativadas neste aparelho.');
  }catch(e){setError(e instanceof Error?e.message:'Não foi possível ativar as notificações.');}
  finally{setBusy(false);}
 }
 async function act(action:'disable'|'test'|'enable'){
  if(!reg)return;setBusy(true);setMessage('');setError('');
  try{
   const sub=await reg.pushManager.getSubscription();if(!sub)throw Error('Ative as notificações novamente.');
   if(action==='disable'){
    await pushRequest({action,subscription:sub});await sub.unsubscribe();setStatus(initial);setDetails(false);setMessage('Notificações desativadas neste aparelho.');
   }else if(action==='test'){
    await pushRequest({action,subscription:sub});setMessage('Teste aceito pelo serviço de notificações. Confira o celular.');
   }else{
    setStatus(await pushRequest<PushStatus>({action,subscription:sub,showValues:details}));setMessage('Preferência salva neste aparelho.');
   }
  }catch(e){setError(e instanceof Error?e.message:'Não foi possível concluir.');}
  finally{setBusy(false);}
 }
 return <section className="payables-card daily-digest" id="resumo-diario" aria-label="Resumo diário">
  <div className="daily-heading"><div><small><CalendarDays size={14}/> DIA A DIA</small><h3>Resumo diário · {day.split('-').reverse().join('/')}</h3><p>Movimentações dos bancos pessoais no dia anterior. O aviso também pode incluir limite baixo dos seus cartões (20% ou menos disponível). O C6 familiar fica fora dos avisos.</p></div><button type="button" className="daily-toggle" aria-label="Notificações diárias" aria-expanded={open} onClick={()=>setOpen(v=>!v)}><Bell size={16}/><span>Avisos</span>{open?<ChevronUp size={15}/>:<ChevronDown size={15}/>}</button></div>
  {bank.loading&&!summary?<p role="status" className="daily-note">Buscando dados dos bancos…</p>:bank.error?<p className="daily-warning">Não foi possível consultar os bancos no momento.</p>:!summary?<p className="daily-warning">Ainda não há uma importação deste dia. Nenhum valor será presumido.</p>:<>
   {!readyData&&<p className="daily-warning">A atualização de todos os bancos ainda não está confirmada hoje. Os valores importados podem estar incompletos.</p>}
   {!summary.count?<p className="daily-note">{readyData?'Nenhuma movimentação retornada nesta importação.':'Nenhum registro retornado até o momento; a atualização ainda não foi confirmada.'}</p>:<div className="daily-values">
    <div><small>Entradas em conta</small><strong>{brl(summary.credits)}</strong></div>
    <div><small>Saídas sem faturas</small><strong>{brl(summary.debits)}</strong></div>
    <div><small>Compras no cartão</small><strong>{brl(summary.cardDebits)}</strong></div>
    <div><small>Movimento líquido em conta</small><strong>{brl(summary.credits-summary.debits-summary.billPayments)}</strong></div>
   </div>}
   <details className="daily-explain"><summary>Como interpretar esses valores?</summary><p>Entradas e saídas podem conter transferências, não apenas receita e despesa. Pagamentos de faturas identificados ({brl(summary.billPayments)}) não entram nas saídas sem faturas para evitar dupla contagem; entram no movimento líquido. Créditos no cartão ({brl(summary.cardCredits)}) ficam separados. O movimento líquido não é o saldo bancário. Importação do app: {new Date(snapshot!.primary_synced_at||snapshot!.synced_at).toLocaleString('pt-BR')}. Atualização mais antiga entre os bancos: {snapshot!.primary_provider_synced_at?new Date(snapshot!.primary_provider_synced_at).toLocaleString('pt-BR'):'não informada pelo provedor'}.</p></details>
  </>}
  {open&&<div className="daily-settings">
   <h4>Notificação diária neste aparelho</h4>
   <p>Um aviso diário entre 11h e 12h, após a sincronização, no horário de Brasília. Se algum cartão pessoal estiver com 20% ou menos do limite disponível e a atualização estiver confirmada, o aviso inclui essa informação. Dados familiares não entram no aviso. Se os dados não estiverem atualizados, o aviso indicará isso.</p>
   {!supported?<p className="daily-warning">No iPhone, abra o site no Safari, toque em Compartilhar → Adicionar à Tela de Início, depois abra o ícone Controle Financeiro e volte aqui para ativar.</p>:<>
    <div className="daily-enable-status">{status.enabled?'Ativada neste aparelho':'Ainda não ativada'}</div>
    <label className="daily-checkbox"><input type="checkbox" checked={details} disabled={busy} onChange={e=>setDetails(e.target.checked)}/> Mostrar valores nas notificações (podem aparecer na tela bloqueada). Desmarcado: aviso genérico, sem valores.</label>
    <div className="daily-actions">
     {status.enabled?<><button type="button" disabled={busy||details===status.showValues} onClick={()=>void act('enable')}>Salvar preferência</button><button type="button" disabled={busy} onClick={()=>void act('test')}>Enviar teste</button><button type="button" disabled={busy} onClick={()=>void act('disable')}>Desativar</button></>:<button type="button" disabled={!reg||!key||busy} onClick={()=>void enable()}>Ativar neste aparelho</button>}
    </div>
    {status.lastSentDay&&<p>Último dia processado: {status.lastSentDay.split('-').reverse().join('/')}{status.lastStatus==='failed'?' · envio não confirmado':status.lastStatus==='accepted'?' · aceito pelo serviço':''}.</p>}
    {busy&&<p role="status">Preparando notificações…</p>}
    {message&&<p role="status" className="daily-success">{message}</p>}
    {error&&<p role="alert" className="daily-warning">{error}</p>}
   </>}
   <p className="daily-privacy">Desativar ou sair da conta cancela os avisos neste aparelho. Nenhum pagamento é realizado.</p>
  </div>}
 </section>;
}
