/* Push only: no caching of private financial pages, tokens or responses. */
self.addEventListener('push', event => {
  let message={title:'Controle Financeiro',body:'Abra o aplicativo para conferir seu resumo.',tag:'controle-financeiro',url:'/'};
  try { if(event.data) message={...message,...event.data.json()}; } catch {}
  event.waitUntil(self.registration.showNotification(
    String(message.title).slice(0,120),
    {body:String(message.body).slice(0,300),tag:String(message.tag).slice(0,100),icon:'/finance-icon-192.png',data:{url:message.url==='/?resumo=diario'?'/?resumo=diario':'/'}}
  ));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const path=event.notification.data?.url==='/?resumo=diario'?'/?resumo=diario':'/';
  const target=new URL(path,self.location.origin).href;
  event.waitUntil((async()=>{
    const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    for(const client of windows){
      if(new URL(client.url).origin===self.location.origin&&'focus' in client){
        await client.navigate(target);
        return client.focus();
      }
    }
    return self.clients.openWindow(target);
  })());
});
