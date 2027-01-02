import {mode,siteModes,type Mode} from './policy';
import {STANDARD_BRIGHTNESS,SOFT_BRIGHTNESS} from './brightness';
export type ActivationMode='always'|'system';
export function activationMode(v:unknown):ActivationMode{if(v==null||v==='always')return 'always';if(v==='system')return 'system';throw Error('잘못된 활성 조건');}
export interface PolicySource{modeSource:'default'|'host'|'path';brightnessSource:'default'|'host'|'path';selection:Selection;rule?:Rule}
export interface Tuning{contrast:number;sepia:number;logos:boolean}
export const defaultTuning:Tuning={contrast:100,sepia:0,logos:true};
export type Selection={kind:'builtin';id:'standard'|'soft'}|{kind:'preset';id:string}|{kind:'custom';brightness:number}|{kind:'inherit'};
export interface Preset{id:string;name:string;brightness:number}
export interface Rule{origin:string;path:string;match:'exact'|'prefix';mode:Mode;selection:Selection}
export type Data=Record<string,unknown>;
export const standard:Selection={kind:'builtin',id:'standard'};
function object(v:unknown):Data{if(!v||typeof v!=='object'||Array.isArray(v))throw Error('객체 형식이 필요합니다.');return v as Data;}
function fields(v:Data,keys:string[]){if(Object.keys(v).some(k=>!keys.includes(k)))throw Error('알 수 없는 설정 필드');}
export function brightness(v:unknown){if(typeof v!=='number'||!Number.isInteger(v)||v<70||v>120)throw Error('밝기는 70~120 정수여야 합니다.');return v;}
export function tuning(v:unknown):Tuning{
 if(v==null)return defaultTuning;const t=object(v);fields(t,['contrast','sepia','logos']);
 const within=(n:unknown,min:number,max:number)=>typeof n==='number'&&Number.isInteger(n)&&n>=min&&n<=max;
 if(!within(t.contrast,80,130)||!within(t.sepia,0,60)||typeof t.logos!=='boolean')throw Error('대비는 80~130, 색온도는 0~60 정수여야 합니다.');
 return {contrast:t.contrast as number,sepia:t.sepia as number,logos:t.logos};
}
function safeTuning(v:unknown){try{return tuning(v);}catch{return defaultTuning;}}
export function host(v:unknown){if(typeof v!=='string'||v.length>253||!v||new URL('https://'+v).hostname!==v||new URL('https://'+v).host!==v)throw Error('잘못된 호스트');return v;}
export function selection(v:unknown,inherit=true):Selection{
 if(v==='standard'||v==='soft')return {kind:'builtin',id:v};
 if(v==null||v==='inherit'){if(inherit)return {kind:'inherit'};return standard;}
 const s=object(v);
 if(s.kind==='builtin'&&(s.id==='standard'||s.id==='soft')){fields(s,['kind','id']);return {kind:'builtin',id:s.id};}
 if(s.kind==='custom'){fields(s,['kind','brightness']);return {kind:'custom',brightness:brightness(s.brightness)};}
 if(s.kind==='preset'&&typeof s.id==='string'&&/^[a-zA-Z0-9_-]{1,64}$/.test(s.id)){fields(s,['kind','id']);return {kind:'preset',id:s.id};}
 if(s.kind==='inherit'&&inherit){fields(s,['kind']);return {kind:'inherit'};}
 throw Error('잘못된 프리셋 선택');
}
export function presets(v:unknown):Preset[]{
 if(v==null)return [];if(!Array.isArray(v)||v.length>20)throw Error('사용자 프리셋은 최대 20개입니다.');
 const ids=new Set<string>();return v.map(raw=>{const p=object(raw);fields(p,['id','name','brightness']);
  if(typeof p.id!=='string'||!/^[a-zA-Z0-9_-]{1,64}$/.test(p.id)||ids.has(p.id)||typeof p.name!=='string'||!p.name.trim()||p.name.trim().length>30)throw Error('잘못된 프리셋 또는 중복 ID');
  ids.add(p.id);return {id:p.id,name:p.name.trim(),brightness:brightness(p.brightness)};});
}
export function rule(v:unknown):Rule{
 const r=object(v);fields(r,['origin','path','match','mode','selection']);
 if(typeof r.origin!=='string')throw Error('잘못된 origin');const u=new URL(r.origin);
 if(!['http:','https:'].includes(u.protocol)||u.origin!==r.origin||typeof r.path!=='string'||r.path.length>2048||!r.path.startsWith('/')||new URL(r.path,u.origin).origin!==u.origin||new URL(r.path,u.origin).pathname!==r.path)throw Error('query/hash 없는 정규 경로가 필요합니다.');
 if(!['auto','preserve','force'].includes(String(r.mode))||!['exact','prefix'].includes(String(r.match)))throw Error('잘못된 경로 규칙');
 return {origin:u.origin,path:r.match==='prefix'&&r.path!=='/'?r.path.replace(/\/+$/,''):r.path,match:r.match as Rule['match'],mode:r.mode as Mode,selection:selection(r.selection)};
}
export const ruleKey=(r:Rule)=>r.origin+'|'+r.match+'|'+r.path;
export function rules(v:unknown):Rule[]{if(v==null)return [];if(!Array.isArray(v)||v.length>100)throw Error('호스트당 경로 규칙은 최대 100개입니다.');const seen=new Set<string>();return v.map(raw=>{const r=rule(raw),key=ruleKey(r);if(seen.has(key))throw Error('중복 경로 규칙');seen.add(key);return r;});}
function safeSelection(v:unknown,inherit=true){try{return selection(v,inherit);}catch{return standard;}}
export function resolve(data:Data,url:URL){
 if(typeof data.schemaVersion==='number'&&data.schemaVersion>4)throw Error('지원하지 않는 설정 버전');
 const list=presets(data.customPresets),site=safeSelection(data['siteProfile:'+url.hostname]);
 const matches=rules(data['pathRules:'+url.hostname]).filter(r=>r.origin===url.origin&&(r.match==='exact'?url.pathname===r.path:r.path==='/'||url.pathname===r.path||url.pathname.startsWith(r.path+'/'))).sort((a,b)=>Number(b.match==='exact')-Number(a.match==='exact')||b.path.length-a.path.length);
 const selected=matches[0];let picked=selected?.selection??site,brightnessSource:PolicySource['brightnessSource']=selected?'path':'host';
 if(picked.kind==='inherit'){picked=site;brightnessSource='host';}if(picked.kind==='inherit'){picked=safeSelection(data.defaultProfile,false);brightnessSource='default';}
 const missing=picked.kind==='preset'&&!list.some(p=>p.id===picked.id);
 const value=picked.kind==='custom'?picked.brightness:picked.kind==='preset'?list.find(p=>p.id===picked.id)?.brightness??STANDARD_BRIGHTNESS:picked.kind==='builtin'&&picked.id==='soft'?SOFT_BRIGHTNESS:STANDARD_BRIGHTNESS;
 const modeSource:PolicySource['modeSource']=selected?'path':data['siteMode:'+url.hostname]!==undefined||siteModes(data.siteModes)[url.hostname]!==undefined?'host':'default';
 return {mode:selected?.mode??mode(data['siteMode:'+url.hostname]??siteModes(data.siteModes)[url.hostname]),profile:value===SOFT_BRIGHTNESS?'soft' as const:'standard' as const,brightness:value,selection:picked,scope:selected?.match??'site',rule:selected,missing,tuning:safeTuning(data.tuning),activationMode:activationMode(data.activationMode),source:{modeSource,brightnessSource,selection:picked,rule:selected} as PolicySource};
}
export function settingsSnapshot(data:Data):Data{
 const result:Data={schemaVersion:4,activationMode:activationMode(data.activationMode),tuning:safeTuning(data.tuning),defaultProfile:selection(data.defaultProfile,false),customPresets:presets(data.customPresets)};
 for(const [key,value]of Object.entries(data))if(/^(siteMode:|siteProfile:|pathRules:)/.test(key))result[key]=value;
 for(const [h,m]of Object.entries(siteModes(data.siteModes)))if(!Object.hasOwn(result,'siteMode:'+h))result['siteMode:'+host(h)]=mode(m);
 return result;
}
export function settingsRevision(data:Data){
 const stable=(v:unknown):unknown=>Array.isArray(v)?v.map(stable):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b)).map(([k,x])=>[k,stable(x)])):v;
 return JSON.stringify(stable(settingsSnapshot(data)));
}
export function exportBackup(data:Data){const d=settingsSnapshot(data);return {format:'dark-settings',formatVersion:3,exportedAt:new Date().toISOString(),activationMode:d.activationMode,tuning:d.tuning,defaultProfile:d.defaultProfile,customPresets:d.customPresets,sites:Object.keys(d).filter(k=>k.startsWith('siteMode:')||k.startsWith('siteProfile:')).map(k=>k.split(':').slice(1).join(':')).filter((v,i,a)=>a.indexOf(v)===i).sort().map(h=>({host:h,mode:mode(d['siteMode:'+h]),selection:selection(d['siteProfile:'+h])})),pathRules:Object.entries(d).filter(([k])=>k.startsWith('pathRules:')).flatMap(([,v])=>rules(v))};}
export function importBackup(raw:unknown):Data{
 const b=object(raw);fields(b,['format','formatVersion','exportedAt','defaultProfile','customPresets','sites','pathRules',...(b.formatVersion===2||b.formatVersion===3?['activationMode']:[]),...(b.formatVersion===3?['tuning']:[])]);
 if(new TextEncoder().encode(JSON.stringify(b)).length>1048576||b.format!=='dark-settings'||![1,2,3].includes(Number(b.formatVersion))||typeof b.formatVersion!=='number'||!Array.isArray(b.sites)||b.sites.length>1000||!Array.isArray(b.pathRules)||b.pathRules.length>1000)throw Error('지원하지 않거나 너무 큰 백업');
 if(b.formatVersion===3&&b.tuning==null)throw Error('화면 조절 값 누락');
 if(b.formatVersion!==1&&!['always','system'].includes(String(b.activationMode)))throw Error('활성 조건 누락');
 const list=presets(b.customPresets),result:Data={schemaVersion:4,activationMode:b.formatVersion===1?'always':activationMode(b.activationMode),tuning:tuning(b.tuning),defaultProfile:selection(b.defaultProfile,false),customPresets:list},seen=new Set<string>();
 const check=(s:Selection)=>{if(s.kind==='preset'&&!list.some(p=>p.id===s.id))throw Error('프리셋 참조가 없습니다.');return s;};check(result.defaultProfile as Selection);
 for(const rawSite of b.sites){const s=object(rawSite);fields(s,['host','mode','selection']);const h=host(s.host);if(seen.has(h)||!['auto','preserve','force'].includes(String(s.mode)))throw Error('중복 사이트 또는 잘못된 모드');seen.add(h);result['siteMode:'+h]=s.mode;result['siteProfile:'+h]=check(selection(s.selection));}
 for(const rawRule of b.pathRules){const r=rule(rawRule),key='pathRules:'+new URL(r.origin).hostname;check(r.selection);const a=(result[key]??[]) as Rule[];a.push(r);result[key]=rules(a);}
 return result;
}
export function replacement(current:Data,next:Data):Data{
 const values:Data={...next,siteModes:{}};
 for(const key of Object.keys(current))if(/^(siteMode:|siteProfile:|pathRules:)/.test(key)&&!Object.hasOwn(next,key))values[key]=key.startsWith('siteMode:')?'auto':key.startsWith('pathRules:')?[]:null;
 return values;
}
export function mergeSettings(current:Data,incoming:Data,overwrite=false):Data{
 const a=settingsSnapshot(current),b=structuredClone(incoming),existing=presets(a.customPresets),added=presets(b.customPresets),mapping=new Map<string,string>();
 for(const p of added){const same=existing.find(q=>q.id===p.id);if(same&&(same.name!==p.name||same.brightness!==p.brightness))mapping.set(p.id,existing.find(q=>q.name===p.name&&q.brightness===p.brightness)?.id??crypto.randomUUID());}
 function remap(s:Selection){return s.kind==='preset'&&mapping.has(s.id)?{...s,id:mapping.get(s.id)!}:s;}
 b.defaultProfile=remap(selection(b.defaultProfile,false));
 for(const key of Object.keys(b))if(key.startsWith('siteProfile:'))b[key]=remap(selection(b[key]));else if(key.startsWith('pathRules:'))b[key]=rules(b[key]).map(r=>({...r,selection:remap(r.selection)}));
 const merged:Data={...a};for(const [k,v]of Object.entries(b)){
  if(k==='customPresets'||k==='schemaVersion')continue;
  if(k.startsWith('pathRules:')){const map=new Map(rules(a[k]).map(r=>[ruleKey(r),r]));for(const r of rules(v))if(overwrite||!map.has(ruleKey(r)))map.set(ruleKey(r),r);merged[k]=rules([...map.values()]);}
  else if(overwrite||!Object.hasOwn(a,k))merged[k]=v;
 }
 merged.customPresets=presets([...existing,...added.map(p=>({...p,id:mapping.get(p.id)??p.id})).filter(p=>!existing.some(q=>q.id===p.id))]);
 importBackup(exportBackup(merged));return merged;
}
