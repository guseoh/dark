import {siteModes,mode} from './policy';
const status=document.querySelector<HTMLParagraphElement>('#status')!;
const allow=document.querySelector<HTMLButtonElement>('#allow')!;
const check=document.querySelector<HTMLButtonElement>('#check')!;
const modes=document.querySelector<HTMLFieldSetElement>('#modes')!;
let tab:chrome.tabs.Tab,url:URL;
const report=(error:unknown)=>{status.textContent=String(error);};
async function refresh() {
 try{
  const response=await chrome.tabs.sendMessage(tab.id!,{type:'dark:status'});
  status.textContent=response.reason;
 }catch{status.textContent='페이지에 연결할 수 없습니다. 새로고침 후 다시 시도하세요.';}
}
async function activate(){
 const result=await chrome.runtime.sendMessage({type:'dark:activate',tabId:tab.id});
 if(result?.error)throw Error(result.error);
 allow.hidden=true;modes.disabled=false;check.disabled=false;
 await refresh();
}
async function init(){
 [tab]=await chrome.tabs.query({active:true,currentWindow:true});
 url=new URL(tab.url??'');
 document.querySelector('#host')!.textContent=url.hostname;
 if(!['http:','https:'].includes(url.protocol)){allow.disabled=true;status.textContent='이 페이지는 지원하지 않습니다.';return;}
 const data=await chrome.storage.local.get('siteModes');
 const selected=mode(siteModes(data.siteModes)[url.hostname]);
 document.querySelector<HTMLInputElement>(`input[value="${selected}"]`)!.checked=true;
 if(await chrome.permissions.contains({origins:[url.origin+'/*']}))await activate();
 else status.textContent='사이트 권한을 허용하면 자동으로 테마를 확인합니다.';
}
allow.addEventListener('click',()=>{
 // Request permission directly in a user gesture.
 void chrome.permissions.request({origins:[url.origin+'/*']}).then(async granted=>{
  if(!granted){status.textContent='권한이 거부되어 원본을 유지합니다.';return;}await activate();
 }).catch(report);
});
modes.addEventListener('change',()=>{
 void (async()=>{
  const selected=document.querySelector<HTMLInputElement>('input:checked')!.value;
  const data=await chrome.storage.local.get('siteModes');
  await chrome.storage.local.set({schemaVersion:1,siteModes:{...siteModes(data.siteModes),[url.hostname]:mode(selected)}});
  await refresh();
 })().catch(report);
});
check.addEventListener('click',()=>{void chrome.tabs.sendMessage(tab.id!,{type:'dark:check'}).then(refresh).catch(report);});
void init().catch(error=>{allow.disabled=true;report(error);});
const poll=setInterval(()=>{if(tab?.id&&!modes.disabled)void refresh();},500);
addEventListener('pagehide',()=>clearInterval(poll),{once:true});

