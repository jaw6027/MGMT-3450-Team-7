import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {createCustomerApp} from '../server.mjs';

const future=(hours=48)=>new Date(Date.now()+hours*3600000).toISOString();
const request=()=>({orgId:'org-a',siteId:'site-a',topic:'Moving from paper to online',method:'Phone',duration:30,zone:'America/Los_Angeles',requestedAt:future(),needs:'Please walk me through reading my messages slowly.'});
const confirmation=(r,at=r.requestedAt)=>({version:r.version,assignedTo:'coordinator',scheduledAt:at,duration:30,method:'Phone',zone:'America/Los_Angeles',instructions:'We will agree on the callback arrangements in this private conversation.'});
async function fixture(t){
  const dataDir=mkdtempSync('/tmp/cstc-help-api-');let app,origin;
  const start=async()=>{app=createCustomerApp({dataDir,demo:true});await new Promise(r=>app.server.listen(0,'127.0.0.1',r));origin='http://127.0.0.1:'+app.server.address().port;};await start();
  t.after(async()=>{await new Promise(r=>app.server.close(r));app.db.close();rmSync(dataDir,{recursive:true,force:true});});
  const as=async id=>{let cookie='';const call=async(path,body)=>{const res=await fetch(origin+'/api/'+path,{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json',cookie},body:body===undefined?undefined:JSON.stringify(body)});if(res.headers.get('set-cookie'))cookie=res.headers.get('set-cookie').split(';')[0];return {status:res.status,body:await res.json()};};assert.equal((await call('session',{id})).status,200);return call;};
  return {as,get app(){return app;},restart:async()=>{await new Promise(r=>app.server.close(r));app.db.close();await start();}};
}
test('help chat needs no meeting and saves private questions, staff replies and unread updates',async t=>{
  const f=await fixture(t),client=await f.as('customer-a'),office=await f.as('coordinator'),other=await f.as('customer-b');
  const created=await client('help-chats',{orgId:'org-a',siteId:'site-a',topic:'Getting started',text:'Where do I find my new messages?'});assert.equal(created.status,200);
  const m=created.body;assert.equal(m.kind,'message');assert.equal(m.supportChat,true);assert.equal(m.requestedBy,'customer-a');
  assert.equal(f.app.db.prepare("SELECT COUNT(*) AS n FROM records WHERE kind='help-meeting'").get().n,0);
  assert.equal((await other('records/'+m.id)).status,404);
  assert.equal((await office('state')).body.messageUnread[m.id],1);
  const reply=await office('messages/'+m.id+'/reply',{version:m.version,text:'Open Messages in the left menu, then choose Open conversation.'});assert.equal(reply.status,200);
  assert.equal((await client('state')).body.messageUnread[m.id],1);
  await f.restart();assert.equal((await client('records/'+m.id)).body.thread.length,2);
  assert.equal((await client('help-chats',{orgId:'org-a',siteId:'site-a',topic:'Getting started',text:''})).status,400);
});
test('client requests and office confirmation persist with linked message updates and personal read markers',async t=>{
  const f=await fixture(t),client=await f.as('customer-a'),office=await f.as('coordinator');
  let response=await client('help-meetings',request());assert.equal(response.status,200,JSON.stringify(response.body));let r=response.body;
  assert.equal(r.state,'Requested');assert.equal(r.scheduledAt,'');assert(r.messageId);
  const message=(await client('records/'+r.messageId)).body;assert.equal(message.relatedId,r.id);assert.equal(message.thread.length,1);
  assert.equal((await client('state')).body.messageUnread[r.messageId],0);
  assert.equal((await office('state')).body.messageUnread[r.messageId],1);
  response=await office('help-meetings/'+r.id+'/confirm',confirmation(r));assert.equal(response.status,200,JSON.stringify(response.body));r=response.body;
  assert.equal(r.state,'Confirmed');assert.equal(r.assignedTo,'coordinator');
  const updated=(await client('records/'+r.messageId)).body;assert.equal(updated.thread.length,2);assert.match(updated.thread.at(-1).text,/Meeting confirmed/);
  assert.equal((await client('state')).body.messageUnread[r.messageId],1);
  assert.equal((await client('message-reads',{messageId:r.messageId,seenCount:updated.thread.length})).status,200);
  assert.equal((await client('state')).body.messageUnread[r.messageId],0);
  const reply=await office('messages/'+r.messageId+'/reply',{version:updated.version,text:'We can take this one step at a time.'});assert.equal(reply.status,200);
  // Marking an older displayed message length must not mark a new reply read.
  await client('message-reads',{messageId:r.messageId,seenCount:updated.thread.length});
  assert.equal((await client('state')).body.messageUnread[r.messageId],1);
  await f.restart();assert.equal((await client('records/'+r.id)).body.state,'Confirmed');assert.equal((await client('state')).body.messageUnread[r.messageId],1);
  const latest=(await client('records/'+r.messageId)).body;
  assert.equal((await client('messages/'+r.messageId+'/reply',{version:latest.version,text:'Thank you. Please show me how to find new messages.'})).status,200);
});
test('help conversations stay private from other clients, other organizations and revoked property access',async t=>{
  const f=await fixture(t),client=await f.as('customer-a'),other=await f.as('customer-b'),admin=await f.as('admin');
  assert.equal((await admin('users',{id:'same-org',name:'Another client at the same property',password:'test-password-private-123',roles:['Customer'],orgIds:['org-a'],siteIds:['site-a']})).status,200);
  const neighbor=await f.as('same-org'),r=(await client('help-meetings',request())).body;
  const chat=(await client('help-chats',{orgId:'org-a',siteId:'site-a',topic:'Getting started',text:'A private app question.'})).body;
  for(const person of [other,neighbor]){
    assert.equal((await person('records/'+chat.id)).status,404);
    assert.equal((await person('records/'+r.id)).status,404);assert.equal((await person('records/'+r.messageId)).status,404);
    assert.equal((await person('message-reads',{messageId:r.messageId,seenCount:1})).status,404);
    assert.equal((await person('messages/'+r.messageId+'/reply',{version:1,text:'Not allowed'})).status,404);
    const state=(await person('state')).body;assert(!state.records.some(x=>[r.id,r.messageId,chat.id].includes(x.id)));assert(!state.activity.some(x=>[r.id,r.messageId,chat.id].includes(x.record_id)));assert.equal(state.messageUnread[r.messageId],undefined);assert.equal(state.messageUnread[chat.id],undefined);
  }
  assert.equal((await other('help-meetings',request())).status,404);
  f.app.db.prepare("UPDATE users SET sites='[\"site-a2\"]' WHERE id='customer-a'").run();
  assert.equal((await client('records/'+r.id)).status,404);assert.equal((await client('state')).body.records.some(x=>x.id===r.messageId),false);
});
test('office confirmation checks worker eligibility, stale versions, time conflicts and retained reservations',async t=>{
  const f=await fixture(t),client=await f.as('customer-a'),office=await f.as('coordinator'),inspector=await f.as('inspector');
  let r=(await client('help-meetings',request())).body;
  assert.equal((await client('help-meetings/'+r.id+'/confirm',confirmation(r))).status,403);
  assert.equal((await inspector('help-meetings/'+r.id+'/confirm',confirmation(r))).status,403);
  for(const assignedTo of ['customer-a','inspector','missing'])assert.equal((await office('help-meetings/'+r.id+'/confirm',{...confirmation(r),assignedTo})).status,400);
  assert.equal((await office('help-meetings/'+r.id+'/confirm',{...confirmation(r),version:0})).status,409);
  const slot=r.requestedAt;r=(await office('help-meetings/'+r.id+'/confirm',confirmation(r))).body;
  let second=(await client('help-meetings',request())).body;
  assert.equal((await office('help-meetings/'+second.id+'/confirm',confirmation(second,slot))).status,409);
  r=(await client('help-meetings/'+r.id+'/reschedule',{version:r.version,requestedAt:future(72),zone:'UTC',note:'I need another time.'})).body;
  assert.equal(r.state,'Reschedule requested');assert.equal(r.scheduledAt,slot);
  assert.equal((await office('help-meetings/'+second.id+'/confirm',confirmation(second,slot))).status,409);
  const cancel=await client('help-meetings/'+r.id+'/cancel',{version:r.version,note:'I will request help another day.'});assert.equal(cancel.status,200);
  second=(await office('help-meetings/'+second.id+'/confirm',confirmation(second,slot))).body;assert.equal(second.state,'Confirmed');
  assert.equal((await office('help-meetings/'+r.id+'/confirm',confirmation(cancel.body))).status,400);
});
test('invalid dates, unsupported choices and premature completion are rejected without partial records',async t=>{
  const f=await fixture(t),client=await f.as('customer-a'),office=await f.as('coordinator');
  const before=f.app.db.prepare('SELECT COUNT(*) AS n FROM records').get().n;
  for(const patch of [{requestedAt:'2020-01-01T00:00:00Z'},{requestedAt:'2027-01-02T10:00:00'},{duration:5},{method:'SMS'},{zone:'Fake/Zone'},{topic:'Unknown'}])assert.equal((await client('help-meetings',{...request(),...patch})).status,400);
  assert.equal(f.app.db.prepare('SELECT COUNT(*) AS n FROM records').get().n,before);
  let r=(await client('help-meetings',request())).body;
  assert.equal((await office('help-meetings/'+r.id+'/complete',{version:r.version,note:'Help completed'})).status,400);
  r=(await office('help-meetings/'+r.id+'/confirm',confirmation(r))).body;
  assert.equal((await office('help-meetings/'+r.id+'/complete',{version:r.version,note:'Help completed'})).status,400);
  assert.equal((await client('help-meetings/'+r.id+'/complete',{version:r.version,note:'Help completed'})).status,403);
  f.app.db.prepare("UPDATE records SET data=json_set(data,'$.scheduledAt','2020-01-01T00:00:00Z') WHERE id=?").run(r.id);
  const completed=await office('help-meetings/'+r.id+'/complete',{version:r.version,note:'Reviewed messages together; client will practise sending a reply.'});assert.equal(completed.status,200);assert.equal(completed.body.state,'Completed');
  const message=(await client('records/'+r.messageId)).body;assert.match(message.thread.at(-1).text,/client will practise/);
  assert.equal((await client('message-reads',{messageId:r.messageId,seenCount:9999})).status,400);
});
