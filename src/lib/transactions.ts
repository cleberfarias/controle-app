export const categories = ['Alimentação', 'Transporte', 'Moradia', 'Saúde', 'Compras', 'Serviços', 'Lazer', 'Receita', 'Transferência', 'Outros'] as const;
export type Category = typeof categories[number];
export type Source = 'ofx' | 'csv';
export interface Transaction {
  key: string;
  account: string;
  date: string;
  description: string;
  amountCents: number;
  externalId?: string;
  source: Source;
  category: Category;
}
export interface ImportResult { transactions: Transaction[]; issues: string[] }
export type ParsedRow = Omit<Transaction, 'key' | 'account' | 'category'>;
const normalize = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase().replace(/\s+/g, ' ');
export function suggestCategory(description: string, amountCents: number): Category {
  const s = normalize(description);
  if (/transferencia|\bted\b|\bdoc\b|pagamento (de )?fatura|resgate|aplicacao/.test(s)) return 'Transferência';
  if (/\bpix\b/.test(s)) return 'Outros'; // Pix may be a purchase, revenue or a transfer; require review.
  if (amountCents > 0) return 'Receita';
  if (/mercado livre|amazon|shopee|magalu/.test(s)) return 'Compras';
  if (/mercado|supermercado|restaurante|padaria|ifood|lanchonete|acougue|alimentacao/.test(s)) return 'Alimentação';
  if (/uber|99\s*taxi|combustivel|posto|estacionamento|pedagio|onibus/.test(s)) return 'Transporte';
  if (/aluguel|condominio|energia|\bluz\b|agua|iptu|financiamento/.test(s)) return 'Moradia';
  if (/farmacia|drogaria|hospital|clinica|dentista|consulta medica/.test(s)) return 'Saúde';
  if (/netflix|cinema|spotify|teatro|show/.test(s)) return 'Lazer';
  if (/internet|telefone|celular|assinatura|software|streaming/.test(s)) return 'Serviços';
  if (/loja|amazon|shopee|magalu|mercado livre/.test(s)) return 'Compras';
  return 'Outros';
}
export function parseDate(raw: string): string | undefined {
  const s=raw.trim(); let y='',m='',d='';
  const iso=s.match(/^(\d{4})-(\d{2})-(\d{2})$/), br=s.match(/^(\d{2})[/.](\d{2})[/.](\d{4})$/), ofx=s.match(/^(\d{4})(\d{2})(\d{2})(?:\d{6}(?:\.\d+)?(?:\[[^\]]+\])?)?$/);
  if(iso) [,y,m,d]=iso; else if(br) [,d,m,y]=br; else if(ofx) [,y,m,d]=ofx; else return;
  const result=`${y}-${m}-${d}`, date=new Date(`${result}T00:00:00Z`);
  if(Number(y)<1900 || Number(y)>2200 || !Number.isFinite(date.getTime()) || date.toISOString().slice(0,10)!==result) return;
  return result;
}
export function parseAmount(raw: string): number | undefined {
  let value=raw.trim().replace(/^R\$\s*/i,'');
  if(/^\(.*\)$/.test(value)) value='-'+value.slice(1,-1);
  if(/^[+-]?\d{1,3}(?:\.\d{3})+,\d{2}$/.test(value)) value=value.replace(/\./g,'').replace(',','.');
  else if(/^[+-]?\d+,\d{1,2}$/.test(value)) value=value.replace(',','.');
  if(!/^[+-]?\d+(?:\.\d{1,2})?$/.test(value)) return;
  const cents=Math.round(Number(value)*100);
  return Number.isSafeInteger(cents) && cents!==0 ? cents : undefined;
}
function csvRows(text: string, delimiter: string): string[][] {
  const rows:string[][]=[]; let row:string[]=[], cell='', quoted=false, closed=false;
  const finishCell=()=>{row.push(cell);cell='';closed=false;};
  const finishRow=()=>{finishCell(); if(row.some(v=>v.trim())) rows.push(row);row=[];};
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(quoted){if(c==='"'&&text[i+1]==='"'){cell+='"';i++;}else if(c==='"'){quoted=false;closed=true;}else cell+=c;continue;}
    if(c===delimiter) finishCell(); else if(c==='\n'||c==='\r'){if(c==='\r'&&text[i+1]==='\n')i++;finishRow();}
    else if(c==='"'&&!cell&&!closed) quoted=true;
    else if(closed && !/\s/.test(c)) throw Error('CSV inválido: texto após aspas.');
    else if(c==='"') throw Error('CSV inválido: aspas fora de uma célula.');
    else if(!closed) cell+=c;
  }
  if(quoted) throw Error('CSV inválido: aspas sem fechamento.');
  if(row.length||cell||closed)finishRow(); return rows;
}
const field = (block:string,tag:string) => (block.match(new RegExp(`<${tag}>\\s*([^<\\r\\n]+)`, 'i'))?.[1]||'').trim();
const entities:Record<string,string> = {'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'"};
const decode = (value:string) => value.replace(/&(?:amp|lt|gt|quot|apos);/g, m=>entities[m]||m);
function parseOFX(text:string): {rows:ParsedRow[];issues:string[]} {
  const currency=field(text,'CURDEF');
  if(currency && currency.toUpperCase()!=='BRL') throw Error('Por enquanto, apenas extratos em reais (BRL) são aceitos.');
  const blocks=Array.from(text.matchAll(/<STMTTRN\b[^>]*>([\s\S]*?)(?:<\/STMTTRN>|(?=<STMTTRN\b|<\/BANKTRANLIST>))/gi));
  if(!blocks.length) throw Error('Nenhuma movimentação OFX encontrada.');
  const rows:ParsedRow[]=[],issues:string[]=[];
  blocks.forEach(([,block],i)=>{
    const date=parseDate(field(block,'DTPOSTED')), amountCents=parseAmount(field(block,'TRNAMT'));
    const description=decode(field(block,'MEMO')||field(block,'NAME'));
    if(!date||amountCents===undefined||!description){issues.push(`Movimentação ${i+1}: data, valor ou descrição inválidos.`);return;}
    rows.push({date,description,amountCents,externalId:field(block,'FITID')||undefined,source:'ofx'});
  });return {rows,issues};
}
function parseCSV(text:string, invert:boolean): {rows:ParsedRow[];issues:string[]} {
  const firstLine=text.split(/\r?\n/)[0];
  const delimiter=firstLine.includes(';')?';':firstLine.includes('\t')?'\t':',';
  const [header,...data]=csvRows(text,delimiter);
  if(!header) throw Error('CSV vazio.');
  const h=header.map(normalize), idx=(aliases:string[])=>h.findIndex(v=>aliases.includes(v));
  const dateI=idx(['data','date','data da transacao','data de lancamento']),descI=idx(['descricao','description','title','historico','lancamento','memo']),amountI=idx(['valor','amount','value','valor (r$)']),idI=idx(['id','fitid','transaction_id','identificador','external_id']);
  const currencyI=idx(['moeda','currency']);
  if([dateI,descI,amountI].some(i=>i<0)) throw Error('CSV precisa das colunas Data, Descrição e Valor (ou Date, Title, Amount). ID é opcional.');
  const rows:ParsedRow[]=[],issues:string[]=[];
  data.forEach((r,i)=>{
    const date=parseDate(r[dateI]||''), description=(r[descI]||'').trim(), amount=parseAmount(r[amountI]||'');
    if(currencyI>=0 && (r[currencyI]||'').trim().toUpperCase()!== 'BRL'){issues.push(`Linha ${i+2}: moeda não suportada.`);return;}
    if(!date||!description||amount===undefined){issues.push(`Linha ${i+2}: data, descrição ou valor inválidos.`);return;}
    rows.push({date,description,amountCents:invert?-amount:amount,externalId:idI<0?undefined:(r[idI]||'').trim()||undefined,source:'csv'});
  });return {rows,issues};
}
function fingerprint(r:Pick<Transaction,'account'|'date'|'description'|'amountCents'>): string {
  return JSON.stringify([normalize(r.account),r.date,normalize(r.description),r.amountCents]);
}
export function parseStatement(text:string, account:string, format:Source, invertCSV=false): ImportResult {
  const clean=text.replace(/^\uFEFF/,''); const label=account.trim();
  if(!label) throw Error('Informe o identificador da conta ou cartão.');
  if(clean.length>5_000_000) throw Error('Arquivo muito grande (máximo 5 MB).');
  const {rows,issues}=format==='ofx'?parseOFX(clean):parseCSV(clean,invertCSV);
  const seen=new Map<string,number>(); const transactions:Transaction[]=[];
  for(const row of rows){
    const base=fingerprint({...row,account:label}); const count=(seen.get(base)||0)+1;seen.set(base,count);
    const key=row.externalId?JSON.stringify([normalize(label),'id',row.externalId]):JSON.stringify([base,'occurrence',count]);
    transactions.push({...row,account:label,key,category:suggestCategory(row.description,row.amountCents)});
  }
  return {transactions,issues};
}
export type Duplicate = 'exact'|'possible'|'none';
export function duplicateStatus(candidate: Transaction, existing:Transaction[]): Duplicate {
  if(existing.some(t=>t.key===candidate.key))return 'exact';
  if(existing.some(t=>fingerprint(t)===fingerprint(candidate)&&(!t.externalId||!candidate.externalId)))return 'possible';
  return 'none';
}
export function mergeTransactions(existing:Transaction[], approved:Transaction[]): Transaction[]{
  const keys=new Set(existing.map(t=>t.key));const result=[...existing];
  for(const t of approved) if(!keys.has(t.key)){result.push(t);keys.add(t.key);}
  return result.sort((a,b)=>b.date.localeCompare(a.date));
}
export function totals(transactions:Transaction[]) {
  return transactions.reduce((r,t)=>{if(t.category==='Transferência'){r.transfers+=t.amountCents;}else if(t.amountCents>0)r.income+=t.amountCents;else r.expense-=t.amountCents;return r;},{income:0,expense:0,transfers:0});
}
