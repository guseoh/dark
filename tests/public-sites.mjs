import {chromium} from 'playwright';
import {mkdtemp,cp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
const temp=await mkdtemp(path.join(tmpdir(),'dark-public-'));
const extension=path.join(temp,'extension');
await cp('dist',extension,{recursive:true});
const manifest=JSON.parse(await readFile(path.join(extension,'manifest.json'),'utf8'));
manifest.host_permissions=['https://example.com/*','https://www.iana.org/*','https://chatgpt.com/*','https://www.rfc-editor.org/*'];
await writeFile(path.join(extension,'manifest.json'),JSON.stringify(manifest));
let context;const results=[];
try{
 context=await chromium.launchPersistentContext(path.join(temp,'profile'),{channel:'chromium',headless:true,args:[`--disable-extensions-except=${extension}`,`--load-extension=${extension}`]});
 const worker=context.serviceWorkers()[0]??await context.waitForEvent('serviceworker');
 for(const url of (process.argv.length>2?process.argv.slice(2):['https://example.com','https://www.iana.org/help/example-domains','https://chatgpt.com'])){
  const page=await context.newPage();
  try{
   await worker.evaluate(async url=>{await chrome.storage.local.set({siteModes:{[new URL(url).hostname]:'preserve'}});},url);
   await page.goto(url,{waitUntil:'domcontentloaded',timeout:25000});
   await page.waitForTimeout(2500);
   const tabId=await worker.evaluate(async url=>(await chrome.tabs.query({})).find(tab=>tab.url?.startsWith(url))?.id,url);
   if(!tabId)throw Error('Tab not found');
   const before=await page.evaluate(()=>({title:document.title,theme:document.documentElement.className,colorScheme:getComputedStyle(document.documentElement).colorScheme,body:getComputedStyle(document.body).backgroundColor}));
   await worker.evaluate(async tabId=>chrome.scripting.executeScript({target:{tabId},files:['content.js']}),tabId);
   await worker.evaluate(async url=>{await chrome.storage.local.set({siteModes:{[new URL(url).hostname]:'auto'}});},url);
   await page.waitForTimeout(3000);
   const state=await worker.evaluate(async tabId=>chrome.tabs.sendMessage(tabId,{type:'dark:status'}),tabId);
   results.push({url,before,state,styles:await page.locator('style.darkreader').count()});
  }catch(error){results.push({url,error:String(error)});}
  await page.close();
 }
 const previous=process.argv.length>2?JSON.parse(await readFile('docs/public-site-results.json','utf8')).results:[];
 console.log(JSON.stringify(results,null,2));results.unshift(...previous);await writeFile('docs/public-site-results.json',JSON.stringify({date:new Date().toISOString(),browser:context.browser()?.version(),results},null,2));
}finally{await context?.close();await rm(temp,{recursive:true,force:true});}


