import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {mkdtemp,cp,readFile,writeFile,rm,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
const temp=await mkdtemp(path.join(tmpdir(),'dark-v3-')),extension=path.join(temp,'extension');
await cp('dist',extension,{recursive:true});
const manifest=JSON.parse(await readFile(path.join(extension,'manifest.json'),'utf8'));manifest.host_permissions=['http://127.0.0.1/*'];
await writeFile(path.join(extension,'manifest.json'),JSON.stringify(manifest));
const server=createServer((req,res)=>{
 res.setHeader('Content-Type','text/html;charset=utf-8');
 const dark=req.url==='/dark';
 res.end('<!doctype html><html '+(dark?'data-theme="dark"':'')+'><head><title>V3 fixture</title><style>html,body{margin:0;min-height:100vh;background:'+(dark?'#202124':'#fff')+';color:'+(dark?'#eee':'#111')+'}main{padding:30px}p{margin:30px}input,pre{background:#eee;color:#111;padding:10px}</style></head><body><main><h1>Local fixture</h1><p>First paragraph</p><p>Second paragraph</p><p>Third paragraph</p><input value="keep this"><pre>const answer=42;</pre></main></body></html>');
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+server.address().port;
const results=[],limitations=['Real logged-in ChatGPT theme transitions and real permission prompt approval/denial remain manual checks.'];
let context,worker,ext;
const errors=[];
async function launch(){
 context=await chromium.launchPersistentContext(path.join(temp,'profile'),{channel:'chromium',headless:true,args:['--disable-extensions-except='+extension,'--load-extension='+extension]});
 context.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));
 worker=context.serviceWorkers()[0]??await context.waitForEvent('serviceworker');ext=worker.url().replace('/background.js','/');
 await worker.evaluate(async()=>{await chrome.runtime.getPlatformInfo();});
 // Do not navigate fixtures until asynchronous onInstalled registration is ready.
 for(let attempt=0;attempt<50;attempt++){
  if(await worker.evaluate(async()=>(await chrome.scripting.getRegisteredContentScripts()).some(s=>s.id==='dark-sites')))break;
  if(attempt===49)throw Error('V3 fixture content registration timed out');
  await new Promise(resolve=>setTimeout(resolve,100));
 }
}
async function state(page){
 return worker.evaluate(async url=>{const tab=(await chrome.tabs.query({})).find(t=>t.url===url);return chrome.tabs.sendMessage(tab.id,{type:'dark:status'});},page.url());
}
async function wait(page,expected){
 let s;
 for(let i=0;i<80;i++){try{s=await state(page);if(s.state===expected)return s;}catch{}await page.waitForTimeout(100);}
 throw Error('Expected '+expected+': '+JSON.stringify(s));
}
async function uiReady(page,text){await page.locator('#status').filter({hasText:text}).waitFor({timeout:12000});}
async function record(name,fn){await fn();results.push(name);console.log('PASS '+name);}
try{
 await launch();
 const page=await context.newPage(),native=await context.newPage();
 await page.goto(base+'/light');await native.goto(base+'/dark');
 await record('light applies, native preserves with structured reasons',async()=>{
  const light=await wait(page,'APPLIED'),dark=await wait(native,'NATIVE_DARK');
  assert.equal(light.reasonCode,'LIGHT_CONFIRMED');assert.equal(dark.reasonCode,'NATIVE_DARK');
  assert.ok(light.buildRevision);assert.equal(await native.locator('style.darkreader').count(),0);
 });
 const ui=await context.newPage();await page.bringToFront();await ui.goto(ext+'popup.html');
 async function send(message){return ui.evaluate(async m=>{const r=await chrome.runtime.sendMessage(m);if(r?.error)throw Error(r.error);return r;},message);}
 await record('real extension popup document renders blue square controls and ON face',async()=>{
  await uiReady(ui,'다크 모드 적용 중');
  assert.ok((await ui.locator('#brand-icon').getAttribute('src')).includes('face-on'));
  assert.equal(await ui.locator('button,fieldset,.status').evaluateAll(els=>els.every(e=>getComputedStyle(e).borderRadius==='0px')),true);
  assert.equal(await ui.locator('img').evaluateAll(els=>els.every(e=>e.complete&&e.naturalWidth>0)),true);
 });
 await record('popup original recovery and auto restore',async()=>{
  await ui.click('#primary');await wait(page,'BYPASSED');await uiReady(ui,'원본으로 표시 중');
  assert.equal(await page.locator('style.darkreader').count(),0);
  await ui.click('#primary');await wait(page,'APPLIED');
 });
 await record('soft preset changes actual transformed color and keeps input text',async()=>{
  const color=await page.locator('body').evaluate(e=>getComputedStyle(e).backgroundColor);
  await ui.click('[data-profile=soft]');
  for(let i=0;i<70;i++){const s=await state(page);if(s.state==='APPLIED'&&s.profile==='soft')break;await page.waitForTimeout(100);}
  assert.equal((await wait(page,'APPLIED')).profile,'soft');
  await page.waitForTimeout(300);
  assert.notEqual(await page.locator('body').evaluate(e=>getComputedStyle(e).backgroundColor),color);
  assert.equal(await page.locator('input').inputValue(),'keep this');
  assert.equal((await wait(native,'NATIVE_DARK')).profile,'soft');
  assert.equal(await native.locator('style.darkreader').count(),0);
 });
 await record('session pause cleans all permitted tabs and new tabs stay original',async()=>{
  await ui.click('[data-power=off]');await wait(page,'PAUSED');await wait(native,'PAUSED');
  assert.equal(await page.locator('style.darkreader').count(),0);
  const fresh=await context.newPage();await fresh.goto(base+'/new');await wait(fresh,'PAUSED');assert.equal(await fresh.locator('style.darkreader').count(),0);await fresh.close();
  assert.equal((await worker.evaluate(()=>chrome.storage.local.get('siteProfile:127.0.0.1')))['siteProfile:127.0.0.1'],'soft');
 });
 await record('resume restores automatic policy and preserves native dark',async()=>{
  await send({type:'dark:pause',paused:false});await wait(page,'APPLIED');await wait(native,'NATIVE_DARK');
  assert.equal(await native.locator('style.darkreader').count(),0);
 });
 await record('unrelated site/profile writes do not reapply current page',async()=>{
  const g=(await state(page)).generation;
  await send({type:'dark:save',host:'other.example',mode:'force',profile:'soft'});
  await page.waitForTimeout(250);assert.equal((await state(page)).generation,g);
 });
 await record('reset shadows legacy force and returns profile to default inheritance',async()=>{
  await worker.evaluate(()=>chrome.storage.local.set({siteModes:{'127.0.0.1':'force'},defaultProfile:'standard'}));
  await send({type:'dark:reset',host:'127.0.0.1'});await wait(native,'NATIVE_DARK');
  const settings=await worker.evaluate(()=>chrome.storage.local.get(['siteMode:127.0.0.1','siteProfile:127.0.0.1']));
  assert.equal(settings['siteMode:127.0.0.1'],'auto');assert.equal(settings['siteProfile:127.0.0.1'],null);
  await native.reload();await wait(native,'NATIVE_DARK');
 });
 await record('atomic mode/profile saves and inheritance do not restore legacy settings',async()=>{
  await send({type:'dark:save',host:'127.0.0.1',mode:'preserve',profile:'soft'});await wait(page,'BYPASSED');
  const stored=await worker.evaluate(()=>chrome.storage.local.get(null));assert.equal(stored['siteMode:127.0.0.1'],'preserve');assert.equal(stored['siteProfile:127.0.0.1'],'soft');
  await send({type:'dark:save',host:'127.0.0.1',mode:'auto',profile:'inherit'});await wait(page,'APPLIED');assert.equal((await state(page)).profile,'standard');
 });
 const options=await context.newPage();await options.goto(ext+'options.html');
 await record('options search, saved rows, reset and global default work',async()=>{
  await options.locator('[data-host="other.example"]').waitFor();
  await options.locator('#search').fill('other.example');assert.equal(await options.locator('.site').count(),1);
  await options.locator('.site button').click();
  await options.waitForFunction(()=>document.querySelector('.site select')?.value==='auto');
  await options.selectOption('#default-profile','soft');
  for(let i=0;i<70;i++){const s=await state(page);if(s.state==='APPLIED'&&s.profile==='soft')break;await page.waitForTimeout(100);}
  assert.equal((await state(page)).profile,'soft');
  await wait(native,'NATIVE_DARK');assert.equal(await native.locator('style.darkreader').count(),0);
 });
 await record('settings protocol rejects invalid hosts, modes and profiles',async()=>{
  for(const m of [{host:'evil/path',mode:'force'},{host:'ok.example',mode:'bad'},{host:'ok.example',profile:'bad'}]){
   const r=await ui.evaluate(m=>chrome.runtime.sendMessage({type:'dark:save',...m}),m);assert.ok(r.error);
  }
 });
 await record('toolbar title follows native and forced state',async()=>{
  await native.bringToFront();await wait(native,'NATIVE_DARK');await native.waitForTimeout(200);
  const title=await worker.evaluate(async url=>{const t=(await chrome.tabs.query({})).find(t=>t.url===url);return chrome.action.getTitle({tabId:t.id});},native.url());
  assert.ok(title.includes('사이트 다크'));
 });
 await record('popup shows native preservation with disabled presets',async()=>{
  await ui.reload();await uiReady(ui,'사이트 다크 모드 유지 중');
  assert.equal(await ui.locator('[data-profile=soft]').isDisabled(),true);
  assert.equal(await ui.locator('[data-power=on]').getAttribute('aria-pressed'),'true');
  await ui.click('[data-mode=force]');await wait(native,'APPLIED');await uiReady(ui,'강제 다크 적용 중');
  assert.equal(await ui.locator('[data-profile=soft]').isDisabled(),false);
  await ui.click('#primary');await wait(native,'BYPASSED');
  await ui.click('#primary');await wait(native,'NATIVE_DARK');
 });
 await mkdir('work/v3',{recursive:true});
 await ui.setViewportSize({width:360,height:1000});await ui.screenshot({path:'work/v3/popup-native.png',fullPage:true});
 await record('popup keyboard focus, long hostname and intrinsic 360px width',async()=>{
  await ui.keyboard.press('Tab');assert.equal(await ui.evaluate(()=>document.activeElement?.tagName),'BUTTON');
  await ui.locator('#host').evaluate(e=>e.textContent='very-long-subdomain-for-layout-check.example.example.example.com');
  // Popup sizing must not shrink to the initial narrow host viewport.
  await ui.setViewportSize({width:180,height:1500});
  assert.equal(await ui.locator('body').evaluate(e=>e.getBoundingClientRect().width),360);
  await ui.setViewportSize({width:360,height:1000});
  assert.equal(await ui.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await ui.screenshot({path:'work/v3/popup-layout.png',fullPage:true});
 });
 await record('browser restart clears session pause but preserves site settings',async()=>{
  await send({type:'dark:pause',paused:true});await wait(page,'PAUSED');await context.close();await launch();
  const p=await context.newPage();await p.goto(base+'/light');await wait(p,'APPLIED');
  const session=await worker.evaluate(()=>chrome.storage.session.get('paused'));assert.notEqual(session.paused,true);
  assert.equal((await state(p)).profile,'soft');
 });
 assert.deepEqual(errors,[]);
 limitations.push('Popup document tested in extension origin with an active fixture tab; native toolbar popup presentation is a separate manual check.');
 const report={date:new Date().toISOString(),version:manifest.version,results,failures:[],limitations};
 await writeFile('docs/v3-results.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}catch(error){
 await writeFile('docs/v3-results.json',JSON.stringify({date:new Date().toISOString(),results,failures:[String(error)],limitations},null,2));throw error;
}finally{
 await context?.close();await new Promise(r=>server.close(r));
 const resolved=path.resolve(temp);if(!resolved.startsWith(path.resolve(tmpdir())+path.sep)||!path.basename(resolved).startsWith('dark-v3-'))throw Error('Unsafe temp cleanup');
 await rm(resolved,{recursive:true,force:true});
}
