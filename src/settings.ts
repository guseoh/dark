import {mode,profile,siteModes} from './policy';
export const settingKey=(host:string)=>'siteMode:'+host.toLowerCase();
export const profileKey=(host:string)=>'siteProfile:'+host.toLowerCase();
export async function readPreferences(host:string){
 const key=settingKey(host),pk=profileKey(host);
 const data=await chrome.storage.local.get([key,pk,'defaultProfile','siteModes','schemaVersion']);
 if(typeof data.schemaVersion==='number'&&data.schemaVersion>2)throw Error('지원하지 않는 설정 버전');
 return {mode:mode(data[key]??siteModes(data.siteModes)[host]),profile:profile(data[pk]??data.defaultProfile)};
}
export async function readMode(host:string){return (await readPreferences(host)).mode;}
