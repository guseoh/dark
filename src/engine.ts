import {enable,disable,isEnabled,setFetchMethod} from 'darkreader';
let resourceFailed=false;
setFetchMethod(async url=>{
 try {
  const parsed=new URL(url,location.href);
  if(!['http:','https:','data:','blob:'].includes(parsed.protocol)) throw Error('Unsupported resource');
  return await fetch(parsed.href,{signal:AbortSignal.timeout(5000)});
 } catch(error) { resourceFailed=true; throw error; }
});
export function apply() {
 resourceFailed=false;
 if(!isEnabled()) enable({brightness:100,contrast:100,sepia:0},{ignoreCSSUrl:[],invert:[],css:'',ignoreInlineStyle:[],ignoreImageAnalysis:['img','video'],disableStyleSheetsProxy:true});
}
export function remove() {if(isEnabled()) disable();}
export function failed() {return resourceFailed;}
export function active() {return isEnabled();}
export function restored() {return !document.querySelector('style.darkreader');}
