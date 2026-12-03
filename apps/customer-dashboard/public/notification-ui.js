export function createNotificationUI({getState,esc,input,select,checkbox,heading,api,refresh,toast}){
  const hours=Array.from({length:24},(_,h)=>[h,String(h).padStart(2,'0')+':00']);
  function page(){
    const n=getState().notificationState,p=n.preferences,c=n.capabilities;
    const unavailable=c.demo?'External delivery is disabled in this demonstration. Preferences for timing can be saved.':!c.originReady?'Your administrator must configure the public HTTPS address and secure cookies.':'Your administrator must configure any channel shown as unavailable.';
    return heading('Reminders that reach you.','Choose how to receive reminders for follow-ups and deadlines assigned to you.')+
      `<section class="panel"><div class="panel-head"><h2>Delivery status</h2></div><div class="panel-body"><p>Email: <strong>${c.email?'Available':'Not configured'}</strong> · Phone / browser push: <strong>${c.push?'Available':'Not configured'}</strong></p><p>${esc(unavailable)}</p><p class="muted">SMS/text messaging is not included. On iPhone or iPad, add this website to your Home Screen and open it there before enabling notifications (iOS/iPadOS 16.4+). Your browser and phone must allow notifications.</p></div></section>`+
      `<section class="panel"><div class="panel-head"><h2>My notification preferences</h2></div><div class="panel-body"><form id="notification-preferences"><div class="form-grid">${input('Reminder email address','email',p.email,'email','maxlength="254" autocomplete="email"')}${checkbox('Email me a daily reminder digest','emailEnabled',p.emailEnabled,c.email&&p.emailVerified?'':'disabled')}${checkbox('Send reminders to my enabled devices','pushEnabled',p.pushEnabled,c.push&&n.devices.length?'':'disabled')}${select('Advance notice','leadDays',p.leadDays,[0,1,3,7,14,30,60,90].map(d=>[d,d===0?'Due today only':d+' days before']))}${checkbox('Include overdue follow-ups and deadlines','overdue',p.overdue)}${input('Delivery time zone','timeZone',p.timeZone,'text','required maxlength="80"')}${select('Send at or after','deliveryHour',p.deliveryHour,hours)}${select('Quiet hours start','quietStart',p.quietStart,hours)}${select('Quiet hours end','quietEnd',p.quietEnd,hours)}</div><div class="form-actions"><button class="primary" type="submit">Save notification preferences</button></div></form><p class="muted">One digest per channel/device per local day, while eligible assigned records exist. Due dates use each record’s time zone. A send hour inside quiet hours shifts to the next allowed hour, wrapping to morning when needed. Resolved, archived, reassigned and cancelled work is checked again before sending. Unverified dates and unassigned records are excluded. New changes after today’s digest appear in the next day’s digest.</p></div></section>`+
      `<section class="panel"><div class="panel-head"><h2>Email verification</h2></div><div class="panel-body"><p>${p.emailVerified?'Your current email address is verified. Save preferences to opt in.':'Save your email address, request a code, then enter the code from your inbox. Verification does not automatically opt you in.'}</p><button type="button" id="notification-send-code" ${c.email&&p.email?'':'disabled'}>Email me a verification code</button><form id="notification-verify" class="form-grid">${input('Email verification code','code','','text','required inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="one-time-code"')}<div class="actions"><button type="submit" ${c.email?'':'disabled'}>Verify email</button></div></form></div></section>`+
      `<section class="panel"><div class="panel-head"><h2>Phone and browser notifications</h2></div><div class="panel-body"><p>Only enable push on a private device. Lock-screen messages contain a generic reminder and open the sign-in page; customer names, findings and contact details are omitted. Permission alone does not guarantee the phone will display a notification.</p><div class="actions"><button type="button" id="notification-enable-device" ${c.push?'':'disabled'}>Enable notifications on this device</button><button type="button" id="notification-disable-device">Remove this browser’s subscription</button></div><h3>Enabled devices (${n.devices.length})</h3>${n.devices.map((d,i)=>`<p>Device ${i+1} <button type="button" data-remove-device="${esc(d.id)}">Remove device ${i+1}</button></p>`).join('')||'<p>No devices enabled.</p>'}<p class="muted">Remove old devices here. Signing out does not turn off opted-in reminders. Remove this browser’s subscription before another person signs in on a shared device. No application data is cached for offline use.</p></div></section>`+
      `<section class="panel"><div class="panel-head"><h2>Recent delivery attempts</h2></div><div class="panel-body">${n.history.length?'<ul>'+n.history.map(h=>`<li>${esc(h.at)} · ${esc(h.channel)} · ${esc(h.status)}</li>`).join('')+'</ul>':'No reminder delivery attempts yet.'}<p class="muted">“Accepted by provider” is not proof of receipt or reading. Failed or uncertain attempts are not automatically retried that day, to avoid duplicate messages. This is a reminder service, not emergency notification.</p></div></section>`;
  }
  function bind(){
    const run=async(button,fn)=>{button.disabled=true;try{await fn();}catch(e){toast(e.message);}finally{if(button.isConnected)button.disabled=false;}};
    const form=document.querySelector('#notification-preferences');
    if(!form)return;
    form.onsubmit=e=>{e.preventDefault();run(form.querySelector('button'),async()=>{
      const b=Object.fromEntries(new FormData(form));
      for(const k of ['emailEnabled','pushEnabled','overdue'])b[k]=form.elements[k].checked;
      for(const k of ['leadDays','deliveryHour','quietStart','quietEnd'])b[k]=Number(b[k]);
      await api('notifications/preferences','POST',b);await refresh();toast('Notification preferences saved.');
    });};
    document.querySelector('#notification-send-code').onclick=e=>run(e.target,async()=>{await api('notifications/email-code','POST',{});toast('Verification email accepted. Check your inbox for the code.');});
    document.querySelector('#notification-verify').onsubmit=e=>{e.preventDefault();run(e.target.querySelector('button'),async()=>{await api('notifications/verify-email','POST',{code:e.target.elements.code.value});await refresh();toast('Email verified. Enable email reminders in your preferences.');});};
    document.querySelector('#notification-enable-device').onclick=e=>run(e.target,async()=>{
      if(!window.isSecureContext||!('serviceWorker' in navigator)||!('PushManager' in window)||!('Notification' in window))throw Error('This browser needs HTTPS and web push support. On iPhone, open the installed Home Screen app.');
      // Permission is requested only after the user explicitly presses Enable.
      if(await Notification.requestPermission()!=='granted')throw Error('Notifications are blocked. Allow them in your browser or phone settings.');
      const reg=await navigator.serviceWorker.register('/sw.js');await navigator.serviceWorker.ready;
      let sub=await reg.pushManager.getSubscription();
      if(!sub){const key=getState().notificationState.publicKey;const bytes=Uint8Array.from(atob(key.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:bytes});}
      await api('notifications/subscribe','POST',{subscription:sub.toJSON()});await refresh();toast('This device is enabled.');
    });
    document.querySelector('#notification-disable-device').onclick=e=>run(e.target,async()=>{
      if('serviceWorker' in navigator){const reg=await navigator.serviceWorker.getRegistration('/');const sub=await reg?.pushManager.getSubscription();if(sub){await api('notifications/unsubscribe','POST',{endpoint:sub.endpoint});await sub.unsubscribe();}}
      await refresh();toast('This browser’s subscription is removed.');
    });
    document.querySelectorAll('[data-remove-device]').forEach(b=>b.onclick=()=>run(b,async()=>{await api('notifications/unsubscribe','POST',{id:b.dataset.removeDevice});await refresh();toast('Device removed.');}));
  }
  return {page,bind};
}
