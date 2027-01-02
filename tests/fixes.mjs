// Regressions: modern colors, theme changes, flash-free loading and rechecks, oscillation and settings edits.
import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {mkdtemp,cp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

const temp=await mkdtemp(path.join(tmpdir(),'dark-fixes-')),extension=path.join(temp,'extension');
await cp('dist',extension,{recursive:true});
const manifest=JSON.parse(await readFile(path.join(extension,'manifest.json'),'utf8'));
manifest.host_permissions=['http://127.0.0.1/*'];
await writeFile(path.join(extension,'manifest.json'),JSON.stringify(manifest));

const base='html,body{margin:0;min-height:100vh;background:#fff;color:#111}main{padding:30px}p{margin:24px}';
const styles={
 '/plain':'body.night{background:#111;color:#eee}',
 '/oklch':'html,body{background:oklch(0.985 0.002 247);color:oklch(0.21 0.034 264)}',
 '/oklch-text':'html,body{color:oklch(0.21 0.034 264)}',
 '/oklch-gradient':'body{background:linear-gradient(90deg,oklch(0.99 0 0),oklch(0.95 0.01 250))}',
 '/oklch-dark':'html,body{background:oklch(0.15 0.02 264);color:oklch(0.96 0.003 264)}',
 '/oklch-translucent':'body{background:oklch(0 0 0 / 0.5);color:oklch(1 0 0)}',
 '/transition':'body,p{transition:background-color .4s,color .4s}#box{width:100px;transition:width 1.2s linear}#box.wide{width:300px}',
 '/bootstrap':'[data-bs-theme=dark] body{background:#111;color:#eee}',
 '/deep':'main div{min-height:100vh}',
 '/deep-dark':'html,body{background:#111;color:#eee}main div{min-height:100vh}',
 '/system':'@media(prefers-color-scheme:dark){html,body{background:#111;color:#eee}}'
};
const server=createServer(async(request,response)=>{
 response.setHeader('Content-Type','text/html;charset=utf-8');
 const inline=request.url==='/inline'?' style="background-color:#ffffff;color:#111111"':'';
 response.write('<!doctype html><style>'+base+(styles[request.url]??'')+'</style><body'+inline+'><main>'+(request.url.startsWith('/deep')?'<div>'.repeat(20):'')+'<h1>Fixture title</h1><p>First paragraph</p>'+' '.repeat(2000));
 // Keep the document in its loading state long enough to inspect it.
 if(request.url==='/streamed')await new Promise(resolve=>setTimeout(resolve,1500));
 response.end('<p>Second paragraph</p><p>Third paragraph</p><div id="box"></div></main>');
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;

let context,worker;const failures=[],opened=new Set();
async function record(name,run){
 try{await run();console.log('PASS '+name);}
 catch(error){failures.push(name);console.log('FAIL '+name+'\n  '+String(error.message).split('\n').slice(0,3).join(' '));}
 // A page left open by a failure would answer for the next one with the same URL.
 finally{for(const page of opened)await page.close();opened.clear();}
}
const state=page=>worker.evaluate(async url=>{
 const tab=(await chrome.tabs.query({})).find(tab=>tab.url===url);
 return chrome.tabs.sendMessage(tab.id,{type:'dark:status'});
},page.url());
async function wait(page,expected,predicate=()=>true){
 let current;
 for(let i=0;i<80;i++){
  try{current=await state(page);if(current.state===expected&&predicate(current))return current;}catch{/* Not injected yet. */}
  await page.waitForTimeout(60);
 }
 throw Error('Expected '+expected+', got '+current?.state+' '+current?.reasonCode);
}
const lightHint='lightHint:light:127.0.0.1',darkHint='lightHint:dark:127.0.0.1';
async function open(url,colorScheme='light',{hints=false,waitUntil='load'}={}){
 if(!hints)await worker.evaluate(keys=>chrome.storage.local.remove(keys),[lightHint,darkHint]);
 const page=await context.newPage();opened.add(page);await page.emulateMedia({colorScheme});
 // Record every painted body color.
 await page.addInitScript(()=>{
  window.painted=[];
  const sample=()=>{if(document.body){const color=getComputedStyle(document.body).backgroundColor;if(color!==window.painted.at(-1))window.painted.push(color);}requestAnimationFrame(sample);};
  requestAnimationFrame(sample);
 });
 await page.goto(origin+url,{waitUntil});await page.bringToFront();return page;
}
const stored=key=>worker.evaluate(async key=>(await chrome.storage.local.get(key))[key],key);
const save=values=>worker.evaluate(values=>chrome.storage.local.set(values),values);

try{
 context=await chromium.launchPersistentContext(path.join(temp,'profile'),{channel:'chromium',headless:true,args:['--disable-extensions-except='+extension,'--load-extension='+extension]});
 worker=context.serviceWorkers()[0]??await context.waitForEvent('serviceworker');
 for(let i=0;i<60&&!await worker.evaluate(async()=>(await chrome.scripting.getRegisteredContentScripts()).length);i++)await new Promise(resolve=>setTimeout(resolve,100));

 for(const url of ['/oklch','/oklch-text','/oklch-gradient'])await record('light page is converted: '+url,async()=>{
  const page=await open(url);await wait(page,'APPLIED');
 });
 await record('dark oklch page is preserved',async()=>{
  const page=await open('/oklch-dark');await wait(page,'NATIVE_DARK');
 });
 await record('deeply nested pages are still classified',async()=>{
  await wait(await open('/deep'),'APPLIED',s=>s.metrics.checks>0);await wait(await open('/deep-dark'),'NATIVE_DARK');
 });
 await record('translucent oklch keeps its alpha and is not mistaken for black',async()=>{
  const page=await open('/oklch-translucent');await wait(page,'PRESERVED',s=>s.metrics.checks>2);
 });

 await record('always mode follows a site that changes with the OS theme',async()=>{
  const page=await open('/system','light');await wait(page,'APPLIED');
  await page.emulateMedia({colorScheme:'dark'});await wait(page,'NATIVE_DARK');
  assert.equal(await page.locator('style.darkreader').count(),0);
  await page.emulateMedia({colorScheme:'light'});await wait(page,'APPLIED');
 });
 await record('forced mode ignores OS theme changes',async()=>{
  await save({'siteMode:127.0.0.1':'force'});const page=await open('/system','light'),before=await wait(page,'APPLIED');
  await page.emulateMedia({colorScheme:'dark'});await page.waitForTimeout(1300);const after=await state(page);
  assert.equal(after.state,'APPLIED');assert.equal(after.metrics.applies,before.metrics.applies);
 await save({'siteMode:127.0.0.1':'auto'});
 });

 for(const url of ['/plain','/transition'])await record('recheck never paints the original: '+url,async()=>{
  const page=await open(url),before=await wait(page,'APPLIED');await page.waitForTimeout(700);
  await page.evaluate(()=>{window.painted=[];document.body.style.overflow='hidden';});
  await wait(page,'APPLIED',s=>s.metrics.checks>=before.metrics.checks+2);await page.waitForTimeout(500);
  const painted=await page.evaluate(()=>window.painted);
  assert.equal(painted.length,1,JSON.stringify(painted));assert.notEqual(painted[0],'rgb(255, 255, 255)');
  assert.equal((await state(page)).metrics.applies,before.metrics.applies);
 });
 await record('inline colors do not flash again after loading',async()=>{
  const page=await open('/inline');await wait(page,'APPLIED');await page.waitForTimeout(2500);
  const painted=await page.evaluate(()=>window.painted);
  assert.ok(painted.lastIndexOf('rgb(255, 255, 255)')<=0,JSON.stringify(painted));
 });
 await record('recheck leaves a running page transition alone',async()=>{
  const page=await open('/transition'),before=await wait(page,'APPLIED');await page.waitForTimeout(1000);
  await page.evaluate(()=>{window.ended=[];const box=document.querySelector('#box');for(const type of ['transitionend','transitioncancel'])box.addEventListener(type,event=>window.ended.push(type+':'+event.propertyName));document.body.style.overflow='hidden';box.className='wide';});
  await wait(page,'APPLIED',s=>s.metrics.checks>=before.metrics.checks+2);await page.waitForTimeout(1300);
  assert.deepEqual(await page.evaluate(()=>window.ended),['transitionend:width']);
 });
 await record('recheck still detects a site that turned dark',async()=>{
  const page=await open('/plain');await wait(page,'APPLIED');
  await page.evaluate(()=>{document.body.className='night';});await wait(page,'NATIVE_DARK');
  assert.equal(await page.locator('style.darkreader').count(),0);
 });
 await record('Bootstrap theme switch is followed both ways',async()=>{
  const page=await open('/bootstrap');await wait(page,'APPLIED');
  await page.evaluate(()=>{document.documentElement.dataset.bsTheme='dark';});await wait(page,'NATIVE_DARK');
  assert.equal(await page.locator('style.darkreader').count(),0);
  await page.evaluate(()=>{document.documentElement.dataset.bsTheme='light';});await wait(page,'APPLIED');
 });
 await record('oscillation protection survives a hash change and ends on a new path',async()=>{
  const page=await open('/plain');await wait(page,'APPLIED');let current;
  for(let i=0;i<8&&current?.reasonCode!=='OSCILLATION';i++){
   const night=i%2===0;await page.evaluate(night=>{document.body.className=night?'night':'';},night);
   for(let n=0;n<60;n++){current=await state(page);if(current.reasonCode==='OSCILLATION'||current.state===(night?'NATIVE_DARK':'APPLIED'))break;await page.waitForTimeout(50);}
  }
  assert.equal(current.reasonCode,'OSCILLATION');
  await page.evaluate(()=>{document.body.className='';location.hash='section';});await page.waitForTimeout(1600);
  assert.equal((await state(page)).reasonCode,'OSCILLATION');
  await page.evaluate(()=>history.pushState({},'','/calm'));await wait(page,'APPLIED');
 });

 // Reports what the user sees while the document is still arriving.
 const whileLoading=async page=>{await page.waitForTimeout(500);return page.evaluate(()=>({state:document.readyState,color:getComputedStyle(document.body).backgroundColor,styles:document.querySelectorAll('style.darkreader').length}));};
 const white='rgb(255, 255, 255)';
 await record('first visit waits for the check, the next one is dark while loading',async()=>{
  const first=await open('/streamed','light',{waitUntil:'commit'}),before=await whileLoading(first);
  assert.deepEqual(before,{state:'loading',color:white,styles:0});await wait(first,'APPLIED');assert.equal(await stored(lightHint),true);await first.close();
  const page=await open('/streamed','light',{hints:true,waitUntil:'commit'}),early=await whileLoading(page);
  assert.equal(early.state,'loading');assert.notEqual(early.color,white);
  const checked=await wait(page,'APPLIED',s=>s.metrics.checks>=2);assert.equal(checked.metrics.applies,1);
  assert.ok((await page.evaluate(()=>window.painted)).lastIndexOf(white)<=0);
 });
 await record('wrong light hint is undone and forgotten',async()=>{
  await save({[lightHint]:true});const page=await open('/oklch-dark','light',{hints:true});await wait(page,'NATIVE_DARK');
  assert.equal(await page.locator('style.darkreader').count(),0);assert.equal(await stored(lightHint),undefined);
 });
 await record('light hints are kept per OS theme',async()=>{
  const light=await open('/system','light');await wait(light,'APPLIED');await light.close();
  const dark=await open('/system','dark',{hints:true});await wait(dark,'NATIVE_DARK');
  assert.equal(await stored(lightHint),true);assert.equal(await stored(darkHint),undefined);
 });
 await record('forced site is dark while loading on the first visit',async()=>{
  await save({'siteMode:127.0.0.1':'force'});const page=await open('/streamed','light',{waitUntil:'commit'}),early=await whileLoading(page);
  await save({'siteMode:127.0.0.1':'auto'});assert.equal(early.state,'loading');assert.notEqual(early.color,white);await wait(page,'APPLIED',s=>s.mode==='auto');
 });
 await record('session pause blocks early conversion',async()=>{
  const settings=await context.newPage();opened.add(settings);await settings.goto(worker.url().replace('background.js','options.html'));
  const pause=paused=>settings.evaluate(paused=>chrome.runtime.sendMessage({type:'dark:pause',paused}),paused);
  await pause(true);await save({[lightHint]:true,'siteMode:127.0.0.1':'force'});
  const page=await open('/streamed','light',{hints:true,waitUntil:'commit'}),early=await whileLoading(page);
  await save({'siteMode:127.0.0.1':'auto'});await wait(page,'PAUSED');const painted=await page.evaluate(()=>window.painted);
  await pause(false);assert.deepEqual(early,{state:'loading',color:white,styles:0});assert.deepEqual(painted,[white]);
  assert.equal(await stored('pausedHint'),undefined);await wait(page,'APPLIED');
 });
 await record('hints stay out of the backup and an outdated registration is replaced',async()=>{
  const settings=await context.newPage();opened.add(settings);await settings.goto(worker.url().replace('background.js','options.html'));await save({[lightHint]:true});
  const {backup}=await settings.evaluate(()=>chrome.runtime.sendMessage({type:'dark:backup-export'}));assert.ok(!JSON.stringify(backup).includes('Hint'));
  const runAt=()=>worker.evaluate(async()=>(await chrome.scripting.getRegisteredContentScripts()).find(script=>script.id==='dark-sites').runAt);
  await worker.evaluate(async()=>{await chrome.scripting.updateContentScripts([{id:'dark-sites',runAt:'document_idle'}]);chrome.runtime.onStartup.dispatch();});
  for(let i=0;i<30&&await runAt()!=='document_start';i++)await settings.waitForTimeout(100);assert.equal(await runAt(),'document_start');
 });

 const custom={kind:'custom',brightness:100},rule={origin:'https://example.com',path:'/docs',match:'prefix',mode:'auto',selection:custom};
 await save({schemaVersion:4,'siteMode:example.com':'auto','siteProfile:example.com':custom,'pathRules:example.com':[rule]});
 const options=await context.newPage(),dialogs=[],errors=[],answers=[];
 options.on('dialog',dialog=>{dialogs.push(dialog.type());const answer=answers.shift();void(answer===undefined?dialog.dismiss():dialog.accept(answer===true?undefined:answer));});options.on('pageerror',error=>errors.push(error.message));
 await options.goto(worker.url().replace('background.js','options.html'));
 const site=options.locator('[data-host="example.com"] > .site-controls:not([data-rule-key]) select'),path_=options.locator('[data-rule-key] select');
 await record('site mode change keeps custom brightness and asks nothing',async()=>{
  await site.first().selectOption('force');await options.waitForTimeout(300);
  assert.equal(await stored('siteMode:example.com'),'force');assert.deepEqual(await stored('siteProfile:example.com'),custom);assert.deepEqual(dialogs,[]);
 });
 await record('path mode change keeps custom brightness and asks nothing',async()=>{
  dialogs.length=0;await path_.first().selectOption('preserve');await options.waitForTimeout(300);
  assert.deepEqual((await stored('pathRules:example.com'))[0],{...rule,mode:'preserve'});assert.deepEqual(dialogs,[]);
 });
 await record('stored custom brightness is edited in place and keeps focus',async()=>{
  await save({'siteProfile:example.com':{kind:'custom',brightness:105},'pathRules:example.com':[{...rule,selection:{kind:'custom',brightness:77}}]});await options.waitForTimeout(300);
  dialogs.length=0;errors.length=0;const field=options.locator('[data-field="site:example.com"]'),ruleField=options.locator('[data-field^="rule:"]');
  assert.equal(await field.inputValue(),'115');assert.equal(await ruleField.inputValue(),'87');
  await field.focus();await options.keyboard.press('ArrowUp');await options.waitForTimeout(400);
  assert.equal((await stored('siteProfile:example.com')).brightness,106);assert.equal(await options.evaluate(()=>document.activeElement.dataset.field),'site:example.com');
  await field.fill('999');await field.blur();await options.waitForTimeout(300);assert.equal(await field.inputValue(),'116');assert.equal((await stored('siteProfile:example.com')).brightness,106);
  await ruleField.fill('90');await ruleField.blur();await options.waitForTimeout(400);assert.equal((await stored('pathRules:example.com'))[0].selection.brightness,80);
  assert.deepEqual(dialogs,[]);assert.deepEqual(errors,[]);
 });
 await record('choosing a custom brightness starts from the value in use',async()=>{
  await save({'siteProfile:example.com':{kind:'builtin',id:'soft'},'pathRules:example.com':[{...rule,selection:{kind:'builtin',id:'soft'}}]});await options.waitForTimeout(300);
  for(const select of [site.nth(1),path_.nth(1)]){dialogs.length=0;await select.selectOption('custom');await options.waitForTimeout(300);assert.deepEqual(dialogs,[]);assert.equal(await select.inputValue(),'custom');}
  assert.deepEqual(await stored('siteProfile:example.com'),{kind:'custom',brightness:85});assert.deepEqual((await stored('pathRules:example.com'))[0].selection,{kind:'custom',brightness:85});
  assert.deepEqual(errors,[]);
 });
 await record('reset removes the site from storage, the list and the backup',async()=>{
  await save({siteModes:{'example.com':'force','other.example':'preserve'},'siteMode:kept.example':'force'});await options.waitForTimeout(300);
  answers.push(true);await options.locator('[data-host="example.com"]').getByRole('button',{name:'기본값으로'}).click();
  await options.locator('[data-host="example.com"]').waitFor({state:'detached',timeout:3000});
  const all=await worker.evaluate(()=>chrome.storage.local.get(null));
  assert.deepEqual(Object.keys(all).filter(key=>key.endsWith(':example.com')),[]);assert.deepEqual(all.siteModes,{'other.example':'preserve'});assert.equal(all['siteMode:kept.example'],'force');
  assert.equal(await options.locator('[data-host="kept.example"]').count(),1);assert.equal(await options.locator('[data-host="other.example"]').count(),1);
  const backup=await options.evaluate(async()=>(await chrome.runtime.sendMessage({type:'dark:backup-export'})).backup);
  assert.deepEqual(backup.sites.map(site=>site.host),['127.0.0.1','kept.example','other.example']);
 });
 await record('invalid preset brightness is rejected, then saved and edited in the form',async()=>{
  await options.click('[data-panel=presets-panel]');errors.length=0;await options.fill('#preset-name','새 프리셋');await options.fill('#preset-brightness','999');await options.click('#preset-create');
  assert.equal(await options.locator('#preset-brightness').evaluate(e=>e.validity.rangeOverflow),true);
  assert.deepEqual(errors,[]);assert.equal((await stored('customPresets'))?.length??0,0);
  await options.fill('#preset-brightness','110');await options.click('#preset-create');await options.locator('#presets-list').filter({hasText:'새 프리셋 · 110%'}).waitFor({timeout:3000});
  await options.getByRole('button',{name:'수정'}).click();assert.equal(await options.inputValue('#preset-brightness'),'110');await options.fill('#preset-brightness','120');await options.click('#preset-create');
  await options.locator('#presets-list').filter({hasText:'새 프리셋 · 120%'}).waitFor({timeout:3000});assert.equal((await stored('customPresets')).length,1);assert.equal(await options.inputValue('#preset-name'),'');
 });
}finally{
 await context?.close();server.close();
 if(temp.startsWith(path.join(tmpdir(),'dark-fixes-')))await rm(temp,{recursive:true,force:true});
}
if(failures.length){console.log(failures.length+' failed');process.exitCode=1;}
