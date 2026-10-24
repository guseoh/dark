import type {Profile} from './policy';
import {STANDARD_BRIGHTNESS,SOFT_BRIGHTNESS} from './brightness';
import {enable,disable,isEnabled,setFetchMethod} from 'darkreader';
let resourceFailed=false,epoch=0,lastBrightness=STANDARD_BRIGHTNESS;
const requests=new Set<AbortController>();
let notify=()=>{};export function onWarning(callback:()=>void){notify=callback;}
setFetchMethod(async url=>{
 const requestEpoch=epoch,controller=new AbortController();requests.add(controller);
 const timeout=setTimeout(()=>controller.abort(),5000);
 try {
  const parsed=new URL(url,location.href);
  if(!['http:','https:','data:','blob:'].includes(parsed.protocol)) throw Error('Unsupported resource');
  const response=await fetch(parsed.href,{signal:controller.signal});if(!response.ok)throw Error('Resource HTTP '+response.status);
  // Buffer while cancellation is owned by this generation, including response body reads.
  const body=await response.arrayBuffer();return new Response(body,{status:response.status,headers:response.headers});
 } catch(error) { if(requestEpoch===epoch){resourceFailed=true;notify();} throw error; }
 finally{clearTimeout(timeout);requests.delete(controller);}
});
export function apply(profile:Profile|number = 'standard') {
 const value=typeof profile==='number'?profile:profile==='soft'?SOFT_BRIGHTNESS:STANDARD_BRIGHTNESS;
 if(isEnabled()&&lastBrightness===value)return;
 resourceFailed=false;lastBrightness=value;
 enable({brightness:value,contrast:100,sepia:0},{ignoreCSSUrl:[],invert:[],css:'',ignoreInlineStyle:[],ignoreImageAnalysis:['img','video'],disableStyleSheetsProxy:true});
}
export function remove() {epoch++;for(const c of requests)c.abort();requests.clear();resourceFailed=false;if(isEnabled()) disable();}
export function failed() {return resourceFailed;}
export function active() {return isEnabled();}
export function restored() {return !document.querySelector('style.darkreader');}
