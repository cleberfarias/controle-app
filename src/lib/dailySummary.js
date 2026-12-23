// Shared by the dashboard and the server. These are imported flows, not accounting income.
function dayInBrazil(now = new Date()) {
  return new Intl.DateTimeFormat('sv-SE', {timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
}
function previousDay(now = new Date()) {
  const day=dayInBrazil(now);
  const d=new Date(day+'T12:00:00Z');
  d.setUTCDate(d.getUTCDate()-1);
  return d.toISOString().slice(0,10);
}
function dailySummary(rows, day) {
  const summary={credits:0,debits:0,cardDebits:0,cardCredits:0,billPayments:0,count:0};
  const seen=new Set();
  for(const row of Array.isArray(rows)?rows:[]){
    if(row.date!==day || !Number.isSafeInteger(row.amountCents) || !['BANK','CREDIT'].includes(row.kind))continue;
    const key=row.accountId+':'+row.id;
    if(seen.has(key))continue;
    seen.add(key);summary.count++;
    if(row.billPayment){if(row.kind==='BANK'&&row.amountCents<0)summary.billPayments-=row.amountCents;continue;}
    if(row.kind==='BANK'){if(row.amountCents>0)summary.credits+=row.amountCents;else summary.debits-=row.amountCents;}
    else if(row.amountCents<0)summary.cardDebits-=row.amountCents;
    else summary.cardCredits+=row.amountCents;
  }
  return summary;
}
// A daily notification must use a snapshot collected today, even at a month boundary.
function isFreshForDay(snapshot, now = new Date()) {
  if(!snapshot || !snapshot.synced_at)return false;
  const stamp=new Date(snapshot.synced_at);
  return Number.isFinite(stamp.getTime()) && stamp.getTime()<=now.getTime()+60000 && dayInBrazil(stamp)===dayInBrazil(now);
}
// The least recently updated selected bank must report today, and app collection must be current.
function isDailyCoverageConfirmed(snapshot, now = new Date()) {
  if(!isFreshForDay(snapshot, now)||!snapshot.provider_synced_at)return false;
  return isFreshForDay({synced_at:snapshot.provider_synced_at},now);
}
function brl(cents){return new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(cents/100);}
function summaryPayload(day, summary, includeValues){
  const date=day.split('-').reverse().join('/');
  const title='Controle Financeiro · '+date;
  let body;
  if(!summary)body='A atualização de todos os bancos ainda não está confirmada. Abra o app para conferir os dados disponíveis.';
  else if(!summary.count)body='Nenhuma movimentação retornada na importação deste dia. Consulte o aplicativo.';
  else if(includeValues)body='Entradas em conta '+brl(summary.credits)+' · saídas sem faturas '+brl(summary.debits)+' · compras no cartão '+brl(summary.cardDebits)+'.';
  else body='Seu resumo diário está disponível. Abra o app para conferir entradas, saídas e cartões.';
  return {title,body,tag:'controle-diario-'+day,url:'/?resumo=diario'};
}
module.exports={dayInBrazil,previousDay,dailySummary,isFreshForDay,isDailyCoverageConfirmed,brl,summaryPayload};
