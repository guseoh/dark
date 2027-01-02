import {decide,type Mode,type Theme,type Profile,type ReasonCode} from './policy';
import {diagnose,themeHint,themeSurface} from './detector';
import {settle,OscillationGuard} from './control';
import {readPreferences,settingKey,profileKey,lightHintKey,PAUSED_HINT} from './settings';
import type {Snapshot} from './presentation';
import {defaultTuning,type PolicySource,type ActivationMode} from './preferences';
import {STANDARD_BRIGHTNESS} from './brightness';
declare const __BUILD_REVISION__:string;
const root=globalThis as typeof globalThis & {__darkController?:boolean};
if(!root.__darkController){root.__darkController=true;void start();}
async function start(){
 const send=chrome.runtime.sendMessage.bind(chrome.runtime),ports=new Set<chrome.runtime.Port>();
 const documentToken=crypto.randomUUID(),version=chrome.runtime.getManifest().version;
 let setting:Mode='auto',profile:Profile='standard',value=STANDARD_BRIGHTNESS,scope='site',tuning=defaultTuning,paused=false,temporary=false,initialized=false;
 let source:PolicySource={modeSource:'default',brightnessSource:'default',selection:{kind:'builtin',id:'standard'}},activation:ActivationMode='always',systemDark:boolean|null=null;
 let engine:typeof import('./engine')|undefined,generation=0,stateVersion=0,running=false,pending=false,urgent=false,stopped=false,protectedState=false;
 let timer:ReturnType<typeof setTimeout>|undefined,retryTimer:ReturnType<typeof setTimeout>|undefined,permissionEpoch=0,settingsEpoch=0,lastStart=0,firstPending=0,retryCount=0;
 let warning='',original:Theme='UNKNOWN',cache:Theme|undefined,lastURL=location.href,previewOwner:chrome.runtime.Port|undefined,diagnosticOwner:chrome.runtime.Port|undefined;
 let media:MediaQueryList|undefined;
 // The page can only be inspected after parsing. Until then auto mode relies on the light hint.
 const early=document.readyState==='loading'&&document instanceof HTMLDocument,lightHints=new Map<string,boolean>();let ready=!early;
 try{media=matchMedia('(prefers-color-scheme: dark)');systemDark=media.matches;}catch{/* Unknown preferences preserve original in system mode. */}
 let state={state:'CHECKING',reason:'원본 테마 검사 중',reasonCode:'CHECKING' as ReasonCode};
 const guard=new OscillationGuard(),sleep=(ms:number)=>new Promise<void>(r=>setTimeout(r,ms));
 const metrics={checks:0,lastCheckMs:0,applies:0};let diagnostic=false;const events:{kind:string;ms:number}[]=[];
 function event(kind:string,ms=0){if(diagnostic){events.push({kind,ms});if(events.length>50)events.shift();}}
 const systemBlocked=()=>activation==='system'&&systemDark!==true;
 const snapshot=():Snapshot=>({...state,mode:setting,effectiveMode:setting,profile,effectiveProfile:profile,brightness:value,tuning,scope,temporary,paused,source,activationMode:activation,systemDark,
  blockingGate:stopped?'permission':paused?'pause':systemBlocked()?'system':temporary?'temporary':'none',page:{origin:location.origin,path:location.pathname,host:location.hostname},
  warning:engine?.active()&&engine.failed()?'일부 외부 리소스 처리 실패':warning,warningCode:engine?.active()&&engine.failed()?'RESOURCE_FAILED':warning?'DETECTION_INCOMPLETE':'',
  resourceOrigins:engine?.active()?engine.missingOrigins():[],documentToken,stateVersion,generation,original,version,buildRevision:__BUILD_REVISION__,metrics:{...metrics}});
 function publish(next=state){state=next;stateVersion++;const s=snapshot();for(const p of ports){try{p.postMessage(s);}catch{ports.delete(p);}}void send({type:'dark:published',snapshot:s}).catch(()=>{});}
 function cancelPreview(){previewOwner=undefined;if(engine?.active())engine.apply(value,tuning);}
 function measure(){const start=performance.now(),result=diagnose();metrics.checks++;metrics.lastCheckMs=performance.now()-start;event('diagnose',metrics.lastCheckMs);return result;}
 // Confirm that a converted page is still light without removing the conversion.
 // Any other answer falls back to the full check against the restored original.
 async function stillLight(id:number){
  for(let reading=0;reading<2;reading++){
   if(reading)await sleep(150);
   if(id!==generation||stopped||!engine?.active()||engine.withOriginal(measure).theme!=='LIGHT')return false;
  }
  return true;
 }
 const blocked=()=>paused||systemBlocked()||temporary;
 async function readHints(){
  try{const {[PAUSED_HINT]:hint,...light}=await chrome.storage.local.get([PAUSED_HINT,...[true,false].map(dark=>lightHintKey(location.hostname,dark))]);
   paused=hint===true;for(const [key,value]of Object.entries(light))lightHints.set(key,value===true);
  }catch{/* Without hints the page is checked as usual. */}
 }
 function rememberLight(light:boolean){
  const key=lightHintKey(location.hostname,systemDark===true);if((lightHints.get(key)??false)===light)return;
  lightHints.set(key,light);void (light?chrome.storage.local.set({[key]:true}):chrome.storage.local.remove(key)).catch(()=>{});
 }
 // Convert before the first paint. The full check after parsing confirms or undoes it.
 async function applyEarly(){
  const expected=()=>!ready&&!stopped&&initialized&&setting==='auto'&&!blocked()&&lightHints.get(lightHintKey(location.hostname,systemDark===true))===true&&themeHint()!=='DARK';
  if(!expected())return;engine??=await import('./engine');if(!expected()||engine.active())return;
  engine.onWarning(()=>{if(!stopped&&engine?.active())publish();});engine.apply(value,tuning);metrics.applies++;publish(decide('auto','LIGHT'));
 }
 async function parsed(){
  if(document.readyState==='loading')await new Promise<void>(r=>document.addEventListener('DOMContentLoaded',()=>r(),{once:true}));
  // Same moment as document_idle: the load event, or 200ms after parsing.
  if(document.readyState!=='complete')await Promise.race([new Promise<void>(r=>addEventListener('load',()=>r(),{once:true})),sleep(200)]);
 }
 async function run(){
  if(running||stopped||!pending||!ready&&setting==='auto'&&!blocked())return;clearTimeout(retryTimer);running=true;pending=false;urgent=false;firstPending=0;lastStart=Date.now();const id=generation;
  try{
   if(paused||systemBlocked()||temporary||setting==='preserve'){
    engine?.remove();warning='';publish({state:paused?'PAUSED':'BYPASSED',reason:paused?'이번 실행 동안 전체 일시 중지':systemBlocked()?'시스템 활성 조건에 따라 원본 유지':temporary?'현재 문서만 잠시 원본 유지':'사용자 설정에 따라 원본 유지',reasonCode:paused?'SESSION_PAUSED':systemBlocked()?systemDark===null?'SYSTEM_UNKNOWN':'SYSTEM_LIGHT':'USER_PRESERVE'});return;
   }
   if(protectedState&&setting==='auto'){publish({state:'PRESERVED',reason:'반복 변환 감지. 다시 검사해 주세요.',reasonCode:'OSCILLATION'});return;}
   let theme=cache??'UNKNOWN',detail:ReasonCode='LOW_SAMPLES';
   if(setting==='auto'&&!cache&&engine?.active()){
    if(await stillLight(id)){theme=cache='LIGHT';warning='';}
    if(id!==generation||stopped)return;
   }
   if(setting==='auto'&&!cache){
    publish({state:'CHECKING',reason:'원본 테마 검사 중',reasonCode:'CHECKING'});engine?.remove();await sleep(32);
    if(id!==generation||stopped)return;
    if(engine&&!engine.restored())throw Error('복원 실패. 입력을 보존하고 새로고침하세요.');
    let latest:{theme:Theme;reasonCode:ReasonCode}={theme:'UNKNOWN',reasonCode:'LOW_SAMPLES'};
    const result=await settle(()=>{latest=measure();return latest.theme;},()=>id===generation&&!stopped&&!paused&&!systemBlocked(),sleep);
    theme=result.theme;detail=result.settled?latest.reasonCode:latest.theme==='UNKNOWN'?latest.reasonCode:'UNSETTLED';
    warning=result.settled?'':'원본 테마가 안정되지 않았거나 표본이 부족합니다.';
    if(result.settled)cache=theme;
   }
   if(id!==generation||stopped||paused||systemBlocked()||temporary)return;
   if(setting==='auto')rememberLight(theme==='LIGHT');
   original=theme;const decision=decide(setting,theme);if(setting==='auto'&&theme==='UNKNOWN')decision.reasonCode=detail;
   if(setting==='auto'&&guard.record(decision.apply,location.pathname+':'+themeHint())){protectedState=true;engine?.remove();publish({state:'PRESERVED',reason:'반복 전환 감지',reasonCode:'OSCILLATION'});return;}
   if(decision.apply){
    engine??=await import('./engine');if(id!==generation||stopped||paused||systemBlocked()||temporary)return;
    engine.onWarning(()=>{if(!stopped&&engine?.active())publish();});
    const active=engine.active();engine.apply(value,tuning);if(!active)metrics.applies++;
   }else engine?.remove();
   publish(decision);
   if(setting==='auto'&&theme==='UNKNOWN'&&retryCount<2){const delay=retryCount++===0?250:1000;retryTimer=setTimeout(()=>schedule(false,true),delay);}
  }catch(e){if(id===generation&&!stopped){engine?.remove();publish({state:'ERROR',reason:String(e),reasonCode:'ERROR'});}}
  finally{running=false;if(pending)arm();}
 }
 function arm(){
  clearTimeout(timer);if(stopped||!pending)return;
  if(urgent){void run();return;}
  if(document.hidden)return;
  const now=Date.now(),delay=Math.max(0,Math.min(now+250,firstPending+2000)-now,1000-(now-lastStart));
  timer=setTimeout(()=>{if(!document.hidden)void run();},delay);
 }
 function schedule(immediate=false,invalidate=false){
  if(stopped)return;if(invalidate)cache=undefined;
  generation++;if(!pending)firstPending=Date.now();pending=true;urgent||=immediate;
  if(immediate&&(paused||systemBlocked()||temporary||setting==='preserve'||themeHint()==='DARK'))engine?.remove();
  arm();
 }
 function reset(){clearTimeout(retryTimer);protectedState=false;guard.reset();cancelPreview();schedule(true);}
 async function readSettings(){
  const epoch=++settingsEpoch;
  try{const next=await readPreferences(location.hostname,location.href);if(epoch!==settingsEpoch||stopped)return;
   const unchanged=initialized&&next.mode===setting&&next.brightness===value&&next.activationMode===activation&&JSON.stringify(next.tuning)===JSON.stringify(tuning);
   const metadataChanged=scope!==next.scope||JSON.stringify(source)!==JSON.stringify(next.source);
   setting=next.mode;profile=next.profile;value=next.brightness;scope=next.scope;tuning=next.tuning;source=next.source;
   if(activation!==next.activationMode)cache=undefined;activation=next.activationMode;
   warning=next.missing?'프리셋 참조가 없어 표준을 사용합니다.':'';initialized=true;
   if(unchanged){if(metadataChanged)publish();return;}reset();
  }catch(e){if(epoch===settingsEpoch&&!stopped){initialized=false;cache=undefined;generation++;pending=false;cancelPreview();engine?.remove();publish({state:'ERROR',reason:String(e),reasonCode:'ERROR'});}}
 }
 // Oscillation protection belongs to one path. Hash and query changes must not lift it.
 function navigate(){if(lastURL!==location.href){if(new URL(lastURL).pathname!==location.pathname)protectedState=false;lastURL=location.href;cache=undefined;retryCount=0;clearTimeout(retryTimer);guard.reset();cancelPreview();void readSettings().then(()=>schedule());}}
 function systemChanged(){const next=media?.matches??null;if(next===systemDark)return;systemDark=next;if(activation==='system'){cache=undefined;cancelPreview();schedule(systemDark!==true);}else{publish();if(setting==='auto'){retryCount=0;schedule(false,true);}}}
 function visibility(){if(!document.hidden){systemChanged();navigate();if(pending)arm();}}
 function sheetLoaded(e:Event){if(e.target instanceof Element&&e.target.matches('link[rel=stylesheet]:not(.darkreader)'))schedule(false,true);}
 const observer=new MutationObserver(records=>{
  if(paused||stopped)return;
  let meaningful=false,childChecks=0;
  for(const r of records){
   const target=r.target instanceof Element?r.target:r.target.parentElement;
   if(r.type==='childList'&&childChecks++>=100&&target!==document.documentElement&&target!==document.body)continue;
   if(target?.closest('.darkreader,[data-dark-probe]'))continue;
   if(r.type==='attributes'){if(target===document.documentElement||target===document.body||target&&themeSurface(target)||target?.matches('main,[role=main],link[rel=stylesheet]'))meaningful=true;}
   else if(target?.matches('style:not(.darkreader)'))meaningful=true;
   else for(const n of [...r.addedNodes,...r.removedNodes].slice(0,24))if(n instanceof Element&&!n.matches('.darkreader,script,[data-dark-probe]')&&(n.matches('main,[role=main],body,style,link[rel=stylesheet]')||Array.from(n.children).slice(0,16).some(c=>c.matches('main,[role=main]'))))meaningful=true;
   if(meaningful)break;
  }
  if(meaningful){cancelPreview();navigate();schedule(themeHint()==='DARK',true);}
 });
 function watch(){observer.observe(document.documentElement,{attributes:true,attributeFilter:['class','style','data-theme','data-color-mode','data-color-scheme','data-bs-theme','href','media','disabled'],characterData:true,childList:true,subtree:true});for(const e of ['popstate','hashchange','pageshow'])addEventListener(e,navigate);document.addEventListener('visibilitychange',visibility);document.addEventListener('load',sheetLoaded,true);media?.addEventListener('change',systemChanged);}
 function stop(){stopped=true;generation++;settingsEpoch++;pending=false;clearTimeout(timer);clearTimeout(retryTimer);observer.disconnect();for(const e of ['popstate','hashchange','pageshow'])removeEventListener(e,navigate);document.removeEventListener('visibilitychange',visibility);document.removeEventListener('load',sheetLoaded,true);media?.removeEventListener('change',systemChanged);previewOwner=undefined;diagnosticOwner=undefined;diagnostic=false;engine?.remove();warning='';publish({state:'UNAVAILABLE',reason:'사이트 권한 해제',reasonCode:'PERMISSION_REQUIRED'});}
 async function readRuntime(resume=false){
  const epoch=++permissionEpoch;
  try{const r=await send({type:'dark:permission',documentToken});if(epoch!==permissionEpoch)return;if(!r?.allowed){stop();return;}
   const changed=paused!==r.paused||temporary!==(r.temporary===true);paused=r.paused===true;temporary=r.temporary===true;
   if(stopped){if(!resume)return;stopped=false;initialized=false;systemDark=media?.matches??null;watch();await readSettings();}else if(changed){cache=undefined;reset();}
  }catch{if(epoch===permissionEpoch)stop();}
 }
 chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local')for(const dark of [true,false]){const key=lightHintKey(location.hostname,dark);if(changes[key])lightHints.set(key,changes[key].newValue===true);}
  if(!stopped&&area==='local'&&[settingKey(location.hostname),profileKey(location.hostname),'pathRules:'+location.hostname,'customPresets','defaultProfile','siteModes','schemaVersion','activationMode','tuning'].some(k=>changes[k]))void readSettings();});
 chrome.runtime.onConnect.addListener(p=>{
  if(p.name!=='dark:status')return;ports.add(p);p.postMessage(snapshot());
  p.onMessage.addListener(m=>{
   if(m.documentToken!==documentToken)return;
   if(m.type==='preview'&&typeof m.brightness==='number'&&Number.isInteger(m.brightness)&&m.brightness>=70&&m.brightness<=120){previewOwner=p;if(engine?.active()&&!paused&&!systemBlocked()&&!temporary)engine.apply(m.brightness,tuning);}
   else if(m.type==='cancel-preview'&&previewOwner===p)cancelPreview();
   else if(m.type==='commit-preview'&&previewOwner===p){previewOwner=undefined;void readSettings();}
   else if(m.type==='diagnostic-toggle'){diagnostic=m.enabled===true;diagnosticOwner=diagnostic?p:undefined;}
  });
  p.onDisconnect.addListener(()=>{ports.delete(p);if(previewOwner===p)cancelPreview();if(diagnosticOwner===p){diagnosticOwner=undefined;diagnostic=false;}});
 });
 chrome.runtime.onMessage.addListener((m,_s,reply)=>{
  if(m?.documentToken&&m.documentToken!==documentToken){reply({error:'문서가 변경되었습니다.'});return;}
  if(m?.type==='dark:status')reply(snapshot());
  else if(m?.type==='dark:check'){engine?.remove();cache=undefined;retryCount=0;reset();reply({ok:true});}
  else if(m?.type==='dark:navigate'){navigate();reply({ok:true});}
  else if(['dark:permission-check','dark:session','dark:temporary-changed'].includes(m?.type)){void readRuntime().then(()=>reply({ok:true}));return true;}
  else if(m?.type==='dark:resume'){void readRuntime(true).then(()=>reply({ok:true}));return true;}
  else if(m?.type==='dark:diagnostics'){if(m.enabled!==undefined)diagnostic=m.enabled===true;reply({version,buildRevision:__BUILD_REVISION__,reasonCode:state.reasonCode,scope,activationMode:activation,systemDark,metrics:{...metrics},events:diagnostic?[...events]:[]});}
 });
 if(!early){
  if(!document.body)await new Promise<void>(r=>document.addEventListener('DOMContentLoaded',()=>r(),{once:true}));
  await readRuntime();if(!stopped){watch();await readSettings();}return;
 }
 // Local reads only, then ask the worker for the actual permission and pause state.
 await readHints();await readSettings();await applyEarly();
 await readRuntime();await parsed();ready=true;
 if(!stopped){watch();navigate();arm();}
}
