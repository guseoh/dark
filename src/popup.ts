import {readPreferences} from './settings';
import {presentation,type Snapshot} from './presentation';
const el=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
const status=el('status'),primary=el<HTMLButtonElement>('primary'),secondary=el<HTMLButtonElement>('secondary'),modes=el<HTMLFieldSetElement>('modes'),profiles=el<HTMLFieldSetElement>('profiles');
let tab:chrome.tabs.Tab,url:URL|undefined,port:chrome.runtime.Port|undefined,connection=0,documentToken='',stateVersion=-1,buildRevision='';
let current:Snapshot,allowed=false;
function local(state:string,reason='',reasonCode:Snapshot['reasonCode']='CONNECTION_LOST'){
 return {...current,state,reason,reasonCode,stateVersion:(current?.stateVersion??0)+1,mode:current?.mode??'auto',profile:current?.profile??'standard',paused:current?.paused??false,warning:''} as Snapshot;
}
function report(error:unknown){el('toast').textContent=String(error);}
function draw(response:Snapshot){
 if(response.state==='UNAVAILABLE'||response.state==='PERMISSION_REQUIRED')allowed=false;
 current=response;const view=presentation(response),mismatch=!!response.version&&(response.version!==chrome.runtime.getManifest().version||!!buildRevision&&response.buildRevision!==buildRevision);
 status.textContent=view.title;el('reason').textContent=view.reason;el('state-token').textContent=view.token;
 for(const id of ['brand-icon','state-face'])(el<HTMLImageElement>(id)).src='icons/face-'+view.face+'-'+(id==='brand-icon'?32:48)+'.png';
 const warning=[response.warning,mismatch?'확장이 갱신되었습니다. 입력 내용을 보존한 뒤 페이지를 직접 새로고침하세요.':''].filter(Boolean).join(' ');
 el('warning').hidden=!warning;el('warning').textContent=warning;
 el('diagnostics').textContent=response.version?'Dark '+response.version+' · 빌드 '+response.buildRevision+' · '+response.reasonCode:'현재 문서의 확정 상태를 기다립니다.';
 const disconnected=response.state==='DISCONNECTED',unsupported=response.state==='UNSUPPORTED',conversion=response.state==='APPLIED';
 modes.disabled=!allowed||disconnected||unsupported||mismatch;
 profiles.disabled=modes.disabled||!conversion||response.paused;
 document.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===response.mode)));
 document.querySelectorAll<HTMLButtonElement>('[data-profile]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.profile===response.profile)));
 document.querySelectorAll<HTMLButtonElement>('[data-power]').forEach(b=>b.setAttribute('aria-pressed',String((b.dataset.power==='off')===response.paused)));
 el('profile-note').textContent=conversion?'프리셋은 이 사이트의 변환 화면에만 적용합니다.':response.state==='NATIVE_DARK'?'사이트 자체 테마를 사용 중입니다.':'추가 변환 중에만 프리셋을 사용할 수 있습니다.';
 primary.disabled=unsupported||mismatch||response.state==='CHECKING';
 primary.textContent=!allowed?'이 사이트에서 사용':disconnected?'다시 연결':response.paused?'다시 사용':conversion?'원본으로 복구':response.mode==='preserve'?'자동으로 전환':'다시 검사';
 secondary.disabled=unsupported;secondary.textContent=disconnected?'새로고침 안내':conversion?'다시 검사':'사이트 설정';
}
function render(response:Snapshot){
 if(!response||typeof response.documentToken!=='string'||typeof response.stateVersion!=='number')throw Error('문서 응답을 확인할 수 없습니다.');
 if(response.documentToken!==documentToken){documentToken=response.documentToken;stateVersion=-1;}
 if(response.stateVersion<stateVersion)return;
 stateVersion=response.stateVersion;draw(response);
}
async function request(message:object){const r=await chrome.runtime.sendMessage(message);if(r?.error)throw Error(r.error);return r;}
async function activate(){
 const epoch=++connection;port?.disconnect();port=undefined;
 await request({type:'dark:activate',tabId:tab.id});
 if(epoch!==connection)return;
 allowed=true;documentToken='';stateVersion=-1;
 port=chrome.tabs.connect(tab.id!,{name:'dark:status'});
 port.onMessage.addListener(response=>{if(epoch===connection)try{render(response);}catch(error){report(error);}});
 port.onDisconnect.addListener(()=>{if(epoch===connection)draw(local('DISCONNECTED'));});
 render(await chrome.tabs.sendMessage(tab.id!,{type:'dark:status'}));
}
async function save(values:object){await request({type:'dark:save',host:url!.hostname,...values});el('toast').textContent='이 사이트 설정을 저장했습니다.';}
async function check(){await chrome.tabs.sendMessage(tab.id!,{type:'dark:check'});}
async function init(){
 buildRevision=(await fetch('build-info.json').then(r=>r.json())).buildRevision;
 [tab]=await chrome.tabs.query({active:true,currentWindow:true});
 const runtime=await request({type:'dark:runtime'});current=local('CHECKING');current.paused=runtime.paused;
 try{url=new URL(tab?.url??'');}catch{draw(local('UNSUPPORTED'));return;}
 el('host').textContent=url.hostname;
 if(!['http:','https:'].includes(url.protocol)){draw(local('UNSUPPORTED'));return;}
 const prefs=await readPreferences(url.hostname);current.mode=prefs.mode;current.profile=prefs.profile;
 allowed=await chrome.permissions.contains({origins:[url.origin+'/*']});
 if(allowed)await activate();else draw(local('PERMISSION_REQUIRED','','PERMISSION_REQUIRED'));
}
primary.addEventListener('click',()=>{
 if(!allowed&&url){
  // Request directly in the user's click, before any asynchronous work.
  void chrome.permissions.request({origins:[url.origin+'/*']}).then(async granted=>{
   if(granted)await activate();else{draw(local('PERMISSION_REQUIRED','','PERMISSION_REQUIRED'));el('toast').textContent='권한 요청을 허용하지 않아 원본을 유지합니다. 다시 시도할 수 있습니다.';}
  }).catch(report);return;
 }
 void (async()=>{
  if(current.state==='DISCONNECTED'){await activate();return;}
  if(current.paused){await request({type:'dark:pause',paused:false});return;}
  if(current.state==='APPLIED'){await save({mode:'preserve'});return;}
  if(current.mode==='preserve'){await save({mode:'auto'});return;}
  await check();
 })().catch(error=>{draw(local('DISCONNECTED'));report(error);});
});
secondary.addEventListener('click',()=>{if(current.state==='DISCONNECTED'){el('toast').textContent='재연결이 실패하면 입력 내용을 보존한 뒤 페이지를 직접 새로고침하세요.';return;}
 if(current.state==='APPLIED')void check().catch(report);else void chrome.runtime.openOptionsPage();});
el('settings').addEventListener('click',()=>{void chrome.runtime.openOptionsPage();});
document.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach(b=>b.addEventListener('click',()=>{void save({mode:b.dataset.mode}).catch(report);}));
document.querySelectorAll<HTMLButtonElement>('[data-profile]').forEach(b=>b.addEventListener('click',()=>{void save({profile:b.dataset.profile}).catch(report);}));
document.querySelectorAll<HTMLButtonElement>('[data-power]').forEach(b=>b.addEventListener('click',()=>{
 void request({type:'dark:pause',paused:b.dataset.power==='off'}).then(result=>{if(!allowed||current.state==='DISCONNECTED'||current.state==='UNSUPPORTED')draw({...current,paused:result.paused});}).catch(report);
}));
addEventListener('pagehide',()=>{connection++;port?.disconnect();},{once:true});
void init().catch(error=>{draw(local('ERROR',String(error),'ERROR'));report(error);});
