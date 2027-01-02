import {test} from 'node:test';import assert from 'node:assert/strict';
import {displayBrightness,engineBrightness} from '../dist/brightness.mjs';
import {resolve,settingsSnapshot,exportBackup,importBackup,mergeSettings,replacement} from '../dist/preferences.mjs';
import {presentation} from '../dist/presentation.mjs';
import {DocumentConnection} from '../dist/connection.mjs';
const url=new URL('https://example.com/docs/article');
test('V5 relative units are bijective and default 100 is engine 90',()=>{
 for(let e=70;e<=120;e++)assert.equal(engineBrightness(displayBrightness(e)),e);
 for(const v of [79,131,99.5,NaN])assert.throws(()=>engineBrightness(v));
 assert.equal(resolve({},url).brightness,90);assert.equal(displayBrightness(resolve({},url).brightness),100);
 assert.equal(resolve({defaultProfile:'soft'},url).brightness,85);
 for(const e of [70,90,100,120]){const data={'siteProfile:example.com':{kind:'custom',brightness:e}};assert.equal(resolve(data,url).brightness,e);assert.equal(resolve(importBackup(exportBackup(data)),url).brightness,e);}
});
test('mode and brightness provenance resolve independently with equal-valued rule changes',()=>{
 const r={origin:url.origin,path:'/docs',match:'prefix',mode:'preserve',selection:{kind:'inherit'}};
 const data={'siteMode:example.com':'force','siteProfile:example.com':{kind:'custom',brightness:100},'pathRules:example.com':[r]};
 const a=resolve(data,url);assert.equal(a.mode,'preserve');assert.equal(a.source.modeSource,'path');assert.equal(a.source.brightnessSource,'host');assert.equal(a.source.rule.path,'/docs');
 const b=resolve({...data,'pathRules:example.com':[{...r,path:'/docs/article',match:'exact'}]},url);assert.equal(b.brightness,a.brightness);assert.notDeepEqual(b.source,a.source);
});
test('V4 backup v1 defaults activation to always, current roundtrip and merge preserve choice',()=>{
 const v1={format:'dark-settings',formatVersion:1,defaultProfile:'standard',customPresets:[],sites:[{host:'example.com',mode:'force',selection:{kind:'custom',brightness:100}}],pathRules:[]};
 const imported=importBackup(v1);assert.equal(imported.activationMode,'always');assert.equal(imported.schemaVersion,4);assert.equal(resolve(imported,url).brightness,100);
 const v2=exportBackup({...imported,activationMode:'system'});assert.equal(v2.formatVersion,3);assert.equal(importBackup(v2).activationMode,'system');
 assert.equal(mergeSettings({activationMode:'system'},imported).activationMode,'system');assert.equal(mergeSettings({activationMode:'system'},imported,true).activationMode,'always');
 assert.equal(replacement(imported,importBackup(v2)).activationMode,'system');assert.equal(settingsSnapshot({}).activationMode,'always');
 assert.throws(()=>importBackup({...v2,activationMode:'invalid'}));assert.throws(()=>importBackup({...v2,activationMode:undefined}));assert.throws(()=>importBackup({...v2,formatVersion:4}));
});
test('system preservation does not present itself as native AUTO',()=>{
 assert.equal(presentation({state:'BYPASSED',reason:'',reasonCode:'SYSTEM_LIGHT'}).token,'OFF');
 assert.notEqual(presentation({state:'BYPASSED',reason:'',reasonCode:'SYSTEM_UNKNOWN'}).token,'AUTO');
});
test('document connection retries at most three times and never asks for permission',async()=>{
 const previous=globalThis.chrome;let attempts=0;
 try{globalThis.chrome={runtime:{sendMessage:async m=>{assert.equal(m.type,'dark:activate');attempts++;throw Error('temporarily disconnected');}}};let failure='';const c=new DocumentConnection(1,undefined,()=>{},m=>failure=m);await c.start();assert.equal(attempts,3);assert.ok(failure.includes('연결'));await c.start();assert.equal(attempts,3);c.close();}
 finally{globalThis.chrome=previous;}
});
test('successful ports reconnect only within the same three-attempt budget',async()=>{
 const previous=globalThis.chrome;const ports=[];let attempts=0,failure='';
 const {buildRevision}=JSON.parse(await (await import('node:fs/promises')).readFile('dist/build-info.json','utf8'));
 const snapshot={version:'0.5.0',buildRevision,documentToken:'one',stateVersion:1,page:{origin:'https://example.com',path:'/docs',host:'example.com'}};
 try{
  globalThis.chrome={
   runtime:{sendMessage:async()=>{attempts++;return {ok:true};},getManifest:()=>({version:'0.5.0'})},
   tabs:{sendMessage:async()=>snapshot,connect:()=>{
    const p={callbacks:[],onMessage:{addListener(){}},onDisconnect:{addListener(fn){p.callbacks.push(fn);}},disconnect(){}};
    ports.push(p);return p;
   }}
  };
  const c=new DocumentConnection(1,undefined,()=>{},m=>failure=m);await c.start();ports[0].callbacks.forEach(fn=>fn());
  for(let i=0;i<30&&ports.length<2;i++)await new Promise(r=>setTimeout(r,20));assert.equal(ports.length,2);
  ports[1].callbacks.forEach(fn=>fn());for(let i=0;i<70&&ports.length<3;i++)await new Promise(r=>setTimeout(r,20));assert.equal(ports.length,3);
  ports[2].callbacks.forEach(fn=>fn());await new Promise(r=>setTimeout(r,100));assert.equal(attempts,3);assert.ok(failure.includes('다시 연결'));c.close();
 }finally{globalThis.chrome=previous;}
});
