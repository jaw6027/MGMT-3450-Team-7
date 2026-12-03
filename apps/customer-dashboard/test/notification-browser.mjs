import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {createCustomerApp} from '../server.mjs';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const dir=mkdtempSync('/tmp/cstc-notification-browser-'),app=createCustomerApp({dataDir:dir,demo:true});
await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
try{
  const page=await browser.newPage({viewport:{width:1440,height:1050}}),errors=[];
  await page.addInitScript(()=>{window.notificationRequests=0;Notification.requestPermission=async()=>{window.notificationRequests++;return 'denied';};});
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+app.server.address().port);
  await page.getByRole('button',{name:'Open demonstration',exact:true}).click();
  await page.locator('.nav').getByRole('button',{name:'Notification preferences',exact:true}).click();
  await page.getByRole('heading',{name:'Reminders that reach you.'}).waitFor();
  assert(await page.getByRole('button',{name:'Enable notifications on this device',exact:true}).isDisabled());
  assert(await page.getByLabel('Email me a daily reminder digest',{exact:true}).isDisabled());
  await page.getByLabel('Reminder email address',{exact:true}).fill('browser@example.invalid');
  await page.getByLabel('Advance notice',{exact:true}).selectOption('3');
  await page.getByLabel('Delivery time zone',{exact:true}).fill('America/New_York');
  await page.getByRole('button',{name:'Save notification preferences',exact:true}).click();
  await page.getByText('Notification preferences saved.',{exact:true}).waitFor();
  await page.reload();await page.locator('.nav').getByRole('button',{name:'Notification preferences',exact:true}).click();
  assert.equal(await page.getByLabel('Reminder email address',{exact:true}).inputValue(),'browser@example.invalid');
  assert.equal(await page.getByLabel('Advance notice',{exact:true}).inputValue(),'3');
  assert.equal(await page.getByLabel('Delivery time zone',{exact:true}).inputValue(),'America/New_York');
  assert.equal(await page.evaluate(()=>window.notificationRequests),0);
  assert.equal((await page.request.get(new URL('/sw.js',page.url()).href)).status(),200);
  const manifest=await (await page.request.get(new URL('/manifest.webmanifest',page.url()).href)).json();assert.equal(manifest.display,'standalone');
  await page.screenshot({path:'/tmp/cstc-notification-preferences.png',fullPage:true});
  await page.setViewportSize({width:390,height:844});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
  await page.screenshot({path:'/tmp/cstc-notification-preferences-mobile.png',fullPage:true});
  // A different account cannot see the first account's preferences.
  await page.getByLabel('Simulated identity',{exact:true}).selectOption('customer-b');
  await page.waitForFunction(()=>document.querySelector('[name="email"]')?.value==='');
  assert.deepEqual(errors,[]);
  console.log('PASS: notification settings persist, remain private, require opt-in, expose setup status and fit mobile; manifest and service worker served.');
}finally{await browser.close();await new Promise(r=>app.server.close(r));app.db.close();rmSync(dir,{recursive:true,force:true});}
