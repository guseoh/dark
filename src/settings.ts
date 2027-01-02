import {resolve} from './preferences';
export const settingKey=(host:string)=>'siteMode:'+host.toLowerCase();
export const profileKey=(host:string)=>'siteProfile:'+host.toLowerCase();
// A hint that this host was light under this OS color scheme. It never decides the final theme.
export const LIGHT_HINT='lightHint:';
// Copy of the session pause that a new page can read without waking the worker.
export const PAUSED_HINT='pausedHint';
export const isHint=(key:string)=>key===PAUSED_HINT||key.startsWith(LIGHT_HINT);
export const lightHintKey=(host:string,systemDark:boolean)=>LIGHT_HINT+(systemDark?'dark':'light')+':'+host.toLowerCase();
export async function readPreferences(host:string,url?:string){
 const key=settingKey(host),pk=profileKey(host);
 const data=await chrome.storage.local.get([key,pk,'pathRules:'+host,'customPresets','defaultProfile','siteModes','schemaVersion','activationMode','tuning']);
 return resolve(data,new URL(url??'https://'+host+'/'));
}
export async function readMode(host:string){return (await readPreferences(host)).mode;}
