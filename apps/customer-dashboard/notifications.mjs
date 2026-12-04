import {createHash,randomInt,randomUUID} from 'node:crypto';
import webpush from 'web-push';
import {canSee,fail,localDay,reminderRecords,zone} from './model.mjs';
import {mayReadRelationship} from './relationships.mjs';

const digest=value=>createHash('sha256').update(value).digest('hex');
const defaults={email:'',emailEnabled:false,pushEnabled:false,leadDays:7,overdue:true,timeZone:'America/Los_Angeles',deliveryHour:9,quietStart:20,quietEnd:8};
const emailAddress=value=>typeof value==='string'&&value.length<=254&&/^[^\s@<>\r\n]+@[^\s@<>\r\n]+\.[^\s@<>\r\n]+$/.test(value);
export function notificationConfig(env=process.env){
  let origin='';try{const u=new URL(env.CUSTOMER_PUBLIC_ORIGIN);if(u.protocol==='https:'&&!u.username&&!u.password&&u.pathname==='/'&&!u.search&&!u.hash)origin=u.origin;}catch{}
  return {origin,emailKey:env.CUSTOMER_RESEND_API_KEY||'',from:env.CUSTOMER_NOTIFICATION_FROM||'',publicKey:env.CUSTOMER_VAPID_PUBLIC_KEY||'',privateKey:env.CUSTOMER_VAPID_PRIVATE_KEY||'',subject:env.CUSTOMER_VAPID_SUBJECT||''};
}
export function inDeliveryWindow(p,at){
  const hour=Number(new Intl.DateTimeFormat('en-US',{timeZone:p.timeZone,hour:'numeric',hourCycle:'h23'}).format(new Date(at)));
  const quiet=h=>p.quietStart<p.quietEnd?h>=p.quietStart&&h<p.quietEnd:h>=p.quietStart||h<p.quietEnd;
  let effective=p.deliveryHour;
  for(let i=0;i<24&&quiet(effective);i++)effective=(effective+1)%24;
  return hour>=effective&&!quiet(hour);
}
// Only known browser push services are accepted; an arbitrary user URL must never become an SSRF target.
export function validateSubscription(value){
  let u;try{u=new URL(value?.endpoint);}catch{fail('Invalid browser push subscription.');}
  if(u.protocol!=='https:'||u.port||u.username||u.password||u.hash||u.href.length>2048||!(
    u.hostname==='fcm.googleapis.com'||u.hostname==='updates.push.services.mozilla.com'||u.hostname==='web.push.apple.com'||/^[a-z0-9-]+\.notify\.windows\.com$/.test(u.hostname)
  ))fail('This browser push service is not supported.');
  const p=value.keys?.p256dh,a=value.keys?.auth;
  if(typeof p!=='string'||typeof a!=='string'||!/^[\w-]+={0,2}$/.test(p)||!/^[\w-]+={0,2}$/.test(a)||Buffer.from(p,'base64url').length!==65||Buffer.from(p,'base64url')[0]!==4||Buffer.from(a,'base64url').length!==16)fail('Invalid browser push keys.');
  return {endpoint:u.href,keys:{p256dh:p,auth:a}};
}

