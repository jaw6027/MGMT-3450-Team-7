import {canSee,localDay,isStaff} from './model.mjs';
export const contactOutcomes=['Not recorded','Reached contact','No answer','Voicemail left','Email sent — awaiting reply','Wrong contact details','Follow-up requested','Not interested','Do not contact'];
export const unsuccessfulOutcomes=['No answer','Voicemail left','Email sent — awaiting reply','Wrong contact details'];
export function prospectMatches(p,filters={},users=[],records=[]){
 if(p.kind!=='prospect')return false;
 if(filters.orgId&&p.orgId!==filters.orgId||filters.siteId&&p.siteId!==filters.siteId)return false;
 if(!filters.archived&&p.archived)return false;
 if(filters.stage&&p.state!==filters.stage||filters.segment&&p.segment!==filters.segment||filters.owner&&p.owner!==filters.owner)return false;
 if(filters.search&&!JSON.stringify([p.title,p.contacts,p.nextStep,p.source,p.referralSource,p.offeringInterest,p.campaignIds.map(id=>records.find(c=>c.id===id)?.title)]).toLowerCase().includes(filters.search.toLowerCase()))return false;
 const label=p.doNotContact?'Do not contact':p.archived?'Archived':['Won','Lost'].includes(p.state)?'Outcome recorded':p.followUpState==='Completed'?'Follow-up completed':p.followUpState==='On hold'?'On hold':p.followUpDate<localDay(undefined,p.zone)?'Overdue':p.followUpDate===localDay(undefined,p.zone)?'Due today':'Upcoming';
 if(filters.followup&&filters.followup!==label)return false;
 if(filters.contactResult==='unsuccessful'&&!unsuccessfulOutcomes.includes(p.lastContactOutcome))return false;
 if(filters.contactResult==='closed'&&p.state!=='Lost')return false;
 if(filters.contactResult==='unreviewed'&&p.priority!=='Awaiting review')return false;
 return true;
}
export function callListCsv({records,users,user,filters={}}){
 const rows=[];
 for(const p of records.filter(p=>canSee(user,p)&&isStaff(user)&&!!(p.siteId||!user.siteIds.length)&&prospectMatches(p,filters,users,records)&&!p.doNotContact)){
  if(!filters.includeClosed&&['Won','Lost'].includes(p.state))continue;
  for(const c of p.contacts){if(filters.phoneOnly&&!c.phone)continue;rows.push([p.id,p.title,p.segment,c.name,c.role,c.phone,c.email,p.state,p.lastContactOutcome||'Not recorded',users.find(u=>u.id===p.owner)?.name||'Unassigned',p.source,p.referralSource||'',p.attribution?.platform||'',p.attribution?.campaign||'',p.attribution?.post||'',p.campaignIds.map(id=>records.find(c=>c.id===id)?.title||id).join('; '),p.nextStep,p.followUpDate,p.followUpState||'Open',p.priority||'Not reviewed',p.responseDueAt||'',p.outcomeReason||'']);}
 }
 const cell=v=>{let s=String(v??'');if(/^[\s]*[=+@\-\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
 return {count:rows.length,csv:'\uFEFF'+[['Prospect ID','Business','Customer type','Contact','Role','Phone','Email','Sales stage','Last contact outcome','Owner','Inquiry source','Referred by','Tagged platform','Tagged campaign','Tagged post','Linked campaigns','Next step','Next-step date','Follow-up status','Staff priority','Response target','Closed outcome notes'],...rows].map(row=>row.map(cell).join(',')).join('\r\n')};
}
