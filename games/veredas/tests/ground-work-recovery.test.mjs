import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {voxelGeometry,raycastVoxel} from '@travessia/engine/voxel-world'
import {farm} from '../src/farming.js'
import {generate} from '../src/world.js'
import {groundToolAuthority} from '../src/ground-tool-action.js'

// Reconstructed legal save from the failing #465 journey: seed4172 regional,
// prior excavation returned to origin (revision2, no deltas), same collected
// objects/tools and measured player x/z. Rapier settles the saved pose.
async function open(save){
 const work=groundToolAuthority(),g=await farm(save,{authorizeToolFor:(tool,s)=>s&&work.supports(tool,s)?work.authorizeTool:undefined}),w=g.world
 await g.settle();return {work,g,w}
}
async function baseline(){
 const d=generate(4172,{climatologyKey:'regional-v1'})
 d.removed=[0,1,2,3,4,5].map(i=>'0:0:'+i)
 d.bag={twig:3,stone:2,seed:3,axe:1,hoe:1,pick:1,wood:4}
 d.tick=2850;d.player={x:2.160380469228911,z:4.569515858633768,y:3.442987253743631,vy:0,grounded:true}
 const {w}=await open(d)
 try{
  for(let i=0;i<60;i++)assert(w.step(0,0))
  const save=w.snapshot();save.matter.revision=2
  assert.deepEqual(save.matter.deltas,[]);assert.deepEqual(save.matter.carried,[])
  return save
 }finally{w.dispose()}
}
async function strike(save,x,z,{interrupt=false}={}){
 const {work,g,w}=await open(save)
 assert(w.step(0,0))
 const mat=new T.MeshBasicMaterial({side:T.DoubleSide}),meshes=[...w.active.values()].filter(t=>!t.lod).map(t=>new T.Mesh(voxelGeometry(t.mesh),mat))
 try{
  const select=()=>g.preview(raycastVoxel(new T.Raycaster(new T.Vector3(x,8,z),new T.Vector3(0,-1,0)),meshes),'hoe',null,'cell',0),s=select()
  assert(s.allowed);assert.equal(s.cells[0].home,'4,4,7');assert(work.preview(g,s,s).ok)
  const before=w.snapshot(),pos=before.player,paid=[]
  assert(work.start(g,s,s,select,(a,b)=>{const lots=w.atomic(()=>g.sculpt(a,b));paid.push(lots);return true}))
  const r=work.record,yaw=Math.atan2(r.target.x-pos.x,pos.z-r.target.z),c=Math.cos(yaw),si=Math.sin(yaw)
  assert.equal(r.supportRemoval,false);assert.equal(r.bracedEscape,false)
  const samples=[[-.11,-.116],[-.11,.116],[.11,-.116],[.11,.116]].map(([a,b])=>({x:pos.x+a*c-b*si,z:pos.z+a*si+b*c}))
  let changedSupport=false,contactRecord=null
  for(let i=1;i<=108;i++){
   assert(w.step(0,0));work.advance('hoe')
   if(!work.record.committed){assert.equal(w.pages.revision,2);assert.equal(paid.length,0)}
   else{
    contactRecord??=work.record.contact
    assert.deepEqual(work.record.contact,contactRecord);assert.equal(paid.length,1)
    assert(w.player.grounded&&Math.abs(w.player.vy)<.01)
    assert(Math.hypot(w.player.x-pos.x,w.player.z-pos.z)<.015)
    if(samples.some(q=>Math.abs(w.surface(q.x,q.z).y-w.player.y)>.04))changedSupport=true
    if(interrupt){
     // A paid material edit is never paid twice; actual input cancels only
     // remaining recovery, not the already-authorized contact.
     assert(w.step(.025,0));work.advance('hoe',true);break
    }
   }
   if(i<108)assert(work.active,JSON.stringify({i,record:work.record}))
  }
  const record=work.record,after=w.snapshot()
  assert(record.committed);assert.equal(paid.length,1);assert.equal(paid[0][0].massKg,653.90625)
  assert.equal(paid[0][0].home,'4,4,7');assert.equal(w.pages.revision,3);assert.equal(w.pages.carried().length,1)
  assert.deepEqual(after.bag,before.bag);assert.deepEqual(after.removed,before.removed)
  if(interrupt){
   assert.equal(record.finishReason,'cancelled');assert.equal(record.recoveryReason,'cancelled')
   assert(record.finishTick-record.startTick<108)
  }else{
   assert.equal(record.finishReason,'complete');assert.equal(record.recoveryReason,'full-duration')
   assert.equal(record.finishTick-record.startTick,108)
  }
  assert(!work.active)
  return {record,changedSupport,after}
 }finally{meshes.forEach(m=>m.geometry.dispose());mat.dispose();w.dispose()}
}
test('CI exact adjacent strike: paid remesh changes a foot sample by >40mm, current native support completes recovery',async()=>{
 const save=await baseline()
 const lip=await strike(save,2.65,5.01),neighbor=await strike(save,2.68,4.93)
 assert.equal(lip.record.contact.tick-lip.record.startTick,77)
 assert(lip.changedSupport,'regression must exercise the original stale predicate')
 assert.equal(neighbor.changedSupport,false)
 assert.deepEqual(lip.after.matter,neighbor.after.matter)
 console.log('Adjacent paid recovery', {contact:lip.record.contact.tick-lip.record.startTick,finish:lip.record.finishTick-lip.record.startTick,mass:653.90625})
})
test('real input after paid contact cancels recovery without repeating, undoing or relabeling payment',async()=>{
 const save=await baseline();await strike(save,2.65,5.01,{interrupt:true})
})
