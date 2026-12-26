import {mode,siteModes} from './policy';
import {selection,presets,rules,ruleKey,resolve,type Selection,type Data,type Rule} from './preferences';
import {isHint} from './settings';
import {displayBrightness,engineBrightness} from './brightness';
import {DocumentConnection} from './connection';
import {presentation,type Snapshot} from './presentation';
const el=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
const sites=el('sites'),search=el<HTMLInputElement>('search'),defaults=el<HTMLSelectElement>('default-profile'),feedback=el('feedback');let revision=0,data:Data={},backup:unknown,importRevision='';
async function send(m:object){const r=await chrome.runtime.sendMessage(m);if(r?.error)throw Error(r.error);return r;}
function report(e:unknown){feedback.textContent=String(e);}
function button(text:string,fn:()=>Promise<unknown>){const b=document.createElement('button');b.textContent=text;b.onclick=()=>{b.disabled=true;void fn().catch(report).finally(()=>{b.disabled=false;});};return b;}
function choices(inherit=true):[string,string][]{return [...(inherit?[['inherit','기본값 상속'] as [string,string]]:[]),['standard','표준 · 100%'],['soft','부드럽게 · 95%'],...presets(data.customPresets).map(p=>['preset:'+p.id,p.name+' · '+displayBrightness(p.brightness)+'%'] as [string,string]),['custom','직접 값']];}
function key(s:Selection){return s.kind==='builtin'?s.id:s.kind==='preset'?'preset:'+s.id:s.kind==='inherit'?'inherit':'custom';}
function pick(v:string,previous:Selection):Selection{if(v.startsWith('preset:'))return {kind:'preset',id:v.slice(7)};if(v==='custom'){const n=prompt('밝기 80~130 (%)',String(previous.kind==='custom'?displayBrightness(previous.brightness):100));if(n===null)throw Error('취소했습니다.');return selection({kind:'custom',brightness:engineBrightness(Number(n))});}return selection(v);}
// Redraw after a cancelled or rejected change so the control shows the stored value.
function commit(save:()=>Promise<unknown>){void save().catch(e=>{report(e);void render().catch(report);});}
function control(label:string,options:[string,string][],value:string){const l=document.createElement('label');l.append(label);const s=document.createElement('select');for(const [v,t]of options){const o=document.createElement('option');o.value=v;o.textContent=t;s.append(o);}s.value=value;l.append(s);return {label:l,input:s};}
function countReferences(id:string){let n=0;const scan=(v:unknown)=>{if(v&&typeof v==='object'&&!Array.isArray(v)&&(v as Selection).kind==='preset'&&(v as {id:string}).id===id)n++;};scan(data.defaultProfile);for(const [k,v]of Object.entries(data))if(k.startsWith('siteProfile:'))scan(v);else if(k.startsWith('pathRules:'))for(const r of rules(v))scan(r.selection);return n;}
async function render(){
 const id=++revision;const next=(await send({type:'dark:preferences'})).data;if(id!==revision)return;data=next;el<HTMLSelectElement>('activation').value=String(data.activationMode??'always');
 const defaultSelection=selection(data.defaultProfile,false);defaults.replaceChildren();for(const [v,t]of choices(false)){const o=document.createElement('option');o.value=v;o.textContent=t;defaults.append(o);}defaults.value=key(defaultSelection);
 const hosts=new Set(Object.keys(siteModes(data.siteModes)));for(const k of Object.keys(data))if(/^(siteMode:|siteProfile:|pathRules:)/.test(k))hosts.add(k.slice(k.indexOf(':')+1));const rows=document.createDocumentFragment();
 for(const h of [...hosts].sort()){
  if(!h.includes(search.value.trim().toLowerCase()))continue;const article=document.createElement('article');article.className='site';article.dataset.host=h;const heading=document.createElement('h2');heading.textContent=h;article.append(heading);
  const controls=document.createElement('div');controls.className='site-controls';const m=control('사이트 모드',[['auto','자동'],['preserve','원본 유지'],['force','강제 다크']],mode(data['siteMode:'+h]));const old=selection(data['siteProfile:'+h]),p=control('프리셋',choices(),key(old));
  const save=async(values:()=>object)=>{await send({type:'dark:save',host:h,...values()});report(h+' 설정을 저장했습니다.');};
  m.input.onchange=()=>commit(()=>save(()=>({mode:m.input.value})));p.input.onchange=()=>commit(()=>save(()=>({selection:pick(p.input.value,old)})));
  if(old.kind==='custom')p.input.options[p.input.selectedIndex].textContent='직접 값 · '+displayBrightness(old.brightness)+'%';
  controls.append(m.label,p.label,button('기본값으로',async()=>{if(!confirm(h+'의 모드·프리셋·경로 예외를 초기화할까요?'))return;await send({type:'dark:reset',host:h});report('초기화했습니다. 사이트 권한은 유지됩니다.');}));article.append(controls);
  for(const r of rules(data['pathRules:'+h])){const row=document.createElement('div');row.className='site-controls';row.dataset.ruleKey=ruleKey(r);const label=document.createElement('code');label.textContent=r.origin+r.path+(r.match==='prefix'?' / 하위 경로':' / 정확히');const rm=control('모드',[['auto','자동'],['preserve','원본'],['force','강제 다크']],r.mode),rp=control('프리셋',choices(),key(r.selection));const saveRule=(values:()=>object)=>commit(async()=>send({type:'dark:rule-save',rule:{...r,...values()}}));rm.input.onchange=()=>saveRule(()=>({mode:rm.input.value}));rp.input.onchange=()=>saveRule(()=>({selection:pick(rp.input.value,r.selection)}));row.append(label,rm.label,rp.label,button('삭제',async()=>{await send({type:'dark:rule-remove',rule:r});}));article.append(row);}
  rows.append(article);
 }
 sites.replaceChildren(rows);if(!sites.childNodes.length)sites.textContent='표시할 사이트 설정이 없습니다.';
 const list=el('presets-list');list.replaceChildren();for(const p of presets(data.customPresets)){
  const a=document.createElement('article'),title=document.createElement('h2'),note=document.createElement('p');title.textContent=p.name+' · '+displayBrightness(p.brightness)+'%';note.className='note';note.textContent='참조 '+countReferences(p.id)+'개';
  a.append(title,note,button('수정',async()=>{const name=prompt('이름',p.name);if(name===null)return;const n=prompt('밝기 80~130 (%)',String(displayBrightness(p.brightness)));if(n===null)return;if(!confirm('참조 '+countReferences(p.id)+'개의 화면 설정에 반영할까요?'))return;await send({type:'dark:preset-save',preset:{...p,name,brightness:engineBrightness(Number(n))}});}),button('복제',async()=>{await send({type:'dark:preset-save',preset:{...p,id:crypto.randomUUID(),name:(p.name+' 복사').slice(0,30)}});}),button('삭제',async()=>{if(!confirm('참조 '+countReferences(p.id)+'개는 현재 밝기 값으로 유지하고 프리셋을 삭제할까요?'))return;await send({type:'dark:preset-delete',id:p.id});}));list.append(a);
 }
 if(currentSnapshot&&!currentDirty)drawCurrent(currentSnapshot);
}
search.oninput=()=>{void render().catch(report);};defaults.onchange=()=>{try{const s=pick(defaults.value,selection(data.defaultProfile,false));void send({type:'dark:default-profile',selection:s}).then(()=>report('기본 프리셋을 저장했습니다.')).catch(report);}catch(e){report(e);void render();}};
async function createPreset(){const name=prompt('프리셋 이름 (1~30자)');if(!name)return;const n=prompt('밝기 80~130 (%)','100');if(n===null)return;await send({type:'dark:preset-save',preset:{id:crypto.randomUUID(),name,brightness:engineBrightness(Number(n))}});}
el('preset-create').onclick=()=>{void createPreset().catch(report);};
document.querySelectorAll<HTMLButtonElement>('[data-panel]').forEach(b=>b.onclick=()=>showPanel(b.dataset.panel!));
el('export').onclick=()=>{void send({type:'dark:backup-export'}).then(r=>{const a=document.createElement('a'),url=URL.createObjectURL(new Blob([JSON.stringify(r.backup,null,2)],{type:'application/json'}));a.href=url;a.download='dark-settings.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}).catch(report);};
function invalidate(){importRevision='';el<HTMLButtonElement>('confirm-import').disabled=true;el('import-summary').textContent='';}
el<HTMLInputElement>('import-file').onchange=()=>{invalidate();backup=undefined;const f=el<HTMLInputElement>('import-file').files?.[0];if(!f)return;if(f.size>1048576){report('파일은 1MiB 이하여야 합니다.');return;}void f.text().then(t=>{backup=JSON.parse(t);report('파일을 읽었습니다. 미리보기를 확인하세요.');}).catch(report);};
el('strategy').onchange=el('overwrite').onchange=invalidate;
const importMessage=()=>({backup,strategy:el<HTMLSelectElement>('strategy').value,overwrite:el<HTMLInputElement>('overwrite').checked});
el('preview-import').onclick=()=>{void send({type:'dark:backup-preview',...importMessage()}).then(r=>{importRevision=r.revision;el('import-summary').textContent='설정 항목 추가 '+r.added+' · 변경 '+r.changed+' · 삭제 '+r.removed+' (모드·프리셋·경로 저장 단위)';el<HTMLButtonElement>('confirm-import').disabled=false;}).catch(report);};
el('confirm-import').onclick=()=>{void send({type:'dark:backup-import',...importMessage(),revision:importRevision}).then(()=>{invalidate();report('가져왔습니다. 사이트 권한은 바뀌지 않았습니다.');}).catch(report);};
el('undo-import').onclick=()=>{if(!confirm('직전 가져오기 전의 설정으로 복구할까요?'))return;void send({type:'dark:backup-undo'}).then(()=>report('직전 가져오기를 취소했습니다.')).catch(report);};



interface SiteContext{tabId:number;documentToken?:string;url:string;createdAt:number;draftBrightness?:number}
let context:SiteContext|undefined,documentConnection:DocumentConnection|undefined,currentSnapshot:Snapshot|undefined,currentReady=false,currentDirty=false,firstSnapshot=true,closed=false;
function showPanel(id:string){
 if(id!=='diagnostics-panel'){el<HTMLInputElement>('diagnostic-enabled').checked=false;documentConnection?.preview('diagnostic-toggle',{enabled:false});}
 document.querySelectorAll<HTMLButtonElement>('[data-panel]').forEach(b=>{const selected=b.dataset.panel===id;b.setAttribute('aria-selected',String(selected));el(b.dataset.panel!).hidden=!selected;});
}
function fillChoices(input:HTMLSelectElement,value:string){input.replaceChildren();for(const [v,t]of choices()){const o=document.createElement('option');o.value=v;o.textContent=t;input.append(o);}input.value=value;}
function currentFailure(message:string){currentReady=false;el<HTMLFieldSetElement>('current-editor').disabled=true;el<HTMLButtonElement>('recheck').disabled=el<HTMLButtonElement>('temporary').disabled=true;el('current-message').textContent=message;el<HTMLInputElement>('diagnostic-enabled').checked=false;}
function drawCurrent(s:Snapshot){
 if(!context)return;
 if(s.page&&s.page.origin+s.page.path!==context.url){currentFailure('경로가 변경되었습니다. 해당 페이지의 팝업에서 설정을 다시 여세요.');documentConnection?.close();return;}
 currentSnapshot=s;const compatible=documentConnection?.compatible===true;
 currentReady=compatible&&s.blockingGate!=='permission';
 el<HTMLFieldSetElement>('current-editor').disabled=!currentReady;el<HTMLButtonElement>('recheck').disabled=el<HTMLButtonElement>('temporary').disabled=!currentReady;
 el('current-host').textContent=s.page?.host??new URL(context.url).hostname;
 el<HTMLInputElement>('global-enabled').checked=!s.paused;
 const view=presentation(s);el('current-state').textContent=(s.temporary?'현재 문서만 원본 유지':view.title)+' · '+view.reason;
 const source=s.source,rule=source?.rule;
 const modes={auto:'자동',preserve:'원본',force:'강제 다크'};
 el('current-policy').textContent=modes[s.mode]+' · '+(rule?rule.origin+rule.path+(rule.match==='exact'?' (정확한 경로)':' (하위 경로)'):source?.modeSource==='host'?'이 사이트 설정':'기본 설정');
 const picked=source?.selection;const named=picked?.kind==='preset'?presets(data.customPresets).find(p=>p.id===picked.id)?.name??'누락 프리셋':picked?.kind==='builtin'?picked.id==='soft'?'부드럽게':'표준':'직접 값';
 el('current-source').textContent=displayBrightness(s.brightness??90)+'% · '+named+' · '+(source?.brightnessSource==='path'?'페이지 예외':source?.brightnessSource==='host'?'사이트':'기본값')+'에서 선택';
 el('current-message').textContent=!compatible?'입력을 보존하고 페이지를 직접 새로고침하세요.':s.warning||'선택 정책과 실제 화면의 동작을 함께 표시합니다.';
 el<HTMLButtonElement>('current-rule-link').hidden=!rule;el('temporary').textContent=s.temporary?'설정대로 돌아가기':'현재 문서만 원본 보기';
 el<HTMLButtonElement>('current-permission').hidden=s.blockingGate!=='permission';
 if(!currentDirty){
  const scope=el<HTMLSelectElement>('current-scope');scope.value=s.scope??'site';el<HTMLSelectElement>('current-mode').value=s.mode;
  const selected=rule?.selection??selection(data['siteProfile:'+(s.page?.host??'')]);fillChoices(el<HTMLSelectElement>('current-profile'),key(selected));
  el<HTMLInputElement>('current-brightness').value=String(displayBrightness(s.brightness??90));
 }
 if(firstSnapshot){firstSnapshot=false;if(typeof context.draftBrightness==='number'&&context.draftBrightness!==s.brightness){el<HTMLInputElement>('current-brightness').value=String(displayBrightness(context.draftBrightness));el<HTMLSelectElement>('current-profile').value='custom';currentDirty=true;el('current-message').textContent='팝업에서 전달한 밝기 제안입니다. 저장 전에는 적용되지 않습니다.';}}
 updateCurrentPath();el('diagnostics').textContent='Dark '+s.version+' · '+s.buildRevision+' · '+s.reasonCode+' · 검사 '+(s.metrics?.checks??0)+'회 · 최근 '+(s.metrics?.lastCheckMs??0).toFixed(1)+'ms';
}
function updateCurrentPath(){if(!context)return;const scope=el<HTMLSelectElement>('current-scope').value,r=currentSnapshot?.source?.rule,u=new URL(context.url);el('current-path').textContent=scope==='site'?'이 사이트에 저장합니다. 현재 경로 예외가 있으면 예외가 우선합니다.':u.origin+(r?.match===scope?r.path:u.pathname)+(scope==='prefix'?' 및 하위 경로':' (정확히)');}
async function connectCurrent(){
 if(!context)return;documentConnection?.close();firstSnapshot=true;currentDirty=false;
 documentConnection=new DocumentConnection(context.tabId,context.documentToken,drawCurrent,currentFailure);await documentConnection.start();
}
async function consumeContext(){
 const result=await send({type:'dark:settings-context'});if(closed||!result.context)return;
 context=result.context;currentSnapshot=undefined;currentReady=false;currentDirty=false;documentConnection?.close();
 el<HTMLButtonElement>('current-permission').hidden=true;
 document.querySelector<HTMLButtonElement>('[data-panel=current-panel]')!.disabled=false;showPanel('current-panel');
 el('current-host').textContent=new URL(context!.url).hostname;
 const allowed=await chrome.permissions.contains({origins:[new URL(context!.url).origin+'/*']});
 if(!allowed){currentFailure('현재 사이트의 권한이 필요합니다.');el<HTMLButtonElement>('current-permission').hidden=false;return;}
 await connectCurrent();
}
function effectiveRule(selected:Selection):Rule{
 if(!context)throw Error('현재 사이트가 없습니다.');const u=new URL(context.url),match=el<HTMLSelectElement>('current-scope').value as 'exact'|'prefix',r=currentSnapshot?.source?.rule;
 return {origin:u.origin,path:r?.match===match?r.path:u.pathname,match,mode:el<HTMLSelectElement>('current-mode').value as Rule['mode'],selection:selected};
}
async function saveCurrent(selected:Selection){
 if(!documentConnection||!currentReady||!context)throw Error('현재 문서를 다시 연결하세요.');
 const target=documentConnection.target;
 if(el<HTMLSelectElement>('current-scope').value==='site')await send({type:'dark:save',target,host:new URL(context.url).hostname,mode:el<HTMLSelectElement>('current-mode').value,selection:selected});
 else await send({type:'dark:rule-save',target,rule:effectiveRule(selected)});
 currentDirty=false;await render();report('현재 범위에 저장했습니다.');
}
el<HTMLInputElement>('current-brightness').oninput=()=>{currentDirty=true;el<HTMLSelectElement>('current-profile').value='custom';};
for(const id of ['current-scope','current-mode'])el(id).onchange=()=>{currentDirty=true;updateCurrentPath();};
el<HTMLSelectElement>('current-profile').onchange=()=>{
 currentDirty=true;const v=el<HTMLSelectElement>('current-profile').value;if(v==='custom')return;
 let e=90;if(v==='soft')e=85;else if(v.startsWith('preset:'))e=presets(data.customPresets).find(p=>p.id===v.slice(7))?.brightness??90;
 else if(v==='inherit'&&context){const d={...data},u=new URL(context.url);d['pathRules:'+u.hostname]=[];if(el<HTMLSelectElement>('current-scope').value==='site')d['siteProfile:'+u.hostname]=null;e=resolve(d,u).brightness;}
 el<HTMLInputElement>('current-brightness').value=String(displayBrightness(e));
};
el('current-save').onclick=()=>{try{const v=el<HTMLSelectElement>('current-profile').value;const selected=v==='custom'?selection({kind:'custom',brightness:engineBrightness(Number(el<HTMLInputElement>('current-brightness').value))}):v.startsWith('preset:')?{kind:'preset' as const,id:v.slice(7)}:selection(v);void saveCurrent(selected).catch(report);}catch(e){report(e);}};
el('current-reset').onclick=()=>{currentDirty=true;el<HTMLInputElement>('current-brightness').value='100';el<HTMLSelectElement>('current-profile').value='standard';report('기본 밝기 100%를 선택했습니다. 저장하면 반영합니다.');};
el('current-preset-save').onclick=()=>{if(!documentConnection||!currentReady||!context)return;const name=prompt('프리셋 이름 (1~30자)');if(!name)return;try{const assignment=el<HTMLSelectElement>('current-scope').value==='site'?{host:new URL(context.url).hostname}:{rule:effectiveRule({kind:'inherit'})};void send({type:'dark:preset-save',target:documentConnection.target,preset:{id:crypto.randomUUID(),name,brightness:engineBrightness(Number(el<HTMLInputElement>('current-brightness').value))},assignment}).then(()=>{currentDirty=false;report('프리셋을 저장했습니다.');}).catch(report);}catch(e){report(e);}};
el('current-rule-link').onclick=()=>{if(!currentSnapshot?.source?.rule)return;const r=currentSnapshot.source.rule;search.value=currentSnapshot.page?.host??'';showPanel('sites-panel');void render().then(()=>{Array.from(document.querySelectorAll<HTMLElement>('[data-rule-key]')).find(e=>e.dataset.ruleKey===ruleKey(r))?.scrollIntoView({block:'nearest'});}).catch(report);};
el('reconnect').onclick=()=>{void connectCurrent().catch(report);};el('recheck').onclick=()=>{void documentConnection?.command('check').catch(report);};
el('temporary').onclick=()=>{if(!currentReady||!documentConnection||!currentSnapshot)return;void send({type:'dark:temporary',target:documentConnection.target,tabId:documentConnection.tabId,documentToken:currentSnapshot.documentToken,enabled:!currentSnapshot.temporary}).catch(report);};
el('current-permission').onclick=()=>{if(!context)return;void chrome.permissions.request({origins:[new URL(context.url).origin+'/*']}).then(async granted=>{if(granted)await connectCurrent();else report('권한을 허용하지 않아 원본을 유지합니다.');}).catch(report);};
el<HTMLInputElement>('global-enabled').onchange=()=>{const input=el<HTMLInputElement>('global-enabled');void send({type:'dark:pause',paused:!input.checked}).catch(e=>{input.checked=!input.checked;report(e);});};
el<HTMLSelectElement>('activation').onchange=()=>{void send({type:'dark:activation',activationMode:el<HTMLSelectElement>('activation').value}).catch(e=>{el<HTMLSelectElement>('activation').value=String(data.activationMode??'always');report(e);});};
el<HTMLInputElement>('diagnostic-enabled').onchange=()=>{if(!currentReady){el<HTMLInputElement>('diagnostic-enabled').checked=false;report('현재 사이트를 먼저 연결하세요.');return;}documentConnection?.preview('diagnostic-toggle',{enabled:el<HTMLInputElement>('diagnostic-enabled').checked});};
el('diagnostic-copy').onclick=()=>{if(!currentReady||!documentConnection){report('현재 사이트를 먼저 연결하세요.');return;}void documentConnection.command('diagnostics').then(result=>{const a=document.createElement('a'),url=URL.createObjectURL(new Blob([JSON.stringify(result,null,2)],{type:'application/json'}));a.href=url;a.download='dark-diagnostics.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}).catch(report);};
chrome.storage.onChanged.addListener((changes,area)=>{
 // Hints are recorded in the background. They are not settings.
 if(area==='local'&&Object.keys(changes).some(key=>!isHint(key))){invalidate();void render().catch(report);}
 if(area==='session'&&changes.settingsContext?.newValue)void consumeContext().catch(report);
 if(area==='session'&&changes.paused)el<HTMLInputElement>('global-enabled').checked=changes.paused.newValue!==true;
});
addEventListener('pagehide',()=>{closed=true;documentConnection?.close();},{once:true});
void(async()=>{await render();const runtime=await send({type:'dark:runtime'});el<HTMLInputElement>('global-enabled').checked=!runtime.paused;await consumeContext();})().catch(report);
