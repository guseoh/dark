import {resolve} from './preferences';
export const settingKey=(host:string)=>'siteMode:'+host.toLowerCase();
export const profileKey=(host:string)=>'siteProfile:'+host.toLowerCase();
export async function readPreferences(host:string,url?:string){
 const key=settingKey(host),pk=profileKey(host);
 const data=await chrome.storage.local.get([key,pk,'pathRules:'+host,'customPresets','defaultProfile','siteModes','schemaVersion','activationMode']);
 return resolve(data,new URL(url??'https://'+host+'/'));
}
export async function readMode(host:string){return (await readPreferences(host)).mode;}
