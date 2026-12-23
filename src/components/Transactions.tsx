import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, FileUp, Search } from 'lucide-react';
import { categories, Category, duplicateStatus, mergeTransactions, parseStatement, Source, totals, Transaction } from '../lib/transactions';
import './Transactions.css';
import { BankMovements } from './BankMovements';

const STORAGE_KEY='controle-transactions-v1';
const MAX_BYTES=5_000_000;
const money=(cents:number)=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(cents/100);
const dateLabel=(date:string)=>date.split('-').reverse().join('/');
type Preview = { tx: Transaction; duplicate: 'exact'|'possible'|'none'; selected:boolean };
function loadLedger():Transaction[] {
  const raw=localStorage.getItem(STORAGE_KEY);
  if(!raw)return [];
  const parsed=JSON.parse(raw);
  if(!Array.isArray(parsed) || parsed.some(t=>!t||typeof t.key!=='string'||typeof t.date!=='string'||typeof t.description!=='string'||typeof t.account!=='string'||!Number.isSafeInteger(t.amountCents)||!categories.includes(t.category))) {
    throw Error('Não foi possível ler os lançamentos salvos. Nenhum dado será sobrescrito.');
  }
  return parsed;
}
function saveLedger(list:Transaction[]) { localStorage.setItem(STORAGE_KEY,JSON.stringify(list)); }
function safeCell(value:string) {
  const guarded=/^\s*[=+\-@\t\r]/.test(value)?"'"+value:value;
  return '"'+guarded.replace(/"/g,'""')+'"';
}
export function Transactions() {
  const [ledger,setLedger]=useState<Transaction[]>([]);
  const [storageError,setStorageError]=useState('');
  const [account,setAccount]=useState('');
  const [sign,setSign]=useState('standard');
  const [preview,setPreview]=useState<Preview[]>([]);
  const [issues,setIssues]=useState<string[]>([]);
  const [feedback,setFeedback]=useState('');
  const [busy,setBusy]=useState(false);
  const [month,setMonth]=useState('');
  const [manualOpen,setManualOpen]=useState(false);
  const [search,setSearch]=useState('');
  useEffect(()=>{
    const update=()=>{try{setLedger(loadLedger());setStorageError('');}catch(e){setStorageError(e instanceof Error?e.message:'Falha ao ler armazenamento.');}};
    update();window.addEventListener('storage',update);
    return ()=>window.removeEventListener('storage',update);
  },[]);
  function resetPreview(){setPreview([]);setIssues([]);setFeedback('');}
  async function onFile(file:File){
    resetPreview();setBusy(true);const label=account.trim();const invert=sign==='invert';
    try{
      if(file.size>MAX_BYTES)throw Error('Arquivo muito grande. Máximo de 5 MB.');
      if(!label)throw Error('Informe primeiro o identificador da conta ou cartão.');
      const extension=file.name.toLowerCase().split('.').pop();
      if(extension!=='csv' && extension!=='ofx')throw Error('Selecione um arquivo CSV ou OFX.');
      const bytes=await file.arrayBuffer();
      let text=new TextDecoder('utf-8').decode(bytes);
      if(text.includes('\uFFFD'))text=new TextDecoder('windows-1252').decode(bytes);
      const parsed=parseStatement(text,label,extension as Source,invert);
      const current=loadLedger();setLedger(current);
      const keys=new Set<string>();
      setPreview(parsed.transactions.map(tx=>{
        const duplicate=keys.has(tx.key)?'exact':duplicateStatus(tx,current);
        keys.add(tx.key);return {tx,duplicate,selected:duplicate==='none'};
      }));
      setIssues(parsed.issues);
      if(!parsed.transactions.length)setFeedback('Nenhum lançamento válido no arquivo.');
    }catch(e){setFeedback(e instanceof Error?e.message:'Não foi possível ler o arquivo.');}
    finally{setBusy(false);}
  }
  function approve(){
    try{
      if(storageError)throw Error(storageError);
      const current=loadLedger();
      const selected=preview.filter(p=>p.selected&&p.duplicate!=='exact').map(p=>p.tx);
      const next=mergeTransactions(current,selected);
      saveLedger(next);setLedger(next);setPreview([]);setIssues([]);
      setFeedback(next.length-current.length+' lançamento(s) importado(s).');
    }catch(e){setFeedback('Não salvou: '+(e instanceof Error?e.message:'erro de armazenamento.'));}
  }
  function changeCategory(key:string,category:Category){
    try{const next=loadLedger().map(t=>t.key===key?{...t,category}:t);saveLedger(next);setLedger(next);}
    catch(e){setFeedback('Não salvou a categoria.');}
  }
  function remove(key:string){
    if(!window.confirm('Excluir este lançamento importado?'))return;
    try{const next=loadLedger().filter(t=>t.key!==key);saveLedger(next);setLedger(next);setFeedback('Lançamento excluído.');}
    catch(e){setFeedback('Não foi possível excluir.');}
  }
  function exportCSV(){
    const lines=['Data;Descrição;Valor;Conta;Categoria;ID',...ledger.map(t=>[t.date,safeCell(t.description),(t.amountCents/100).toFixed(2).replace('.',','),safeCell(t.account),safeCell(t.category),safeCell(t.externalId||'')].join(';'))];
    const blob=new Blob(['\uFEFF'+lines.join('\r\n')],{type:'text/csv;charset=utf-8'});const url=URL.createObjectURL(blob);
    const anchor=document.createElement('a');anchor.href=url;anchor.download='movimentacoes.csv';anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  const normalize=(value:string)=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const monthly=month?ledger.filter(t=>t.date.startsWith(month)):ledger;
  const filtered=monthly.filter(t=>!search.trim()||normalize([t.description,t.account,t.category].join(' ')).includes(normalize(search.trim())));
  const total=totals(filtered);const selected=preview.filter(p=>p.selected&&p.duplicate!=='exact').length;
  return <section className="import-ledger" aria-label="Movimentações importadas">
    <BankMovements />
    <div className="import-card">
      <div className="movement-title"><div><div className="import-kicker"><FileUp size={14}/> IMPORTAÇÃO MANUAL · NESTE APARELHO</div><h2>Importar extrato manual</h2><p>Alternativa para contas sem conexão bancária. Registros separados dos bancos conectados.</p></div>
      <button type="button" className="movement-refresh" aria-label={manualOpen?"Recolher importação manual":"Abrir importação manual"} aria-expanded={manualOpen} aria-controls="manual-import-form" onClick={()=>setManualOpen(v=>!v)}>{manualOpen?<ChevronUp size={16}/>:<ChevronDown size={16}/>} {manualOpen?'Recolher':'Abrir'}</button></div>
      {storageError&&<p role="alert" className="import-error">{storageError}</p>}
      <div id="manual-import-form" hidden={!manualOpen}>
      <details className="movement-info"><summary>Regras do arquivo OFX ou CSV</summary><p>Use o mesmo identificador para extratos da mesma conta. Não inclua número da conta ou senha. Para CSV, use Data, Descrição, Valor e ID (opcional). Valores positivos são entradas por padrão; selecione a inversão para faturas que trazem compras positivas.</p></details>
      <div className="import-fields">
        <label>Conta ou cartão<input value={account} disabled={busy} onChange={e=>{setAccount(e.target.value);resetPreview();}} placeholder="Ex.: Itaú cartão" maxLength={100}/></label>
        <label>Sinal de valores CSV<select value={sign} disabled={busy} onChange={e=>{setSign(e.target.value);resetPreview();}}><option value="standard">Positivo = entrada</option><option value="invert">Positivo = despesa (fatura)</option></select></label>
        <label className="import-file">Arquivo OFX ou CSV<input type="file" accept=".ofx,.csv,text/csv,application/x-ofx" disabled={busy||!!storageError||!account.trim()} onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)void onFile(file);}} /></label>
      </div>
      </div>
      {busy&&<p role="status">Lendo arquivo neste aparelho…</p>}
      {feedback&&<p role="status" className="import-note">{feedback}</p>}
      {!!issues.length&&<div role="alert" className="import-error"><strong>{issues.length} registro(s) ignorado(s)</strong><ul>{issues.slice(0,10).map((issue,i)=><li key={i}>{issue}</li>)}</ul>{issues.length>10&&<p>Mais {issues.length-10} registros inválidos.</p>}</div>}
    </div>
    {!!preview.length&&<div className="import-card">
      <h3>Revise antes de importar</h3><p>{selected} de {preview.length} selecionados. Duplicados exatos são bloqueados; possíveis duplicados ficam desmarcados. A categoria é uma sugestão, não uma conclusão.</p>
      <div className="import-list">{preview.map((p,i)=><div className="import-row" key={p.tx.key+'-'+i}>
        <label className="import-selection"><input type="checkbox" aria-label={'Selecionar '+p.tx.description+' '+dateLabel(p.tx.date)} checked={p.selected} disabled={p.duplicate==='exact'} onChange={e=>setPreview(list=>list.map((x,j)=>i===j?{...x,selected:e.target.checked}:x))}/></label>
        <div className="import-description"><strong>{p.tx.description}</strong><small>{dateLabel(p.tx.date)} · {p.tx.account}</small>{p.duplicate!=='none'&&<small className="import-warning">{p.duplicate==='exact'?'Já importado ou ID repetido':'Possível duplicado; compare antes de marcar'}</small>}</div>
        <strong className={p.tx.amountCents<0?'import-negative':'import-positive'}>{money(p.tx.amountCents)}</strong>
        <select aria-label={'Categoria de '+p.tx.description} value={p.tx.category} disabled={p.duplicate==='exact'} onChange={e=>setPreview(list=>list.map((x,j)=>i===j?{...x,tx:{...x.tx,category:e.target.value as Category}}:x))}>{categories.map(c=><option key={c}>{c}</option>)}</select>
      </div>)}</div>
      <div className="import-actions"><button type="button" className="import-primary" onClick={approve} disabled={!selected||!!storageError}>Confirmar {selected} lançamento(s)</button><button type="button" onClick={resetPreview}>Cancelar</button></div>
    </div>}
    <div className="import-card">
      <div className="movement-title"><div><div className="import-kicker">EXTRATOS MANUAIS · SOMENTE NESTE APARELHO</div><h3>Lançamentos confirmados</h3><p>Fora do planejamento de contas e dos totais bancários, para evitar dupla contagem.</p></div><button type="button" disabled={!ledger.length} onClick={exportCSV}>Exportar CSV</button></div>
      {!!ledger.length&&<div className="movement-filters manual-filters"><label>Filtrar mês<input type="month" value={month} onChange={e=>setMonth(e.target.value)}/></label><label className="movement-search">Buscar lançamentos manuais<span><Search size={16}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Descrição, conta, categoria..."/></span></label></div>}
      {!!ledger.length&&<div className="movement-filter-status"><span>{filtered.length} de {ledger.length} lançamento(s)</span>{(month||search)&&<button type="button" onClick={()=>{setMonth('');setSearch('');}}>Limpar filtros</button>}</div>}
      <div className="movement-caption">Totais dos lançamentos manuais exibidos</div><div className="import-totals"><div>Entradas<strong className="import-positive">{money(total.income)}</strong></div><div>Despesas<strong className="import-negative">{money(total.expense)}</strong></div><div>Transferências líquidas<strong>{money(total.transfers)}</strong></div></div>
      {!filtered.length?<p className="import-empty">Nenhuma movimentação confirmada neste período.</p>:<div className="import-list">{filtered.map(t=><div className="import-row saved" key={t.key}>
        <div className="import-description"><strong>{t.description}</strong><small>{dateLabel(t.date)} · {t.account}</small></div>
        <strong className={t.amountCents<0?'import-negative':'import-positive'}>{money(t.amountCents)}</strong>
        <select aria-label={'Categoria salva de '+t.description} disabled={!!storageError} value={t.category} onChange={e=>changeCategory(t.key,e.target.value as Category)}>{categories.map(c=><option key={c}>{c}</option>)}</select>
        <button type="button" aria-label={'Excluir '+t.description} disabled={!!storageError} onClick={()=>remove(t.key)}>Excluir</button>
      </div>)}</div>}
    </div>
  </section>;
}
