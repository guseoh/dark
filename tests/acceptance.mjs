import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {mkdtemp,cp,readFile,writeFile,rm,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import assert from 'node:assert/strict';
import {luminance} from '../dist/policy.mjs';
const temp=await mkdtemp(path.join(tmpdir(),'dark-acceptance-'));
await mkdir('work/acceptance',{recursive:true});
const extension=path.join(temp,'extension');
await cp('dist',extension,{recursive:true});
const manifest=JSON.parse(await readFile(path.join(extension,'manifest.json'),'utf8'));
manifest.host_permissions=['http://127.0.0.1/*'];
await writeFile(path.join(extension,'manifest.json'),JSON.stringify(manifest));
const server=createServer((req,res)=>{
 const kind=req.url.slice(1);
 res.setHeader('Content-Type','text/html;charset=utf-8');
 res.end(`<!doctype html><html><meta charset="utf-8"><title>Dark acceptance ${kind}</title><style>
 html,body{margin:0;min-height:100vh;background:#fff;color:#111}main{padding:24px}
 p{margin:20px 0}input,pre{padding:12px;background:#f0f0f0;color:#111}
 .mixed{background:linear-gradient(90deg,#171717 50%,#fff 50%);position:fixed;inset:0}
 </style><body>${kind==='mixed'?'<div class="mixed"></div>':''}
 <main>${kind==='long'?Array.from({length:800},()=>'<p>Earlier content</p>').join(''):''}
 <h1>Visible heading</h1><p>Visible first paragraph</p>
 ${kind==='short'?'':'<p>Visible second paragraph</p><p>Visible third paragraph</p><input value="input"><pre>const answer = 42;</pre>'}
 </main></body></html>`);
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base='http://127.0.0.1:'+server.address().port;
let context,worker,page;
const results=[],failures=[];
const profile=path.join(temp,'profile');
async function launch(){
 context=await chromium.launchPersistentContext(profile,{channel:'chromium',headless:true,args:['--disable-extensions-except='+extension,'--load-extension='+extension]});
 worker=context.serviceWorkers()[0]??await context.waitForEvent('serviceworker');
 for(let attempt=0;attempt<50;attempt++){
  const registered=await worker.evaluate(()=>chrome.scripting.getRegisteredContentScripts());
  if(registered.some(script=>script.id==='dark-sites'))break;
  if(attempt===49)throw Error('Content script registration never completed');
  await new Promise(resolve=>setTimeout(resolve,100));
 }
 page=await context.newPage();
}
async function status(){
 return worker.evaluate(async base=>{
  const tab=(await chrome.tabs.query({})).find(tab=>tab.url?.startsWith(base));
  return chrome.tabs.sendMessage(tab.id,{type:'dark:status'});
 },base);
}
async function wait(expected){
 let last;
 for(let i=0;i<60;i++){try{last=await status();if(last.state===expected)return last;}catch{}await page.waitForTimeout(100);}
 throw Error('Expected '+expected+', got '+JSON.stringify(last));
}
async function check(name,fn){try{await fn();results.push(name);console.log('PASS '+name);}catch(error){failures.push({name,error:String(error)});console.log('FAIL '+name+' '+error);
if(name.startsWith('long document')){await page.screenshot({path:'work/acceptance/long-document-failure.png'});console.log(JSON.stringify(await page.evaluate(()=>({scrollY,viewport:innerHeight,bodyHeight:document.body.scrollHeight,points:Array.from({length:4},(_,y)=>Array.from({length:4},(_,x)=>{const e=document.elementFromPoint(innerWidth*(x+.5)/4,innerHeight*(y+.5)/4);return e?{tag:e.tagName,bg:getComputedStyle(e).backgroundColor,rect:e.getBoundingClientRect().toJSON()}:null;}))})),null,2));}}}
const setMode=mode=>worker.evaluate(mode=>chrome.storage.local.set({'siteMode:127.0.0.1':mode}),mode);
try{
 await launch();
 await check('registered script automatically injects without manual executeScript',async()=>{
  await page.goto(base+'/normal');await wait('APPLIED');
 });
 await check('input and code actual contrast',async()=>{
  for(const selector of ['input','pre']){
   const css=await page.locator(selector).evaluate(el=>({background:getComputedStyle(el).backgroundColor,color:getComputedStyle(el).color}));
   const parse=color=>color.match(/[\d.]+/g).slice(0,3).map(Number);
   const bg=luminance(parse(css.background)),fg=luminance(parse(css.color));
   assert.ok(bg<.12,JSON.stringify(css));assert.ok((fg+.05)/(bg+.05)>=4.5,JSON.stringify(css));
  }
 });
 await check('short page with two text elements auto applies',async()=>{await page.goto(base+'/short');await wait('APPLIED');});
 await check('long document visible viewport after scroll',async()=>{
  await page.goto(base+'/long');await setMode('preserve');await wait('BYPASSED');
  await page.evaluate(()=>scrollTo(0,document.body.scrollHeight));
  const originalScroll=await page.evaluate(()=>scrollY);
  await setMode('auto');await wait('APPLIED');
  const css=await page.locator('body').evaluate(el=>({background:getComputedStyle(el).backgroundColor,color:getComputedStyle(el).color}));
  const parse=color=>color.match(/[\d.]+/g).slice(0,3).map(Number);
  assert.ok(luminance(parse(css.background))<.12,JSON.stringify(css));
  assert.ok(luminance(parse(css.color))>.4,JSON.stringify(css));
  assert.ok(Math.abs(await page.evaluate(()=>scrollY)-originalScroll)<2,'detection must not scroll to find text');
 });
 await check('mixed page preserved',async()=>{await page.goto(base+'/mixed');await wait('PRESERVED');assert.equal(await page.locator('style.darkreader').count(),0);});
 await check('rapid mode changes converge to final preserve',async()=>{
  await page.goto(base+'/normal');await wait('APPLIED');
  for(const mode of ['force','preserve','auto','force','preserve'])await setMode(mode);
  await wait('BYPASSED');await page.waitForTimeout(500);assert.equal(await page.locator('style.darkreader').count(),0);
 });
 // The action popup is not exposed as a Playwright page in this headless environment.
 await check('browser restart keeps saved mode and dynamic registration',async()=>{
  await setMode('preserve');await context.close();await launch();
  await page.goto(base+'/normal');await wait('BYPASSED');
  await setMode('auto');await wait('APPLIED');
 });
 const report={date:new Date().toISOString(),browser:context.browser()?.version(),releaseVersion:manifest.version,results,failures,
  limitations:['fixture host permission granted in test manifest; native permission approval UI not tested','ChatGPT real Chrome theme transition not tested','native action popup did not expose a page target in headless test; not verified']};
 await writeFile('docs/acceptance-results.json',JSON.stringify(report,null,2));
 console.log(JSON.stringify(report,null,2));
 if(failures.length)process.exitCode=1;
}finally{
 await context?.close();await new Promise(resolve=>server.close(resolve));
 const absolute=path.resolve(temp),root=path.resolve(tmpdir())+path.sep;
 if(!absolute.startsWith(root)||!path.basename(absolute).startsWith('dark-acceptance-'))throw Error('Unsafe temporary directory');
 await rm(absolute,{recursive:true,force:true});
}
