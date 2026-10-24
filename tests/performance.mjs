import {chromium} from 'playwright';
import {build} from 'esbuild';
import {createServer} from 'node:http';
import {mkdtemp,cp,readFile,writeFile,rm,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
const label=process.argv[2]??'v4',duration=60000;
const temp=await mkdtemp(path.join(tmpdir(),'dark-perf-')),extension=path.join(temp,'extension');
await cp('dist',extension,{recursive:true});
const manifest=JSON.parse(await readFile(path.join(extension,'manifest.json'),'utf8'));manifest.host_permissions=['http://127.0.0.1/*'];
await writeFile(path.join(extension,'manifest.json'),JSON.stringify(manifest));
await build({entryPoints:['src/detector.ts'],bundle:true,format:'iife',globalName:'probe',outfile:path.join(temp,'probe.js')});
const server=createServer((_q,r)=>r.end('<!doctype html><style>html,body{margin:0;min-height:100vh;background:#fff;color:#111}main{padding:30px}p{margin:20px}</style><main><h1>Performance</h1><p>First paragraph</p><p>Second paragraph</p><p>Third paragraph</p><input value="keep"></main>'));
await new Promise(r=>server.listen(0,'127.0.0.1',r));let context;
try{
 context=await chromium.launchPersistentContext(path.join(temp,'profile'),{channel:'chromium',headless:true,args:['--disable-extensions-except='+extension,'--load-extension='+extension]});
 const worker=context.serviceWorkers()[0]??await context.waitForEvent('serviceworker');
 const page=await context.newPage();await page.goto('http://127.0.0.1:'+server.address().port);
 const state=()=>worker.evaluate(async()=>{const t=(await chrome.tabs.query({})).find(t=>t.url?.startsWith('http:'));return chrome.tabs.sendMessage(t.id,{type:'dark:status'});});
 await worker.evaluate(async()=>{const t=(await chrome.tabs.query({})).find(t=>t.url?.startsWith('http:'));await chrome.scripting.executeScript({target:{tabId:t.id},files:['content.js']});});
 for(let i=0;i<80;i++){if((await state()).state==='APPLIED')break;await page.waitForTimeout(100);}
 const initial=await state();if(initial.state!=='APPLIED')throw Error('fixture did not apply');
 const cdp=await context.newCDPSession(page);await cdp.send('Performance.enable');
 const metrics=async()=>Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]));
 await page.evaluate(()=>{window.removals=0;new MutationObserver(rs=>{for(const r of rs)for(const n of r.removedNodes)if(n.nodeType===1&&n.matches('style.darkreader--fallback'))window.removals++;}).observe(document.documentElement,{subtree:true,childList:true});window.tick=setInterval(()=>{const p=document.createElement('p');p.textContent='Incoming text';document.querySelector('main').append(p);if(document.querySelectorAll('main p').length>30)document.querySelector('main p').remove();},100);});
 const before=await metrics();await page.waitForTimeout(duration);const after=await metrics();
 await page.evaluate(()=>clearInterval(window.tick));const final=await state(),cycles=await page.evaluate(()=>window.removals);
 await worker.evaluate(()=>chrome.storage.local.set({'siteMode:127.0.0.1':'preserve'}));
 for(let i=0;i<50;i++){if((await state()).state==='BYPASSED')break;await page.waitForTimeout(100);}
 await page.addScriptTag({path:path.join(temp,'probe.js')});
 const timings=await page.evaluate(()=>{const values=[];for(let i=0;i<35;i++){const start=performance.now();window.probe.diagnose();if(i>=5)values.push(performance.now()-start);}return values.sort((a,b)=>a-b);});
 const result={label,chromium:context.browser()?.version(),durationMs:duration,mutationsPerSecond:10,generationDelta:final.generation-initial.generation,checksDelta:final.metrics&&initial.metrics?final.metrics.checks-initial.metrics.checks:null,fallbackRemovals:cycles,scriptSeconds:after.ScriptDuration-before.ScriptDuration,taskSeconds:after.TaskDuration-before.TaskDuration,heapDeltaBytes:after.JSHeapUsedSize-before.JSHeapUsedSize,diagnoseMedianMs:timings[15],diagnoseP95Ms:timings[28],contentBytes:(await stat('dist/content.js')).size,limitations:['CPU is whole renderer ScriptDuration/TaskDuration, not policy-only attribution. Heap delta includes engine/page allocations and is not a leak proof. One 60s sample; no superiority claim.']};
 await writeFile('docs/'+label+'-performance.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result));
}finally{await context?.close();server.close();if(temp.startsWith(path.join(tmpdir(),'dark-perf-')))await rm(temp,{recursive:true,force:true});}
