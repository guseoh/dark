import {decide,type Mode,type Theme} from './policy';
import {detect,themeHint} from './detector';
import {settle,OscillationGuard} from './control';
import {readMode,settingKey} from './settings';
const root=globalThis as typeof globalThis & {__darkController?:boolean};
if(!root.__darkController){root.__darkController=true;void start();}
async function start(){
 const addListener=chrome.runtime.onMessage.addListener.bind(chrome.runtime.onMessage);
 const send=chrome.runtime.sendMessage.bind(chrome.runtime);
 const ports=new Set<chrome.runtime.Port>();
 const documentToken=crypto.randomUUID(),version=chrome.runtime.getManifest().version;
 let setting:Mode='auto',initialized=false,engine:typeof import('./engine')|undefined;
 let generation=0,running=false,pending=false,stopped=false,protectedState=false,lastStart=0,stateVersion=0;
 let timer:ReturnType<typeof setTimeout>|undefined,permissionEpoch=0,settingsEpoch=0,activeGeneration=0;
 let state={state:'CHECKING',reason:'원본 테마 검사 중'};
 let warning='',original:Theme='UNKNOWN',lastURL=location.href;
 const guard=new OscillationGuard();
 const sleep=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms));
 const snapshot=()=>({...state,mode:setting,warning:engine?.active()&&engine.failed()?'일부 외부 리소스 처리 실패':warning,
  documentToken,stateVersion,generation,original,version});
 function publish(next:{state:string,reason:string}){
  state=next;stateVersion++;
  for(const port of ports){try{port.postMessage(snapshot());}catch{ports.delete(port);}}
 }
 async function unload(){engine?.remove();warning='';await sleep(32);if(engine&&!engine.restored())throw Error('복원 실패. 페이지를 새로고침해 주세요.');}
 async function run(){
  if(running||stopped)return;
  running=true;
  try{
   while(pending&&!stopped){
    pending=false;const id=generation;activeGeneration=id;
    publish({state:'CHECKING',reason:'원본 테마 검사 중'});
    await unload();
    if(id!==generation||stopped)continue;
    if(protectedState&&setting==='auto'){publish({state:'PRESERVED',reason:'반복 변환 감지. 다시 검사해 주세요.'});continue;}
    let theme:Theme='UNKNOWN';
    if(setting==='auto'){
     const result=await settle(detect,()=>id===generation&&!stopped,sleep);
     theme=result.theme;warning=result.settled?'':'원본 테마가 안정되지 않았거나 표본이 부족합니다.';
    }
    if(id!==generation||stopped)continue;
    original=theme;
    const decision=decide(setting,theme);
    if(setting==='auto'&&guard.record(decision.apply,location.pathname+':'+themeHint())){
     protectedState=true;publish({state:'PRESERVED',reason:'반복 변환 감지. 다시 검사해 주세요.'});continue;
    }
    if(decision.apply){
     engine??=await import('./engine');
     if(id!==generation||stopped)continue;
     engine.onWarning(()=>{if(id===generation&&!stopped&&engine?.active())publish(state);});engine.apply();
    }
    publish(decision);
   }
  }catch(error){
   if(activeGeneration===generation&&!stopped){
    engine?.remove();publish({state:'ERROR',reason:error instanceof Error?error.message:'변환 오류'});
   }
  }finally{running=false;if(pending&&!stopped)void run();}
 }
 function schedule(immediate=false){
  if(stopped)return;
  generation++;pending=true;clearTimeout(timer);
  if(immediate){engine?.remove();lastStart=Date.now();void run();return;}
  timer=setTimeout(()=>{if(!document.hidden){lastStart=Date.now();void run();}},Math.max(250,1000-(Date.now()-lastStart)));
 }
 function reset(){protectedState=false;guard.reset();schedule(true);}
 async function readSettings(){
  const epoch=++settingsEpoch;
  try{
   const next=await readMode(location.hostname);
   if(epoch!==settingsEpoch||stopped)return;
   if(initialized&&next===setting)return;
   setting=next;initialized=true;reset();
  }catch{
   if(epoch!==settingsEpoch||stopped)return;
   generation++;pending=false;engine?.remove();publish({state:'ERROR',reason:'설정을 읽지 못해 원본 유지 중'});
  }
 }
 function navigate(){if(lastURL!==location.href){lastURL=location.href;guard.reset();schedule();}}
 function visibility(){if(!document.hidden){navigate();if(pending)schedule();}}
 const observer=new MutationObserver(records=>{
  const meaningful=records.some(record=>{
   if(record.type==='attributes')return record.target===document.documentElement||record.target===document.body;
   return [...record.addedNodes,...record.removedNodes].some(node=>node instanceof Element&&!node.matches('.darkreader,script')&&
    (node.matches('main,[role=main],body,style,link[rel=stylesheet]')||node.querySelector('main,[role=main]')||
     (record.target instanceof Element&&!!record.target.closest('main,[role=main]'))));
  });
  if(meaningful){navigate();schedule(themeHint()==='DARK');}
 });
 function watch(){
  observer.observe(document.documentElement,{attributes:true,attributeFilter:['class','data-theme','data-color-mode','data-color-scheme'],childList:true,subtree:true});
  for(const event of ['popstate','hashchange','pageshow'])addEventListener(event,navigate);
  document.addEventListener('visibilitychange',visibility);
 }
 function stop(){
  stopped=true;generation++;settingsEpoch++;pending=false;clearTimeout(timer);observer.disconnect();
  for(const event of ['popstate','hashchange','pageshow'])removeEventListener(event,navigate);
  document.removeEventListener('visibilitychange',visibility);
  engine?.remove();warning='';publish({state:'UNAVAILABLE',reason:'사이트 권한 해제. 필요하면 새로고침해 주세요.'});
 }
 async function checkPermission(){
  const epoch=++permissionEpoch;
  try{const result=await send({type:'dark:permission'});if(epoch===permissionEpoch&&!result?.allowed)stop();}
  catch{if(epoch===permissionEpoch)stop();}
 }
 chrome.storage.onChanged.addListener((changes,area)=>{
  if(stopped||area!=='local')return;
  if(changes[settingKey(location.hostname)]||changes.siteModes)void readSettings();
 });
 chrome.runtime.onConnect.addListener(port=>{
  if(port.name!=='dark:status')return;
  ports.add(port);port.postMessage(snapshot());port.onDisconnect.addListener(()=>ports.delete(port));
 });
 addListener((message,_sender,respond)=>{
  if(message?.type==='dark:status')respond(snapshot());
  else if(message?.type==='dark:check'){reset();respond({ok:true});}
  else if(message?.type==='dark:navigate'){navigate();respond({ok:true});}
  else if(message?.type==='dark:permission-check'){void checkPermission();respond({ok:true});}
  else if(message?.type==='dark:resume'){
   permissionEpoch++;if(stopped){stopped=false;initialized=false;watch();void readSettings();}
   respond({ok:true});
  }
 });
 watch();
 if(!document.body)await new Promise<void>(resolve=>document.addEventListener('DOMContentLoaded',()=>resolve(),{once:true}));
 await readSettings();
}
