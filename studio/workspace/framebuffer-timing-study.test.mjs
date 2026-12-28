import test from 'node:test'
import assert from 'node:assert/strict'
import {summarizeTiming} from './framebuffer-timing-study.mjs'
test('native timing analysis distinguishes identical backing writes, true backing changes, and stable submitted frames without causal claims',()=>{
 const base={aa:true,dropped:0,records:[{type:'mark',phase:'A-idle'},{type:'render-raf',phase:'A-idle',draws:3,pressureMs:0,css:[100,100],backing:[100,100]},{type:'render-raf',phase:'A-idle',draws:3,pressureMs:0,css:[100,100],backing:[100,100]},
 {type:'mark',phase:'B-save'},{type:'render-raf',phase:'B-save',draws:3,pressureMs:42,css:[100,100],backing:[100,100]},
 {type:'backing-write',phase:'B-save',before:{backing:[100,100]},after:{backing:[100,100]}},{type:'backing-write',phase:'B-save',before:{backing:[100,100]},after:{backing:[75,100]}},{type:'resize-callback',phase:'B-save'},
 {type:'render-raf',phase:'B-save',draws:3,pressureMs:42,css:[100,100],backing:[75,75]}]}
 const result=summarizeTiming(base);assert.equal(result['A-idle'].backingStable,true);assert.equal(result['A-idle'].draws,6);assert.equal(result['B-save'].backingStable,false);assert.equal(result['B-save'].observedAdaptiveChange,true);assert.equal(result['B-save'].backingWrites,2);assert.equal(result['B-save'].realWrites,1);assert.equal(result['B-save'].causal,false)
 assert.throws(()=>summarizeTiming({...base,dropped:1}));assert.throws(()=>summarizeTiming({...base,aa:false}))
})
