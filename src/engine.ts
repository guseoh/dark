import type {Profile} from './policy';
import {defaultTuning,type Tuning} from './preferences';
import {startLogos,stopLogos} from './logos';
import {STANDARD_BRIGHTNESS,SOFT_BRIGHTNESS} from './brightness';
import {enable,disable,isEnabled,setFetchMethod} from 'darkreader';
let resourceFailed=false,epoch=0,applied='';
const missing=new Set<string>();
export function missingOrigins(){return [...missing];}
const requests=new Set<AbortController>();
let notify=()=>{};export function onWarning(callback:()=>void){notify=callback;}
function resourceFetch(url:URL,signal:AbortSignal,optional=false):Promise<Response>{
 if(!['http:','https:'].includes(url.protocol)||url.origin===location.origin)return fetch(url.href,{signal});
 return new Promise((resolve,reject)=>{
  const port=chrome.runtime.connect({name:'dark:resource'});let settled=false;
  function finish(error?:Error,response?:Response){if(settled)return;settled=true;signal.removeEventListener('abort',abort);port.disconnect();if(error)reject(error);else resolve(response!);}
  function abort(){finish(new Error('Resource cancelled'));}
  signal.addEventListener('abort',abort,{once:true});
  port.onDisconnect.addListener(()=>{void chrome.runtime.lastError;finish(new Error('Resource disconnected'));});
  port.onMessage.addListener(message=>{
   if(message.error){
    // CORS-enabled resources remain usable with a site-only permission grant.
    void fetch(url.href,{signal}).then(r=>finish(undefined,r),e=>{if(!optional&&!signal.aborted&&message.permissionOrigin)missing.add(message.permissionOrigin);finish(e);});return;
   }
   try{const bytes=Uint8Array.from(atob(message.body),c=>c.charCodeAt(0));finish(undefined,new Response(bytes,{headers:{'Content-Type':message.type}}));}catch(error){finish(error as Error);}
  });
  if(signal.aborted)abort();else port.postMessage({url:url.href});
 });
}
setFetchMethod(async url=>{
 const requestEpoch=epoch,controller=new AbortController();requests.add(controller);
 const timeout=setTimeout(()=>controller.abort(),5000);
 try {
  const parsed=new URL(url,location.href);
  if(!['http:','https:','data:','blob:'].includes(parsed.protocol)) throw Error('Unsupported resource');
  const response=await resourceFetch(parsed,controller.signal);if(!response.ok)throw Error('Resource HTTP '+response.status);
  // Buffer while cancellation is owned by this generation, including response body reads.
  const body=await response.arrayBuffer();return new Response(body,{status:response.status,headers:response.headers});
 } catch(error) { if(requestEpoch===epoch){resourceFailed=true;notify();} throw error; }
 finally{clearTimeout(timeout);requests.delete(controller);}
});
// A logo that cannot be read stays as it is. It is not worth a permission request.
async function logo(url:string){
 const parsed=new URL(url,location.href);if(!['http:','https:'].includes(parsed.protocol))throw Error('Unsupported resource');
 const response=await resourceFetch(parsed,AbortSignal.timeout(5000),true);if(!response.ok)throw Error('Resource HTTP '+response.status);return response.blob();
}
export function apply(profile:Profile|number = 'standard',tuning:Tuning=defaultTuning) {
 const value=typeof profile==='number'?profile:profile==='soft'?SOFT_BRIGHTNESS:STANDARD_BRIGHTNESS;
 const next=[value,tuning.contrast,tuning.sepia].join();
 if(!isEnabled()||applied!==next){
 resourceFailed=false;applied=next;
 enable({brightness:value,contrast:tuning.contrast,sepia:tuning.sepia},{ignoreCSSUrl:[],invert:[],css:'',ignoreInlineStyle:[],ignoreImageAnalysis:['img','video'],disableStyleSheetsProxy:true});
 }
 if(tuning.logos)startLogos(logo);else stopLogos();
}
export function remove() {stopLogos();epoch++;for(const c of requests)c.abort();requests.clear();missing.clear();resourceFailed=false;if(isEnabled()) disable();}
// Read the page's own colors in one synchronous step, so the original is never painted.
export function withOriginal<T>(read:()=>T):T {
 const sheets=[...document.querySelectorAll<HTMLStyleElement>('style.darkreader')].map(style=>style.sheet).filter((sheet):sheet is CSSStyleSheet=>!!sheet&&!sheet.disabled);
 const running=new Set(document.getAnimations());
 // Toggling styles starts color transitions. Cancel only those, not the page's own animations.
 const settleStyles=()=>{for(const animation of document.getAnimations())if(animation instanceof CSSTransition&&!running.has(animation))animation.cancel();};
 try{for(const sheet of sheets)sheet.disabled=true;settleStyles();return read();}
 finally{for(const sheet of sheets)sheet.disabled=false;settleStyles();}
}
export function failed() {return resourceFailed;}
export function active() {return isEnabled();}
export function restored() {return !document.querySelector('style.darkreader');}
