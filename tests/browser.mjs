import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {mkdtemp,cp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
const temp=await mkdtemp(path.join(tmpdir(),'dark-test-'));
const extension=path.join(temp,'extension');
await cp('dist',extension,{recursive:true});
const manifest=JSON.parse(await readFile(path.join(extension,'manifest.json'),'utf8'));
manifest.host_permissions=['http://127.0.0.1/*'];
// Only the test copy receives a fixture origin; release permissions are unchanged.
await writeFile(path.join(extension,'manifest.json'),JSON.stringify(manifest));
const server=createServer((req,res)=>{
 res.setHeader('Content-Type','text/html; charset=utf-8');
 const dark=req.url==='/dark';
 res.end(`<!doctype html><html class="${dark?'dark':'light'}"><style>
 html,body{margin:0;min-height:100vh;background:white;color:#111}html.dark,html.dark body{background:#202124;color:#eee}
 main{padding:40px}p{margin:30px}input,pre{background:#eee;color:#111}</style>
 <body><main><h1>Fixture</h1><p>First text</p><p>Second text</p><p>Third text</p><p>Fourth text</p>
 <input value="input"><pre>const value = 42;</pre><img alt="sample" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='40' height='40'%3E%3Crect width='40' height='40' fill='red'/%3E%3C/svg%3E"></main></body></html>`);
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let context;
const results=[];
try{
 context=await chromium.launchPersistentContext(path.join(temp,'profile'),{channel:'chromium',headless:true,args:[`--disable-extensions-except=${extension}`,`--load-extension=${extension}`]});
 const worker=context.serviceWorkers()[0]??await context.waitForEvent('serviceworker');
 await worker.evaluate(async()=>{await chrome.runtime.getPlatformInfo();});
 const base=`http://127.0.0.1:${server.address().port}`;
 const page=await context.newPage();
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 async function activate(){
  await worker.evaluate(async()=>{
   const tabs=await chrome.tabs.query({});
   const tab=tabs.find(tab=>tab.url?.startsWith('http://127.0.0.1'));
   await chrome.scripting.executeScript({target:{tabId:tab.id},files:['content.js']});
   await chrome.tabs.sendMessage(tab.id,{type:'dark:resume'});
  });
 }
 async function state(){
  return worker.evaluate(async()=>{
   const tabs=await chrome.tabs.query({});
   const tab=tabs.find(tab=>tab.url?.startsWith('http://127.0.0.1'));
   return chrome.tabs.sendMessage(tab.id,{type:'dark:status'});
  });
 }
 async function waitState(expected){
  for(let i=0;i<50;i++){const value=await state();if(value.state===expected)return value;await page.waitForTimeout(100);}
  throw Error(`Expected ${expected}: ${JSON.stringify(await state())}`);
 }
 await page.goto(base+'/dark');await activate();await waitState('NATIVE_DARK');
 assert.equal(await page.locator('style.darkreader').count(),0);results.push('native dark preserved');
 await page.evaluate(()=>document.documentElement.className='light');
 await waitState('APPLIED');
 const bg=await page.locator('body').evaluate(el=>getComputedStyle(el).backgroundColor);
 assert.notEqual(bg,'rgb(255, 255, 255)');results.push('light converted '+bg);
 await page.evaluate(()=>document.documentElement.className='dark');await waitState('NATIVE_DARK');
 assert.equal(await page.locator('style.darkreader').count(),0);results.push('theme switch removes engine');
 await page.waitForTimeout(30000);assert.equal((await state()).state,'NATIVE_DARK');results.push('30 seconds stable');
 for(let i=0;i<5;i++){
  await worker.evaluate(()=>chrome.storage.local.set({siteModes:{'127.0.0.1':'force'}}));await waitState('APPLIED');
  await worker.evaluate(()=>chrome.storage.local.set({siteModes:{'127.0.0.1':'preserve'}}));await waitState('BYPASSED');
  assert.equal(await page.locator('style.darkreader').count(),0);
 }
 results.push('five apply/remove cycles clean');
 await page.reload();await waitState('BYPASSED');results.push('mode persisted on reload');
 await worker.evaluate(()=>chrome.storage.local.set({siteModes:{'127.0.0.1':'auto'}}));await waitState('NATIVE_DARK');
 await page.evaluate(()=>document.documentElement.className='light');await waitState('APPLIED');
 await worker.evaluate(async()=>{
  const tab=(await chrome.tabs.query({})).find(tab=>tab.url?.startsWith('http://127.0.0.1'));
  await chrome.tabs.sendMessage(tab.id,{type:'dark:stop',origins:['http://127.0.0.1/*']});
 });
 assert.equal(await page.locator('style.darkreader').count(),0);results.push('permission cleanup message removes styles');
 await activate();await waitState('APPLIED');results.push('reactivation after cleanup');
 assert.deepEqual(errors,[]);results.push('no page exceptions');
 const report={date:new Date().toISOString(),browser:context.browser()?.version(),engine:JSON.parse(await readFile('dist/engine-version.json','utf8')),results};
 console.log(JSON.stringify(report,null,2));
 await writeFile('docs/browser-results.json',JSON.stringify(report,null,2));
} finally{
 await context?.close();await new Promise(resolve=>server.close(resolve));await rm(temp,{recursive:true,force:true});
}

