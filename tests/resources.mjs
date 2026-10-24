import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {mkdtemp,cp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';import path from 'node:path';import assert from 'node:assert/strict';
const temp=await mkdtemp(path.join(tmpdir(),'dark-resources-')),ext=path.join(temp,'extension');
let base;const requests=[];
const server=createServer((req,res)=>{requests.push({path:req.url,cookie:req.headers.cookie});
 if(req.url==='/style.css'){res.setHeader('Content-Type','text/css');res.end('.card{background:#fff;color:#111;padding:40px}'+ '/*'+'x'.repeat(2200000)+'*/');}
 else if(req.url==='/bad.css'){res.setHeader('Content-Type','text/html');res.end('<h1>not css</h1>');}
 else if(req.url==='/'){res.setHeader('Content-Type','text/html');res.end(`<!doctype html><link rel="stylesheet" href="${base.replace('127.0.0.1','localhost')}/style.css"><body style="background:white;color:black"><div class="card">Cross origin fixture</div></body>`);}
 else {res.setHeader('Content-Type','text/css');res.end('body{color:red}');}
});await new Promise(r=>server.listen(0,r));base=`http://127.0.0.1:${server.address().port}`;
let c;try{await cp('dist',ext,{recursive:true});const m=JSON.parse(await readFile(path.join(ext,'manifest.json'),'utf8'));m.host_permissions=['http://127.0.0.1/*','http://localhost/*'];await writeFile(path.join(ext,'manifest.json'),JSON.stringify(m));
 c=await chromium.launchPersistentContext(path.join(temp,'profile'),{channel:'chromium',headless:true,args:[`--disable-extensions-except=${ext}`,`--load-extension=${ext}`]});
 const w=c.serviceWorkers()[0]??await c.waitForEvent('serviceworker');await c.addCookies([{name:'private',value:'secret',url:base.replace('127.0.0.1','localhost')}]);
 const p=await c.newPage();await p.goto(base);await w.evaluate(async()=>{await chrome.storage.local.set({'siteMode:127.0.0.1':'force'});const t=(await chrome.tabs.query({})).find(t=>t.url?.startsWith('http://127.0.0.1'));await chrome.scripting.executeScript({target:{tabId:t.id},files:['content.js']});});
 await p.waitForTimeout(1000);
 const state=await w.evaluate(async()=>{const t=(await chrome.tabs.query({})).find(t=>t.url?.startsWith('http://127.0.0.1'));return chrome.tabs.sendMessage(t.id,{type:'dark:status'});});assert.equal(state.state,'APPLIED',JSON.stringify(state));assert.equal(state.warningCode,'',JSON.stringify(state));assert.ok(requests.some(r=>r.path==='/style.css'&&!r.cookie));
 async function resource(url){return w.evaluate(async url=>{const t=(await chrome.tabs.query({})).find(t=>t.url?.startsWith('http://127.0.0.1'));return (await chrome.scripting.executeScript({target:{tabId:t.id},args:[url],func:url=>new Promise(resolve=>{const port=chrome.runtime.connect({name:'dark:resource'});port.onMessage.addListener(r=>{resolve({error:!!r.error,permissionOrigin:r.permissionOrigin,type:r.type,size:r.body?atob(r.body).length:0});port.disconnect();});port.postMessage({url});})}))[0].result;},url);}
 const external=base.replace('127.0.0.1','localhost');const fetched=await resource(external+'/style.css');assert.equal(fetched.error,false);assert.ok(fetched.size>2*1024*1024);
 const before=requests.filter(r=>r.path==='/secret.css').length;assert.equal((await resource(external+'/secret.css')).error,true);assert.equal(requests.filter(r=>r.path==='/secret.css').length,before);
 await p.evaluate(url=>{const link=document.createElement('link');link.rel='stylesheet';link.href=url;document.head.append(link);},external+'/bad.css');assert.equal((await resource(external+'/bad.css')).error,true);
 assert.equal((await resource('file:///C:/private.css')).error,true);
 await w.evaluate(()=>{globalThis.originalContains=chrome.permissions.contains;chrome.permissions.contains=async args=>args.origins.some(o=>o.startsWith('http://localhost:'))?false:globalThis.originalContains(args);});assert.equal((await resource(external+'/style.css')).permissionOrigin,external+'/*');
 await w.evaluate(()=>chrome.permissions.contains=async()=>false);assert.equal((await resource(external+'/style.css')).error,true);
 console.log('PASS: non-CORS CSS >2MiB transferred; no resource warning; cookie omitted; undeclared URL, wrong MIME, protocol and missing permission rejected');
}finally{if(c)await c.close();await new Promise(r=>server.close(r));if(path.resolve(temp).startsWith(path.join(tmpdir(),'dark-resources-')))await rm(temp,{recursive:true,force:true});}
