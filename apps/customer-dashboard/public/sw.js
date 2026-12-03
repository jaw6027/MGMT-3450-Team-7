// Web push only. Do not cache authenticated pages, customer data, or API responses.
self.addEventListener('push',event=>{
  event.waitUntil(self.registration.showNotification('CSTC reminder',{
    body:'You have assigned follow-ups or deadlines. Sign in to review.',
    icon:'/app-icon.svg',tag:'cstc-daily-reminder',data:{url:'/'}
  }));
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  event.waitUntil((async()=>{
    const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const existing=windows.find(w=>w.url===self.location.origin+'/');
    if(existing)return existing.focus();
    return self.clients.openWindow('/');
  })());
});