export function createNotificationService({db,demo,secure,users,records,config=notificationConfig(),transports={},allowDemoForTests=false,clock=()=>new Date().toISOString()}){
  db.exec(`CREATE TABLE IF NOT EXISTS notification_preferences(user_id TEXT PRIMARY KEY,data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS notification_subscriptions(id TEXT PRIMARY KEY,user_id TEXT NOT NULL,endpoint TEXT UNIQUE NOT NULL,data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS notification_deliveries(id TEXT PRIMARY KEY,user_id TEXT NOT NULL,channel TEXT NOT NULL,target TEXT NOT NULL,day TEXT NOT NULL,status TEXT NOT NULL,at TEXT NOT NULL,UNIQUE(user_id,channel,target,day));`);
  // Delivery interrupted by shutdown has an uncertain outcome. Do not automatically send it again.
  db.prepare("UPDATE notification_deliveries SET status='Unknown — interrupted; not retried' WHERE status='Sending'").run();
  const live=!!config.origin&&((!demo&&secure)||allowDemoForTests);
  let pushReady=false;
  try{webpush.getVapidHeaders(config.origin||'https://example.invalid',config.subject,config.publicKey,config.privateKey,'aes128gcm');pushReady=true;}catch{}
  const capabilities={email:live&&!!(config.emailKey&&emailAddress(config.from)),push:live&&pushReady,demo,originReady:!!config.origin};
  const load=id=>({...defaults,...JSON.parse(db.prepare('SELECT data FROM notification_preferences WHERE user_id=?').get(id)?.data||'{}')});
  const save=(id,p)=>db.prepare('INSERT INTO notification_preferences VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET data=excluded.data').run(id,JSON.stringify(p));
  const subscriptions=id=>db.prepare('SELECT id,data FROM notification_subscriptions WHERE user_id=?').all(id);
  function view(user){
    const p=load(user.id),{codeHash,codeExpires,codeAttempts,codeSentAt,verifiedEmail,...publicPreferences}=p;
    return {preferences:{...publicPreferences,emailVerified:!!p.email&&p.verifiedEmail===p.email},capabilities,publicKey:capabilities.push?config.publicKey:'',devices:subscriptions(user.id).map(({id})=>({id})),history:db.prepare('SELECT channel,status,at FROM notification_deliveries WHERE user_id=? ORDER BY at DESC LIMIT 20').all(user.id)};
  }
  async function sendEmail({to,subject,text,key}){
    if(transports.email)return transports.email({to,subject,text,key});
    const r=await fetch('https://api.resend.com/emails',{method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),headers:{Authorization:'Bearer '+config.emailKey,'Content-Type':'application/json','Idempotency-Key':key},body:JSON.stringify({from:config.from,to:[to],subject,text})});
    if(!r.ok)throw Object.assign(Error('Email provider rejected the request.'),{statusCode:r.status});
    const receipt=await r.json();if(!receipt.id)throw Error('Email acceptance could not be confirmed.');return receipt;
  }
  async function mutate(path,b,user){
    const p=load(user.id);
    if(path==='/api/notifications/preferences'){
      const next={...p};
      for(const k of ['emailEnabled','pushEnabled','overdue'])if(b[k]!==undefined){if(typeof b[k]!=='boolean')fail('Choose valid notification preferences.');next[k]=b[k];}
      if(b.email!==undefined){if(b.email!==''&&!emailAddress(b.email))fail('Enter a valid email address.');next.email=b.email.trim();if(next.email!==p.email){next.emailEnabled=false;delete next.verifiedEmail;delete next.codeHash;}}
      if(b.leadDays!==undefined){if(![0,1,3,7,14,30,60,90].includes(b.leadDays))fail('Choose a valid reminder window.');next.leadDays=b.leadDays;}
      if(b.timeZone!==undefined)next.timeZone=zone(b.timeZone);
      for(const k of ['deliveryHour','quietStart','quietEnd'])if(b[k]!==undefined){if(!Number.isInteger(b[k])||b[k]<0||b[k]>23)fail('Choose an hour from 0 to 23.');next[k]=b[k];}
      if(next.quietStart===next.quietEnd)fail('Quiet hours must have different start and end times.');
      if(next.emailEnabled&&(!capabilities.email||next.verifiedEmail!==next.email))fail('Configure email delivery and verify your address before enabling email reminders.');
      if(next.pushEnabled&&(!capabilities.push||!subscriptions(user.id).length))fail('Enable this device before enabling push reminders.');
      save(user.id,next);return view(user);
    }
    if(path==='/api/notifications/email-code'){
      if(!capabilities.email)fail('Email delivery requires shared HTTPS mode and a configured email provider.',503);
      if(!emailAddress(p.email))fail('Save your email address first.');
      if(p.codeSentAt&&Date.parse(clock())-Date.parse(p.codeSentAt)<60000)fail('Wait one minute before requesting another code.',429);
      const code=String(randomInt(100000,1000000));p.codeHash=digest(code);p.codeExpires=Date.parse(clock())+15*60000;p.codeAttempts=0;p.codeSentAt=clock();save(user.id,p);
      try{await sendEmail({to:p.email,subject:'Verify your CSTC reminder email',text:`Your CSTC verification code is ${code}. It expires in 15 minutes. If you did not request this, ignore this email.`,key:randomUUID()});}catch{delete p.codeHash;save(user.id,p);fail('Verification email could not be confirmed. Check the address and provider configuration before trying again.',502);}
      return {ok:true};
    }
    if(path==='/api/notifications/verify-email'){
      if(!capabilities.email)fail('Email delivery is not configured.',503);
      p.codeAttempts=(p.codeAttempts||0)+1;save(user.id,p);
      if(!p.codeHash||p.codeExpires<Date.parse(clock())||p.codeAttempts>5||typeof b.code!=='string'||digest(b.code)!==p.codeHash)fail('Code is incorrect or expired. Request a new code.');
      p.verifiedEmail=p.email;delete p.codeHash;save(user.id,p);return view(user);
    }
    if(path==='/api/notifications/subscribe'){
      if(!capabilities.push)fail('Push delivery requires shared HTTPS mode and configured web push keys.',503);
      const sub=validateSubscription(b.subscription),endpoint=digest(sub.endpoint);
      const existing=db.prepare('SELECT user_id FROM notification_subscriptions WHERE endpoint=?').get(endpoint);
      if(existing&&existing.user_id!==user.id)fail('Remove this device from its previous account before subscribing.',409);
      if(!existing&&subscriptions(user.id).length>=5)fail('Remove an old device before adding another (maximum five).');
      db.prepare('INSERT INTO notification_subscriptions VALUES(?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET data=excluded.data').run(randomUUID(),user.id,endpoint,JSON.stringify(sub));
      p.pushEnabled=true;save(user.id,p);return view(user);
    }
    if(path==='/api/notifications/unsubscribe'){
      if(typeof b.id==='string')db.prepare('DELETE FROM notification_subscriptions WHERE id=? AND user_id=?').run(b.id,user.id);
      else if(typeof b.endpoint==='string'&&b.endpoint.length<=2048)db.prepare('DELETE FROM notification_subscriptions WHERE endpoint=? AND user_id=?').run(digest(b.endpoint),user.id);
      else fail('Choose a device.');
      if(!subscriptions(user.id).length){p.pushEnabled=false;save(user.id,p);}return view(user);
    }
    fail('Notification endpoint not found.',404);
  }
  const eligibleFor=(user,p,at)=>reminderRecords(records().filter(r=>canSee(user,r)&&mayReadRelationship(user,r)),at,p.leadDays).some(r=>r.owner===user.id&&r.verified&&r.advanceWindow==='Within advance window'&&(p.overdue||r.status!=='Overdue'));
  let busy=false,stopped=false,timer;
  async function tick(){
    if(busy||stopped||(!capabilities.email&&!capabilities.push))return;
    busy=true;
    try{for(const user of users().filter(u=>!u.disabled)){
      if(stopped)break;
      const p=load(user.id),at=clock();if(!inDeliveryWindow(p,at))continue;
      if(!eligibleFor(user,p,at))continue;
      const day=localDay(at,p.timeZone),jobs=[];
      if(p.emailEnabled&&p.verifiedEmail===p.email&&capabilities.email)jobs.push({channel:'Email',target:digest(p.email),to:p.email});
      if(p.pushEnabled&&capabilities.push)for(const s of subscriptions(user.id))jobs.push({channel:'Push',target:s.id,subscription:JSON.parse(s.data)});
      for(const job of jobs){
        if(stopped)break;
        const currentUser=users().find(u=>u.id===user.id&&!u.disabled),current=load(user.id);
        if(!currentUser||!inDeliveryWindow(current,clock())||!eligibleFor(currentUser,current,clock()))continue;
        if(job.channel==='Email'&&(!current.emailEnabled||current.email!==job.to||current.verifiedEmail!==job.to))continue;
        if(job.channel==='Push'&&(!current.pushEnabled||!subscriptions(user.id).some(s=>s.id===job.target)))continue;
        const identifier=randomUUID();
        if(!db.prepare("INSERT OR IGNORE INTO notification_deliveries VALUES(?,?,?,?,?,'Sending',?)").run(identifier,user.id,job.channel,job.target,day,at).changes)continue;
        let status='Accepted by provider';
        try{
          const text='You have assigned follow-ups or deadlines to review in CSTC. Sign in to see current details.\n'+config.origin+'/\nManage or disable reminders in Notification preferences.';
          if(job.channel==='Email')await sendEmail({to:job.to,subject:'Your CSTC follow-up and deadline reminder',text,key:identifier});
          else {
            const payload=JSON.stringify({title:'CSTC reminder',body:'You have assigned follow-ups or deadlines. Sign in to review.'});
            if(transports.push)await transports.push(job.subscription,payload);
            else await webpush.sendNotification(job.subscription,payload,{vapidDetails:{subject:config.subject,publicKey:config.publicKey,privateKey:config.privateKey},TTL:3600,timeout:15000});
          }
        }catch(e){
          status=e.statusCode?'Rejected by provider ('+Number(e.statusCode)+')':'Unknown — delivery could not be confirmed';
          if(!stopped&&job.channel==='Push'&&[404,410].includes(e.statusCode))db.prepare('DELETE FROM notification_subscriptions WHERE id=?').run(job.target);
        }
        if(stopped)break;
        db.prepare('UPDATE notification_deliveries SET status=? WHERE id=?').run(status,identifier);
      }
    }}finally{busy=false;}
  }
  // One scheduler per app process. Durable unique daily keys prevent duplicate digests after restart.
  function start(){stopped=false;void tick().catch(()=>{});timer=setInterval(()=>void tick().catch(()=>{}),60000);timer.unref();}
  function stop(){stopped=true;clearInterval(timer);}
  return {view,mutate,tick,start,stop,sendAcknowledgment:async args=>{if(demo)fail('Demo acknowledgments never send externally.');return sendEmail(args);}};
}
