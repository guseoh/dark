import {readMode} from './settings';
const status=document.querySelector<HTMLParagraphElement>('#status')!;
const allow=document.querySelector<HTMLButtonElement>('#allow')!;
const check=document.querySelector<HTMLButtonElement>('#check')!;
const modes=document.querySelector<HTMLFieldSetElement>('#modes')!;
const detail=document.createElement('p');detail.className='note';detail.setAttribute('role','status');status.after(detail);
let tab:chrome.tabs.Tab,url:URL,port:chrome.runtime.Port|undefined,documentToken='',stateVersion=-1;
function report(error:unknown){status.textContent=String(error);}
function render(response:any){
 if(response.documentToken!==documentToken){documentToken=response.documentToken;stateVersion=-1;}
 if(response.stateVersion<stateVersion)return;
 stateVersion=response.stateVersion;status.textContent=response.reason;
 detail.textContent=[response.warning,'Dark '+response.version,response.state].filter(Boolean).join(' · ');
 const input=document.querySelector<HTMLInputElement>('input[value="'+response.mode+'"]');if(input)input.checked=true;
}
async function refresh(){try{render(await chrome.tabs.sendMessage(tab.id!,{type:'dark:status'}));}catch{status.textContent='연결이 끊겼습니다. 페이지 새로고침 후 팝업을 다시 열어 주세요.';modes.disabled=true;check.disabled=true;}}
async function activate(){
 const result=await chrome.runtime.sendMessage({type:'dark:activate',tabId:tab.id});if(result?.error)throw Error(result.error);
 allow.hidden=true;modes.disabled=false;check.disabled=false;
 port?.disconnect();port=chrome.tabs.connect(tab.id!,{name:'dark:status'});
 port.onMessage.addListener(render);
 port.onDisconnect.addListener(()=>{modes.disabled=true;check.disabled=true;status.textContent='페이지가 변경되었습니다. 팝업을 다시 열어 주세요.';});
 await refresh();
}
async function init(){
 [tab]=await chrome.tabs.query({active:true,currentWindow:true});url=new URL(tab.url??'');
 document.querySelector('#host')!.textContent=url.hostname;
 if(!['http:','https:'].includes(url.protocol)){allow.disabled=true;status.textContent='지원하지 않는 페이지입니다.';return;}
 const selected=await readMode(url.hostname);
 document.querySelector<HTMLInputElement>('input[value="'+selected+'"]')!.checked=true;
 if(await chrome.permissions.contains({origins:[url.origin+'/*']}))await activate();
 else status.textContent='사이트 권한을 허용하면 테마를 확인합니다.';
}
allow.addEventListener('click',()=>{void chrome.permissions.request({origins:[url.origin+'/*']}).then(async granted=>{
 if(granted)await activate();else status.textContent='권한이 거부되어 원본 유지 중';
}).catch(report);});
modes.addEventListener('change',()=>{void (async()=>{
 const selected=document.querySelector<HTMLInputElement>('input:checked')!.value;
 const response=await chrome.runtime.sendMessage({type:'dark:save',host:url.hostname,mode:selected});
 if(response?.error)throw Error(response.error);
})().catch(report);});
check.addEventListener('click',()=>{void chrome.tabs.sendMessage(tab.id!,{type:'dark:check'}).catch(report);});
addEventListener('pagehide',()=>port?.disconnect(),{once:true});
void init().catch(error=>{allow.disabled=true;report(error);});
