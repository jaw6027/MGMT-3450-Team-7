import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {createCustomerApp} from '../server.mjs';
import {localDay} from '../model.mjs';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const dir=mkdtempSync('/tmp/cstc-lead-counts-'),app=createCustomerApp({dataDir:dir,demo:true});
// Use actual persisted records to cover date boundaries, stages, archives and scope.
const template=JSON.parse(app.db.prepare("SELECT data FROM records WHERE id='crm-prospect-a'").get().data);
app.db.prepare("DELETE FROM records WHERE kind='prospect' AND org_id='org-a'").run();
const date=offset=>localDay(new Date(Date.now()+offset*86400000).toISOString());
for(const [name,state,offset,archived] of [['today','New',0,false],['tomorrow','Contacted',1,false],['seven','Qualified',7,false],['eight','New',8,false],['overdue','New',-1,false],['won','Won',1,false],['lost','Lost',1,false],['archived','Won',0,true]]){
  const r={...template,id:'count-'+name,title:'Count test '+name,state,followUpDate:date(offset),archived};
  app.db.prepare('INSERT INTO records VALUES(?,?,?,?,?,1)').run(r.id,'prospect','org-a','site-a',JSON.stringify(r));
}
await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
try{
  const page=await browser.newPage({viewport:{width:1440,height:1050}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  const check=async counts=>{for(const [key,n] of Object.entries(counts))assert.equal(await page.locator(`[data-crm-count="${key}"] strong`).textContent(),String(n),key);};
  const navigate=async label=>{if(!await page.locator('.nav').isVisible())await page.getByRole('button',{name:'Toggle navigation'}).click();await page.locator('.nav').getByRole('button',{name:label,exact:true}).click();};
  await page.goto('http://127.0.0.1:'+app.server.address().port);await page.getByRole('button',{name:'Open demonstration',exact:true}).click();
  assert.equal(await page.locator('[data-crm-count]').count(),0);
  await page.getByRole('button',{name:'Inspector view',exact:true}).click();
  await page.locator('[data-crm-count="total"]').waitFor();
  const totals={total:8,open:6,today:1,upcoming:3,overdue:1,qualified:2,converted:1};
  await check(totals);await navigate('Prospects & relationships');await check(totals);
  await page.getByLabel('Search prospects, contacts or campaigns').fill('no matching prospect');
  await check(totals);assert.equal(await page.getByRole('button',{name:'Open prospect',exact:true}).count(),0);
  await page.getByLabel('Organization',{exact:true}).selectOption('org-a');
  await check({total:7,open:5,today:1,upcoming:2,overdue:1,qualified:1,converted:1});
  // Stage changes must affect conversions and stop counting the same lead as a follow-up.
  const changed=await page.evaluate(async()=>{
    const p=await (await fetch('/api/records/count-today')).json();
    const r=await fetch('/api/prospects/'+p.id,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...p,state:'Won'})});return r.status;
  });assert.equal(changed,200);
  await page.reload();await page.getByLabel('Organization',{exact:true}).selectOption('org-a');
  await check({total:7,open:4,today:0,upcoming:2,overdue:1,qualified:1,converted:2});
  await page.getByLabel('Property',{exact:true}).selectOption('site-a2');
  await check({total:0,open:0,today:0,upcoming:0,overdue:0,qualified:0,converted:0});
  await page.getByLabel('Property',{exact:true}).selectOption('site-a');await navigate('Prospects & relationships');
  await page.screenshot({path:'/tmp/cstc-lead-summary.png',fullPage:true});
  await page.setViewportSize({width:390,height:844});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.deepEqual(errors,[]);
  console.log('PASS: persisted lead counts, today/1/7/8-day boundaries, won/lost/archive exclusions, scope, empty state, stage changes, staff privacy and mobile layout.');
}finally{await browser.close();await new Promise(r=>app.server.close(r));app.db.close();rmSync(dir,{recursive:true,force:true});}
