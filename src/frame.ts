// A frame follows its page: it is converted only while the page is, and only if it is light itself.
// The engine is large, so this small script asks for it only when needed.
import {diagnose} from './detector';
import {settle} from './control';
import type {Theme} from './policy';
import type {FrameState} from './presentation';
const root=globalThis as typeof globalThis & {__darkFrame?:boolean;__darkFrameEngine?:Pick<typeof import('./engine'),'apply'|'remove'>};
if(window!==window.top&&!root.__darkFrame){root.__darkFrame=true;start();}
function start(){
 let theme:Theme|undefined,wanted:FrameState|undefined,turn=0;
 const send=(type:string)=>chrome.runtime.sendMessage({type}),remove=()=>root.__darkFrameEngine?.remove();
 // Editors save their own markup, so styles must never reach it.
 const editable=()=>document.designMode==='on'||!!document.body?.isContentEditable;
 async function update(next:FrameState){
  if(next.checking&&wanted?.active)return;
  wanted=next;const id=++turn;
  if(!next.active||editable()){theme=undefined;remove();return;}
  if(innerWidth<100||innerHeight<50)return;
  if(next.mode!=='force'){
   if(!theme){
    remove();const result=await settle(()=>diagnose().theme,()=>id===turn,ms=>new Promise(r=>setTimeout(r,ms)));if(id!==turn)return;
    if(result.settled)theme=result.theme;
   }
   if(theme!=='LIGHT'){remove();return;}
  }
  if(!root.__darkFrameEngine){await send('dark:frame-engine');if(id!==turn)return;}
  root.__darkFrameEngine?.apply(next.brightness,next.tuning);
 }
 const refresh=()=>{void send('dark:frame').then(next=>next&&!next.error?update(next):remove()).catch(remove);};
 chrome.runtime.onMessage.addListener(message=>{
  if(message?.type==='dark:frame-state')void update(message.state).catch(()=>{});
  else if(message?.type==='dark:permission-check')refresh();
 });
 // Collapsed and late frames can only be judged once they have content and a size.
 let resized:ReturnType<typeof setTimeout>;addEventListener('resize',()=>{clearTimeout(resized);resized=setTimeout(()=>{if(wanted?.active&&!theme)void update(wanted).catch(()=>{});},300);});
 addEventListener('load',()=>{if(wanted?.active&&!theme)void update(wanted).catch(()=>{});});
 refresh();
}
