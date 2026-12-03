import {canSee,choice,fail,instant,isStaff,now,string,zone} from './model.mjs';

export const officeStaff=user=>user.roles.some(r=>['Administrator','Coordinator'].includes(r));
export const mayReadHelp=(user,r)=>!r||!(r.kind==='help-meeting'||r.supportMeetingId||r.supportChat)||isStaff(user)||(r.requestedBy||r.createdBy)===user.id;
const lengths=[15,30,45,60];
const methods=['Phone','Video','In person'];
const topics=['Getting started','Reading and sending messages','Uploading documents','Appointments and deadlines','Moving from paper to online','Other app help'];
const when=(value,timeZone)=>new Intl.DateTimeFormat('en-US',{timeZone,weekday:'long',year:'numeric',month:'long',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'}).format(new Date(value));

export function createHelpMeetingService({db,get,insert,update,site,users,records,ensureVersion}){
  const readKey=(user,messageId)=>'message-read:'+user.id+':'+messageId;
  function unread(user,messages){
    return Object.fromEntries(messages.filter(r=>r.kind==='message').map(m=>{
      const seen=Number(db.prepare('SELECT value FROM metadata WHERE key=?').get(readKey(user,m.id))?.value||0);
      return [m.id,m.thread.slice(seen).filter(t=>t.actor!==user.id).length];
    }));
  }
  function future(value){const date=instant(value,'Meeting time',true);if(Date.parse(date)<=Date.now())fail('Choose a meeting time in the future.');return date;}
  function duration(value){if(!lengths.includes(value))fail('Choose a 15, 30, 45 or 60 minute meeting.');return value;}
  function officeMember(identifier,r){const u=users().find(u=>u.id===identifier&&!u.disabled&&officeStaff(u)&&canSee(u,r));if(!u)fail('Choose an active office worker with access to this property.');return u.id;}
  function authorize(user,r){if(!officeStaff(user)&&r.requestedBy!==user.id)fail('Only the requesting client or office staff can change this meeting.',403);}
  function postUpdate(r,user,text){
    const m=get(r.messageId,user,'message');m.thread.push({actor:user.id,text,at:now(),meetingUpdate:true});m.state=officeStaff(user)?'Awaiting customer':'New';update(m,user,m.version,'Added help meeting update to its portal conversation');
  }
  function mutate(path,b,user){
    if(path==='/api/help-chats'){
      const s=site(b.siteId,user,b.orgId),topic=choice(b.topic,topics,'help topic');
      return insert('message',s.orgId,s.id,{title:'App help chat: '+topic,supportChat:true,requestedBy:user.id,relatedId:'',state:'New',thread:[{actor:user.id,at:now(),text:string(b.text,'Your help question',{required:true,max:4000})}]},user);
    }
    if(path==='/api/message-reads'){
      const m=get(b.messageId,user,'message');
      if(!Number.isInteger(b.seenCount)||b.seenCount<0||b.seenCount>m.thread.length)fail('Invalid message read position.');
      const key=readKey(user,m.id),old=Number(db.prepare('SELECT value FROM metadata WHERE key=?').get(key)?.value||0);
      db.prepare('INSERT INTO metadata VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key,String(Math.max(old,b.seenCount)));return {ok:true};
    }
    if(path==='/api/help-meetings'){
      const s=site(b.siteId,user,b.orgId),topic=choice(b.topic,topics,'help topic'),requestedAt=future(b.requestedAt),timeZone=zone(b.zone),minutes=duration(b.duration),method=choice(b.method,methods,'meeting method');
      const needs=string(b.needs,'What you would like help with',{max:2000});
      const r=insert('help-meeting',s.orgId,s.id,{title:topic,topic,requestedBy:user.id,requestedAt,zone:timeZone,duration:minutes,method,needs,state:'Requested',assignedTo:'',scheduledAt:'',instructions:'',messageId:''},user);
      const m=insert('message',r.orgId,r.siteId,{title:'App help: '+topic,relatedId:r.id,supportMeetingId:r.id,requestedBy:user.id,state:'New',thread:[{actor:user.id,at:now(),text:`Help meeting requested: ${topic}. Preferred time: ${when(requestedAt,timeZone)}, ${minutes} minutes, ${method}. This is a request; office confirmation is required.${needs?'\nWhat I need: '+needs:''}`}]},user);
      r.messageId=m.id;return update(r,user,r.version,'Linked help meeting request and private support conversation');
    }
    const match=path.match(/^\/api\/help-meetings\/([^/]+)\/(confirm|reschedule|cancel|complete)$/);if(!match)fail('Help meeting endpoint not found.',404);
    const [,identifier,action]=match,r=get(identifier,user,'help-meeting');ensureVersion(r,b);authorize(user,r);
    if(['Cancelled','Completed'].includes(r.state))fail('This meeting is already closed. Request a new meeting if you need more help.');
    if(action==='confirm'){
      if(!officeStaff(user))fail('Office staff must confirm meeting arrangements.',403);
      const assignedTo=officeMember(b.assignedTo,r),scheduledAt=future(b.scheduledAt),minutes=duration(b.duration),method=choice(b.method,methods,'meeting method'),timeZone=zone(b.zone);
      const instructions=string(b.instructions,'How to join or receive the call',{required:true,max:2000});
      const start=Date.parse(scheduledAt),end=start+minutes*60000;
      if(records().some(other=>other.kind==='help-meeting'&&other.id!==r.id&&other.assignedTo===assignedTo&&['Confirmed','Reschedule requested'].includes(other.state)&&other.scheduledAt&&Date.parse(other.scheduledAt)<end&&Date.parse(other.scheduledAt)+other.duration*60000>start))fail('That office worker already has a confirmed help meeting at this time. Choose another time or worker.',409);
      Object.assign(r,{assignedTo,scheduledAt,duration:minutes,method,zone:timeZone,instructions,state:'Confirmed'});
      postUpdate(r,user,`Meeting confirmed with ${users().find(u=>u.id===assignedTo).name}: ${when(scheduledAt,timeZone)}, ${minutes} minutes, ${method}.\nHow to join: ${instructions}`);
    }
    if(action==='reschedule'){
      r.requestedAt=future(b.requestedAt);r.requestNote=string(b.note,'Rescheduling note',{required:true,max:2000});r.zone=zone(b.zone);r.state='Reschedule requested';
      postUpdate(r,user,`A different time was requested: ${when(r.requestedAt,r.zone)}. ${r.requestNote}\nOffice confirmation is required. Any existing confirmed appointment remains reserved until changed or cancelled.`);
    }
    if(action==='cancel'){
      const note=string(b.note,'Cancellation reason',{required:true,max:2000});r.state='Cancelled';r.cancelledAt=now();
      postUpdate(r,user,'Meeting cancelled. '+note);
    }
    if(action==='complete'){
      if(!officeStaff(user))fail('Only office staff can record meeting completion.',403);
      if(r.state!=='Confirmed'||Date.parse(r.scheduledAt)>Date.now())fail('Only a confirmed meeting whose start time has passed can be completed.');
      const note=string(b.note,'Help provided and next steps',{required:true,max:2000});r.state='Completed';r.completedAt=now();
      postUpdate(r,user,'Meeting completed. Help provided and next steps: '+note);
    }
    return update(r,user,b.version,'Updated help meeting: '+r.state);
  }
  return {mutate,unread};
}
