import type {Profile} from './policy';
import {enable,disable,isEnabled,setFetchMethod} from 'darkreader';
let resourceFailed=false,epoch=0;
let notify=()=>{};export function onWarning(callback:()=>void){notify=callback;}
setFetchMethod(async url=>{
 const requestEpoch=epoch;
 try {
  const parsed=new URL(url,location.href);
  if(!['http:','https:','data:','blob:'].includes(parsed.protocol)) throw Error('Unsupported resource');
  const response=await fetch(parsed.href,{signal:AbortSignal.timeout(5000)});if(!response.ok)throw Error('Resource HTTP '+response.status);return response;
 } catch(error) { if(requestEpoch===epoch){resourceFailed=true;notify();} throw error; }
});
export function apply(profile:Profile = 'standard') {
 resourceFailed=false;
 if(!isEnabled()) enable({brightness:profile==='soft'?95:100,contrast:100,sepia:0},{ignoreCSSUrl:[],invert:[],css:'',ignoreInlineStyle:[],ignoreImageAnalysis:['img','video'],disableStyleSheetsProxy:true});
}
export function remove() {epoch++;resourceFailed=false;if(isEnabled()) disable();}
export function failed() {return resourceFailed;}
export function active() {return isEnabled();}
export function restored() {return !document.querySelector('style.darkreader');}
