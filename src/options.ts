import {mode,profile,siteModes} from './policy';
const sites=document.getElementById('sites')!,search=document.getElementById('search') as HTMLInputElement,defaults=document.getElementById('default-profile') as HTMLSelectElement,feedback=document.getElementById('feedback')!;
let revision=0;
async function send(message:object){const result=await chrome.runtime.sendMessage(message);if(result?.error)throw Error(result.error);}
function report(error:unknown){feedback.textContent=String(error);}
function select(label:string,choices:[string,string][],value:string){
 const container=document.createElement('label');container.append(label);
 const input=document.createElement('select');for(const [key,text]of choices){const option=document.createElement('option');option.value=key;option.textContent=text;input.append(option);}input.value=value;container.append(input);return {container,input};
}
async function render(){
 const id=++revision,data=await chrome.storage.local.get(null);if(id!==revision)return;
 if(typeof data.schemaVersion==='number'&&data.schemaVersion>2)throw Error('지원하지 않는 설정 버전');
 defaults.value=profile(data.defaultProfile);
 const hosts=new Set(Object.keys(siteModes(data.siteModes)));
 for(const key of Object.keys(data))if(key.startsWith('siteMode:')||key.startsWith('siteProfile:'))hosts.add(key.slice(key.indexOf(':')+1));
 const rows=document.createDocumentFragment();let count=0;
 for(const host of [...hosts].sort()){
  if(!host.includes(search.value.trim().toLowerCase()))continue;count++;
  const row=document.createElement('article');row.className='site';row.dataset.host=host;
  const title=document.createElement('h2');title.textContent=host;row.append(title);
  const controls=document.createElement('div');controls.className='site-controls';
  const m=select('サイトモード',[['auto','자동'],['preserve','원본 유지'],['force','강제 다크']],mode(data['siteMode:'+host]??siteModes(data.siteModes)[host]));
  const p=select('변환 프리셋',[['inherit','기본값 상속'],['standard','표준'],['soft','부드럽게']],data['siteProfile:'+host]==null?'inherit':profile(data['siteProfile:'+host]));
  async function save(){
   m.input.disabled=p.input.disabled=true;
   try{
    // Mode and preset are persisted together; inherit is represented by null.
    await send({type:'dark:save',host,mode:m.input.value,profile:p.input.value});
    feedback.textContent=host+' 설정을 저장했습니다.';
   }catch(error){report(error);}finally{m.input.disabled=p.input.disabled=false;}
  }
  m.input.addEventListener('change',()=>{void save();});p.input.addEventListener('change',()=>{void save();});
  const reset=document.createElement('button');reset.className='secondary';reset.textContent='기본값으로';
  reset.addEventListener('click',()=>{void send({type:'dark:reset',host}).then(async()=>{await render();feedback.textContent=host+' · 자동 모드와 기본 프리셋 상속으로 초기화했습니다. 사이트 권한은 유지됩니다.';}).catch(report);});
  controls.append(m.container,p.container,reset);row.append(controls);rows.append(row);
 }
 sites.replaceChildren(rows);
 if(!count){const empty=document.createElement('p');empty.className='note';empty.textContent='표시할 사이트 설정이 없습니다.';sites.append(empty);}
}
search.addEventListener('input',()=>{void render().catch(report);});
defaults.addEventListener('change',()=>{void send({type:'dark:default-profile',profile:defaults.value}).then(()=>{feedback.textContent='기본 프리셋을 저장했습니다.';}).catch(report);});
chrome.storage.onChanged.addListener((_changes,area)=>{if(area==='local')void render().catch(report);});
void render().catch(report);
