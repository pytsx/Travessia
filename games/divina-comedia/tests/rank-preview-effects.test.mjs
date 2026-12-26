import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {magicEffects} from '../src/magia.js'
import {rankFrame,rankPreviewActor,rankDuration} from '../src/rank-vignette.js'
const fixture=()=>{
  const scene=new T.Scene(),hands=new T.Scene(),root=new T.Group(),hero=new T.Group(),camera=new T.PerspectiveCamera(65,16/9,.025,5)
  scene.add(hero);hands.add(root)
  for(const group of [root,hero])for(const [name,x] of [['Chama',-.16],['Chama suporte',.16],['Espada do peregrino',0]]){
    const socket=new T.Object3D();socket.name=name;socket.position.set(x,-.15,-.55);group.add(socket)
  }
  scene.updateMatrixWorld(true);hands.updateMatrixWorld(true)
  const magic=magicEffects(scene,hero,0,{scene:hands,root,camera,active:true})
  const mesh=hands.children.find(o=>o.isMesh)
  return {magic,mesh,root,hands,camera}
}
test('native normal charged hand effect is the only visual shown in black, all eight gifts use the same renderer',()=>{
 const f=fixture()
 for(const id of ['fire','ice','pull','heal','ward','bolt','gust','drain']){
   const actor=rankPreviewActor({hp:100},{id,to:2,variant:'hold',charge:.8,lift:.62})
   const source=.68
   const a=f.magic.previewHands(actor,source)
   assert.ok(a.count>0,id);assert.equal(a.dropped,0)
   const positions=f.mesh.geometry.getAttribute('startRadius').array.slice(0,a.count*4)
   const count=a.count
   // Compare the same sockets/actor/time against the actual gameplay
   // draw entry point, not a second fabricated preview implementation.
   f.magic.draw({p:actor,time:0,links:[],mobs:[],shots:[],field:{height:()=>0}},f.camera,source,0)
   assert.equal(f.mesh.geometry.instanceCount,count,id)
   assert.deepEqual(f.mesh.geometry.getAttribute('startRadius').array.slice(0,count*4),positions,id)
   for(const n of positions)assert.ok(Number.isFinite(n))
 }
 f.magic.dispose()
})
test('cinematic clock never emits a preview projectile or area, including last sample',()=>{
 for(const id of ['fire','ice','pull','heal','ward','bolt','gust','drain']){
   const event={id,to:2,variant:'hold'}
   for(const elapsed of [0,1,2,3,rankDuration]){
     const f=rankFrame({value:event,elapsed,duration:rankDuration,progress:elapsed/rankDuration,done:elapsed===rankDuration})
     assert.equal(f.released,false);assert.equal(f.power,0)
   }
 }
})
