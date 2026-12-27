import test from 'node:test'
import assert from 'node:assert/strict'
import { Scene,Vector3 } from '@travessia/engine/three'
import {createVfx} from '@travessia/engine/vfx'
import {linkReceiptPresenter,projectileReceiptPresenter} from '../src/vfx-adoption/receipts.js'

const rows=scene=>{
  const g=scene.getObjectByName('VFX 3').geometry,a=g.attributes.startRadius.data.array
  return Array.from({length:g.instanceCount},(_,i)=>Array.from(a.slice(i*12,i*12+12)))
}
test('actual Divina link/projectile presenters rebase live native geometry and retire visits without retaining stale anchors',()=>{
  const scene=new Scene(),fx=createVfx(scene,{effects:4,particles:8,segments:256})
  const links=linkReceiptPresenter(fx),shots=projectileReceiptPresenter(fx)
  const rootCount=scene.children.length
  let peak=0,maxError=0,maxSpan=0
  try{
    for(let visit=0;visit<64;visit++){
      // New native records can reuse numerical IDs; presenter identity is the
      // actual accepted object and retained pool count must not grow by visit.
      const origin=new Vector3(2,1,-1),link={id:1,kind:'bolt',x:3,y:1.2,z:-5,until:.36}
      const launch=new Vector3(1,2,-4),tail=new Vector3(1,2,-2),shot={id:1}
      links.begin();shots.begin()
      assert.equal(links.sample(link,origin,0),true)
      assert.equal(shots.sample(shot,launch,tail,'enemy',1),true)
      links.end();shots.end();fx.update(.1)
      assert.equal(fx.stats.effects,2);peak=Math.max(peak,fx.stats.effects)
      const before=rows(scene)
      assert.ok(before.length>20)
      fx.freeze()
      // Same call order as magicEffects.rebaseZ on a regional transition:
      // translate adapter-local sockets, then the shared factory snapshots.
      const offset=visit%2===0?-128:128
      links.rebaseZ(offset);shots.rebaseZ(offset);fx.rebase({x:0,y:0,z:offset})
      const after=rows(scene);assert.equal(after.length,before.length)
      for(let i=0;i<after.length;i++){
        for(let k=0;k<12;k++){
          const expected=before[i][k]+([2,6].includes(k)?offset:0)
          maxError=Math.max(maxError,Math.abs(after[i][k]-expected))
        }
        maxSpan=Math.max(maxSpan,Math.hypot(after[i][4]-after[i][0],after[i][5]-after[i][1],after[i][6]-after[i][2]))
      }
      assert.ok(maxError<2e-5,JSON.stringify({visit,maxError,maxSpan}))
      fx.freeze(false)
      // No records in this visit: actual presenters must retire old owner
      // slots before the next visit even with a repeated numeric ID.
      links.begin();shots.begin();links.end();shots.end()
      assert.equal(links.stats.active,0);assert.equal(shots.stats.active,0);assert.equal(fx.stats.effects,0)
      assert.equal(fx.stats.segments,0)
      assert.equal(scene.children.length,rootCount)
    }
    assert.equal(peak,2);assert.equal(fx.stats.droppedEffects,0);assert.equal(fx.stats.droppedSegments,0)
    console.log('VFX 64 visits',JSON.stringify({peak,maxError,maxSpan,active:fx.stats.effects,rootCount}))
  }finally{links.dispose();shots.dispose();fx.dispose();assert.equal(scene.children.length,0)}
})
