import {randomBytes,createHash} from 'node:crypto';
import {canSee,isStaff,string,choice,day,localDay,fail} from './model.mjs';
export function createIntakeService({db,demo,records,users,insert,get,update,org,site,requireRole,atomic,sendEmail,emailReady=false,clock=()=>new Date().toISOString()}){
 db.exec(`CREATE TABLE IF NOT EXISTS intake_submissions(key TEXT PRIMARY KEY,body_hash TEXT NOT NULL,result TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS intake_acknowledgments(id TEXT PRIMARY KEY,prospect_id TEXT NOT NULL,channel TEXT NOT NULL,status TEXT NOT NULL,created_at TEXT NOT NULL,updated_at TEXT NOT NULL,provider_id TEXT);`);
 // A crash after submission to a provider is uncertain; never blindly retry it.
 db.prepare("UPDATE intake_acknowledgments SET status='Uncertain' WHERE status='Processing'").run();
 const actor={id:'public-intake'};
 const load=()=>JSON.parse(db.prepare("SELECT value FROM metadata WHERE key='public-intake-settings'").get()?.value||'null');
 if(!load())db.prepare("INSERT INTO metadata VALUES('public-intake-settings',?)").run(JSON.stringify({version:1,enabled:demo,orgId:demo?'org-a':'',siteId:demo?'site-a':'',token:randomBytes(24).toString('hex'),reviewHours:2,routineHours:24,timeSensitiveHours:12,ackEmailEnabled:false}));
 const config=()=>load();
 const permitted=(p,u)=>isStaff(u)&&canSee(u,p)&&!!(p.siteId||!u.siteIds.length);
 const settingsView=user=>{const c=config();if(!isStaff(user)||!canSee(user,{orgId:c.orgId,siteId:c.siteId})||(user.siteIds.length&&!c.siteId))return null;return {...c,formPath:'/inquire?form='+c.token,demo,emailReady,ackSmsAvailable:false,clockPolicy:'Elapsed hours from receipt, including nights/weekends. Internal targets; confirm staffing coverage before enabling public intake.'};};
 function configure(b,user){requireRole(user,'Administrator');const c=config();if(b.version!==c.version)fail('Intake settings changed. Refresh before saving.',409);org(b.orgId,user);if(b.siteId)site(b.siteId,user,b.orgId);
  const reviewHours=Number(b.reviewHours),routineHours=Number(b.routineHours),timeSensitiveHours=Number(b.timeSensitiveHours);
  if(![1,2,4,12,24].includes(reviewHours)||![12,24,48].includes(routineHours)||![1,4,12,24].includes(timeSensitiveHours))fail('Choose supported review and response windows.');
  if(b.ackEmailEnabled&&!demo&&!emailReady)fail('Configure the verified email sender and provider before enabling acknowledgments.');
  const next={...c,version:c.version+1,orgId:b.orgId,siteId:b.siteId||'',enabled:b.enabled===true,reviewHours,routineHours,timeSensitiveHours,ackEmailEnabled:b.ackEmailEnabled===true};
  db.prepare("UPDATE metadata SET value=? WHERE key='public-intake-settings'").run(JSON.stringify(next));return {ok:true};
 }
 function publicView(token){const c=config();if(!c.enabled||token!==c.token)fail('This inquiry form is unavailable.',404);return {demo,reviewHours:c.reviewHours,message:'Request information from CSTC Safety. Staff review every inquiry and confirm the next step. This is not emergency dispatch.',emailAcknowledgment:demo?'Simulated':c.ackEmailEnabled&&emailReady?'Configured':'Not configured',smsAcknowledgment:demo?'Simulated with explicit consent':'Not configured'};}
 function submit(b){
  publicView(b.form);const c=config(),key=string(b.submissionKey,'Submission identifier',{required:true,max:100});if(!/^[a-f0-9-]{20,100}$/i.test(key))fail('Use a valid submission identifier.');
  if(b.website)fail('Submission could not be accepted.');
  const fingerprint=createHash('sha256').update(JSON.stringify(b)).digest('hex'),stored=db.prepare('SELECT * FROM intake_submissions WHERE key=?').get(key);
  if(stored){if(stored.body_hash!==fingerprint)fail('Submission changed. Start a new submission.',409);return JSON.parse(stored.result);}
  const title=string(b.company,'Business / organization',{required:true,max:180}),name=string(b.contactName,'Contact name',{required:true,max:150}),email=string(b.email,'Business email',{max:254}),phone=string(b.phone,'Business phone',{max:50});
  if(email&&!/^[^\s@<>\r\n]+@[^\s@<>\r\n]+\.[^\s@<>\r\n]+$/.test(email))fail('Enter a valid email address.');
  if(phone&&(!/^[+()\d\s.x#-]{5,50}$/i.test(phone)||(phone.match(/\d/g)||[]).length<7))fail('Enter a valid business phone number.');
  if(!email&&!phone)fail('Provide a business email or phone number.');if(b.smsConsent===true&&!phone)fail('Provide a phone number to request a text acknowledgment.');
  if(b.contactConsent!==true)fail('Confirm that staff may respond to this inquiry.');
  const reportedUrgency=choice(b.reportedUrgency,['Routine','Time-sensitive','Urgent'],'customer-reported urgency');
  const message=string(b.message,'Inquiry details',{required:true,max:4000}),relevantDeadline=day(b.relevantDeadline,'Relevant deadline');
  const platform=string(b.utm_source,'Tagged platform',{max:60}).toLowerCase(),campaign=string(b.utm_campaign,'Tagged campaign',{max:150}),post=string(b.utm_content,'Tagged post',{max:150}),medium=string(b.utm_medium,'Tagged medium',{max:80});
  for(const v of [platform,campaign,post,medium])if(/[\s@\r\n]/.test(v))fail('Tracking labels must not contain spaces or personal information.');
  const base={orgId:c.orgId,siteId:c.siteId||null};org(c.orgId,{orgIds:['*'],siteIds:[]});
  const eligible=users().filter(u=>!u.disabled&&u.roles.includes('Coordinator')&&canSee(u,base)&&(base.siteId||!u.siteIds.length));
  const dedicated=eligible.filter(u=>!u.roles.includes('Administrator'));
  const candidates=dedicated.length?dedicated:eligible.length?eligible:users().filter(u=>!u.disabled&&u.roles.includes('Administrator')&&canSee(u,base)&&(base.siteId||!u.siteIds.length));
  const workload=id=>records().filter(p=>p.kind==='prospect'&&p.owner===id&&!p.archived&&!['Won','Lost'].includes(p.state)).length;
  candidates.sort((a,b)=>workload(a.id)-workload(b.id)||a.id.localeCompare(b.id));const owner=candidates[0]?.id||'';
  const responseHours=reportedUrgency==='Routine'?c.routineHours:c.timeSensitiveHours;
  const at=clock(),reference='INQ-'+randomBytes(6).toString('hex').toUpperCase();
  const linkedCampaigns=[];
  if(campaign){let tagged=records().find(r=>r.kind==='marketing-campaign'&&r.orgId===c.orgId&&r.siteId===(c.siteId||null)&&r.attributionTag===campaign);
    if(!tagged)tagged=insert('marketing-campaign',c.orgId,c.siteId||null,{title:'Tagged campaign · '+campaign,objective:'Review the submitted campaign tag and confirm the actual marketing plan.',audience:'Audience not verified; received through an inquiry link.',platforms:[({linkedin:'LinkedIn',facebook:'Facebook',instagram:'Instagram',tiktok:'TikTok'})[platform]||'Website'],start:'',end:'',state:'Planning',owner,sourceUrl:'',externalReference:campaign,source:'Unverified inquiry-link tag; not a Social Studio or platform sync',notes:'Automatically registered referral context. Staff should confirm the actual campaign reference.',attributionOnly:true,attributionTag:campaign,archived:false,activities:[],stageHistory:[{from:null,to:'Planning',by:'public-intake',at}]},actor);
    linkedCampaigns.push(tagged.id);
  }
  const p=insert('prospect',c.orgId,c.siteId||null,{title,segment:choice(b.segment||'Other',['Commercial','Municipal','Business partner','Other'],'customer type'),industry:'',geographicArea:string(b.geographicArea,'Geographic area',{max:180}),offeringInterest:message.slice(0,1000),contacts:[{name,role:string(b.role,'Contact role',{max:150}),email,phone}],state:'New',owner,nextStep:'Review the inquiry, confirm urgency and contact the prospect.',followUpDate:localDay(new Date(Date.parse(at)+responseHours*3600000).toISOString()),zone:'America/Los_Angeles',source:['instagram','tiktok','facebook','linkedin'].includes(platform)?'Social campaign':'Website inquiry',referralSource:string(b.referralSource,'Referred by',{max:300}),campaignIds:linkedCampaigns,notes:message,outcomeReason:'',archived:false,activities:[],stageHistory:[{from:null,to:'New',by:'public-intake',at}],receivedAt:at,reference,reportedUrgency,relevantDeadline,urgencyReason:string(b.urgencyReason,'Reason for urgency',{max:2000}),priority:'Awaiting review',reviewDueAt:new Date(Date.parse(at)+c.reviewHours*3600000).toISOString(),responseDueAt:new Date(Date.parse(at)+responseHours*3600000).toISOString(),assignmentStatus:owner?'Assigned automatically':'Needs assignment',attribution:{platform,campaign,post,medium,source:'Submitted link tags; not platform-verified attribution'},smsConsent:b.smsConsent===true,emailAckRequested:b.emailAck!==false,doNotContact:false,followUpState:'Open'},actor);
  const acknowledgments={};
  for(const [channel,wanted]of [['Email',!!email&&b.emailAck!==false],['SMS',!!phone&&b.smsConsent===true]])if(wanted){const status=demo?'Simulated':channel==='Email'&&c.ackEmailEnabled&&emailReady?'Queued':'Not configured';acknowledgments[channel]=status;const id=randomBytes(16).toString('hex');db.prepare('INSERT INTO intake_acknowledgments VALUES(?,?,?,?,?,?,NULL)').run(id,p.id,channel,status,at,at);}
  const result={reference,demo,acknowledgments,message:'Your inquiry has been recorded. Staff will review your reported urgency and respond. An acknowledgment is not a human response or a confirmed appointment.'};
  db.prepare('INSERT INTO intake_submissions VALUES(?,?,?)').run(key,fingerprint,JSON.stringify(result));return result;
 }
 function view(user){const settings=settingsView(user);const visible=new Set(records().filter(p=>p.kind==='prospect'&&permitted(p,user)).map(p=>p.id));return {settings,acknowledgments:db.prepare('SELECT id,prospect_id,channel,status,created_at,updated_at,provider_id FROM intake_acknowledgments ORDER BY created_at DESC').all().filter(j=>visible.has(j.prospect_id)).slice(0,200)};}
 let timer,running=false;
 function escalate(){for(const p of records().filter(p=>p.kind==='prospect'&&p.receivedAt&&!p.archived&&!['Won','Lost'].includes(p.state))){
   const target=p.priority==='Awaiting review'?'Urgency review':!p.firstHumanResponseAt?'Human response':'',deadline=target==='Urgency review'?p.reviewDueAt:p.responseDueAt;
   if(!target||!deadline||Date.parse(deadline)>=Date.parse(clock())||(p.escalations||[]).some(e=>e.target===target&&e.deadline===deadline))continue;
   const backup=users().filter(u=>!u.disabled&&u.id!==p.owner&&u.roles.some(r=>['Coordinator','Administrator'].includes(r))&&canSee(u,p)&&(p.siteId||!u.siteIds.length)).sort((a,b)=>Number(b.roles.includes('Coordinator'))-Number(a.roles.includes('Coordinator'))||a.id.localeCompare(b.id))[0];
   atomic(()=>{p.escalations ||= [];p.escalations.push({target,deadline,at:clock(),assignedTo:backup?.id||'',status:backup?'Assigned to backup for attention':'Office attention required; no eligible backup'});update(p,{id:'inquiry-deadline-monitor'},p.version,'Escalated overdue inquiry target; no external message sent');});
  }}
 async function tick(){if(running)return;running=true;try{escalate();if(demo||!emailReady||!config().ackEmailEnabled)return;for(const job of db.prepare("SELECT * FROM intake_acknowledgments WHERE status='Queued' AND channel='Email'").all()){
   const p=records().find(p=>p.id===job.prospect_id),to=p?.contacts?.[0]?.email;if(!to)continue;if(p.doNotContact){db.prepare("UPDATE intake_acknowledgments SET status='Cancelled',updated_at=? WHERE id=?").run(clock(),job.id);continue;}
   if(db.prepare("UPDATE intake_acknowledgments SET status='Processing',updated_at=? WHERE id=? AND status='Queued'").run(clock(),job.id).changes!==1)continue;
   try{const result=await sendEmail({to,subject:'Your CSTC inquiry was received',text:`Your inquiry ${p.reference} has been received. Staff will review it and confirm the next step. This is an automated acknowledgment, not a human response or a confirmed appointment. Please use your verified emergency channels for immediate danger.`,key:'intake-'+job.id});db.prepare("UPDATE intake_acknowledgments SET status='Sent',updated_at=?,provider_id=? WHERE id=?").run(clock(),result?.id||null,job.id);}catch(e){db.prepare('UPDATE intake_acknowledgments SET status=?,updated_at=? WHERE id=?').run(e.statusCode?'Failed':'Uncertain',clock(),job.id);}
  }}finally{running=false;}}
 function start(){void tick().catch(()=>{});timer=setInterval(()=>void tick().catch(()=>{}),30000);timer.unref();}function stop(){clearInterval(timer);}
 return {configure,publicView,submit,view,tick,start,stop};
}
