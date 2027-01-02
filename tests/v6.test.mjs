import {test} from 'node:test';import assert from 'node:assert/strict';
import {isDarkLogo} from '../dist/logos.mjs';import {exportBackup,importBackup,mergeSettings,resolve,tuning} from '../dist/preferences.mjs';
const pixels=(...groups)=>groups.flatMap(([count,...rgba])=>Array.from({length:count},()=>rgba).flat()),clear=[50,0,0,0,0];
test('only mostly transparent images with dark ink count as dark logos',()=>{
 assert.equal(isDarkLogo(pixels(clear,[50,17,17,17,255])),true);
 assert.equal(isDarkLogo(pixels(clear,[20,17,17,17,255],[30,200,0,0,255])),true,'dark text with a colored mark');
 assert.equal(isDarkLogo(pixels(clear,[50,240,240,240,255])),false);assert.equal(isDarkLogo(pixels(clear,[50,220,60,40,255])),false);
 assert.equal(isDarkLogo(pixels(clear,[30,17,17,17,255],[20,255,255,255,255])),false,'black and white artwork');
 assert.equal(isDarkLogo(pixels([100,17,17,17,255])),false,'opaque photo');assert.equal(isDarkLogo(pixels([100,0,0,0,0])),false);
});
test('tuning is validated, survives a backup and defaults for older files',()=>{
 const value={contrast:115,sepia:20,logos:false},url=new URL('https://example.com/');
 for(const bad of [{...value,contrast:79},{...value,sepia:61},{...value,logos:1},{...value,extra:1}])assert.throws(()=>tuning(bad));
 const backup=exportBackup({tuning:value});assert.equal(backup.formatVersion,3);assert.deepEqual(resolve(importBackup(backup),url).tuning,value);
 const v2={...backup,formatVersion:2};assert.throws(()=>importBackup(v2));delete v2.tuning;assert.deepEqual(importBackup(v2).tuning,{contrast:100,sepia:0,logos:true});assert.throws(()=>importBackup({...v2,formatVersion:3}));
 assert.deepEqual(resolve({tuning:'broken'},url).tuning,{contrast:100,sepia:0,logos:true});assert.deepEqual(mergeSettings({tuning:value},importBackup(v2)).tuning,value);
});
