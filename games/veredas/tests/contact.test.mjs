import test from 'node:test'
import assert from 'node:assert/strict'
import {Mesh,MeshBasicMaterial,DoubleSide,Raycaster,Vector3} from 'three'
import {voxelGeometry,raycastVoxel,sameVoxelSelection} from '@travessia/engine/voxel-world'
import {farm} from '../src/farming.js'

function pick(w,x,y,z,direction=[0,-1,0]){
 const material=new MeshBasicMaterial({side:DoubleSide})
 const meshes=[...w.active.values()].filter(t=>!t.lod).map(t=>new Mesh(voxelGeometry(t.mesh),material))
 try{return raycastVoxel(new Raycaster(new Vector3(x,y,z),new Vector3(...direction)),meshes)}
 finally{for(const m of meshes)m.geometry.dispose();material.dispose()}
}
async function equipped(options){
 const g=await farm(undefined,options)
 await g.settle()
 for(const i of [0,1,2,4,5])g.gather('0:0:'+i)
 for(const k of ['pick','axe','hoe'])g.craft(k)
 return g
}

for(const mesher of ['dual','tetra'])test('global seam, side face, lost residency and exact ticket '+mesher,async()=>{
 const g=await equipped({mesher}),w=g.world
 const choose=(hit,tool='pick',ticket)=>g.preview(hit,tool,ticket,'cell',0)
 const seam=()=>pick(w,3,8,6)
 const side=()=>pick(w,3,3.03,6,[0,0,-1])
 try{
  const a=choose(seam())
  assert.deepEqual(a.cells[0].center,[4,4,8])
  assert.deepEqual(a.cells[0].region,[0,1])
  const old=w.snapshot()
  await w.settle({x:26,z:3})
  assert.throws(()=>g.sculpt(a,a))
  await w.settle()
  assert.throws(()=>g.sculpt(a,choose(seam())))
  assert.deepEqual(w.snapshot(),old)
  const s=choose(seam())
  assert.ok(!sameVoxelSelection(s,choose(seam(),'hoe')))
  const [first]=g.sculpt(s,choose(seam()))
  assert.deepEqual(first.origin,[4,4,8])
  assert.equal(first.home,s.cells[0].home)
  const wall=choose(side()),deposit=choose(side(),'place',first.ticket)
  assert.ok(Math.abs(wall.normal[2])>.6)
  assert.equal(wall.allowed,true,wall.reason)
  assert.deepEqual(wall.cells[0].center,[4,4,7])
  assert.deepEqual(wall.cells[0].region,[0,0])
  assert.deepEqual(deposit.cells[0].center,[4,4,8])
  assert.equal(deposit.allowed,true,JSON.stringify(deposit))
  assert.equal(sameVoxelSelection(wall,deposit),false)
  assert.equal(sameVoxelSelection(deposit,choose(side(),'place',first.ticket+1)),false)
  const [returned]=g.sculpt(deposit,choose(side(),'place',first.ticket))
  assert.equal(returned.home,first.home)
  assert.deepEqual(w.pages.snapshot().deltas,[])
  const b=choose(seam())
  g.sculpt(b,b)
  assert.throws(()=>g.sculpt(wall,choose(side())))
  const current=choose(side())
  const [second]=g.sculpt(current,choose(side()))
  assert.deepEqual(second.origin,[4,4,7])
  assert.equal(second.massKg,current.cells[0].massKg)
  const other=await farm(w.snapshot(),{mesher:mesher==='dual'?'tetra':'dual'})
  try{
   await other.settle()
   assert.deepEqual(other.world.pages.carried(),w.pages.carried())
   assert.deepEqual(other.world.pages.snapshot().deltas,[['4,4,7',null],['4,4,8',null]])
  }finally{other.world.dispose()}
 }finally{w.dispose()}
})

test('the host requires an authorized live head sweep for wood and terrain',async()=>{
 let mode='refuse'
 const calls=[]
 const g=await equipped({authorizeTool(intent,{trajectory,trace}){
  calls.push([intent.kind,intent.tool])
  if(mode==='refuse')return null
  const hit=trace(trajectory)
  assert.ok(hit)
  if(mode==='miss')return {intent,trajectory:{...trajectory,to:{...trajectory.from,y:trajectory.from.y+1}},contact:hit}
  if(mode==='forge')return {intent,trajectory,contact:{...hit,id:'wrong'}}
  if(mode==='stale')return {intent:{...intent},trajectory,contact:hit}
  return {intent,trajectory,contact:hit}
 }})
 const w=g.world
 try{
  const tree=()=>g.gather('0:0:3','axe')
  const dig=()=>{
   const s=g.preview(pick(w,3,8,5.25),'hoe',null,'cell',0)
   return g.sculpt(s,s)
  }
  const old=w.snapshot()
  for(mode of ['refuse','miss','forge','stale']){
   assert.throws(tree)
   assert.throws(dig)
   assert.deepEqual(w.snapshot(),old)
  }
  mode='accept'
  tree()
  assert.equal(dig()[0].home,'4,4,7')
  assert.equal(w.pages.carried().length,1)
  assert.deepEqual(calls.slice(-2),[['tree','axe'],['terrain','hoe']])
 }finally{w.dispose()}
})
