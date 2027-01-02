import './resources';
import {mode,profile,siteModes} from './policy';
import {settingKey,profileKey,lightHintKey,LIGHT_HINT,PAUSED_HINT} from './settings';
import {presentation,type Snapshot,type FrameState} from './presentation';
import {host,selection,presets,rule,rules,ruleKey,settingsSnapshot,settingsRevision,exportBackup,importBackup,replacement,mergeSettings,activationMode,tuning,defaultTuning,type Data,type Selection} from './preferences';
declare const __BUILD_REVISION__:string;
let registration=Promise.resolve(),writes=Promise.resolve();
function serial<T>(task:()=>Promise<T>):Promise<T>{const result=writes.catch(()=>{}).then(task);writes=result.then(()=>{},()=>{});return result;}
// Frames get a small script of their own. See frame.ts.
const SCRIPTS=[{id:'dark-sites',js:['content.js'],runAt:'document_start' as const,allFrames:false},{id:'dark-frames',js:['frame.js'],runAt:'document_idle' as const,allFrames:true}];
async function sync(){
 const {origins=[]}=await chrome.permissions.getAll();
 const matches=origins.filter(origin=>/^https?:\/\//.test(origin)).sort();
 const registered=await chrome.scripting.getRegisteredContentScripts();
 if(!matches.length){if(registered.length)await chrome.scripting.unregisterContentScripts({ids:registered.map(script=>script.id)});return;}
 for(const wanted of SCRIPTS){
  const current=registered.find(script=>script.id===wanted.id),script={...wanted,matches,persistAcrossSessions:true};
  if(!current)await chrome.scripting.registerContentScripts([script]);
  else if(JSON.stringify(current.matches?.slice().sort())!==JSON.stringify(matches)||current.runAt!==wanted.runAt)await chrome.scripting.updateContentScripts([script]);
 }
}
function frameState(s:Snapshot):FrameState{return {active:s.state==='APPLIED',checking:s.state==='CHECKING',mode:s.mode,brightness:s.brightness??90,tuning:s.tuning??defaultTuning};}
async function syncPausedHint(){if(await paused())await chrome.storage.local.set({[PAUSED_HINT]:true});else await chrome.storage.local.remove(PAUSED_HINT);}
async function forgetRevokedHints(){
 const keys=Object.keys(await chrome.storage.local.get(null)).filter(key=>key.startsWith(LIGHT_HINT)),revoked:string[]=[];
 for(const key of keys){
  const name=key.slice(key.indexOf(':',LIGHT_HINT.length)+1),allowed=await Promise.all(['http','https'].map(scheme=>chrome.permissions.contains({origins:[scheme+'://'+name+'/*']}).catch(()=>false)));
  if(!allowed.includes(true))revoked.push(key);
 }
 if(revoked.length)await chrome.storage.local.remove(revoked);
}
function reconcile(){registration=registration.catch(()=>{}).then(sync);return registration;}
async function broadcast(type:string){
 const tabs=await chrome.tabs.query({});
 await Promise.allSettled(tabs.filter(t=>t.id!==undefined).map(t=>chrome.tabs.sendMessage(t.id!,{type})));
}
async function paused(){return (await chrome.storage.session.get('paused')).paused===true;}
const icons=new Map<number,string[]>(),iconWrites=new Map<number,Promise<unknown>>();
chrome.tabs.onRemoved.addListener(id=>{icons.delete(id);iconWrites.delete(id);void chrome.storage.session.remove('temporary:'+id);});
async function icon(tabId:number,s:Pick<Snapshot,'state'|'reason'|'reasonCode'>,warning=false,navigated=false){
 const view=presentation(s);
 const next=[view.face,'Dark · '+view.title,warning?'!':view.badge,'#356dcc'];
 const work=(iconWrites.get(tabId)??Promise.resolve()).catch(()=>{}).then(async()=>{
  // Chrome clears a tab's own icon when it navigates, so the last written value no longer counts.
  const old=navigated?[]:icons.get(tabId)??[],calls=[()=>chrome.action.setIcon({tabId,path:{16:'icons/face-'+view.face+'-16.png',24:'icons/face-'+view.face+'-24.png',32:'icons/face-'+view.face+'-32.png'}}),()=>chrome.action.setTitle({tabId,title:next[1]}),()=>chrome.action.setBadgeText({tabId,text:next[2]}),()=>chrome.action.setBadgeBackgroundColor({tabId,color:next[3]})];
  const results=await Promise.allSettled(calls.map((call,i)=>old[i]===next[i]?Promise.resolve():call()));
  if(results.every(r=>r.status==='fulfilled'))icons.set(tabId,next);
 });iconWrites.set(tabId,work);await work;if(iconWrites.get(tabId)===work)iconWrites.delete(tabId);
}
async function refreshIcon(tabId:number,navigated=false){
 try{const s=await chrome.tabs.sendMessage(tabId,{type:'dark:status'}) as Snapshot;await icon(tabId,s,!!s.warning,navigated);}
 catch{
  const tab=await chrome.tabs.get(tabId);let state=tab.url?'PERMISSION_REQUIRED':'INACTIVE';
  if(tab.url&&!/^https?:/.test(tab.url))state='UNSUPPORTED';
  else if(tab.url&&await chrome.permissions.contains({origins:[new URL(tab.url).origin+'/*']}))state='DISCONNECTED';
  await icon(tabId,{state,reason:'',reasonCode:'CONNECTION_LOST'},false,navigated);
 }
}
for(const event of [chrome.runtime.onInstalled,chrome.runtime.onStartup])event.addListener(()=>{void syncPausedHint().catch(console.error);void reconcile().catch(console.error);});
chrome.permissions.onAdded.addListener(()=>{void reconcile().then(async()=>{const tabs=await chrome.tabs.query({});await Promise.allSettled(tabs.filter(t=>t.id!==undefined&&t.url?.startsWith('http')).map(t=>activateTab(t.id!)));}).catch(console.error);});
chrome.permissions.onRemoved.addListener(()=>{void forgetRevokedHints().catch(console.error);void reconcile().catch(console.error);void broadcast('dark:permission-check').catch(console.error);void chrome.tabs.query({}).then(tabs=>Promise.allSettled(tabs.filter(t=>t.id!==undefined).map(t=>refreshIcon(t.id!))));});
chrome.tabs.onActivated.addListener(info=>{void refreshIcon(info.tabId).catch(()=>{});});
chrome.tabs.onUpdated.addListener((tabId,change,tab)=>{
 if(change.status==='loading')void icon(tabId,{state:tab.url?'CHECKING':'INACTIVE',reason:'',reasonCode:'CHECKING'},false,true);
 if(change.url)void chrome.tabs.sendMessage(tabId,{type:'dark:navigate'}).catch(()=>{});
 if(change.status==='complete')void refreshIcon(tabId,true).catch(()=>{});
});
function extensionOnly(sender:chrome.runtime.MessageSender){if(!sender.url?.startsWith(chrome.runtime.getURL('')))throw Error('설정은 확장 화면에서만 변경할 수 있습니다.');}
async function data(){const d=await chrome.storage.local.get(null);if(typeof d.schemaVersion==='number'&&d.schemaVersion>4)throw Error('지원하지 않는 설정 버전');return d;}
function referenced(s:Selection,d:Data){if(s.kind==='preset'&&!presets(d.customPresets).some(p=>p.id===s.id))throw Error('프리셋이 존재하지 않습니다.');return s;}
async function status(tabId:number){return await chrome.tabs.sendMessage(tabId,{type:'dark:status'},{frameId:0}) as Snapshot;}
async function setTemporary(tabId:number,s:Snapshot,enabled:boolean){await chrome.storage.session.set({['temporary:'+tabId]:enabled?s.documentToken:null});await chrome.tabs.sendMessage(tabId,{type:'dark:temporary-changed'},{frameId:0});}
async function setPaused(value:boolean){await chrome.storage.session.set({paused:value});await syncPausedHint();await broadcast('dark:session');}
// Shortcuts never change a stored site setting.
chrome.commands.onCommand.addListener((command,tab)=>{void(async()=>{
 if(command==='toggle-pause')await serial(async()=>setPaused(!await paused()));
 if(command==='toggle-original'){
  const id=tab?.id??(await chrome.tabs.query({active:true,lastFocusedWindow:true}))[0]?.id;if(id===undefined)return;
  const s=await status(id);await setTemporary(id,s,!s.temporary);
 }
})().catch(()=>{/* The page has no access or no content script. */});});
async function validateTarget(target:{tabId:number;documentToken:string;locationKey:string;buildRevision:string}){
 if(!Number.isInteger(target.tabId)||typeof target.documentToken!=='string')throw Error('잘못된 문서 대상');
 const s=await status(target.tabId);
 if(s.documentToken!==target.documentToken||!s.page||s.page.origin+s.page.path!==target.locationKey)throw Error('문서 또는 경로가 변경되었습니다. 설정을 다시 여세요.');
 if(!await chrome.permissions.contains({origins:[s.page.origin+'/*']}))throw Error('사이트 권한이 필요합니다.');
 if(s.buildRevision!==__BUILD_REVISION__||target.buildRevision!==__BUILD_REVISION__||s.version!==chrome.runtime.getManifest().version)throw Error('확장이 갱신되었습니다. 입력을 보존하고 페이지를 새로고침하세요.');
 if(s.blockingGate==='permission')throw Error('사이트 권한이 필요합니다.');return s;
}
async function activateTab(tabId:number){
 const tab=await chrome.tabs.get(tabId),url=new URL(tab.url??'');
 if(!['http:','https:'].includes(url.protocol))throw Error('지원하지 않는 페이지');
 if(!await chrome.permissions.contains({origins:[url.origin+'/*']}))throw Error('사이트 권한이 필요합니다.');
 let existing:Snapshot|undefined;try{existing=await status(tabId);}catch{/* First injection. */}
 if(existing?.version&&(existing.version!==chrome.runtime.getManifest().version||existing.buildRevision!==__BUILD_REVISION__))throw Error('입력을 보존한 뒤 페이지를 직접 새로고침하세요.');
 await reconcile();await chrome.scripting.executeScript({target:{tabId},files:['content.js']});
 await chrome.scripting.executeScript({target:{tabId,allFrames:true},files:['frame.js']}).catch(()=>{});
 await chrome.tabs.sendMessage(tabId,{type:'dark:resume'});return {ok:true};
}
chrome.runtime.onMessage.addListener((message,sender,respond)=>{
 if(!message?.type?.startsWith('dark:'))return;
 void (async()=>{
  if(message.type==='dark:permission'){
   const url=new URL(sender.url??'');
   const key='temporary:'+sender.tab?.id,stored=(await chrome.storage.session.get(key))[key];
   return {allowed:['http:','https:'].includes(url.protocol)&&await chrome.permissions.contains({origins:[url.origin+'/*']}),paused:await paused(),temporary:stored===message.documentToken};
  }
  if(message.type==='dark:published'){
   if(sender.tab?.id!==undefined&&sender.frameId===0){
    void chrome.tabs.sendMessage(sender.tab.id,{type:'dark:frame-state',state:frameState(message.snapshot)}).catch(()=>{});
    await icon(sender.tab.id,message.snapshot,!!message.snapshot.warning);
   }
   return {ok:true};
  }
  if(message.type==='dark:frame'||message.type==='dark:frame-engine'){
   if(sender.tab?.id===undefined||!sender.frameId||!sender.documentId||!sender.url)throw Error('잘못된 프레임');
   if(!await chrome.permissions.contains({origins:[new URL(sender.url).origin+'/*']}))throw Error('사이트 권한이 필요합니다.');
   if(message.type==='dark:frame')return frameState(await status(sender.tab.id));
   await chrome.scripting.executeScript({target:{tabId:sender.tab.id,documentIds:[sender.documentId]},files:['frame-engine.js']});return {ok:true};
  }
  extensionOnly(sender);
  if(message.target)await validateTarget(message.target);
  if(message.type==='dark:open-settings'){
   const tab=message.tabId!==undefined?await chrome.tabs.get(message.tabId):undefined;
   if(tab?.url&&/^https?:/.test(tab.url)){
    const u=new URL(tab.url);await chrome.storage.session.set({settingsContext:{tabId:tab.id,documentToken:message.target?.documentToken,url:u.origin+u.pathname,createdAt:Date.now(),draftBrightness:message.draftBrightness}});
   }else await chrome.storage.session.remove('settingsContext');
   await chrome.runtime.openOptionsPage();return {ok:true};
  }
  if(message.type==='dark:settings-context')return serial(async()=>{
   const {settingsContext}=await chrome.storage.session.get('settingsContext');await chrome.storage.session.remove('settingsContext');
   const context=settingsContext as {tabId:number;url:string;createdAt:number;documentToken?:string;draftBrightness?:number}|undefined;
   if(!context||typeof context.createdAt!=='number'||Date.now()-context.createdAt>300000)return {context:null};
   const tab=await chrome.tabs.get(context.tabId).catch(()=>undefined);if(!tab?.url)return {context:null};const u=new URL(tab.url);
   if(u.origin+u.pathname!==context.url)return {context:null};return {context};
  });
  if(message.type==='dark:document-command'){
   if(!message.target||!['check','diagnostics'].includes(message.command))throw Error('잘못된 문서 명령');
   return chrome.tabs.sendMessage(message.target.tabId,{type:'dark:'+message.command,documentToken:message.target.documentToken});
  }
  if(message.type==='dark:activation')return serial(async()=>{await data();if(!['always','system'].includes(message.activationMode))throw Error('잘못된 활성 조건');await chrome.storage.local.set({schemaVersion:4,activationMode:activationMode(message.activationMode)});return {ok:true};});
  if(message.type==='dark:tuning')return serial(async()=>{await data();await chrome.storage.local.set({schemaVersion:4,tuning:tuning(message.tuning)});return {ok:true};});
  if(message.type==='dark:preferences')return {data:settingsSnapshot(await data())};
  if(message.type==='dark:temporary'){
   const tab=await chrome.tabs.get(message.tabId),s=await chrome.tabs.sendMessage(tab.id!,{type:'dark:status'}) as Snapshot;
   if(message.documentToken!==s.documentToken||typeof message.enabled!=='boolean')throw Error('문서가 변경되었습니다.');
   await setTemporary(tab.id!,s,message.enabled);return {ok:true};
  }
  if(message.type==='dark:rule-save'||message.type==='dark:rule-remove')return serial(async()=>{
   const r=rule(message.rule),h=new URL(r.origin).hostname,d=await data(),key='pathRules:'+h;
   referenced(r.selection,d);const list=rules(d[key]).filter(x=>ruleKey(x)!==ruleKey(r));if(message.type==='dark:rule-save')list.push(r);
   const next={...d,[key]:rules(list)};importBackup(exportBackup(next));await chrome.storage.local.set({schemaVersion:4,[key]:list});return {ok:true};
  });
  if(message.type==='dark:preset-save'||message.type==='dark:preset-delete')return serial(async()=>{
   const d=await data(),list=presets(d.customPresets),id=message.id;
   if(message.type==='dark:preset-save'){
    const incoming=presets([message.preset])[0],next=presets([...list.filter(p=>p.id!==incoming.id),incoming]);
    const values:Data={schemaVersion:4,customPresets:next};
    if(message.assignment){
     const assigned={kind:'preset',id:incoming.id};
     if(message.assignment.rule){const r=rule({...message.assignment.rule,selection:assigned}),key='pathRules:'+new URL(r.origin).hostname;values[key]=rules([...rules(d[key]).filter(x=>ruleKey(x)!==ruleKey(r)),r]);}
     else{const h=host(message.assignment.host);values[profileKey(h)]=assigned;}
    }
    importBackup(exportBackup({...d,...values}));await chrome.storage.local.set(values);
   }else{
    const existing=list.find(p=>p.id===id);if(!existing)throw Error('프리셋이 없습니다.');const values:Data={schemaVersion:4,customPresets:list.filter(p=>p.id!==id)};
    const replace=(s:Selection):Selection=>s.kind==='preset'&&s.id===id?{kind:'custom',brightness:existing.brightness}:s;
    values.defaultProfile=replace(selection(d.defaultProfile,false));
    for(const [key,v]of Object.entries(d))if(key.startsWith('siteProfile:'))values[key]=replace(selection(v));else if(key.startsWith('pathRules:'))values[key]=rules(v).map(r=>({...r,selection:replace(r.selection)}));
    await chrome.storage.local.set(values);
   }return {ok:true};
  });
  if(message.type==='dark:backup-export')return {backup:exportBackup(await data())};
  if(message.type==='dark:backup-preview'||message.type==='dark:backup-import')return serial(async()=>{
   if(!['merge','replace'].includes(message.strategy)||typeof message.overwrite!=='boolean')throw Error('잘못된 가져오기 방식');
   const d=await data(),incoming=importBackup(message.backup),next=message.strategy==='replace'?incoming:mergeSettings(d,incoming,message.overwrite);
   const old=settingsSnapshot(d),keys=new Set([...Object.keys(old),...Object.keys(next)]);let added=0,changed=0,removed=0;
   for(const key of keys)if(!Object.hasOwn(old,key))added++;else if(!Object.hasOwn(next,key))removed++;else if(JSON.stringify(old[key])!==JSON.stringify(next[key]))changed++;
   if(message.type==='dark:backup-preview')return {added,changed,removed,revision:settingsRevision(old)};
   if(message.revision!==settingsRevision(old))throw Error('설정이 변경되었습니다. 미리보기를 다시 확인하세요.');
   const values=replacement(d,next);await chrome.storage.local.set({...values,backupUndo:old,backupUndoRevision:settingsRevision({...d,...values})});return {ok:true};
  });
  if(message.type==='dark:backup-undo')return serial(async()=>{const d=await data();if(!d.backupUndo)throw Error('취소할 가져오기가 없습니다.');if(d.backupUndoRevision!==settingsRevision(d))throw Error('가져오기 이후 설정이 변경되었습니다. 이전 백업 파일을 가져와 복구하세요.');const old=importBackup(exportBackup(d.backupUndo as Data));await chrome.storage.local.set({...replacement(d,old),backupUndo:null,backupUndoRevision:null});return {ok:true};});
  if(message.type==='dark:runtime')return {paused:await paused()};
  if(message.type==='dark:pause'){
   if(typeof message.paused!=='boolean')throw Error('잘못된 일시 중지 값');
   return serial(async()=>{await setPaused(message.paused);return {ok:true,paused:message.paused};});
  }
  if(message.type==='dark:save'||message.type==='dark:reset'){
   const keyHost=host(message.host);
   return serial(async()=>{
    const d=await data();
    if(message.type==='dark:reset'){
     // Drop the legacy entry first, so removing the current keys cannot bring it back.
     const legacy={...siteModes(d.siteModes)};delete legacy[keyHost];
     await chrome.storage.local.set({schemaVersion:4,siteModes:legacy});
     await chrome.storage.local.remove([settingKey(keyHost),profileKey(keyHost),'pathRules:'+keyHost,lightHintKey(keyHost,true),lightHintKey(keyHost,false)]);
    }else{
     const values:Record<string,unknown>={schemaVersion:4};
     if(message.mode!==undefined){if(!['auto','preserve','force'].includes(message.mode))throw Error('잘못된 모드');values[settingKey(keyHost)]=mode(message.mode);}
     if(message.profile!==undefined){if(!['standard','soft','inherit'].includes(message.profile))throw Error('잘못된 프리셋');values[profileKey(keyHost)]=message.profile==='inherit'?null:profile(message.profile);}
     if(message.selection!==undefined)values[profileKey(keyHost)]=referenced(selection(message.selection),d);
     await chrome.storage.local.set(values);
    }
    return {ok:true};
   });
  }
  if(message.type==='dark:default-profile'){
   return serial(async()=>{const d=await data();if(message.selection===undefined&&!['standard','soft'].includes(message.profile))throw Error('잘못된 프리셋');await chrome.storage.local.set({schemaVersion:4,defaultProfile:referenced(selection(message.selection??message.profile,false),d)});return {ok:true};});
  }
  if(message.type!=='dark:activate')return;
  if(message.documentToken){const current=await status(message.tabId);if(current.documentToken!==message.documentToken)throw Error('문서가 변경되었습니다. 팝업을 다시 여세요.');}
  return activateTab(message.tabId);
 })().then(respond,error=>respond({error:String(error)}));
 return true;
});
