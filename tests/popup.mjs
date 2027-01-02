// Popup layout, wording and keyboard flow in an isolated Chromium.
import {chromium} from 'playwright';import assert from 'node:assert/strict';import {createServer} from 'node:http';
import {mkdtemp,cp,readFile,writeFile,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import path from 'node:path';
const temp=await mkdtemp(path.join(tmpdir(),'dark-popup-ui-')),extension=path.join(temp,'extension');await cp('dist',extension,{recursive:true});
const manifest=JSON.parse(await readFile(path.join(extension,'manifest.json'),'utf8'));manifest.host_permissions=['http://127.0.0.1/*'];await writeFile(path.join(extension,'manifest.json'),JSON.stringify(manifest));
const server=createServer((request,response)=>{const dark=request.url==='/dark';if(request.url==='/mixed'){response.setHeader('Content-Type','text/html;charset=utf-8');response.end('<!doctype html><style>body{margin:0;display:flex}div{width:50vw;height:100vh}</style><div style="background:#000;color:#fff">Dark side</div><div style="background:#fff;color:#000">Light side</div>');return;}response.setHeader('Content-Type','text/html;charset=utf-8');response.end('<!doctype html><style>html,body{margin:0;min-height:100vh;background:'+(dark?'#202124':'#fff')+';color:'+(dark?'#eee':'#111')+'}p{margin:24px}</style><main><h1>Popup fixture</h1><p>First paragraph</p><p>Second paragraph</p><p>Third paragraph</p></main>');});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port,errors=[],modeKey='siteMode:127.0.0.1',profileKey='siteProfile:127.0.0.1';let context,worker,failed=0,page,ui;
async function record(name,run){try{await run();console.log('PASS '+name);}catch(error){failed++;console.log('FAIL '+name+'\n  '+error.message);}finally{await ui?.close();await page?.close();ui=page=undefined;}}
const stored=key=>worker.evaluate(async key=>(await chrome.storage.local.get(key))[key],key);
// A tab URL without permission is only visible after a real toolbar click, so tests supply it.
async function popup(url,{settings={},paused=false,tabUrl}={}){
 await worker.evaluate(async({settings,paused})=>{await chrome.storage.session.set({paused});await chrome.storage.local.clear();await chrome.storage.local.set({schemaVersion:4,...settings});},{settings,paused});
 page=await context.newPage();await page.goto(url);ui=await context.newPage();ui.on('pageerror',error=>errors.push(error.message));await ui.setViewportSize({width:280,height:420});
 if(tabUrl)await ui.addInitScript(url=>{const query=chrome.tabs.query.bind(chrome.tabs);chrome.tabs.query=async filter=>(await query(filter)).map(tab=>({...tab,url}));},tabUrl);
 await page.bringToFront();await ui.goto(worker.url().replace('background.js','popup.html'));
}
const text=(id,value)=>ui.locator(id).filter({hasText:value}).waitFor({timeout:8000});
const fits=async()=>assert.deepEqual(await ui.evaluate(()=>[document.body.getBoundingClientRect().width,document.documentElement.scrollWidth]),[280,280]);
try{
 context=await chromium.launchPersistentContext(path.join(temp,'profile'),{channel:'chromium',headless:true,args:['--disable-extensions-except='+extension,'--load-extension='+extension]});
 worker=context.serviceWorkers()[0]??await context.waitForEvent('serviceworker');
 await record('each mode explains itself and leaves no progress text behind',async()=>{
  await popup(origin);await text('#status','다크 모드 적용 중');await text('#help','밝은 페이지만');
  await ui.click('[data-mode=preserve]');await text('#status','원본으로 표시 중');await text('#help','원래 색을 그대로');
  await ui.click('[data-mode=force]');await text('#status','강제 다크 적용 중');await text('#help','항상 어둡게');
  assert.equal(await ui.locator('#toast').textContent(),'');assert.equal(await stored(modeKey),'force');await fits();
 });
 await record('unusual states show their reason',async()=>{await popup(origin+'/dark');await text('#status','사이트 다크 모드 유지 중');await text('#help','이미 어두운 페이지');});
 await record('default button previews 100% and Enter saves it',async()=>{
  await popup(origin,{settings:{[profileKey]:{kind:'custom',brightness:105}}});await text('#status','다크 모드 적용 중');await text('#brightness-value','115%');
  await ui.click('#default');assert.equal(await ui.locator('#brightness-value').textContent(),'100%');assert.equal(await ui.locator('#default').isVisible(),false);
  assert.equal((await stored(profileKey)).brightness,105);assert.equal(await ui.evaluate(()=>document.activeElement.id),'brightness');
  await ui.keyboard.press('Enter');await ui.locator('#draft-actions').waitFor({state:'hidden'});assert.equal((await stored(profileKey)).brightness,90);assert.equal(await ui.evaluate(()=>document.activeElement.id),'brightness');
 });
 await record('cancel restores the value and keeps focus on the slider',async()=>{
  await popup(origin);await text('#status','다크 모드 적용 중');await ui.locator('#brightness').fill('120');await ui.click('#cancel');
  assert.equal(await ui.locator('#brightness-value').textContent(),'100%');assert.equal(await ui.evaluate(()=>document.activeElement.id),'brightness');assert.equal(await stored(profileKey),undefined);
 });
 await record('changing the mode keeps an unsaved brightness and its preview',async()=>{
  await popup(origin);await text('#status','다크 모드 적용 중');const color=()=>page.evaluate(()=>getComputedStyle(document.body).color),before=await color();
  await ui.locator('#brightness').fill('80');await text('#draft','적용해야 저장됩니다');await page.waitForTimeout(300);const preview=await color();assert.notEqual(preview,before);
  await ui.click('[data-mode=force]');await text('#status','강제 다크 적용 중');await page.waitForTimeout(400);
  assert.equal(await ui.locator('#brightness-value').textContent(),'80%');assert.equal(await color(),preview);assert.equal(await stored(profileKey),undefined);
  await ui.click('#apply');await ui.locator('#draft-actions').waitFor({state:'hidden'});assert.equal((await stored(profileKey)).brightness,70);assert.equal(await stored(modeKey),'force');await page.waitForTimeout(300);assert.equal(await color(),preview);
 });
 await record('held page can be checked again from the popup',async()=>{
  await popup(origin+'/mixed');await text('#status','보류');await ui.locator('#primary').filter({hasText:'다시 검사'}).waitFor();assert.equal(await ui.locator('#status').getAttribute('data-tone'),'action');
  await page.waitForTimeout(6000);const checks=()=>worker.evaluate(async url=>{const tab=(await chrome.tabs.query({})).find(tab=>tab.url===url);return (await chrome.tabs.sendMessage(tab.id,{type:'dark:status'})).metrics.checks;},page.url());
  const before=await checks();await ui.click('#primary');await page.waitForTimeout(1500);assert.ok(await checks()>before);await fits();
 });
 await record('controls stay hidden until the page answers',async()=>{const markup=await readFile('dist/popup.html','utf8');for(const id of ['modes','profiles'])assert.match(markup,new RegExp('id="'+id+'" hidden'));});
 await record('tabs without access carry no badge or permission warning',async()=>{
  const action=async url=>{page=await context.newPage();await page.goto(url);await page.bringToFront();await page.waitForTimeout(700);const result=await worker.evaluate(async()=>{const [tab]=await chrome.tabs.query({active:true});return [await chrome.action.getBadgeText({tabId:tab.id}),await chrome.action.getTitle({tabId:tab.id})];});await page.close();return result;};
  for(const url of ['chrome://version/',origin.replace('127.0.0.1','localhost')])assert.deepEqual(await action(url),['','Dark · 이 페이지에서 사용하지 않음']);
  assert.deepEqual(await action(origin+'/dark'),['','Dark · 사이트 다크 모드 유지 중']);
 });
 await record('missing permission offers one action instead of disabled controls',async()=>{
  await popup(origin.replace('127.0.0.1','localhost'),{tabUrl:'http://a-very-long-subdomain-name.example.com/'});await text('#status','권한이 필요합니다');await text('#help','허용하면');
  assert.equal(await ui.locator('#primary').textContent(),'이 사이트에서 켜기');assert.equal(await ui.locator('#modes').isVisible(),false);assert.equal(await ui.locator('#profiles').isVisible(),false);await fits();
 });
 await record('unsupported page shows no controls',async()=>{
  await popup('about:blank',{tabUrl:'chrome://version/'});await text('#status','변환할 수 없습니다');assert.equal(await ui.locator('fieldset:visible,#primary:visible').count(),0);assert.equal(await ui.locator('#host').textContent(),'Dark');
 });
 await record('paused session can be resumed',async()=>{await popup(origin,{paused:true});await text('#status','일시 중지됨');await ui.click('#primary');await text('#status','다크 모드 적용 중');assert.equal(await ui.locator('#primary').isVisible(),false);});
 await record('no popup errors',async()=>assert.deepEqual(errors,[]));
}finally{await context?.close();server.close();if(temp.startsWith(path.join(tmpdir(),'dark-popup-ui-')))await rm(temp,{recursive:true,force:true});}
if(failed)process.exitCode=1;
