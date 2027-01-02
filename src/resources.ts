// Only resources declared by the sender document or its stylesheets may cross origins.
class ResourcePermissionError extends Error {constructor(readonly origin:string){super('Resource permission required');}}
const graphs=new Map<string,Set<string>>();
const counts=new Map<string,number>();
const IMAGE_LIMIT=2*1024*1024,CSS_LIMIT=8*1024*1024;
function references(css:string,base:string){
 const found:string[]=[];
 for(const match of css.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)|@import\s+["']([^"']+)["']/gi)){
  try{found.push(new URL((match[1]??match[2]).trim(),base).href);if(found.length>=4096)break;}catch{/* Invalid CSS URL. */}
 }return found;
}
chrome.tabs.onRemoved.addListener(id=>{for(const key of graphs.keys())if(key.startsWith(id+':'))graphs.delete(key);});
chrome.tabs.onUpdated.addListener((id,change)=>{if(change.status==='loading')for(const key of graphs.keys())if(key.startsWith(id+':'))graphs.delete(key);});
chrome.runtime.onConnect.addListener(port=>{
 if(port.name!=='dark:resource')return;
 const sender=port.sender,controller=new AbortController();let used=false;
 const timer=setTimeout(()=>controller.abort(),5000);
 port.onDisconnect.addListener(()=>{clearTimeout(timer);controller.abort();});
 port.onMessage.addListener(message=>{
  if(used)return;used=true;
  void(async()=>{
   if(sender?.id!==chrome.runtime.id||sender.tab?.id===undefined||!sender.documentId||!sender.url)throw Error('Invalid resource sender');
   const url=new URL(message.url),page=new URL(sender.url),key=sender.tab.id+':'+sender.documentId;
   if(!['http:','https:'].includes(url.protocol)||url.username||url.password||!['http:','https:'].includes(page.protocol)||page.protocol==='https:'&&url.protocol!=='https:')throw Error('Unsupported resource');
   if(!await chrome.permissions.contains({origins:[page.origin+'/*']}))throw Error('Page permission required');
   if((counts.get(key)??0)>=16)throw Error('Resource concurrency limit');
   counts.set(key,(counts.get(key)??0)+1);
   try{
    const allowed=graphs.get(key)??new Set<string>();graphs.set(key,allowed);
    if(!allowed.has(url.href)){
     const results=await chrome.scripting.executeScript({target:{tabId:sender.tab.id,documentIds:[sender.documentId]},args:[url.href],func:(wanted:string)=>{
      if([...document.querySelectorAll<HTMLLinkElement>('link[rel~=stylesheet]')].some(x=>x.href===wanted))return true;
      if([...document.images].some(x=>x.currentSrc===wanted||x.src===wanted))return true;
      function contains(css:string,base:string){for(const match of css.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)|@import\s+["']([^"']+)["']/gi)){try{if(new URL((match[1]??match[2]).trim(),base).href===wanted)return true;}catch{}}return false;}
      for(const sheet of document.styleSheets){if(sheet.ownerNode instanceof Element&&sheet.ownerNode.classList.contains('darkreader'))continue;try{if([...sheet.cssRules].some(r=>contains(r.cssText,sheet.href??document.baseURI)))return true;}catch{/* Cross-origin CSSOM is unreadable. */}}
      // Resources in unreadable CSS can still be verified against rendered declarations.
      const elements=document.querySelectorAll('*');
      for(let i=0;i<Math.min(elements.length,10000);i++)for(const pseudo of [null,'::before','::after']){
       const style=getComputedStyle(elements[i],pseudo);
       if(contains(style.backgroundImage+' '+style.maskImage+' '+style.listStyleImage+' '+style.content,document.baseURI))return true;
      }
      return false;
     }});
     if(results[0]?.documentId!==sender.documentId||results[0].result!==true)throw Error('Resource is not declared by the document');
     allowed.add(url.href);
    }
    if(!allowed.has(url.href))throw Error('Resource is not declared by the document');
    if(!await chrome.permissions.contains({origins:[url.origin+'/*']}))throw new ResourcePermissionError(url.origin+'/*');
    if(controller.signal.aborted)throw Error('Resource cancelled');
    const response=await fetch(url.href,{signal:controller.signal,credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'});
    const type=response.headers.get('content-type')??'';
    if(!response.ok||!/^\s*(text\/css|image\/)/i.test(type))throw Error('Unsupported resource response');
    const limit=/^\s*text\/css/i.test(type)?CSS_LIMIT:IMAGE_LIMIT;
    if(Number(response.headers.get('content-length'))>limit)throw Error('Resource too large');
    const reader=response.body?.getReader();if(!reader)throw Error('Empty resource');
    const chunks:Uint8Array[]=[];let size=0;
    for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>limit){await reader.cancel();throw Error('Resource too large');}chunks.push(value);}
    if(controller.signal.aborted)throw Error('Resource cancelled');
    const body=new Uint8Array(size);let offset=0;for(const chunk of chunks){body.set(chunk,offset);offset+=chunk.length;}
    if(/^\s*text\/css/i.test(type)){for(const ref of references(new TextDecoder().decode(body),url.href))allowed.add(ref);}
    // Keep a bounded, document-scoped dependency graph; never persist resource URLs.
    while(allowed.size>4096)allowed.delete(allowed.values().next().value!);
    let binary='';for(let i=0;i<body.length;i+=8192)binary+=String.fromCharCode(...body.subarray(i,i+8192));
    return {body:btoa(binary),type};
   }finally{const next=(counts.get(key)??1)-1;if(next)counts.set(key,next);else counts.delete(key);}
  })().then(result=>{try{port.postMessage(result);}catch{}},error=>{try{port.postMessage({error:'External resource unavailable',permissionOrigin:error instanceof ResourcePermissionError?error.origin:undefined});}catch{}}).finally(()=>clearTimeout(timer));
 });
});
