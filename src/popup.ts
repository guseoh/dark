import {readPreferences} from './settings';
import {presentation,type Snapshot} from './presentation';
import {selection,presets,resolve,type Selection,type Rule,type Data} from './preferences';
const el=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
const modes=el<HTMLFieldSetElement>('modes'),profiles=el<HTMLFieldSetElement>('profiles'),range=el<HTMLInputElement>('brightness'),number=el<HTMLInputElement>('number'),select=el<HTMLSelectElement>('preset'),scope=el<HTMLSelectElement>('scope');
let tab:chrome.tabs.Tab,url:URL|undefined,port:chrome.runtime.Port|undefined,connection=0,stateVersion=-1,token='',buildRevision='',allowed=false,current:Snapshot,dirty=false,draftSelection:Selection={kind:'builtin',id:'standard'},matched:Rule|undefined,previewTimer:ReturnType<typeof setTimeout>|undefined;
let data:Data={},previewAt=0;
async function request(m:object){const r=await chrome.runtime.sendMessage(m);if(r?.error)throw Error(r.error);return r;}
function report(e:unknown){el('toast').textContent=String(e);}
function msg(type:string,values={}){try{port?.postMessage({type,documentToken:token,...values});}catch{/* A disconnected preview owner is restored by the content controller. */}}
function clearDraft(){clearTimeout(previewTimer);dirty=false;msg('cancel-preview');el('draft-actions').hidden=true;el('draft').textContent='';}
function options(){const chosen=select.value;select.replaceChildren();for(const [v,t]of [['inherit','기본값 상속'],['standard','표준'],['soft','부드럽게'],...presets(data.customPresets).map(p=>['preset:'+p.id,p.name]),['custom','직접 조절']]){const o=document.createElement('option');o.value=v;o.textContent=t;select.append(o);}select.value=chosen||'standard';}
function selectionValue(s:Selection){return s.kind==='builtin'?s.id:s.kind==='preset'?'preset:'+s.id:s.kind==='inherit'?'inherit':'custom';}
function draw(s:Snapshot){
 if(s.state==='UNAVAILABLE'||s.state==='PERMISSION_REQUIRED')allowed=false;
 current=s;const view=presentation(s),mismatch=!!s.version&&(s.version!==chrome.runtime.getManifest().version||s.buildRevision!==buildRevision);
 el('status').textContent=s.temporary?'현재 문서만 원본 유지':view.title;el('reason').textContent=view.reason;
 el<HTMLImageElement>('brand-icon').src='icons/face-'+view.face+'-32.png';
 const warn=[s.warning,mismatch?'확장이 갱신되었습니다. 입력을 보존하고 페이지를 새로고침하세요.':''].filter(Boolean).join(' ');el('warning').textContent=warn;el('warning').hidden=!warn;
 const power=el<HTMLButtonElement>('power');power.textContent=s.paused?'OFF':'ON';power.setAttribute('aria-pressed',String(!s.paused));
 modes.disabled=!allowed||mismatch||['DISCONNECTED','UNSUPPORTED'].includes(s.state);profiles.disabled=modes.disabled;
 el<HTMLButtonElement>('restore').disabled=modes.disabled;el('restore').textContent=s.temporary?'설정대로 돌아가기':'잠시 원본 보기';
 document.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===s.mode)));
 const primary=el<HTMLButtonElement>('primary');primary.hidden=allowed&&s.state!=='DISCONNECTED';primary.disabled=s.state==='UNSUPPORTED'||mismatch;primary.textContent=allowed?'다시 연결':'이 사이트에서 사용';
 if(!dirty){range.value=number.value=String(s.brightness??100);scope.value=s.scope??'site';}
 el('scope-note').textContent='범위 · '+(scope.value==='site'?'이 사이트':scope.value==='exact'?'이 페이지만':'이 경로 아래');
 el('diagnostics').textContent=s.version?'Dark '+s.version+' · '+s.buildRevision+' · '+s.reasonCode+' · 검사 '+(s.metrics?.checks??0)+'회 · 최근 '+(s.metrics?.lastCheckMs??0).toFixed(1)+'ms':'';
}
function render(s:Snapshot){if(typeof s.documentToken!=='string')throw Error('잘못된 문서 응답');if(token!==s.documentToken){clearDraft();token=s.documentToken;stateVersion=-1;}if(s.stateVersion<stateVersion)return;stateVersion=s.stateVersion;draw(s);}
async function loadPreferences(){if(!url)return;data=(await request({type:'dark:preferences'})).data;const p=await readPreferences(url.hostname,url.href);matched=p.rule;options();if(!dirty){draftSelection=p.selection;select.value=selectionValue(p.selection);}}
async function activate(){const epoch=++connection;port?.disconnect();await request({type:'dark:activate',tabId:tab.id});if(epoch!==connection)return;allowed=true;token='';stateVersion=-1;port=chrome.tabs.connect(tab.id!,{name:'dark:status'});port.onMessage.addListener(s=>{if(epoch===connection)try{render(s);}catch(e){report(e);}});port.onDisconnect.addListener(()=>{if(epoch===connection){clearDraft();draw({...current,state:'DISCONNECTED',reasonCode:'CONNECTION_LOST'});}});render(await chrome.tabs.sendMessage(tab.id!,{type:'dark:status'}));await loadPreferences();}
async function save(modeValue=current.mode,choice?:Selection){
 if(!url)throw Error('사이트가 없습니다.');
 if(scope.value==='site')await request({type:'dark:save',host:url.hostname,mode:modeValue,...(choice?{selection:choice}:{})});
 else{const match=scope.value as 'exact'|'prefix',r={origin:url.origin,path:matched?.match===match?matched.path:url.pathname,match,mode:modeValue,selection:choice??matched?.selection??{kind:'inherit'}};await request({type:'dark:rule-save',rule:r});}
}
function draft(value:number){dirty=true;const v=Math.max(70,Math.min(120,Math.round(value||100)));range.value=number.value=String(v);draftSelection={kind:'custom',brightness:v};select.value='custom';showDraft();}
function showDraft(){el('draft-actions').hidden=false;el('draft').textContent=current.state==='APPLIED'&&!current.paused?'현재 탭 미리보기 · 적용하면 저장':'저장 가능 · 현재 화면에는 미적용';clearTimeout(previewTimer);previewTimer=setTimeout(()=>{previewAt=Date.now();msg('preview',{brightness:Number(range.value)});},Math.max(0,100-(Date.now()-previewAt)));}
range.oninput=()=>draft(Number(range.value));number.onchange=()=>draft(Number(number.value));
select.onchange=()=>{dirty=true;draftSelection=select.value==='inherit'?{kind:'inherit'}:select.value.startsWith('preset:')?{kind:'preset',id:select.value.slice(7)}:select.value==='custom'?{kind:'custom',brightness:Number(range.value)}:selection(select.value);let v=current.brightness??100;if(draftSelection.kind==='inherit'&&url){const inherited={...data};if(scope.value==='site')inherited['siteProfile:'+url.hostname]=null;inherited['pathRules:'+url.hostname]=[];v=resolve(inherited,url).brightness;}if(draftSelection.kind==='builtin')v=draftSelection.id==='soft'?95:100;else if(draftSelection.kind==='preset')v=presets(data.customPresets).find(p=>p.id===(draftSelection as {id:string}).id)?.brightness??100;range.value=number.value=String(v);showDraft();};
scope.onchange=()=>{dirty=true;draw(current);el('path').textContent=url?url.origin+url.pathname:'';showDraft();};
el('cancel').onclick=()=>{clearDraft();draw(current);void loadPreferences().catch(report);};
el('apply').onclick=()=>{clearTimeout(previewTimer);void save(current.mode,draftSelection).then(async()=>{dirty=false;msg('commit-preview');el('draft-actions').hidden=true;el('draft').textContent='';await loadPreferences();report('설정을 저장했습니다.');}).catch(report);};
document.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach(b=>b.onclick=()=>{clearDraft();b.setAttribute('aria-pressed','true');el('toast').textContent='적용 중';void save(b.dataset.mode as Snapshot['mode']).then(()=>{el('toast').textContent='';}).catch(report);});
el('primary').onclick=()=>{if(!url)return;if(!allowed)void chrome.permissions.request({origins:[url.origin+'/*']}).then(async granted=>{if(granted)await activate();else report('권한을 허용하지 않아 원본을 유지합니다. 다시 시도할 수 있습니다.');}).catch(report);else void activate().catch(report);};
el('power').onclick=()=>{clearDraft();void request({type:'dark:pause',paused:!current.paused}).then(r=>{if(!allowed)draw({...current,paused:r.paused});}).catch(report);};
el('restore').onclick=()=>{clearDraft();void request({type:'dark:temporary',tabId:tab.id,documentToken:token,enabled:!current.temporary}).catch(report);};
el('secondary').onclick=()=>{clearDraft();void chrome.tabs.sendMessage(tab.id!,{type:'dark:check'}).catch(report);};
el('settings').onclick=()=>{void chrome.runtime.openOptionsPage();};
el('save-preset').onclick=()=>{const name=prompt('프리셋 이름 (1~30자)');if(!name)return;const id=crypto.randomUUID();const assignment=scope.value==='site'?{host:url!.hostname}:{rule:{origin:url!.origin,path:matched?.match===scope.value?matched.path:url!.pathname,match:scope.value,mode:current.mode}};void request({type:'dark:preset-save',preset:{id,name,brightness:Number(range.value)},assignment}).then(async()=>{clearDraft();await loadPreferences();report('프리셋을 저장했습니다.');}).catch(report);};
el<HTMLInputElement>('diagnostic-enabled').onchange=()=>{void chrome.tabs.sendMessage(tab.id!,{type:'dark:diagnostics',enabled:el<HTMLInputElement>('diagnostic-enabled').checked}).catch(report);};
el('diagnostic-copy').onclick=()=>{void chrome.tabs.sendMessage(tab.id!,{type:'dark:diagnostics',enabled:el<HTMLInputElement>('diagnostic-enabled').checked}).then(r=>{const a=document.createElement('a'),objectURL=URL.createObjectURL(new Blob([JSON.stringify(r,null,2)],{type:'application/json'}));a.href=objectURL;a.download='dark-diagnostics.json';a.click();setTimeout(()=>URL.revokeObjectURL(objectURL),1000);}).catch(report);};
chrome.storage.onChanged.addListener((_c,area)=>{if(area==='local')void loadPreferences().catch(report);});
addEventListener('pagehide',()=>{clearTimeout(previewTimer);connection++;port?.disconnect();},{once:true});
void(async()=>{buildRevision=(await fetch('build-info.json').then(r=>r.json())).buildRevision;[tab]=await chrome.tabs.query({active:true,currentWindow:true});const runtime=await request({type:'dark:runtime'});current={state:'CHECKING',mode:'auto',profile:'standard',paused:runtime.paused} as Snapshot;try{url=new URL(tab?.url??'');}catch{draw({...current,state:'UNSUPPORTED'});return;}el('host').textContent=url.hostname;el('host').title=url.hostname;el('path').textContent=url.origin+url.pathname;if(!['http:','https:'].includes(url.protocol)){draw({...current,state:'UNSUPPORTED'});return;}await loadPreferences();allowed=await chrome.permissions.contains({origins:[url.origin+'/*']});if(allowed)await activate();else draw({...current,state:'PERMISSION_REQUIRED',reasonCode:'PERMISSION_REQUIRED'});})().catch(e=>report(e));
