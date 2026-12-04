import {contactOutcomes} from './prospect-tools.mjs';
import {isStaff,string,choice,day,zone,instant,now,localDay,fail} from './model.mjs';

export const salesStages=['New','Contacted','Qualified','Proposal sent','Won','Lost'];
export const marketingPlatforms=['Instagram','TikTok','Facebook','LinkedIn','Website','Referral','Event','Other'];
export const relationshipKinds=['prospect','marketing-campaign'];
export const isRelationship=r=>relationshipKinds.includes(r?.kind);
// Customer membership never grants access to internal prospect contacts or campaign plans.
// Property-restricted staff cannot read organization-wide sales records.
export const mayReadRelationship=(user,r)=>!isRelationship(r)||(isStaff(user)&&!!(r.siteId||!user.siteIds.length));

export function createRelationshipService({get,insert,update,org,site,member,teamMember,requireRole,ensureVersion}){
  const active=state=>!['Won','Lost'].includes(state);
  function scope(b,user){
    org(b.orgId,user);
    const siteId=string(b.siteId,'Linked property',{max:80});
    if(siteId)site(siteId,user,b.orgId);
    else if(user.siteIds.length)fail('Select a permitted property for a property-restricted staff account.',403);
    return {orgId:b.orgId,siteId:siteId||null};
  }
  function owner(value,record){
    const identifier=member(value,record);
    // member() checks scope; only internal staff can own a sales follow-up.
    const teammate=teamMember(identifier);
    if(!isStaff(teammate))fail('Choose an internal staff owner for sales work.');
    return identifier;
  }
  function contacts(value){
    if(!Array.isArray(value)||!value.length||value.length>10)fail('Add between one and ten prospect contacts.');
    return value.map(c=>{
      if(!c||typeof c!=='object'||Array.isArray(c))fail('Each contact must be a contact record.');
      const name=string(c.name,'Contact name',{required:true,max:150});
      const email=string(c.email,'Contact email',{max:254}),phone=string(c.phone,'Contact phone',{max:50});
      if(email&&!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email))fail('Use a valid contact email address.');
      if(phone&&!/^[+()\d\s.x#-]{5,50}$/i.test(phone))fail('Use a phone number with an optional extension.');
      if(!email&&!phone)fail('Each contact needs an email address or phone number.');
      return {name,role:string(c.role,'Contact role',{max:150}),email,phone};
    });
  }
  function url(value){
    value=string(value,'Campaign link',{max:2000});
    if(!value)return '';
    try{const u=new URL(value);if(!['http:','https:'].includes(u.protocol)||u.username||u.password)throw Error();return u.href;}catch{fail('Campaign links must be HTTP/HTTPS URLs without credentials.');}
  }
  function campaigns(value,record,user){
    if(!Array.isArray(value)||value.length>30||value.some(v=>typeof v!=='string'))fail('Choose campaign records.');
    return [...new Set(value)].map(identifier=>{
      const c=get(identifier,user,'marketing-campaign');
      if(c.orgId!==record.orgId||(c.siteId&&c.siteId!==record.siteId))fail('Campaigns must belong to the same organization and property scope.');
      return c.id;
    });
  }
  function prospectData(b,r,user){
    const state=choice(b.state,salesStages,'sales stage');
    const nextStep=string(b.nextStep,'Next step',{required:active(state),max:2000});
    const followUpDate=day(b.followUpDate,'Next-step date',active(state));
    return {
      title:string(b.title,'Prospect organization',{required:true,max:180}),
      segment:choice(b.segment,['Commercial','Municipal','Business partner','Other'],'target customer type'),
      industry:string(b.industry,'Industry',{max:180}),geographicArea:string(b.geographicArea,'Service area',{max:180}),
      offeringInterest:string(b.offeringInterest,'Requested offering',{max:1000}),
      contacts:contacts(b.contacts),state,owner:owner(b.owner,r),nextStep,followUpDate,zone:zone(b.zone),
      referralSource:string(b.referralSource,'Referred by / referral source',{max:300}),doNotContact:b.doNotContact===undefined?!!r.doNotContact:b.doNotContact===true,
      source:choice(b.source,['Social campaign','Website inquiry','Referral','Event','Direct outreach','Other'],'prospect source'),
      campaignIds:campaigns(b.campaignIds||[],r,user),notes:string(b.notes,'Relationship notes',{max:8000}),
      outcomeReason:string(b.outcomeReason,'Outcome notes',{required:state==='Lost',max:2000})
    };
  }
  function campaignData(b,r,user){
    if(!Array.isArray(b.platforms)||!b.platforms.length||b.platforms.some(p=>!marketingPlatforms.includes(p)))fail('Choose at least one valid campaign channel.');
    const start=day(b.start,'Campaign start'),end=day(b.end,'Campaign end');
    if(start&&end&&end<start)fail('Campaign end must follow its start.');
    return {title:string(b.title,'Campaign name',{required:true,max:180}),objective:string(b.objective,'Campaign objective',{required:true,max:2000}),
      audience:string(b.audience,'Target audience',{required:true,max:2000}),platforms:[...new Set(b.platforms)],start,end,
      state:choice(b.state,['Planning','Active','Completed'],'campaign status'),owner:owner(b.owner,r),
      sourceUrl:url(b.sourceUrl),externalReference:string(b.externalReference,'Marketing campaign reference',{max:300}),
      source:'Manually linked campaign record; no Social Studio or platform sync',notes:string(b.notes,'Campaign notes',{max:4000})};
  }
  const service=(path,b,user)=>{
    requireRole(user,'Administrator','Coordinator','Inspector');
    if(path==='/api/prospects'||path==='/api/marketing-campaigns'){
      const s=scope(b,user),prospect=path==='/api/prospects';
      const data=prospect?prospectData(b,s,user):campaignData(b,s,user);
      return insert(prospect?'prospect':'marketing-campaign',s.orgId,s.siteId,{...data,archived:false,
        activities:[],stageHistory:[{from:null,to:data.state,by:user.id,at:now()}]},user);
    }
    const match=path.match(/^\/api\/(prospects|marketing-campaigns)\/([^/]+)(?:\/(activity|archive|priority))?$/);
    if(!match)fail('Relationship endpoint not found.',404);
    const [,collection,identifier,action]=match,r=get(identifier,user,collection==='prospects'?'prospect':'marketing-campaign');
    ensureVersion(r,b);
    if(action==='archive'){
      if(typeof b.archived!=='boolean')fail('Choose whether this relationship is archived.');
      r.archived=b.archived;
      return update(r,user,b.version,b.archived?'Archived relationship; contacts and history retained':'Restored archived relationship');
    }
    if(action==='priority'){
      if(collection!=='prospects')fail('Choose a prospect.',400);
      const priority=choice(b.priority,['Critical','High','Normal'],'staff priority');
      const hours=Number(b.responseHours);if(![1,4,12,24,48].includes(hours))fail('Choose a response window.');
      const note=string(b.note,'Urgency review notes',{required:true,max:4000});
      r.urgencyReviews ||= [];r.urgencyReviews.push({priority,hours,note,by:user.id,at:now()});
      r.priority=priority;r.priorityReviewedBy=user.id;r.priorityReviewedAt=now();r.responseDueAt=new Date(Date.parse(r.receivedAt||r.createdAt)+hours*3600000).toISOString();
      return update(r,user,b.version,'Staff reviewed inquiry priority and response target; no AI used');
    }
    if(action==='activity'){
      const happenedAt=instant(b.happenedAt,'Contact activity time',true);
      if(Date.parse(happenedAt)>Date.now()+300000)fail('Contact activity cannot be recorded in the future.');
      const type=choice(b.type,['Call','Email','Meeting','Text','Note'],'activity type'),note=string(b.note,'Activity notes',{required:true,max:4000});
      const outcome=choice(b.outcome||'Not recorded',contactOutcomes,'contact outcome');
      const followUpAction=choice(b.followUpAction||'Keep current next step',['Keep current next step','Set next step / reschedule','Complete follow-up','Close prospect as Lost'],'follow-up action');
      r.activities.push({type,note,outcome,happenedAt,recordedAt:now(),by:user.id,source:'Manually logged; no email or text sent'});
      if(type!=='Note'){r.firstContactAttemptAt ||= happenedAt;r.lastContactAt=happenedAt;r.lastContactOutcome=outcome;}
      if(outcome==='Reached contact'||outcome==='Follow-up requested'){r.firstHumanResponseAt ||= happenedAt;r.successfulContactAt ||= happenedAt;if(r.state==='New'){r.stageHistory.push({from:r.state,to:'Contacted',by:user.id,at:now()});r.state='Contacted';}}
      if(type==='Email'&&outcome==='Email sent — awaiting reply')r.firstHumanResponseAt ||= happenedAt;
      if(followUpAction!=='Keep current next step'){
        r.followUpHistory ||= [];r.followUpHistory.push({date:r.followUpDate,nextStep:r.nextStep,state:r.followUpState||'Open',reason:note,by:user.id,at:now()});
        if(followUpAction==='Set next step / reschedule'){r.nextStep=string(b.nextStep,'Next step',{required:true,max:2000});r.followUpDate=day(b.followUpDate,'Next-step date',true);r.followUpState='Open';}
        if(followUpAction==='Complete follow-up'){r.followUpState='Completed';r.followUpCompletedAt=now();r.followUpCompletedBy=user.id;}
        if(followUpAction==='Close prospect as Lost'){r.stageHistory.push({from:r.state,to:'Lost',by:user.id,at:now()});r.state='Lost';r.outcomeReason=note;r.followUpState='Completed';}
      }
      if(outcome==='Do not contact'){r.doNotContact=true;r.followUpState='On hold';}
      return update(r,user,b.version,'Logged contact outcome and follow-up action; no outbound communication sent');
    }
    if(r.archived)fail('Restore this relationship before editing it.');
    if(collection==='prospects'&&b.followUpDate!==r.followUpDate){r.followUpHistory ||= [];r.followUpHistory.push({date:r.followUpDate,nextStep:r.nextStep,state:r.followUpState||'Open',reason:string(b.followUpReason,'Reason for changing the follow-up date',{required:true,max:2000}),by:user.id,at:now()});r.followUpState='Open';}
    const data=collection==='prospects'?prospectData(b,r,user):campaignData(b,r,user);
    if(r.state!==data.state)r.stageHistory.push({from:r.state,to:data.state,by:user.id,at:now()});
    return update(Object.assign(r,data),user,b.version,'Updated '+(collection==='prospects'?'prospect contacts, pipeline and next step':'campaign plan and manual reference'));
  };
  return {mutate:service};
}

export function relationshipDemoSeed(){
  const at=now(),date=offset=>localDay(new Date(Date.now()+offset*86400000).toISOString());
  const base=(id,kind,orgId,siteId,data)=>({id,kind,orgId,siteId,...data,illustrative:true,archived:false,createdBy:'coordinator',createdAt:at,updatedBy:'coordinator',updatedAt:at,version:1,activities:[],stageHistory:[{from:null,to:data.state,by:'coordinator',at}]});
  const campaign=(identifier,orgId,title)=>base(identifier,'marketing-campaign',orgId,null,{title,objective:'Invite questions about offerings the team has verified.',audience:'Illustrative audience; confirm actual customer needs.',platforms:['LinkedIn','Facebook'],start:date(0),end:date(30),state:'Planning',owner:'coordinator',sourceUrl:'',externalReference:'Illustrative reference only',source:'Manually linked campaign record; no Social Studio or platform sync',notes:'Fictional planning record. No campaign was published.'});
  const prospect=(identifier,orgId,siteId,title,segment,state,campaignId,days)=>base(identifier,'prospect',orgId,siteId,{title,segment,industry:'Needs verification',geographicArea:'Confirm geographic fit',offeringInterest:'Discuss the prospect’s needs; confirm CSTC’s applicable offering.',contacts:[{name:'Sample contact · fictional',role:'Example decision-maker',email:identifier+'@example.invalid',phone:''}],state,owner:'coordinator',nextStep:'Confirm the contact’s needs and agree on a discovery conversation.',followUpDate:date(days),zone:'America/Los_Angeles',source:'Social campaign',campaignIds:[campaignId],notes:'Illustrative prospect only. Not an actual CSTC client or sales result.',outcomeReason:''});
  return [campaign('crm-campaign-a','org-a','Illustrative company introduction'),campaign('crm-campaign-b','org-b','Illustrative municipal outreach'),
    prospect('crm-prospect-a','org-a','site-a','Sample commercial prospect','Commercial','New','crm-campaign-a',-1),
    prospect('crm-prospect-partner','org-a',null,'Sample business partner prospect','Business partner','Contacted','crm-campaign-a',2),
    prospect('crm-prospect-b','org-b','site-b','Sample municipal prospect','Municipal','Qualified','crm-campaign-b',3)];
}
