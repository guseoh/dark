import {mode} from './policy';
import {settingKey} from './settings';
let queue=Promise.resolve();
async function sync(){
 const {origins=[]}=await chrome.permissions.getAll();
 const matches=origins.filter(origin=>/^https?:\/\//.test(origin)).sort();
 const current=(await chrome.scripting.getRegisteredContentScripts()).find(script=>script.id==='dark-sites');
 if(JSON.stringify(current?.matches?.slice().sort()??[])===JSON.stringify(matches))return;
 if(!matches.length){if(current)await chrome.scripting.unregisterContentScripts({ids:['dark-sites']});return;}
 const script={id:'dark-sites',matches,js:['content.js'],runAt:'document_idle' as const,allFrames:false,persistAcrossSessions:true};
 if(current)await chrome.scripting.updateContentScripts([script]);
 else await chrome.scripting.registerContentScripts([script]);
}
function reconcile(){queue=queue.catch(()=>{}).then(sync);return queue;}
for(const event of [chrome.runtime.onInstalled,chrome.runtime.onStartup])event.addListener(()=>{void reconcile().catch(console.error);});
chrome.permissions.onAdded.addListener(()=>{void reconcile().catch(console.error);});
chrome.permissions.onRemoved.addListener(()=>{
 void reconcile().catch(console.error);
 void chrome.tabs.query({}).then(async tabs=>{for(const tab of tabs){if(tab.id)try{await chrome.tabs.sendMessage(tab.id,{type:'dark:permission-check'});}catch{}}});
});
chrome.tabs.onUpdated.addListener((tabId,change)=>{if(change.url)void chrome.tabs.sendMessage(tabId,{type:'dark:navigate'}).catch(()=>{});});
chrome.runtime.onMessage.addListener((message,sender,respond)=>{
 if(!message?.type?.startsWith('dark:'))return;
 void (async()=>{
  if(message.type==='dark:permission'){
   const url=new URL(sender.url??'');
   return {allowed:['http:','https:'].includes(url.protocol)&&await chrome.permissions.contains({origins:[url.origin+'/*']})};
  }
  if(message.type==='dark:save'){
   if(!sender.url?.startsWith(chrome.runtime.getURL('')))throw Error('설정은 확장 화면에서만 변경할 수 있습니다.');
   if(typeof message.host!=='string'||!message.host||new URL('https://'+message.host).hostname!==message.host)throw Error('잘못된 호스트');
   // Each host is an independent key. Concurrent changes never overwrite other hosts.
   await chrome.storage.local.set({schemaVersion:2,[settingKey(message.host)]:mode(message.mode)});
   return {ok:true};
  }
  if(message.type!=='dark:activate')return;
  const tab=await chrome.tabs.get(message.tabId);
  const url=new URL(tab.url??'');
  if(!tab.id||!['http:','https:'].includes(url.protocol))throw Error('지원하지 않는 페이지');
  if(!await chrome.permissions.contains({origins:[url.origin+'/*']}))throw Error('사이트 권한이 필요합니다.');
  await reconcile();
  await chrome.scripting.executeScript({target:{tabId:tab.id},files:['content.js']});
  await chrome.tabs.sendMessage(tab.id,{type:'dark:resume'});
  return {ok:true};
 })().then(respond,error=>respond({error:String(error)}));
 return true;
});
