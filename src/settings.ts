import {mode,siteModes} from './policy';
export const settingKey=(host:string)=>'siteMode:'+host.toLowerCase();
export async function readMode(host:string){
 const key=settingKey(host);
 const data=await chrome.storage.local.get([key,'siteModes','schemaVersion']);
 if(typeof data.schemaVersion==='number'&&data.schemaVersion>2)throw Error('지원하지 않는 설정 버전');
 return mode(data[key]??siteModes(data.siteModes)[host]);
}
