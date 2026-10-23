import {chromium} from 'playwright';
import {mkdtemp,cp,readFile,writeFile,rm} from 'node:fs/promises';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
const temp=await mkdtemp(path.join(tmpdir(),'dark-worker-')),extension=path.join(temp,'extension');
await cp('dist',extension,{recursive:true});
const manifest=JSON.parse(await readFile(path.join(extension,'manifest.json'),'utf8'));manifest.host_permissions=['http://127.0.0.1/*'];
await writeFile(path.join(extension,'manifest.json'),JSON.stringify(manifest));
const server=createServer((_req,res)=>res.end('<!doctype html><style>body{background:white;color:black}</style><h1>Worker fixture</h1><p>First paragraph</p><p>Second paragraph</p>'));
await new Promise(r=>server.listen(0,'127.0.0.1',r));
let context;
try{
 context=await chromium.launchPersistentContext(path.join(temp,'profile'),{channel:'chromium',headless:true,args:['--disable-extensions-except='+extension,'--load-extension='+extension]});
 const worker=context.serviceWorkers()[0]??await context.waitForEvent('serviceworker');
 for(let i=0;i<50;i++){if(await worker.evaluate(async()=>(await chrome.scripting.getRegisteredContentScripts()).length>0))break;await new Promise(r=>setTimeout(r,100));}
 const ext=worker.url().replace('/background.js','/'),ui=await context.newPage();await ui.goto(ext+'options.html');
 const r=await ui.evaluate(()=>chrome.runtime.sendMessage({type:'dark:pause',paused:true}));assert.equal(r.ok,true);
 const cdp=await context.browser().newBrowserCDPSession();
 const targets=await cdp.send('Target.getTargets');
 const target=targets.targetInfos.find(t=>t.type==='service_worker'&&t.url===worker.url());assert.ok(target);
 await cdp.send('Target.closeTarget',{targetId:target.targetId});
 // The next extension message wakes a fresh worker; it must read session storage.
 await new Promise(r=>setTimeout(r,200));
 const value=await ui.evaluate(()=>chrome.runtime.sendMessage({type:'dark:runtime'}));assert.equal(value.paused,true);
 const page=await context.newPage();const base='http://127.0.0.1:'+server.address().port;await page.goto(base);
 let s;
 for(let i=0;i<70;i++){
  try{s=await ui.evaluate(async base=>{const t=(await chrome.tabs.query({})).find(t=>t.url?.startsWith(base));return chrome.tabs.sendMessage(t.id,{type:'dark:status'});},base);if(s.state==='PAUSED')break;}catch{}
  await page.waitForTimeout(100);
 }
 assert.equal(s?.state,'PAUSED');assert.equal(await page.locator('style.darkreader').count(),0);
 await cdp.detach();
 const report={date:new Date().toISOString(),version:manifest.version,results:['session pause survives real service-worker target termination and wake-up','new document stays unconverted after worker wake-up']};
 await writeFile('docs/v3-worker-results.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}finally{
 await context?.close();await new Promise(r=>server.close(r));
 const resolved=path.resolve(temp);if(!resolved.startsWith(path.resolve(tmpdir())+path.sep)||!path.basename(resolved).startsWith('dark-worker-'))throw Error('Unsafe temp cleanup');
 await rm(resolved,{recursive:true,force:true});
}
