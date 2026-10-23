let queue=Promise.resolve();
async function sync() {
 const {origins=[]}=await chrome.permissions.getAll();
 const matches=origins.filter(origin=>/^https?:\/\//.test(origin));
 const existing=await chrome.scripting.getRegisteredContentScripts();
 const ours=existing.filter(script=>script.id==='dark-sites');
 if(ours.length) await chrome.scripting.unregisterContentScripts({ids:['dark-sites']});
 if(matches.length)await chrome.scripting.registerContentScripts([{id:'dark-sites',matches,js:['content.js'],runAt:'document_idle',allFrames:false,persistAcrossSessions:true}]);
}
function reconcile(){queue=queue.catch(()=>{}).then(sync);return queue;}
chrome.runtime.onInstalled.addListener(()=>{void reconcile();});
chrome.runtime.onStartup.addListener(()=>{void reconcile();});
chrome.permissions.onAdded.addListener(()=>{void reconcile();});
chrome.permissions.onRemoved.addListener(removed=>{
 void reconcile();
 void chrome.tabs.query({}).then(async tabs=>{
  for(const tab of tabs) {
   if(!tab.id)continue;
   // Even when revoked tab URLs are unavailable, try cleanup in existing content scripts.
   try{await chrome.tabs.sendMessage(tab.id,{type:'dark:stop',origins:removed.origins??[]});}catch{}
  }
 });
});
chrome.runtime.onMessage.addListener((message,_sender,respond)=>{
 if(message?.type!=='dark:activate')return;
 void (async()=>{
  const tab=await chrome.tabs.get(message.tabId);
  if(!tab.id||!tab.url)throw Error('탭을 찾을 수 없습니다.');
  const url=new URL(tab.url);
  if(!['https:','http:'].includes(url.protocol))throw Error('지원하지 않는 페이지입니다.');
  if(!await chrome.permissions.contains({origins:[url.origin+'/*']}))throw Error('사이트 권한이 필요합니다.');
  await reconcile();
  await chrome.scripting.executeScript({target:{tabId:tab.id},files:['content.js']});
  await chrome.tabs.sendMessage(tab.id,{type:'dark:resume'});
  return {ok:true};
 })().then(respond,error=>respond({error:String(error)}));
 return true;
});

