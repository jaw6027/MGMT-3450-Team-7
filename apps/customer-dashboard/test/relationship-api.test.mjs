import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createCustomerApp} from '../server.mjs';

async function fixture(t){
 const dataDir=mkdtempSync(join(tmpdir(),'cstc-relationships-'));let app=createCustomerApp({dataDir,demo:true}),origin;
 const listen=async()=>{await new Promise(r=>app.server.listen(0,'127.0.0.1',r));origin='http://127.0.0.1:'+app.server.address().port;};await listen();
 t.after(async()=>{await new Promise(r=>app.server.close(r));app.db.close();rmSync(dataDir,{recursive:true,force:true});});
 const as=async id=>{let cookie='';const call=async(path,body)=>{const res=await fetch(origin+'/api/'+path,{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json',Cookie:cookie},body:body===undefined?undefined:JSON.stringify(body)});if(res.headers.get('set-cookie'))cookie=res.headers.get('set-cookie').split(';')[0];const data=await res.json();return {status:res.status,body:data};};assert.equal((await call('session',{id})).status,200);return call;};
 const restart=async()=>{await new Promise(r=>app.server.close(r));app.db.close();app=createCustomerApp({dataDir,demo:true});await listen();};return {as,restart};
}
const campaign={orgId:'org-a',siteId:'',title:'Test outreach campaign',objective:'Isolated test objective',audience:'Test commercial decision makers',platforms:['LinkedIn','Facebook'],start:'2026-12-01',end:'2027-01-01',state:'Planning',owner:'coordinator',sourceUrl:'https://example.invalid/campaign/test',externalReference:'TEST-CAMPAIGN',notes:'Test only; no actual campaign.'};
const prospect={orgId:'org-a',siteId:'site-a',title:'Test prospective organization',segment:'Commercial',industry:'Test industry',geographicArea:'Test area',offeringInterest:'Confirm actual service fit',contacts:[{name:'Test Buyer',role:'Facilities manager',email:'buyer@example.invalid',phone:''},{name:'Test Partner',role:'Purchasing contact',email:'',phone:'+1 (555) 010-0000'}],state:'New',owner:'coordinator',nextStep:'Discuss the actual needs with the contact.',followUpDate:'2027-01-15',zone:'America/Los_Angeles',source:'Social campaign',campaignIds:[],notes:'Test relationship only',outcomeReason:''};
const inspection={orgId:'org-a',siteId:'site-a',title:'Test relationship inspection',type:'Inspection',scheduledAt:'2027-01-15T09:00:00-08:00',zone:'America/Los_Angeles',owner:'coordinator',scope:'Isolated test inspection',source:'Test appointment source',guideId:''};

test('prospect contacts, pipeline, activities and campaign links persist after a backend restart',async t=>{
 const f=await fixture(t),staff=await f.as('coordinator'),c=(await staff('marketing-campaigns',campaign)).body;
 let response=await staff('prospects',{...prospect,campaignIds:[c.id]});assert.equal(response.status,200,JSON.stringify(response.body));let p=response.body;
 assert.equal(p.contacts.length,2);assert.deepEqual(p.campaignIds,[c.id]);
 p=(await staff('prospects/'+p.id,{...p,version:p.version,state:'Qualified',nextStep:'Prepare a scoped proposal for review.'})).body;
 assert.equal(p.stageHistory.at(-1).from,'New');assert.equal(p.stageHistory.at(-1).to,'Qualified');
 const logged=await staff('prospects/'+p.id+'/activity',{version:p.version,type:'Email',note:'Logged a test email that was handled outside the app.',happenedAt:new Date().toISOString()});assert.equal(logged.status,200);p=logged.body;
 assert.match(p.activities[0].source,/no email or text sent/);
 const handoff=await staff('inspections',{...inspection,prospectId:p.id});assert.equal(handoff.status,200);assert.equal(handoff.body.prospectId,p.id);
 await f.restart();const restored=(await staff('records/'+p.id)).body;
 assert.equal(restored.state,'Qualified');assert.equal(restored.contacts[1].role,'Purchasing contact');assert.equal(restored.activities.length,1);assert.deepEqual(restored.campaignIds,[c.id]);
 const state=(await staff('state')).body;assert(state.records.some(r=>r.id===c.id));assert(state.records.some(r=>r.kind==='inspection'&&r.prospectId===p.id));
 const archived=(await staff('prospects/'+p.id+'/archive',{version:restored.version,archived:true})).body;
 assert.equal(archived.contacts.length,2);assert(!(await staff('state')).body.reminders.some(r=>r.id===p.id));
 const restoredAgain=(await staff('prospects/'+p.id+'/archive',{version:archived.version,archived:false})).body;assert.equal(restoredAgain.archived,false);
});

test('customer and property permissions protect prospect contacts, campaigns and history',async t=>{
 const f=await fixture(t),staff=await f.as('coordinator'),customer=await f.as('customer-a'),admin=await f.as('admin');
 const c=(await staff('marketing-campaigns',campaign)).body,p=(await staff('prospects',{...prospect,campaignIds:[c.id]})).body;
 assert.equal((await customer('records/'+p.id)).status,404);assert.equal((await customer('records/'+c.id)).status,404);
 assert.equal((await customer('prospects',prospect)).status,403);assert.equal((await customer('prospects/'+p.id+'/activity',{version:p.version,type:'Note',note:'No access',happenedAt:new Date().toISOString()})).status,403);
 const customerState=(await customer('state')).body;assert(customerState.records.every(r=>!['prospect','marketing-campaign'].includes(r.kind)));assert(customerState.activity.every(a=>a.record_id!==p.id&&a.record_id!==c.id));assert(customerState.reminders.every(r=>r.id!==p.id));
 assert.equal((await admin('users',{id:'scoped-sales',name:'Scoped staff',roles:['Coordinator'],orgIds:['org-a'],siteIds:['site-a'],password:'test-scope-password-long'})).status,200);
 const restricted=await f.as('scoped-sales');assert.equal((await restricted('records/'+p.id)).status,200);assert.equal((await restricted('records/'+c.id)).status,404);
 assert.equal((await restricted('prospects',{...prospect,siteId:'',campaignIds:[]})).status,403);
 assert.equal((await staff('prospects',{...prospect,campaignIds:['crm-campaign-b']})).status,400);
 assert.equal((await staff('inspections',{...inspection,orgId:'org-b',siteId:'site-b',prospectId:p.id})).status,400);
});

test('active prospects require real next steps, valid contact data, internal owners and safe campaign links',async t=>{
 const f=await fixture(t),staff=await f.as('coordinator');
 for(const fields of [{nextStep:''},{followUpDate:''},{contacts:[]},{owner:'customer-a'},{contacts:[{name:'Test',email:'broken',phone:''}]},{followUpDate:'2027-02-30'},{state:'Lost',outcomeReason:''}]){
  assert.equal((await staff('prospects',{...prospect,...fields})).status,400,JSON.stringify(fields));
 }
 assert.equal((await staff('marketing-campaigns',{...campaign,sourceUrl:'javascript:alert(1)'})).status,400);
 assert.equal((await staff('marketing-campaigns',{...campaign,sourceUrl:'https://user:password@example.invalid/'})).status,400);
 const p=(await staff('prospects',prospect)).body;
 assert.equal((await staff('prospects/'+p.id,{...p,state:'Contacted',version:0})).status,409);
 const updated=(await staff('prospects/'+p.id,{...p,state:'Contacted',version:p.version})).body;
 assert.equal((await staff('prospects/'+p.id+'/activity',{version:updated.version,type:'Text',note:'Not actually sent',happenedAt:'2099-01-01T00:00:00Z'})).status,400);
});

test('inspection close-out requires reviewed report and closed findings; reopened findings invalidate close-out',async t=>{
 const f=await fixture(t),inspector=await f.as('inspector'),customer=await f.as('customer-a'),staff=await f.as('coordinator');
 let i=(await staff('inspections',inspection)).body;
 assert.equal((await inspector('inspections/'+i.id+'/closeout',{version:i.version,note:'Test',reviewConfirmed:true})).status,400);
 const finding=(await inspector('findings',{inspectionId:i.id,title:'Test internal observation',classification:'Internal observation',category:'Documentation',severity:'Low',severityReviewed:true,location:'Test location',description:'Isolated test only',source:'Test source',originalDueDate:'2027-01-20',deadlineType:'Internal target',deadlineSource:'Test target',zone:'America/Los_Angeles',assignedTo:'customer-a',nextAction:'Review test records.'})).body;
 const file=(await staff('files',{siteId:'site-a',name:'report.pdf',mime:'application/pdf',purpose:'report',data:Buffer.from('%PDF-1.4\nTest only\n%%EOF').toString('base64'),permissionConfirmed:true})).body;
 i=(await staff('inspections/'+i.id+'/report',{version:i.version,fileId:file.id,actualAt:new Date().toISOString()})).body;
 i=(await inspector('inspections/'+i.id+'/review',{version:i.version,outcome:'Follow-up required',reviewConfirmed:true})).body;
 assert.equal((await inspector('inspections/'+i.id+'/closeout',{version:i.version,note:'Test',reviewConfirmed:true})).status,400);
 let findingRecord=(await customer('findings/'+finding.id+'/proof',{version:finding.version,note:'Customer test correction evidence with sufficient detail.'})).body;
 findingRecord=(await inspector('findings/'+finding.id+'/review',{version:findingRecord.version,decision:'Approve correction',note:'Independent test verification',reviewConfirmed:true})).body;
 findingRecord=(await inspector('findings/'+finding.id+'/close',{version:findingRecord.version})).body;assert.equal(findingRecord.state,'Closed');
 assert.equal((await customer('inspections/'+i.id+'/closeout',{version:i.version,note:'Test',reviewConfirmed:true})).status,403);
 i=(await inspector('inspections/'+i.id+'/closeout',{version:i.version,note:'Final reviewed test report and all test findings closed.',reviewConfirmed:true})).body;assert(i.closedOutAt);assert.equal(i.closedOutBy,'inspector');
 assert.equal((await staff('inspections/'+i.id+'/report',{version:i.version,fileId:file.id,actualAt:new Date().toISOString()})).status,400);
 const reopened=await inspector('findings/'+finding.id+'/reopen',{version:findingRecord.version,reason:'Test follow-up identified an unresolved concern.'});assert.equal(reopened.status,200);
 const parent=(await inspector('records/'+i.id)).body;assert.equal(parent.closedOutAt,undefined);assert.equal(parent.closeoutHistory.length,1);assert.match(parent.closeoutHistory[0].reason,/Linked finding reopened/);
});
