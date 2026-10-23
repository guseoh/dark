import {test} from 'node:test';
import assert from 'node:assert/strict';
import {decide,classify,luminance,mode,siteModes} from '../dist/policy.mjs';
test('manual policy dominates detection',()=>{
 for(const theme of ['LIGHT','DARK','MIXED','UNKNOWN']){
  assert.equal(decide('preserve',theme).apply,false);
  assert.equal(decide('force',theme).apply,true);
  assert.equal(decide('auto',theme).apply,theme==='LIGHT');
 }
});
test('mixed boundary takes priority over 75 percent light',()=>{
 assert.equal(classify([...Array(12).fill(1),...Array(4).fill(0)]),'MIXED');
 assert.equal(classify(Array(16).fill(1)),'LIGHT');
 assert.equal(classify(Array(16).fill(0)),'DARK');
 assert.equal(classify(Array(7).fill(1)),'UNKNOWN');
 assert.equal(classify(Array(16).fill(.4)),'UNKNOWN');
});
test('linear luminance and malformed stored settings',()=>{
 assert.equal(luminance([0,0,0]),0);assert.equal(luminance([255,255,255]),1);
 assert.ok(luminance([128,128,128])<.22);
 assert.equal(mode('unknown'),'auto');assert.deepEqual(siteModes(null),{});
 assert.deepEqual(siteModes('force'),{});assert.deepEqual(siteModes([]),{});
});
