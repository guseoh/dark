import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readPreferences} from '../dist/settings.mjs';
import {presentation} from '../dist/presentation.mjs';
import {decide,profile} from '../dist/policy.mjs';
test('canonical auto shadows legacy force; null profile inherits default',async()=>{
 const previous=globalThis.chrome;
 try{
  const data={schemaVersion:2,siteModes:{'example.com':'force'},'siteMode:example.com':'auto','siteProfile:example.com':null,defaultProfile:'soft'};
  globalThis.chrome={storage:{local:{get:async()=>data}}};
  const prefs=await readPreferences('example.com');assert.equal(prefs.mode,'auto');assert.equal(prefs.profile,'soft');assert.equal(prefs.brightness,85);
  data['siteProfile:example.com']='invalid';
  assert.equal((await readPreferences('example.com')).profile,'standard');
  data.schemaVersion=5;await assert.rejects(readPreferences('example.com'),/설정 버전/);
 }finally{globalThis.chrome=previous;}
});
test('AUTO is reserved for confirmed native dark; waiting and errors remain neutral',()=>{
 for(const state of ['CHECKING','DISCONNECTED','ERROR','PRESERVED','UNSUPPORTED']){
  const view=presentation({state,reason:'reason',reasonCode:'LOW_SAMPLES'});
  assert.equal(view.face,'native');assert.notEqual(view.token,'AUTO');
 }
 assert.equal(presentation({state:'NATIVE_DARK',reason:'',reasonCode:'NATIVE_DARK'}).token,'AUTO');
 for(const state of ['PERMISSION_REQUIRED','UNAVAILABLE','INACTIVE']){const view=presentation({state,reason:'',reasonCode:'CONNECTION_LOST'});assert.equal(view.face,'off');assert.equal(view.badge,'');}
 for(const state of ['BYPASSED','PAUSED'])assert.equal(presentation({state,reason:'',reasonCode:'USER_PRESERVE'}).face,'off');
 assert.equal(presentation({state:'APPLIED',reason:'',reasonCode:'FORCED'}).face,'on');
});
test('preset normalization never changes native dark policy',()=>{
 for(const input of ['standard','soft','invalid',null]){
  assert.ok(['standard','soft'].includes(profile(input)));
  assert.equal(decide('auto','DARK').apply,false);
 }
});
