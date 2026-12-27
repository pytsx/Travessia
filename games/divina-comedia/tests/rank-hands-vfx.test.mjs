import test from 'node:test'
import assert from 'node:assert/strict'
import {Group,PerspectiveCamera} from '@travessia/engine/three'
import {rankHandsPresenter} from '../src/vfx-adoption/rank-hands.js'
import {rankPreviewActor} from '../src/rank-vignette.js'

test('isolated ceremony replay uses native posed sockets and slow source only, no authority or projectile',()=>{
 const root=new Group(),l=new Group(),r=new Group(),cam=new PerspectiveCamera()
 root.add(l,r);l.position.set(-.16,-.12,-.5);r.position.set(.16,-.12,-.5)
 root.updateMatrixWorld(true);cam.updateMatrixWorld(true)
 const fx=rankHandsPresenter(root,1,{l,r,primary:'r'}),p={hp:100,y:0,grounded:true,mana:50,equipped:'sword'}
 const frozen=JSON.stringify(p)
 for(const id of ['fire','ice','pull','ward','bolt','gust','heal','drain']){
   fx.reset()
   const actor=rankPreviewActor(p,{id,to:2,lift:.62,variant:'hold',charge:.6})
   const before=JSON.stringify(actor)
   const a=fx.sample(actor,.51,cam),b=fx.sample(actor,.61,cam)
   assert.equal(b.sourceTime,.61,id)
   assert.ok(a.adopted&&b.adopted&&b.count>0,id+JSON.stringify(b))
   assert.equal(JSON.stringify(actor),before)
   assert.equal(JSON.stringify(p),frozen)
   assert.equal(fx.stats.fire.active,0)
   assert.equal(fx.stats.fire.handoffs,0)
   assert.equal(fx.stats.context.events,0)
   assert.equal(fx.stats.context.links,0)
 }
 fx.reset();assert.equal(fx.stats.fire.charging,0);assert.equal(fx.stats.shared.effects,0)
 fx.dispose();assert.equal(root.children.length,2)
})
