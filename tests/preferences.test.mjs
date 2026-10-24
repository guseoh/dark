import {test} from 'node:test';import assert from 'node:assert/strict';
import {selection,resolve,rule,rules,exportBackup,importBackup,replacement,mergeSettings,presets} from '../dist/preferences.mjs';
const url=p=>new URL('https://example.com'+p),preset={id:'reading',name:'읽기',brightness:86};
test('brightness boundaries and strict selection fields',()=>{for(const n of [70,100,120])assert.equal(selection({kind:'custom',brightness:n}).brightness,n);for(const n of [69,121,NaN,90.5,'90'])assert.throws(()=>selection({kind:'custom',brightness:n}));assert.throws(()=>selection({kind:'custom',brightness:90,script:'x'}));assert.throws(()=>presets([{...preset},preset]));});
test('exact rule dominates longest prefix and origin boundaries are preserved',()=>{
 const r=(path,match,mode)=>({origin:'https://example.com',path,match,mode,selection:null});
 const d={'siteMode:example.com':'force','pathRules:example.com':[r('/docs','prefix','preserve'),r('/docs/editor','prefix','auto'),r('/docs/editor','exact','force')]};
 assert.equal(resolve(d,url('/docs')).mode,'preserve');assert.equal(resolve(d,url('/docs-old')).mode,'force');assert.equal(resolve(d,url('/docs/editor')).mode,'force');assert.equal(resolve(d,url('/docs/editor/child')).mode,'auto');assert.equal(resolve(d,new URL('http://example.com/docs')).mode,'force');
 assert.throws(()=>rule(r('/docs?private=1','exact','auto')));assert.throws(()=>rule(r('//evil.example/a','exact','auto')));assert.throws(()=>rules([r('/docs','prefix','auto'),r('/docs/','prefix','auto')]));
});
test('v3 profile inheritance, legacy shadow and missing reference fallback',()=>{
 const d={schemaVersion:2,siteModes:{'example.com':'force'},'siteMode:example.com':'auto','siteProfile:example.com':null,defaultProfile:'soft'};
 assert.equal(resolve(d,url('/')).mode,'auto');assert.equal(resolve(d,url('/')).brightness,95);
 d['siteProfile:example.com']={kind:'preset',id:'absent'};assert.equal(resolve(d,url('/')).brightness,100);assert.equal(resolve(d,url('/')).missing,true);
});
test('backup excludes runtime data and survives roundtrip',()=>{
 const d={'siteMode:example.com':'preserve','siteProfile:example.com':{kind:'preset',id:'reading'},customPresets:[preset],paused:true,backupUndo:{private:true},recentUrl:'secret'};
 const b=exportBackup(d);assert.ok(!JSON.stringify(b).includes('secret'));assert.equal(b.paused,undefined);const restored=importBackup(b);assert.equal(resolve(restored,url('/')).brightness,86);assert.equal(resolve(restored,url('/')).mode,'preserve');
 assert.throws(()=>importBackup({...b,unknown:true}));assert.throws(()=>importBackup({...b,customPresets:[]}));assert.throws(()=>importBackup({...b,sites:[b.sites[0],b.sites[0]]}));
});
test('replace tombstones old canonical settings and suppresses legacy',()=>{
 const current={'siteMode:example.com':'force','siteProfile:example.com':'soft','pathRules:example.com':[],siteModes:{'example.com':'force'}};
 const replaced={...current,...replacement(current,importBackup(exportBackup({})))};assert.equal(resolve(replaced,url('/')).mode,'auto');assert.equal(resolve(replaced,url('/')).brightness,100);
});
test('merge preserves current settings and remaps conflicting preset references',()=>{
 const a={defaultProfile:'soft',customPresets:[preset],'siteMode:example.com':'force'},b=importBackup(exportBackup({customPresets:[{...preset,brightness:80}],'siteMode:other.example':'auto','siteProfile:other.example':{kind:'preset',id:'reading'},'siteMode:example.com':'preserve'}));
 const merged=mergeSettings(a,b);assert.equal(resolve(merged,url('/')).mode,'force');assert.equal(resolve(merged,new URL('https://other.example')).brightness,80);assert.equal(merged.customPresets.length,2);assert.equal(resolve(mergeSettings(a,b,true),url('/')).mode,'preserve');
 const repeated=mergeSettings(merged,b);assert.deepEqual(repeated,merged);
});
