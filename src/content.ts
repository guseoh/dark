import {siteModes,mode,decide,type Mode,type Theme} from './policy';
import {detect,themeHint} from './detector';
const root=globalThis as typeof globalThis & {__darkController?:boolean};
if(!root.__darkController) {root.__darkController=true; void start();}
async function start() {
 // Capture native extension functions before the library installs its API shim.
 const addListener=chrome.runtime.onMessage.addListener.bind(chrome.runtime.onMessage);
 let engine:typeof import('./engine')|undefined;
 let setting:Mode='auto', state={state:'CHECKING',reason:'원본 테마 검사 중',mode:setting as Mode};
 let generation=0,running=false,pending=false,stopped=false,timer:ReturnType<typeof setTimeout>|undefined;
 let lastStart=0, transitions:number[]=[],protectedState=false;
 const sleep=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms));
 const publish=(next:{state:string,reason:string})=>{state={...next,mode:setting};};
 async function unload() {engine?.remove(); await sleep(32); if(engine && !engine.restored()) throw Error('변환 스타일 복원 실패. 새로고침해 주세요.');}
 async function run() {
  if(running||stopped) return;
  running=true;
  try {
   while(pending&&!stopped) {
    pending=false; const id=generation;
    publish({state:'CHECKING',reason:'원본 테마 검사 중'});
    await unload();
    if(id!==generation) continue;
    if(protectedState && setting==='auto') {publish({state:'PRESERVED',reason:'반복 전환을 감지했습니다. 다시 검사해 주세요.'});continue;}
    let theme:Theme='UNKNOWN';
    if(setting==='auto') {
     const deadline=Date.now()+2000; let previous:Theme='UNKNOWN';
     while(Date.now()<deadline) {
      theme=detect();
      if(theme===previous && theme!=='UNKNOWN') break;
      previous=theme;await sleep(150);
      if(id!==generation||stopped) break;
     }
    }
    if(id!==generation||stopped) continue;
    const decision=decide(setting,theme);
    if(decision.apply) {
     engine??=await import('./engine');
     if(id!==generation||stopped) continue;
     engine.apply();
     if(setting==='auto') {
      transitions=transitions.filter(t=>Date.now()-t<10000);transitions.push(Date.now());
      if(transitions.length>=3){protectedState=true;await unload();publish({state:'PRESERVED',reason:'반복 전환을 감지했습니다. 다시 검사해 주세요.'});continue;}
     }
    }
    publish(decision);
   }
  } catch(error) {
   engine?.remove();publish({state:'ERROR',reason:error instanceof Error?error.message:'변환 오류. 새로고침해 주세요.'});
  } finally {running=false;if(pending&&!stopped) void run();}
 }
 function schedule(immediate=false) {
  generation++;pending=true;
  if(immediate) {engine?.remove();clearTimeout(timer);lastStart=Date.now();void run();return;}
  clearTimeout(timer);
  timer=setTimeout(()=>{if(!document.hidden){lastStart=Date.now();void run();}},Math.max(250,1000-(Date.now()-lastStart)));
 }
 function reset(){protectedState=false;transitions=[];schedule(true);}
 const key='siteModes';
 async function readSettings() {
  try {const data=await chrome.storage.local.get(key);setting=mode(siteModes(data[key])[location.hostname]);reset();}
  catch{engine?.remove();publish({state:'ERROR',reason:'설정을 읽지 못해 원본을 유지합니다.'});}
 }
 chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local'&&changes[key]) void readSettings();});
 addListener((message,_sender,respond)=>{
  if(message?.type==='dark:status') {
   respond({...state,reason:engine?.failed()?'일부 외부 리소스를 처리하지 못했습니다. 원본 유지로 복구할 수 있습니다.':state.reason});
  } else if(message?.type==='dark:check'){reset();respond({ok:true});}
  else if(message?.type==='dark:resume'){if(!stopped){respond({ok:true});return;}stopped=false;observer.observe(document.documentElement,{attributes:true,attributeFilter:['class','data-theme','data-color-mode'],childList:true,subtree:true});void readSettings();respond({ok:true});}
  else if(message?.type==='dark:stop'){
   if(!(message.origins as string[]).some(origin=>{try{return new URL(origin).hostname===location.hostname;}catch{return false;}})){respond({ok:true});return;}
   stopped=true;generation++;pending=false;clearTimeout(timer);observer.disconnect();engine?.remove();
   publish({state:'UNAVAILABLE',reason:'사이트 권한이 해제되었습니다. 필요하면 새로고침해 주세요.'});respond({ok:true});
  }
 });
 const observer=new MutationObserver(records=>{
  const meaningful=records.some(record=>{
   if(record.type==='attributes')return record.target===document.documentElement || record.target===document.body;
   const nodes=[...record.addedNodes,...record.removedNodes];
   return nodes.some(node=>node instanceof Element && !node.matches('.darkreader,style,script,link') && (node.matches('main,[role=main],body')||node.querySelector('main,[role=main]')));
  });
  if(meaningful)schedule(themeHint()==='DARK');
 });
 observer.observe(document.documentElement,{attributes:true,attributeFilter:['class','data-theme','data-color-mode'],childList:true,subtree:true});
 for(const event of ['popstate','hashchange','pageshow']) addEventListener(event,()=>schedule());
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&pending)schedule();});
 if(!document.body)await new Promise<void>(resolve=>document.addEventListener('DOMContentLoaded',()=>resolve(),{once:true}));
 await readSettings();
}
