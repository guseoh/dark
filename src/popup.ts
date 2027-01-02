import {presentation,type Snapshot} from './presentation';
import type {Mode} from './policy';
import {displayBrightness,engineBrightness} from './brightness';
import {DocumentConnection,request,saveEffective} from './connection';
const el=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
const modes=el<HTMLFieldSetElement>('modes'),profiles=el<HTMLFieldSetElement>('profiles'),range=el<HTMLInputElement>('brightness');
let tab:chrome.tabs.Tab,url:URL|undefined,connection:DocumentConnection|undefined,current:Snapshot|undefined,allowed=false,ready=false,dirty=false,previewTimer:ReturnType<typeof setTimeout>|undefined,previewAt=0,closed=false;
const modeHelp:Record<Mode,string>={auto:'밝은 페이지만 어둡게 바꿉니다.',preserve:'이 사이트의 원래 색을 그대로 둡니다.',force:'테마를 확인하지 않고 항상 어둡게 바꿉니다.'};
function report(e:unknown){el('toast').textContent=String(e).replace(/^(Error: )+/,'');}
function updateNumber(){el('brightness-value').textContent=range.value+'%';range.setAttribute('aria-valuetext',range.value+'%'+(range.value==='100'?', 기본 밝기':''));range.parentElement!.style.setProperty('--at',String((Number(range.value)-80)/50));el('default').hidden=range.value==='100';}
// The mode explains itself. Anything unusual shows its reason instead.
function helpText(s:Snapshot,reason:string){
 if(s.temporary&&!s.paused)return '페이지를 새로고침하면 설정대로 돌아갑니다.';
 const ordinary=s.state==='APPLIED'||s.state==='CHECKING'||s.state==='BYPASSED'&&s.mode==='preserve'&&!s.reasonCode?.startsWith('SYSTEM');
 return ordinary?modeHelp[s.mode]??'':reason??'';
}
// Blue means converting, white needs an action, grey leaves the page alone.
function tone(s:Snapshot){if(s.temporary)return 'idle';if(s.state==='APPLIED')return 'on';return ['PERMISSION_REQUIRED','UNAVAILABLE','DISCONNECTED','ERROR','PRESERVED'].includes(s.state)||s.reasonCode==='SYSTEM_UNKNOWN'?'action':'idle';}
function draftNote(){el('draft').textContent=!dirty?'':current?.state==='APPLIED'?'적용해야 저장됩니다.':'지금 화면에는 보이지 않고 저장만 됩니다.';}
function sendPreview(){previewAt=Date.now();connection?.preview('preview',{brightness:engineBrightness(Number(range.value))});}
function clearDraft(){clearTimeout(previewTimer);dirty=false;connection?.preview('cancel-preview');el('draft-actions').hidden=true;el('draft').textContent='';}
function draw(s:Snapshot){
 const old=current;if(old?.page&&s.page&&old.page.origin+old.page.path!==s.page.origin+s.page.path)clearDraft();current=s;
 if(s.state==='UNAVAILABLE'||s.state==='PERMISSION_REQUIRED'){allowed=false;ready=false;}
 const view=presentation(s),mismatch=!!s.version&&(s.version!==chrome.runtime.getManifest().version||s.buildRevision!==connection?.buildRevision);
 el('status').textContent=s.temporary?'현재 문서만 원본 유지':view.title;el('status').dataset.tone=tone(s);el<HTMLImageElement>('brand-icon').src='icons/face-'+view.face+'-32.png';
 const warning=mismatch?'입력을 보존하고 페이지를 새로고침하세요.':s.warning??'';el('warning').textContent=warning;el('warning').hidden=!warning;
 const unusable=!allowed||!s.mode||s.state==='UNSUPPORTED';modes.hidden=profiles.hidden=unusable;el('help').textContent=helpText(s,view.reason);
 modes.disabled=profiles.disabled=!ready||!allowed||mismatch;
 if(s.page){url=new URL(s.page.origin+s.page.path);el('host').textContent=s.page.host;el('host').title=s.page.host;}
 document.querySelectorAll<HTMLInputElement>('input[name=mode]').forEach(r=>{r.checked=r.value===s.mode;});
 // A mode change or recheck reapplies the stored value, so show the unsaved one again.
 if(dirty&&ready&&s.state==='APPLIED')sendPreview();draftNote();
 if(!dirty){range.value=String(displayBrightness(s.brightness??90));updateNumber();}
 const scope=el<HTMLButtonElement>('scope-note');scope.hidden=!s.source?.rule;scope.textContent=s.source?.rule?.match==='exact'?'이 페이지 설정 사용 중 ↗':'하위 경로 설정 사용 중 ↗';
 const action=el<HTMLButtonElement>('primary'),held=s.state==='PRESERVED';action.hidden=allowed&&ready&&!s.paused&&!held&&!s.resourceOrigins?.length;action.disabled=mismatch||s.state==='UNSUPPORTED';action.textContent=!allowed?'이 사이트에서 켜기':!ready?'다시 연결':s.resourceOrigins?.length?'외부 스타일 리소스 허용':held?'다시 검사':'다시 사용';if(s.state==='UNSUPPORTED')action.hidden=true;
}
function failure(message:string){ready=false;clearDraft();if(message.includes('권한'))allowed=false;draw({...current,state:allowed?'DISCONNECTED':'PERMISSION_REQUIRED',reasonCode:allowed?'CONNECTION_LOST':'PERMISSION_REQUIRED'} as Snapshot);report(message);}
async function connect(){
 connection?.close();connection=new DocumentConnection(tab.id!,undefined,s=>{ready=true;allowed=true;draw(s);},failure);await connection.start();
}
range.oninput=()=>{
 dirty=true;updateNumber();el('draft-actions').hidden=false;draftNote();
 clearTimeout(previewTimer);previewTimer=setTimeout(sendPreview,Math.max(0,100-(Date.now()-previewAt)));
};
// Return focus to the slider, because the pressed button disappears.
el('default').onclick=()=>{range.value='100';range.focus();range.dispatchEvent(new Event('input'));};
range.onkeydown=e=>{if(e.key==='Enter'&&dirty)el('apply').click();};
el('cancel').onclick=()=>{clearDraft();if(current)draw(current);range.focus();};
el('apply').onclick=()=>{clearTimeout(previewTimer);if(!connection||!current)return;const c=connection;el('toast').textContent='';range.focus();void saveEffective(c,current,{selection:{kind:'custom',brightness:engineBrightness(Number(range.value))}}).then(()=>{dirty=false;c.preview('commit-preview');el('draft-actions').hidden=true;el('draft').textContent='';}).catch(e=>{clearDraft();if(current)draw(current);report(e);});};
document.querySelectorAll<HTMLInputElement>('input[name=mode]').forEach(r=>r.onchange=()=>{
 if(!connection||!current)return;el('toast').textContent='';void saveEffective(connection,current,{mode:r.value as Mode}).catch(e=>{if(current)draw(current);report(e);});
});
el('primary').onclick=()=>{
 if(!url)return;
 if(!allowed)void chrome.permissions.request({origins:[url.origin+'/*']}).then(async granted=>{if(granted&&!closed){allowed=true;await connect();}else if(!granted)report('권한을 허용하지 않아 원본을 유지합니다.');}).catch(report);
 else if(!ready)void connect().catch(report);
 else if(current?.resourceOrigins?.length)void chrome.permissions.request({origins:current.resourceOrigins}).then(async granted=>{if(!granted){report('외부 리소스 권한을 허용하지 않아 일부 영역이 원본으로 남을 수 있습니다.');return;}if(connection)await request({type:'dark:document-command',target:connection.target,command:'check'});}).catch(report);
 else if(current?.state==='PRESERVED')void connection?.command('check').catch(report);
 else void request({type:'dark:pause',paused:false}).catch(report);
};
function openSettings(){
 const proposed=engineBrightness(Number(range.value));clearDraft();
 let target;try{if(ready&&current?.blockingGate!=='permission')target=connection?.target;}catch{/* Open general settings for a stale document. */}
 void request({type:'dark:open-settings',tabId:tab?.id,target,draftBrightness:proposed}).catch(report);
}
el('settings').onclick=el('scope-note').onclick=openSettings;
addEventListener('pagehide',()=>{closed=true;clearTimeout(previewTimer);connection?.close();},{once:true});
void(async()=>{
 [tab]=await chrome.tabs.query({active:true,currentWindow:true});const runtime=await request({type:'dark:runtime'});
 try{url=new URL(tab?.url??'');}catch{draw({state:'UNSUPPORTED',paused:runtime.paused} as Snapshot);return;}
 el('host').textContent=url.hostname;el('host').title=url.hostname;
 if(!['http:','https:'].includes(url.protocol)){el('host').textContent='Dark';el('host').title='';draw({state:'UNSUPPORTED',paused:runtime.paused} as Snapshot);return;}
 allowed=await chrome.permissions.contains({origins:[url.origin+'/*']});
 if(allowed)await connect();else draw({state:'PERMISSION_REQUIRED',reasonCode:'PERMISSION_REQUIRED',mode:'auto',paused:runtime.paused} as Snapshot);
})().catch(failure);
