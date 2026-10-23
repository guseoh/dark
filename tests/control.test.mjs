import {test} from 'node:test';
import assert from 'node:assert/strict';
import {settle,OscillationGuard} from '../dist/control.mjs';
test('unstable deadline never returns last LIGHT',async()=>{
 let now=0,index=0;
 const result=await settle(()=>index++%2?'LIGHT':'DARK',()=>true,async ms=>{now+=ms;},()=>now,1000);
 assert.deepEqual(result,{theme:'UNKNOWN',settled:false});
});
test('stable observations and invalidated request',async()=>{
 let now=0;
 assert.deepEqual(await settle(()=>'LIGHT',()=>true,async ms=>{now+=ms;},()=>now),{theme:'LIGHT',settled:true});
 assert.equal((await settle(()=>'LIGHT',()=>false,async()=>{})).settled,false);
});
test('normal reapply and different routes do not trip oscillation guard',()=>{
 const guard=new OscillationGuard();
 for(let i=0;i<10;i++)assert.equal(guard.record(true,'route',i*100),false);
 for(let i=0;i<10;i++)assert.equal(guard.record(i%2===0,'route'+i,i*100),false);
});
test('alternating decisions under identical source signature are protected',()=>{
 const guard=new OscillationGuard();
 for(let i=0;i<5;i++)assert.equal(guard.record(i%2===0,'same',i*100),false);
 assert.equal(guard.record(false,'same',600),true);guard.reset();
 assert.equal(guard.record(true,'same',700),false);
});
