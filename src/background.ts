import {mode,profile} from './policy';
import {settingKey,profileKey} from './settings';
import {presentation,type Snapshot} from './presentation';
let registration=Promise.resolve(),writes=Promise.resolve();
function serial<T>(task:()=>Promise<T>):Promise<T>{const result=writes.catch(()=>{}).then(task);writes=result.then(()=>{},()=>{});return result;}
async function sync(){
 const {origins=[]}=await chrome.permissions.getAll();
 const matches=origins.filter(origin=>/^https?:\/\//.test(origin)).sort();
 const current=(await chrome.scripting.getRegisteredContentScripts()).find(script=>script.id==='dark-sites');
 if(JSON.stringify(current?.matches?.slice().sort()??[])===JSON.stringify(matches))return;
 if(!matches.length){if(current)await chrome.scripting.unregisterContentScripts({ids:['dark-sites']});return;}
 const script={id:'dark-sites',matches,js:['content.js'],runAt:'document_idle' as const,allFrames:false,persistAcrossSessions:true};
 if(current)await chrome.scripting.updateContentScripts([script]);else await chrome.scripting.registerContentScripts([script]);
}
function reconcile(){registration=registration.catch(()=>{}).then(sync);return registration;}
async function broadcast(type:string){
 const tabs=await chrome.tabs.query({});
 await Promise.allSettled(tabs.filter(t=>t.id!==undefined).map(t=>chrome.tabs.sendMessage(t.id!,{type})));
}
async function paused(){return (await chrome.storage.session.get('paused')).paused===true;}
async function icon(tabId:number,s:Pick<Snapshot,'state'|'reason'|'reasonCode'>,warning=false){
 const view=presentation(s);
 await Promise.allSettled([
 chrome.action.setIcon({tabId,path:{16:'icons/face-'+view.face+'-16.png',24:'icons/face-'+view.face+'-24.png',32:'icons/face-'+view.face+'-32.png'}}),
 chrome.action.setTitle({tabId,title:'Dark · '+view.title}),
 chrome.action.setBadgeText({tabId,text:warning?'!':view.badge}),
 chrome.action.setBadgeBackgroundColor({tabId,color:'#356dcc'})
 ]);
}
async function refreshIcon(tabId:number){
 await icon(tabId,{state:'CHECKING',reason:'',reasonCode:'CHECKING'});
 try{const s=await chrome.tabs.sendMessage(tabId,{type:'dark:status'}) as Snapshot;await icon(tabId,s,!!s.warning);}
 catch{
  const tab=await chrome.tabs.get(tabId);let state='PERMISSION_REQUIRED';
  if(tab.url&&!/^https?:/.test(tab.url))state='UNSUPPORTED';
  else if(tab.url&&await chrome.permissions.contains({origins:[new URL(tab.url).origin+'/*']}))state='DISCONNECTED';
  await icon(tabId,{state,reason:'',reasonCode:'CONNECTION_LOST'});
 }
}
for(const event of [chrome.runtime.onInstalled,chrome.runtime.onStartup])event.addListener(()=>{void reconcile().catch(console.error);});
chrome.permissions.onAdded.addListener(()=>{void reconcile().catch(console.error);});
chrome.permissions.onRemoved.addListener(()=>{void reconcile().catch(console.error);void broadcast('dark:permission-check').catch(console.error);void chrome.tabs.query({}).then(tabs=>Promise.allSettled(tabs.filter(t=>t.id!==undefined).map(t=>refreshIcon(t.id!))));});
chrome.tabs.onActivated.addListener(info=>{void refreshIcon(info.tabId).catch(()=>{});});
chrome.tabs.onUpdated.addListener((tabId,change)=>{
 if(change.status==='loading')void icon(tabId,{state:'CHECKING',reason:'',reasonCode:'CHECKING'});
 if(change.url)void chrome.tabs.sendMessage(tabId,{type:'dark:navigate'}).catch(()=>{});
 if(change.status==='complete')void refreshIcon(tabId).catch(()=>{});
});
function extensionOnly(sender:chrome.runtime.MessageSender){if(!sender.url?.startsWith(chrome.runtime.getURL('')))throw Error('설정은 확장 화면에서만 변경할 수 있습니다.');}
function host(value:unknown){if(typeof value!=='string'||!value||new URL('https://'+value).host!==value||new URL('https://'+value).hostname!==value)throw Error('잘못된 호스트');return value;}
chrome.runtime.onMessage.addListener((message,sender,respond)=>{
 if(!message?.type?.startsWith('dark:'))return;
 void (async()=>{
  if(message.type==='dark:permission'){
   const url=new URL(sender.url??'');
   return {allowed:['http:','https:'].includes(url.protocol)&&await chrome.permissions.contains({origins:[url.origin+'/*']}),paused:await paused()};
  }
  if(message.type==='dark:published'){
   if(sender.tab?.id!==undefined&&sender.frameId===0)await icon(sender.tab.id,message.snapshot,!!message.snapshot.warning);
   return {ok:true};
  }
  extensionOnly(sender);
  if(message.type==='dark:runtime')return {paused:await paused()};
  if(message.type==='dark:pause'){
   if(typeof message.paused!=='boolean')throw Error('잘못된 일시 중지 값');
   return serial(async()=>{await chrome.storage.session.set({paused:message.paused});await broadcast('dark:session');return {ok:true,paused:message.paused};});
  }
  if(message.type==='dark:save'||message.type==='dark:reset'){
   const keyHost=host(message.host);
   return serial(async()=>{
    const data=await chrome.storage.local.get('schemaVersion');
    if(typeof data.schemaVersion==='number'&&data.schemaVersion>2)throw Error('지원하지 않는 설정 버전');
    if(message.type==='dark:reset'){
     // Canonical defaults shadow the legacy map, including after reload.
     await chrome.storage.local.set({schemaVersion:2,[settingKey(keyHost)]:'auto',[profileKey(keyHost)]:null});
    }else{
     const values:Record<string,unknown>={schemaVersion:2};
     if(message.mode!==undefined){if(!['auto','preserve','force'].includes(message.mode))throw Error('잘못된 모드');values[settingKey(keyHost)]=mode(message.mode);}
     if(message.profile!==undefined){if(!['standard','soft','inherit'].includes(message.profile))throw Error('잘못된 프리셋');values[profileKey(keyHost)]=message.profile==='inherit'?null:profile(message.profile);}
     await chrome.storage.local.set(values);
    }
    return {ok:true};
   });
  }
  if(message.type==='dark:default-profile'){
   if(!['standard','soft'].includes(message.profile))throw Error('잘못된 프리셋');
   return serial(async()=>{await chrome.storage.local.set({defaultProfile:profile(message.profile)});return {ok:true};});
  }
  if(message.type!=='dark:activate')return;
  const tab=await chrome.tabs.get(message.tabId),url=new URL(tab.url??'');
  if(tab.id===undefined||!['http:','https:'].includes(url.protocol))throw Error('지원하지 않는 페이지');
  if(!await chrome.permissions.contains({origins:[url.origin+'/*']}))throw Error('사이트 권한이 필요합니다.');
  await reconcile();
  await chrome.scripting.executeScript({target:{tabId:tab.id},files:['content.js']});
  await chrome.tabs.sendMessage(tab.id,{type:'dark:resume'});
  return {ok:true};
 })().then(respond,error=>respond({error:String(error)}));
 return true;
});
