import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {voxelGeometry,raycastVoxel} from '@travessia/engine/voxel-world'
import {farm} from '../src/farming.js'
import {groundToolAuthority} from '../src/ground-tool-action.js'
import {workFeedback} from '../src/work-feedback.js'

const observer=new T.Vector3(2,5,2)
const statsNoLoss=s=>assert.equal(s.droppedEffects+s.droppedParticles+s.droppedSegments+s.droppedInstances+s.droppedCoverage,0)
const idle=s=>{assert.equal(s.effects,0);assert.equal(s.particles,0);assert.equal(s.drawCalls,0)}
test('shared VFX recipes for all four native materials, one receipt, no game RNG or idle draw',()=>{
 const scene=new T.Scene(),fx=workFeedback(scene,{seed:4172})
 const random=Math.random
 try{
  Math.random=()=>{throw Error('Work presentation consumed gameplay RNG')}
  idle(fx.stats);fx.sample(null,0,observer);idle(fx.stats)
  let tick=1,count=0;const materialBursts={}
  for(const material of ['dry-loam','river-sand','fractured-scree','forest-bark']){
   const receipt={id:'work-'+tick,tick,material,point:{x:2,y:3,z:2}}
   fx.sample(receipt,tick,observer);count++
   const s=fx.stats
   assert.equal(s.accepted,count);assert.equal(s.receipt.material,material);assert(s.particles>0&&s.drawCalls>0)
   assert.deepEqual(s.receipt.point,receipt.point);statsNoLoss(s)
   materialBursts[material]=s.particles
   fx.sample(receipt,tick,observer);assert.equal(fx.stats.accepted,count)
   for(let i=1;i<=100;i++)fx.sample(receipt,tick+i,observer)
   idle(fx.stats);assert.equal(fx.stats.accepted,count);tick+=101
  }
  // The same or earlier receipt cannot be replayed after expiry.
  fx.sample({id:'work-1',tick:1,material:'dry-loam',point:{x:2,y:3,z:2}},tick,observer)
  assert.equal(fx.stats.accepted,4);idle(fx.stats)
  console.log('MATERIAL BURSTS',materialBursts)
 }finally{Math.random=random;fx.dispose()}
})
async function ready(){
 const work=groundToolAuthority(),g=await farm(undefined,{posedWoodContact:true,
  authorizeToolFor:(tool,selection)=>tool==='axe'||selection&&work.supports(tool,selection)?work.authorizeTool:undefined})
 const w=g.world;await g.settle();for(let i=0;i<60;i++)assert(w.step(0,0))
 for(const i of [0,1,2,4,5])g.gather('0:0:'+i)
 for(const k of ['axe','hoe','pick'])g.craft(k)
 return {work,g,w}
}
function walk(w,x,z){
 for(let i=0;i<400;i++){const dx=x-w.player.x,dz=z-w.player.z,d=Math.hypot(dx,dz);if(d<.01)break;assert(w.step(dx/d*Math.min(.025,d),dz/d*Math.min(.025,d)))}
 for(let i=0;i<30;i++)assert(w.step(0,0))
}
function frame(w,work,fx,tool){
 assert(w.step(0,0));work.advance(tool);fx.sample(work.impact,w.data.tick,observer)
}
for(const tool of ['hoe','pick','axe'])test('real '+tool+' native gesture publishes VFX only after paid contact and reload is silent',async()=>{
 const {work,g,w}=await ready(),fx=workFeedback(new T.Scene(),{seed:w.data.seed})
 let dispose=()=>{}
 try{
  fx.sample(work.impact,w.data.tick,observer);idle(fx.stats)
  let start
  if(tool==='axe'){
   const tree=w.entities().find(q=>q.id==='0:0:3'),theta=Math.atan2(w.player.z-tree.z,w.player.x-tree.x)
   assert.throws(()=>work.startTree(g,tree,()=>assert.fail()),/Aproxime-se/)
   assert.equal(work.impact,null)
   walk(w,tree.x+1.1*Math.cos(theta),tree.z+1.1*Math.sin(theta))
   walk(w,tree.x+.55*Math.cos(theta),tree.z+.55*Math.sin(theta))
   assert(work.previewTree(g,tree.id).ok)
   start=commit=>{
    for(const r of [.55,.60,.69,.75]){
     if(work.previewTree(g,tree.id)?.ok)break
     walk(w,tree.x+r*Math.cos(theta),tree.z+r*Math.sin(theta))
    }
    assert(work.previewTree(g,tree.id)?.ok)
    return work.startTree(g,tree,id=>commit(()=>g.gather(id,'axe')))
   }
  }else{
   const mat=new T.MeshBasicMaterial({side:T.DoubleSide}),meshes=[...w.active.values()].filter(t=>!t.lod).map(t=>new T.Mesh(voxelGeometry(t.mesh),mat))
   dispose=()=>{meshes.forEach(a=>a.geometry.dispose());mat.dispose()}
   const p=w.player,yaw=Math.PI*5/24,d=.65
   const hit=raycastVoxel(new T.Raycaster(new T.Vector3(p.x+Math.sin(yaw)*d,8,p.z-Math.cos(yaw)*d),new T.Vector3(0,-1,0)),meshes)
   const select=()=>g.preview(hit,tool,null,'cell',0),s=select()
   assert(work.preview(g,s,select()).ok)
   start=commit=>work.start(g,s,select(),select,(shown,current)=>commit(()=>g.sculpt(shown,current)))
  }
  assert.equal(work.impact,null);assert.equal(fx.stats.accepted,0)
  const old=w.snapshot()
  if(tool!=='axe'){
   assert(start(()=>assert.fail('cancelled should not commit')))
   for(let i=0;i<18;i++)frame(w,work,fx,tool)
   work.cancel();fx.sample(work.impact,w.data.tick,observer)
   assert.equal(work.impact,null);idle(fx.stats);assert.deepEqual(w.snapshot().matter,old.matter)
   // Receiver refuses after first native witness. No accepted visual receipt.
   assert(start(()=>false))
   for(let i=0;i<108;i++)frame(w,work,fx,tool)
   assert(!work.record.committed);assert.equal(work.impact,null);idle(fx.stats)
  }
  assert(start(fn=>w.atomic(fn)))
  let first=null
  for(let i=0;i<108;i++){
   frame(w,work,fx,tool)
   if(work.impact&&!first){
    first=work.impact;assert.equal(first.tick,w.data.tick);assert(work.record.committed)
    assert.deepEqual(first.point,work.record.contact.event.contactPoint)
    assert.equal(fx.stats.accepted,1);assert(fx.stats.particles>0)
   }else assert.equal(fx.stats.accepted,first?1:0)
  }
  assert(first);assert(work.record.committed);assert.equal(fx.stats.accepted,1)
  assert.equal(first.material,tool==='axe'?'forest-bark':'dry-loam');assert(Object.isFrozen(first)&&Object.isFrozen(first.point))
  assert.strictEqual(work.impact,first);statsNoLoss(fx.stats)
  for(let i=0;i<100;i++)frame(w,work,fx,tool)
  idle(fx.stats);assert.equal(fx.stats.accepted,1)
  const reopened=await farm(w.snapshot(),{posedWoodContact:true}),freshWork=groundToolAuthority(),freshFx=workFeedback(new T.Scene())
  try{await reopened.settle();freshFx.sample(freshWork.impact,reopened.world.data.tick,observer);idle(freshFx.stats);assert.equal(freshFx.stats.accepted,0)
    assert.deepEqual(reopened.world.snapshot().matter,w.snapshot().matter);assert.deepEqual(reopened.world.data.bag,w.data.bag)}
  finally{freshFx.dispose();reopened.world.dispose()}
  console.log('PAID WORK FEEDBACK',tool,first.tick,first.material,first.point,fx.stats.peakParticles)
 }finally{dispose();fx.dispose();w.dispose()}
})
