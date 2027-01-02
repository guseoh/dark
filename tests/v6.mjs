// Frames, logos, shared tuning, shortcuts, access list and the reworked settings page.
import {chromium} from 'playwright';import assert from 'node:assert/strict';import {createServer} from 'node:http';
import {mkdtemp,cp,readFile,writeFile,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import path from 'node:path';
const temp=await mkdtemp(path.join(tmpdir(),'dark-v6-')),extension=path.join(temp,'extension');await cp('dist',extension,{recursive:true});
const manifest=JSON.parse(await readFile(path.join(extension,'manifest.json'),'utf8'));manifest.host_permissions=['http://127.0.0.1/*'];await writeFile(path.join(extension,'manifest.json'),JSON.stringify(manifest));
const svg=(fill,background='')=>'<svg xmlns="http://www.w3.org/2000/svg" width="120" height="40">'+(background&&'<rect width="120" height="40" fill="'+background+'"/>')+'<text x="5" y="30" font-size="30" font-weight="bold" fill="'+fill+'">LOGO</text></svg>';
const images={'/dark.svg':svg('#111'),'/light.svg':svg('#eee'),'/solid.svg':svg('#111','#fff'),'/red.svg':svg('#d00')};
const page_=(body,dark)=>'<!doctype html><style>html,body{margin:0;min-height:100vh;background:'+(dark?'#202124':'#fff')+';color:'+(dark?'#eee':'#111')+'}p{margin:16px}iframe{border:0;width:500px;height:240px}</style><main><h1>Fixture</h1><p>First paragraph</p><p>Second paragraph</p><p>Third paragraph</p>'+body+'</main>';
let other;const server=createServer((request,response)=>{
 if(images[request.url]){response.setHeader('Content-Type','image/svg+xml');response.end(images[request.url]);return;}
 response.setHeader('Content-Type','text/html;charset=utf-8');
 response.end(request.url==='/frames'?page_('<iframe name="light" src="/inner"></iframe><iframe name="dark" src="/inner-dark"></iframe><iframe name="foreign" src="'+other+'/inner"></iframe><iframe name="editor" src="/editor"></iframe>')
  :request.url==='/editor'?page_('<script>document.designMode="on"</script>'):request.url==='/logos'?page_(Object.keys(images).map(src=>'<img src="'+src+'">').join('')+'<img id="foreign" src="'+other+'/dark.svg">'):page_('',request.url==='/inner-dark'));
});
await new Promise(resolve=>server.listen(0,resolve));const port=server.address().port,origin='http://127.0.0.1:'+port;other='http://localhost:'+port;
let context,worker,failed=0;const errors=[],opened=new Set();
async function record(name,run){try{await run();console.log('PASS '+name);}catch(error){failed++;console.log('FAIL '+name+'\n  '+String(error.stack).split('\n').slice(0,4).join('\n  '));}finally{for(const page of opened)await page.close();opened.clear();}}
const save=values=>worker.evaluate(async values=>{await chrome.storage.local.clear();await chrome.storage.local.set({schemaVersion:4,...values});},values);
const stored=key=>worker.evaluate(async key=>(await chrome.storage.local.get(key))[key],key);
async function open(url){const page=await context.newPage();opened.add(page);page.on('pageerror',error=>errors.push(error.message));await page.goto(url);await page.bringToFront();return page;}
async function until(read,expected,label){let value;for(let i=0;i<80;i++){value=await read();if(JSON.stringify(value)===JSON.stringify(expected))return;await new Promise(resolve=>setTimeout(resolve,100));}assert.deepEqual(value,expected,label);}
const background=frame=>frame.evaluate(()=>getComputedStyle(document.body).backgroundColor),converted='rgb(22, 23, 24)',white='rgb(255, 255, 255)';
const settings=async()=>{const page=await open(worker.url().replace('background.js','options.html'));await page.locator('#contrast-value').filter({hasText:'%'}).waitFor({state:'attached'});return page;};
try{
 context=await chromium.launchPersistentContext(path.join(temp,'profile'),{channel:'chromium',headless:true,args:['--disable-extensions-except='+extension,'--load-extension='+extension]});
 worker=context.serviceWorkers()[0]??await context.waitForEvent('serviceworker');
 for(let i=0;i<60&&await worker.evaluate(async()=>(await chrome.scripting.getRegisteredContentScripts()).length)<2;i++)await new Promise(resolve=>setTimeout(resolve,100));
 await record('light frames follow the page; dark, foreign and editor frames stay',async()=>{
  await save({});const page=await open(origin+'/frames'),colors=async()=>Object.fromEntries(await Promise.all(['light','dark','foreign','editor'].map(async name=>[name,await background(page.frame(name))])));
  const kept={dark:'rgb(32, 33, 36)',foreign:white,editor:white};
  await until(colors,{light:converted,...kept});assert.equal(await page.frame('editor').locator('.darkreader').count(),0);
  assert.equal(await page.frame('dark').locator('.darkreader').count(),0);
  await worker.evaluate(()=>chrome.storage.local.set({'siteMode:127.0.0.1':'preserve'}));await until(colors,{light:white,...kept});
  await worker.evaluate(()=>chrome.storage.local.set({'siteMode:127.0.0.1':'auto'}));await until(colors,{light:converted,...kept});
 });
 await record('only dark transparent logos are inverted and the original returns',async()=>{
  await save({});const page=await open(origin+'/logos'),marked=()=>page.evaluate(()=>[...document.images].filter(image=>image.hasAttribute('data-dark-logo')).map(image=>image.getAttribute('src')));
  await until(marked,['/dark.svg']);await page.waitForTimeout(2200);assert.deepEqual(await marked(),['/dark.svg']);assert.match(await page.locator('img[src="/dark.svg"]').evaluate(image=>getComputedStyle(image).filter),/invert\(1\)/);
  await page.evaluate(()=>{const image=new Image();image.src='/dark.svg?late';image.src='/dark.svg';image.id='late';document.querySelector('main').append(image);});await until(marked,['/dark.svg','/dark.svg']);
  assert.equal((await worker.evaluate(async()=>{const [tab]=await chrome.tabs.query({active:true});return (await chrome.tabs.sendMessage(tab.id,{type:'dark:status'},{frameId:0})).resourceOrigins;})).length,0);
  await worker.evaluate(()=>chrome.storage.local.set({tuning:{contrast:100,sepia:0,logos:false}}));await until(marked,[]);
  await worker.evaluate(()=>chrome.storage.local.set({tuning:{contrast:100,sepia:0,logos:true}}));await until(marked,['/dark.svg','/dark.svg']);
  await worker.evaluate(()=>chrome.storage.local.set({'siteMode:127.0.0.1':'preserve'}));await until(marked,[]);assert.equal(await page.locator('style.darkreader').count(),0);
 });
 await record('contrast and warmth change converted pages and reset',async()=>{
  await save({});const page=await open(origin+'/'),look=()=>page.evaluate(()=>getComputedStyle(document.body).backgroundColor+getComputedStyle(document.body).color);await until(()=>background(page),converted);const before=await look();
  const options=await settings();await options.click('[data-panel=presets-panel]');await options.locator('#sepia').fill('40');await until(()=>stored('tuning'),{contrast:100,sepia:40,logos:true});
  await page.bringToFront();for(let i=0;i<50&&await look()===before;i++)await page.waitForTimeout(100);assert.notEqual(await look(),before);
  await options.bringToFront();await options.click('#tuning-reset');await page.bringToFront();await until(look,before);
  const reply=await options.evaluate(()=>chrome.runtime.sendMessage({type:'dark:tuning',tuning:{contrast:500,sepia:0,logos:true}}));assert.match(reply.error,/80~130/);
 });
 await record('shortcuts toggle the original and the pause without touching settings',async()=>{
  await save({'siteMode:127.0.0.1':'force'});const page=await open(origin+'/');await until(()=>background(page),converted);const before=await worker.evaluate(()=>chrome.storage.local.get('siteMode:127.0.0.1'));
  const press=command=>worker.evaluate(async command=>{const [tab]=await chrome.tabs.query({active:true});chrome.commands.onCommand.dispatch(command,tab);},command);
  for(const command of ['toggle-original','toggle-pause']){await press(command);await until(()=>background(page),white,command);await press(command);await until(()=>background(page),converted,command);}
  assert.deepEqual(await worker.evaluate(()=>chrome.storage.local.get('siteMode:127.0.0.1')),before);
  const options=await settings();await options.click('[data-panel=shortcuts-panel]');await options.locator('#shortcuts').filter({hasText:'지정 안 함'}).waitFor();
 });
 await record('access list revokes one site and requests every site on click',async()=>{
  const options=await open('about:blank');await options.addInitScript(()=>{const origins=new Set(['https://velog.io/*']);globalThis.calls=[];
   chrome.permissions.getAll=async()=>({origins:[...origins]});chrome.permissions.request=async({origins:added})=>{calls.push(['request',navigator.userActivation.isActive]);added.forEach(o=>origins.add(o));return true;};chrome.permissions.remove=async({origins:gone})=>{calls.push(['remove',...gone]);gone.forEach(o=>origins.delete(o));chrome.permissions.onRemoved.dispatch({origins:gone});return true;};});
  await options.goto(worker.url().replace('background.js','options.html'));await options.click('[data-panel=access-panel]');
  await options.getByRole('button',{name:'https://velog.io 허용 해제'}).click();await options.locator('#access-list').filter({hasText:'허용한 사이트가 없습니다'}).waitFor();
  await options.click('#access-all');await options.locator('#access-all').filter({hasText:'모든 사이트 허용 해제'}).waitFor();await options.click('#access-all');await options.locator('#access-list').filter({hasText:'허용한 사이트가 없습니다'}).waitFor();
  assert.deepEqual(await options.evaluate(()=>calls),[['remove','https://velog.io/*'],['request',true],['remove','http://*/*','https://*/*']]);
 });
 await record('deleted path rule can be restored and messages stay visible',async()=>{
  const rule={origin:'https://example.com',path:'/docs',match:'prefix',mode:'preserve',selection:{kind:'inherit'}},sites=Object.fromEntries(Array.from({length:20},(_,i)=>['siteMode:site'+i+'.example','force']));
  await save({...sites,'pathRules:example.com':[rule]});const options=await settings(),row=options.locator('[data-rule-key]');await row.getByRole('button',{name:'삭제'}).click();await row.waitFor({state:'detached'});assert.deepEqual(await stored('pathRules:example.com'),[]);
  await options.click('#undo');await row.waitFor();assert.deepEqual(await stored('pathRules:example.com'),[rule]);
  await options.locator('[data-host="site9.example"] select').first().selectOption('auto');await options.locator('#feedback').filter({hasText:'site9.example'}).waitFor();
  assert.ok(await options.locator('#feedback').evaluate(e=>{const box=e.getBoundingClientRect();return box.top>=0&&box.bottom<=innerHeight;}));
 });
 await record('tabs work with arrow keys and name their panels',async()=>{
  const options=await settings();await options.focus('[data-panel=sites-panel]');await options.keyboard.press('ArrowRight');assert.equal(await options.evaluate(()=>document.activeElement.dataset.panel),'access-panel');assert.ok(await options.getByRole('tabpanel',{name:'권한'}).isVisible());
  await options.keyboard.press('Home');assert.equal(await options.evaluate(()=>document.activeElement.dataset.panel),'sites-panel');assert.equal(await options.locator('[role=tab][tabindex="0"]').count(),1);
 });
 await record('a rule can be saved for a parent folder',async()=>{
  await save({});const page=await open(origin+'/docs/spring/beans.html');await until(()=>background(page),converted);
  const ui=await context.newPage();opened.add(ui);await page.bringToFront();await ui.goto(worker.url().replace('background.js','popup.html'));await ui.locator('#status').filter({hasText:'적용 중'}).waitFor();const [options]=await Promise.all([context.waitForEvent('page'),ui.click('#settings')]);opened.add(options);
  await options.locator('#current-editor:not([disabled])').waitFor();await options.selectOption('#current-scope','prefix');
  assert.deepEqual(await options.locator('#current-prefix option').evaluateAll(list=>list.map(o=>o.value)),['/docs/spring/beans.html','/docs/spring','/docs','/']);
  await options.selectOption('#current-prefix','/docs');await options.selectOption('#current-mode','preserve');await options.click('#current-save');await until(()=>background(page),white);
  assert.deepEqual((await stored('pathRules:127.0.0.1')).map(rule=>[rule.path,rule.match,rule.mode]),[['/docs','prefix','preserve']]);
 });
 await record('no page errors',async()=>assert.deepEqual(errors,[]));
}finally{await context?.close();server.close();if(temp.startsWith(path.join(tmpdir(),'dark-v6-')))await rm(temp,{recursive:true,force:true});}
if(failed)process.exitCode=1;
