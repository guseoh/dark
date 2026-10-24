import {mode,siteModes} from './policy';
import {selection,presets,rules,ruleKey,type Selection,type Data} from './preferences';
const el=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
const sites=el('sites'),search=el<HTMLInputElement>('search'),defaults=el<HTMLSelectElement>('default-profile'),feedback=el('feedback');let revision=0,data:Data={},backup:unknown,importRevision='';
async function send(m:object){const r=await chrome.runtime.sendMessage(m);if(r?.error)throw Error(r.error);return r;}
function report(e:unknown){feedback.textContent=String(e);}
function button(text:string,fn:()=>Promise<unknown>){const b=document.createElement('button');b.textContent=text;b.onclick=()=>{b.disabled=true;void fn().catch(report).finally(()=>{b.disabled=false;});};return b;}
function choices(inherit=true):[string,string][]{return [...(inherit?[['inherit','기본값 상속'] as [string,string]]:[]),['standard','표준'],['soft','부드럽게'],...presets(data.customPresets).map(p=>['preset:'+p.id,p.name] as [string,string]),['custom','직접 값']];}
function key(s:Selection){return s.kind==='builtin'?s.id:s.kind==='preset'?'preset:'+s.id:s.kind==='inherit'?'inherit':'custom';}
function pick(v:string,previous:Selection):Selection{if(v.startsWith('preset:'))return {kind:'preset',id:v.slice(7)};if(v==='custom'){const n=prompt('밝기 70~120',String(previous.kind==='custom'?previous.brightness:100));if(n===null)throw Error('취소했습니다.');return selection({kind:'custom',brightness:Number(n)});}return selection(v);}
function control(label:string,options:[string,string][],value:string){const l=document.createElement('label');l.append(label);const s=document.createElement('select');for(const [v,t]of options){const o=document.createElement('option');o.value=v;o.textContent=t;s.append(o);}s.value=value;l.append(s);return {label:l,input:s};}
function countReferences(id:string){let n=0;const scan=(v:unknown)=>{if(v&&typeof v==='object'&&!Array.isArray(v)&&(v as Selection).kind==='preset'&&(v as {id:string}).id===id)n++;};scan(data.defaultProfile);for(const [k,v]of Object.entries(data))if(k.startsWith('siteProfile:'))scan(v);else if(k.startsWith('pathRules:'))for(const r of rules(v))scan(r.selection);return n;}
async function render(){
 const id=++revision;data=(await send({type:'dark:preferences'})).data;if(id!==revision)return;
 const defaultSelection=selection(data.defaultProfile,false);defaults.replaceChildren();for(const [v,t]of choices(false)){const o=document.createElement('option');o.value=v;o.textContent=t;defaults.append(o);}defaults.value=key(defaultSelection);
 const hosts=new Set(Object.keys(siteModes(data.siteModes)));for(const k of Object.keys(data))if(/^(siteMode:|siteProfile:|pathRules:)/.test(k))hosts.add(k.slice(k.indexOf(':')+1));const rows=document.createDocumentFragment();
 for(const h of [...hosts].sort()){
  if(!h.includes(search.value.trim().toLowerCase()))continue;const article=document.createElement('article');article.className='site';article.dataset.host=h;const heading=document.createElement('h2');heading.textContent=h;article.append(heading);
  const controls=document.createElement('div');controls.className='site-controls';const m=control('사이트 모드',[['auto','자동'],['preserve','원본 유지'],['force','강제 다크']],mode(data['siteMode:'+h]));const old=selection(data['siteProfile:'+h]),p=control('프리셋',choices(),key(old));
  const save=async()=>{const s=pick(p.input.value,old);await send({type:'dark:save',host:h,mode:m.input.value,selection:s});report(h+' 설정을 저장했습니다.');};m.input.onchange=p.input.onchange=()=>{void save().catch(e=>{report(e);void render();});};
  controls.append(m.label,p.label,button('기본값으로',async()=>{if(!confirm(h+'의 모드·프리셋·경로 예외를 초기화할까요?'))return;await send({type:'dark:reset',host:h});report('초기화했습니다. 사이트 권한은 유지됩니다.');}));article.append(controls);
  for(const r of rules(data['pathRules:'+h])){const row=document.createElement('div');row.className='site-controls';const label=document.createElement('code');label.textContent=r.origin+r.path+(r.match==='prefix'?' / 하위 경로':' / 정확히');const rm=control('모드',[['auto','자동'],['preserve','원본'],['force','강제 다크']],r.mode),rp=control('프리셋',choices(),key(r.selection));rm.input.onchange=rp.input.onchange=()=>{void send({type:'dark:rule-save',rule:{...r,mode:rm.input.value,selection:pick(rp.input.value,r.selection)}}).catch(report);};row.append(label,rm.label,rp.label,button('삭제',async()=>{await send({type:'dark:rule-remove',rule:r});}));article.append(row);}
  rows.append(article);
 }
 sites.replaceChildren(rows);if(!sites.childNodes.length)sites.textContent='표시할 사이트 설정이 없습니다.';
 const list=el('presets-list');list.replaceChildren();for(const p of presets(data.customPresets)){
  const a=document.createElement('article'),title=document.createElement('h2'),note=document.createElement('p');title.textContent=p.name+' · '+p.brightness+'%';note.className='note';note.textContent='참조 '+countReferences(p.id)+'개';
  a.append(title,note,button('수정',async()=>{const name=prompt('이름',p.name);if(name===null)return;const n=prompt('밝기 70~120',String(p.brightness));if(n===null)return;if(!confirm('참조 '+countReferences(p.id)+'개의 화면 설정에 반영할까요?'))return;await send({type:'dark:preset-save',preset:{...p,name,brightness:Number(n)}});}),button('복제',async()=>{await send({type:'dark:preset-save',preset:{...p,id:crypto.randomUUID(),name:(p.name+' 복사').slice(0,30)}});}),button('삭제',async()=>{if(!confirm('참조 '+countReferences(p.id)+'개는 현재 밝기 값으로 유지하고 프리셋을 삭제할까요?'))return;await send({type:'dark:preset-delete',id:p.id});}));list.append(a);
 }
}
search.oninput=()=>{void render().catch(report);};defaults.onchange=()=>{try{const s=pick(defaults.value,selection(data.defaultProfile,false));void send({type:'dark:default-profile',selection:s}).then(()=>report('기본 프리셋을 저장했습니다.')).catch(report);}catch(e){report(e);void render();}};
el('preset-create').onclick=()=>{const name=prompt('프리셋 이름 (1~30자)');if(!name)return;const n=prompt('밝기 70~120','100');if(n===null)return;void send({type:'dark:preset-save',preset:{id:crypto.randomUUID(),name,brightness:Number(n)}}).catch(report);};
document.querySelectorAll<HTMLButtonElement>('[data-panel]').forEach(b=>b.onclick=()=>{document.querySelectorAll<HTMLButtonElement>('[data-panel]').forEach(x=>{const selected=x===b;x.setAttribute('aria-selected',String(selected));el(x.dataset.panel!).hidden=!selected;});});
el('export').onclick=()=>{void send({type:'dark:backup-export'}).then(r=>{const a=document.createElement('a'),url=URL.createObjectURL(new Blob([JSON.stringify(r.backup,null,2)],{type:'application/json'}));a.href=url;a.download='dark-settings.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}).catch(report);};
function invalidate(){importRevision='';el<HTMLButtonElement>('confirm-import').disabled=true;el('import-summary').textContent='';}
el<HTMLInputElement>('import-file').onchange=()=>{invalidate();backup=undefined;const f=el<HTMLInputElement>('import-file').files?.[0];if(!f)return;if(f.size>1048576){report('파일은 1MiB 이하여야 합니다.');return;}void f.text().then(t=>{backup=JSON.parse(t);report('파일을 읽었습니다. 미리보기를 확인하세요.');}).catch(report);};
el('strategy').onchange=el('overwrite').onchange=invalidate;
const importMessage=()=>({backup,strategy:el<HTMLSelectElement>('strategy').value,overwrite:el<HTMLInputElement>('overwrite').checked});
el('preview-import').onclick=()=>{void send({type:'dark:backup-preview',...importMessage()}).then(r=>{importRevision=r.revision;el('import-summary').textContent='설정 항목 추가 '+r.added+' · 변경 '+r.changed+' · 삭제 '+r.removed+' (모드·프리셋·경로 저장 단위)';el<HTMLButtonElement>('confirm-import').disabled=false;}).catch(report);};
el('confirm-import').onclick=()=>{void send({type:'dark:backup-import',...importMessage(),revision:importRevision}).then(()=>{invalidate();report('가져왔습니다. 사이트 권한은 바뀌지 않았습니다.');}).catch(report);};
el('undo-import').onclick=()=>{if(!confirm('직전 가져오기 전의 설정으로 복구할까요?'))return;void send({type:'dark:backup-undo'}).then(()=>report('직전 가져오기를 취소했습니다.')).catch(report);};
chrome.storage.onChanged.addListener((_c,area)=>{if(area==='local'){invalidate();void render().catch(report);}});void render().catch(report);
