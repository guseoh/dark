import {chromium} from 'playwright';
import {mkdtemp,cp,rm,writeFile,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
const temp=await mkdtemp(path.join(tmpdir(),'dark-popup-width-'));
let context;
try{
 const extension=path.join(temp,'extension');await cp('dist',extension,{recursive:true});
 context=await chromium.launchPersistentContext(path.join(temp,'profile'),{channel:'chromium',headless:true,args:['--disable-extensions-except='+extension,'--load-extension='+extension]});
 const worker=context.serviceWorkers()[0]??await context.waitForEvent('serviceworker');
 await worker.evaluate(()=>chrome.action.openPopup());
 const cdp=await context.browser().newBrowserCDPSession();
 const targets=await cdp.send('Target.getTargets');
 const popup=targets.targetInfos.find(t=>t.url===worker.url().replace('/background.js','/popup.html'));
 if(!popup)throw Error('Native action popup target unavailable');
 const {sessionId}=await cdp.send('Target.attachToTarget',{targetId:popup.targetId,flatten:false});
 let next=0;const waiting=new Map();
 cdp.on('Target.receivedMessageFromTarget',event=>{
  if(event.sessionId!==sessionId)return;const m=JSON.parse(event.message);
  if(m.id&&waiting.has(m.id)){const {resolve,reject,timer}=waiting.get(m.id);clearTimeout(timer);waiting.delete(m.id);m.error?reject(Error(JSON.stringify(m.error))):resolve(m.result);}
 });
 async function send(method,params={}){
  const id=++next;const result=new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Popup command timed out')),5000);waiting.set(id,{resolve,reject,timer});});
  await cdp.send('Target.sendMessageToTarget',{sessionId,message:JSON.stringify({id,method,params})});return result;
 }
 const result=await send('Runtime.evaluate',{expression:"JSON.stringify({viewport:innerWidth,body:document.body.getBoundingClientRect().width,root:document.documentElement.getBoundingClientRect().width,height:innerHeight,scrollWidth:document.documentElement.scrollWidth})",returnByValue:true});
 const metrics=JSON.parse(result.result.value);
 // Chrome may reserve an extra scrollbar gutter around the 280px content.
 if(metrics.viewport<280||metrics.viewport>300||metrics.body!==280||metrics.root!==280||metrics.scrollWidth>metrics.viewport)throw Error('Incorrect native popup dimensions: '+JSON.stringify(metrics));
 // Chromium sometimes has no popup frame to capture yet. Retry only that error.
 async function capture(){
  for(let attempt=1;;attempt++){
   try{return await send('Page.captureScreenshot',{format:'png'});}
   catch(error){if(attempt===5||!error.message.includes('Unable to capture screenshot'))throw error;console.log('Capture retry '+attempt);await new Promise(resolve=>setTimeout(resolve,250));}
  }
 }
 const shot=await capture();
 const out='work/popup-size/';
 await mkdir(out,{recursive:true});
 await writeFile(out+'popup-width-fixed.png',Buffer.from(shot.data,'base64'));
 await writeFile('docs/popup-size-results.json',JSON.stringify({kind:'Native chrome.action.openPopup in isolated Chromium',metrics},null,2));
 console.log(JSON.stringify({kind:'actual action popup',metrics}));
 await cdp.detach();
}finally{
 await context?.close();const absolute=path.resolve(temp);
 if(!absolute.startsWith(path.resolve(tmpdir())+path.sep)||!path.basename(absolute).startsWith('dark-popup-width-'))throw Error('Unsafe cleanup');
 await rm(absolute,{recursive:true,force:true});
}
