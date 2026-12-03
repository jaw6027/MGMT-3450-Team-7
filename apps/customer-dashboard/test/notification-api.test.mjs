import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import webpush from 'web-push';
import {createCustomerApp} from '../server.mjs';
import {inDeliveryWindow,validateSubscription} from '../notifications.mjs';

const keys=webpush.generateVAPIDKeys();
const config={origin:'https://cstc.example.invalid',emailKey:'test-only',from:'reminders@example.invalid',publicKey:keys.publicKey,privateKey:keys.privateKey,subject:'mailto:admin@example.invalid'};
const subscription={endpoint:'https://fcm.googleapis.com/fcm/send/test-only',keys:{p256dh:keys.publicKey,auth:Buffer.alloc(16,1).toString('base64url')}};
async function fixture(t,{live=true,pushError,emailError}={}){
  const dir=mkdtempSync('/tmp/cstc-notification-test-'),messages=[],pushes=[];
  let at='2026-12-10T18:00:00Z',app,origin;
  const options={config,allowDemoForTests:live,autoStart:false,clock:()=>at,transports:{email:async m=>{messages.push(m);if(emailError)throw emailError;},push:async(s,p)=>{pushes.push({s,p});if(pushError)throw pushError;}}};
  const start=async()=>{app=createCustomerApp({dataDir:dir,demo:true,notificationOptions:options});await new Promise(r=>app.server.listen(0,'127.0.0.1',r));origin='http://127.0.0.1:'+app.server.address().port;};await start();
  app.db.prepare("UPDATE records SET data=json_set(data,'$.originalDueDate','2026-12-08') WHERE kind='finding'").run();
  app.db.prepare("UPDATE records SET data=json_set(data,'$.scheduledAt','2099-01-01T00:00:00Z') WHERE kind='inspection'").run();
  app.db.prepare("UPDATE records SET data=json_set(data,'$.followUpDate','2026-12-08') WHERE kind='prospect'").run();
  t.after(async()=>{await new Promise(r=>app.server.close(r));app.db.close();rmSync(dir,{recursive:true,force:true});});
  const as=async id=>{
    let cookie='';const call=async(path,body)=>{const r=await fetch(origin+'/api/'+path,{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json',cookie},body:body===undefined?undefined:JSON.stringify(body)});if(r.headers.get('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0];return {status:r.status,body:await r.json()};};
    assert.equal((await call('session',{id})).status,200);return call;
  };
  return {as,messages,pushes,get app(){return app;},setAt:v=>at=v,restart:async()=>{await new Promise(r=>app.server.close(r));app.db.close();await start();}};
}
async function enableEmail(f,call,email='owner@example.invalid'){
  assert.equal((await call('notifications/preferences',{email})).status,200);
  assert.equal((await call('notifications/email-code',{})).status,200);
  const code=f.messages.at(-1).text.match(/\b\d{6}\b/)[0];
  assert.equal((await call('notifications/verify-email',{code})).status,200);
  assert.equal((await call('notifications/preferences',{emailEnabled:true})).status,200);
}
test('verified opt-in email sends generic assigned reminders once per day across server restarts',async t=>{
  const f=await fixture(t),customer=await f.as('customer-a');
  assert.equal((await customer('notifications/preferences',{emailEnabled:true})).status,400);
  await enableEmail(f,customer);assert.equal(f.messages.length,1);
  await f.app.notifications.tick();assert.equal(f.messages.length,2);
  assert(!f.messages[1].text.includes('Sample'));assert(!f.messages[1].text.includes('finding-a'));
  assert.match(f.messages[1].text,/https:\/\/cstc.example.invalid/);
  await f.app.notifications.tick();await f.restart();await f.app.notifications.tick();assert.equal(f.messages.length,2);
  f.setAt('2026-12-11T18:00:00Z');await f.app.notifications.tick();assert.equal(f.messages.length,3);
  assert.equal((await customer('notifications')).body.history.length,2);
  await customer('notifications/preferences',{emailEnabled:false});f.setAt('2026-12-12T18:00:00Z');await f.app.notifications.tick();assert.equal(f.messages.length,3);
});
test('email verification expires, limits guesses and resets on address changes; settings stay private',async t=>{
  const f=await fixture(t),a=await f.as('customer-a'),b=await f.as('customer-b');
  await a('notifications/preferences',{email:'first@example.invalid'});await a('notifications/email-code',{});
  assert.equal((await a('notifications/email-code',{})).status,429);
  const code=f.messages[0].text.match(/\b\d{6}\b/)[0];
  for(let i=0;i<5;i++)assert.equal((await a('notifications/verify-email',{code:'wrong'})).status,400);
  assert.equal((await a('notifications/verify-email',{code})).status,400);
  f.setAt('2026-12-10T18:02:00Z');await a('notifications/email-code',{});
  const expired=f.messages.at(-1).text.match(/\b\d{6}\b/)[0];f.setAt('2026-12-10T18:18:00Z');
  assert.equal((await a('notifications/verify-email',{code:expired})).status,400);
  await enableEmail(f,a,'first@example.invalid');
  const view=(await a('notifications')).body;assert(!JSON.stringify(view).includes('codeHash'));assert(!JSON.stringify(view).includes('test-only'));
  assert.equal((await b('notifications')).body.preferences.email,'');
  await a('notifications/preferences',{email:'changed@example.invalid'});const p=(await a('notifications')).body.preferences;
  assert.equal(p.emailVerified,false);assert.equal(p.emailEnabled,false);
  assert.equal((await a('notifications/preferences',{timeZone:'Fake/Zone'})).status,400);
  assert.equal((await a('notifications/preferences',{quietStart:8,quietEnd:8})).status,400);
});
test('quiet hours, source verification, closed records and access changes suppress delivery',async t=>{
  const f=await fixture(t),a=await f.as('customer-a');await enableEmail(f,a);
  f.setAt('2026-12-10T06:00:00Z');await f.app.notifications.tick();assert.equal(f.messages.length,1);
  f.setAt('2026-12-10T18:00:00Z');await a('notifications/preferences',{overdue:false});await f.app.notifications.tick();assert.equal(f.messages.length,1);
  await a('notifications/preferences',{overdue:true});
  const row=f.app.db.prepare("SELECT data FROM records WHERE id='finding-a'").get();const record=JSON.parse(row.data);
  record.deadlineType='Unverified date';f.app.db.prepare("UPDATE records SET data=? WHERE id='finding-a'").run(JSON.stringify(record));await f.app.notifications.tick();assert.equal(f.messages.length,1);
  record.deadlineType='Internal target';record.state='Closed';f.app.db.prepare("UPDATE records SET data=? WHERE id='finding-a'").run(JSON.stringify(record));await f.app.notifications.tick();assert.equal(f.messages.length,1);
  record.state='Assigned';f.app.db.prepare("UPDATE records SET data=? WHERE id='finding-a'").run(JSON.stringify(record));
  f.app.db.prepare("UPDATE users SET orgs='[\"org-b\"]' WHERE id='customer-a'").run();await f.app.notifications.tick();assert.equal(f.messages.length,1);
});
test('prospect follow-ups notify only their internal owner and stop when won',async t=>{
  const f=await fixture(t),staff=await f.as('coordinator');await enableEmail(f,staff);
  f.app.db.prepare("UPDATE records SET data=json_set(data,'$.scheduledAt','2099-01-01T00:00:00Z') WHERE kind='inspection'").run();
  f.app.db.prepare("UPDATE records SET data=json_set(data,'$.followUpDate','2026-12-10') WHERE kind='prospect'").run();
  await f.app.notifications.tick();assert.equal(f.messages.length,2);
  f.setAt('2026-12-11T18:00:00Z');f.app.db.prepare("UPDATE records SET data=json_set(data,'$.state','Won') WHERE kind='prospect'").run();
  await f.app.notifications.tick();assert.equal(f.messages.length,2);
});
test('push subscriptions are owner-scoped, validate destinations, and expire on provider 410',async t=>{
  const f=await fixture(t,{pushError:Object.assign(Error('Gone'),{statusCode:410})}),a=await f.as('customer-a'),b=await f.as('customer-b');
  assert.equal((await a('notifications/subscribe',{subscription:{...subscription,endpoint:'https://127.0.0.1/private'}})).status,400);
  assert.equal((await a('notifications/subscribe',{subscription:{...subscription,keys:{auth:'invalid',p256dh:'invalid'}}})).status,400);
  const n=await a('notifications/subscribe',{subscription});assert.equal(n.status,200);const id=n.body.devices[0].id;
  await b('notifications/unsubscribe',{id});assert.equal((await a('notifications')).body.devices.length,1);
  assert.equal((await b('notifications/subscribe',{subscription})).status,409);
  await f.app.notifications.tick();assert.equal(f.pushes.length,1);assert(!f.pushes[0].p.includes('Sample'));
  assert.equal((await a('notifications')).body.devices.length,0);
  assert.match((await a('notifications')).body.history[0].status,/410/);
  await f.app.notifications.tick();assert.equal(f.pushes.length,1);
});
test('uncertain provider responses are recorded without duplicate retries and demo never sends',async t=>{
  const f=await fixture(t),a=await f.as('customer-a');await enableEmail(f,a);
  await a('notifications/subscribe',{subscription});
  // A crash leaves a durable Sending row, converted to Unknown after restart.
  f.app.db.prepare('INSERT INTO notification_deliveries VALUES(?,?,?,?,?,?,?)').run('interrupted','customer-a','Email', (await import('node:crypto')).createHash('sha256').update('owner@example.invalid').digest('hex'),'2026-12-10','Sending','2026-12-10T18:00:00Z');
  await f.restart();await f.app.notifications.tick();assert.equal(f.messages.length,1);assert.equal(f.pushes.length,1);
  assert((await a('notifications')).body.history.some(h=>h.status.includes('Unknown')));
  const demo=await fixture(t,{live:false}),d=await demo.as('customer-a');
  assert.equal((await d('notifications')).body.capabilities.email,false);
  assert.equal((await d('notifications/email-code',{})).status,503);
  assert.equal((await d('notifications/subscribe',{subscription})).status,503);await demo.app.notifications.tick();assert.equal(demo.messages.length,0);
});
test('time-zone delivery handles daytime and overnight quiet hours and rejects arbitrary push hosts',()=>{
  const p={timeZone:'America/Los_Angeles',deliveryHour:9,quietStart:20,quietEnd:8};
  assert.equal(inDeliveryWindow(p,'2026-12-10T17:00:00Z'),true);
  assert.equal(inDeliveryWindow(p,'2026-12-10T16:00:00Z'),false);
  assert.equal(inDeliveryWindow(p,'2026-12-11T05:00:00Z'),false);
  assert.equal(inDeliveryWindow({...p,quietStart:10,quietEnd:14},'2026-12-10T20:00:00Z'),false);
  assert.equal(inDeliveryWindow({...p,deliveryHour:22},'2026-12-10T16:00:00Z'),true);
  assert.throws(()=>validateSubscription({...subscription,endpoint:'https://fcm.googleapis.com.evil.invalid/x'}));
});
