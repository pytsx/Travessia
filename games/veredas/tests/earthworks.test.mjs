import test from 'node:test'
import assert from 'node:assert/strict'
import { Ray, Vector3 } from 'three'
import { fixedStep } from '@travessia/engine'
import { createVoxelPages } from '@travessia/engine/voxel-world'
import { openWorld } from '../src/world.js'
import { landscape } from '../src/land.js'

for(const mesher of ['dual','tetra'])test('join and split a cut at the last halo column '+mesher,()=>{
 const options={...landscape(4172),mesher},w=createVoxelPages(options)
 const x=mesher==='dual'?4:5
 const dig=i=>w.prepare({mode:'dig',center:[i,4,4],revision:w.revision,workBudget:1e6})
 dig(x+1).commit()
 const isolated=w.mesh(1,0)
 const join=dig(x)
 assert.ok(join.keys.includes('1,0'))
 const joined=join.mesh(1,0)
 assert.notDeepEqual(joined,isolated)
 const {ticket}=join.commit()
 assert.deepEqual(joined,createVoxelPages(options,w.snapshot()).mesh(1,0))
 const split=w.prepare({mode:'fill',center:[x,4,4],ticket,revision:w.revision,workBudget:1e6})
 assert.ok(split.keys.includes('1,0'))
 assert.deepEqual(split.mesh(1,0),isolated)
})

// Read the exact triangles installed by the game, independently of Rapier.
function profile(w) {
 const {vertices,indices}=w.active.get('0,0').mesh
 const t=Array.from(indices,i=>new Vector3().fromArray(vertices,3*i))
 const p=new Vector3(),ray=new Ray(new Vector3(),new Vector3(0,-1,0))
 return (x,z)=>{
  ray.origin.set(x,8,z)
  let y=-Infinity
  for(let i=0;i<t.length;i+=3)if(ray.intersectTriangle(t[i],t[i+1],t[i+2],false,p))y=Math.max(y,p.y)
  assert.ok(Number.isFinite(y))
  return y
 }
}
const dir=[[1,0],[-1,0],[0,1],[0,-1]]
for(const mesher of ['dual','tetra'])for(const width of [1,3])for(const depth of [1,2,3])
test('4172, native passage '+mesher+' width '+width+' depth '+depth,async()=>{
 for(const [dx,dz] of dir){
  const w=await openWorld(undefined,{mesher})
  try{
   await w.settle()
   const actor=w.player
   let receipts=0
   const along=()=>(actor.x-3)*dx+(actor.z-3)*dz
   function advance(distance,n=1,jump=false){
    for(let i=0;i<n;i++){
     let contact
     w.physics.step(actor,fixedStep,{dx:distance*dx,dz:distance*dz,jump,
      onSupport(normal,hit){contact=hit}})
     assert.equal(actor.grounded,!!contact)
     if(contact){
      assert.ok(contact.normal.y>=Math.SQRT1_2-1e-4)
      assert.ok(Number.isFinite(contact.point.y))
      receipts++
     }
    }
   }
   advance(0,30)
   const before=actor.y,rows=[]
   // One-wide straight channel through the spawn, or the actual 1/2/3
   // excavation pattern with no extra landing at the deep end.
   for(let j=-(width>>1);j<=width>>1;j++)
    for(let i=depth===1?-1:0;i<(depth===1?2:depth);i++){
     const [x,y,z]=w.top(3+.75*(i*dx-j*dz),3+.75*(i*dz+j*dx)).center
     for(let k=0;k<(depth===1?1:depth-i);k++)rows.push([x,y-k,z])
    }
   const count=rows.length
   while(rows.length)w.applyEdit(w.pages.prepareBatch(rows.splice(0,16).map((center,i)=>({
    mode:'dig',center,revision:w.pages.revision+i,workBudget:1e6}))))
   const snapshot=w.pages.snapshot()
   assert.equal(new Set(w.pages.carried().map(q=>q.home)).size,count)
   const other=createVoxelPages({...w.land,mesher:mesher==='dual'?'tetra':'dual'},snapshot)
   assert.deepEqual(other.carried(),w.pages.carried())
   const top=profile(w)
   assert.equal(actor.grounded,false)
   advance(0,1,true)
   advance(0,2)
   assert.ok(!actor.grounded&&actor.vy<0)
   advance(0,1,true)
   assert.ok(!actor.grounded&&actor.vy<0,'a falling capsule cannot jump again')
   advance(0,176)
   const bottom=top(actor.x,actor.z),gap=actor.y-bottom
   assert.ok(actor.grounded&&actor.vy===0&&actor.y<before-.3)
   if(depth===1)assert.ok(Math.abs(gap)<.015,'floor of the channel '+gap)
   const length=(depth===1?2:depth)*.75
   let maxGrade=0,y=top(3,3)
   for(let j=1;j<=length*16;j++){
    const next=top(3+j*dx/16,3+j*dz/16)
    maxGrade=Math.max(maxGrade,(next-y)*16)
    y=next
   }
   assert.ok(maxGrade<=1.0001,'grade '+maxGrade)
   for(let i=0;i<140&&along()<length+.26;i++)advance(.05)
   advance(0,24)
   const exit=along()
   assert.ok(exit>=length+.2&&actor.grounded&&actor.y>bottom+.3,'exit '+exit+' direction '+dx+','+dz)
   for(let i=0;i<140&&along()>.02;i++)advance(-.05)
   advance(0,90)
   assert.ok(Math.abs(along())<.3&&actor.grounded&&actor.vy===0,'re-entry '+along())
   assert.deepEqual(w.pages.snapshot(),snapshot)
   console.log(JSON.stringify({mesher,width,depth,dx,dz,bottom,gap,maxGrade,exit,return:along(),receipts}))
  }finally{w.dispose()}
 }
})
