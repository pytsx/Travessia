import assert from 'node:assert/strict'
import test from 'node:test'
import {characterWorld,prepareCharacters,sweepSolidContact,staticSolidContactCache} from '../engine/src/character-controller.js'
import {createVoxelPages} from '../engine/src/voxel-world.js'
import {landscape} from '../games/veredas/src/land.js'
import {gameSpec} from '../games/veredas/game.js'

await prepareCharacters()
const datum={height:()=>0,step:.75,resolution:8}
const close=(a,b,eps=1e-5)=>assert.ok(Math.abs(a-b)<eps,`${a} != ${b}`)
const bounds=m=>{
 const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity]
 for(let i=0;i<m.vertices.length;i++){const axis=i%3
   min[axis]=Math.min(min[axis],m.vertices[i]);max[axis]=Math.max(max[axis],m.vertices[i])
 }
 return {min,max}
}
function pageFixture(){
 const land=landscape(gameSpec.world.seed),pages=createVoxelPages(land),A=pages.mesh(0,0)
 for(let x=3;x<=5;x++)for(let z=3;z<=5;z++){
   const tx=pages.prepare({revision:pages.revision,mode:'dig',center:[x,4,z],workBudget:1e9})
   const token=tx.commit();assert.equal(token.massKg,653.90625)
 }
 const B=pages.mesh(0,0),a=bounds(A),b=bounds(B)
 assert.deepEqual(a,b)
 assert.notDeepEqual(A.vertices,B.vertices)
 const x=3,z=3,bottom=a.min[1],top=a.max[1],mid=(bottom+top)/2
 const desc=m=>{
   const vertices=m.vertices.slice()
   for(let i=0;i<vertices.length;i+=3){vertices[i]-=x;vertices[i+1]-=mid;vertices[i+2]-=z}
   return {id:'native-outcrop',x,z,bottom,top,r:Math.hypot(3,3)+.001,yaw:0,mesh:{vertices,indices:m.indices}}
 }
 return {A,B,a:desc(A),b:desc(B),count:pages.revision}
}
const probe=(w,x=3,z=3)=>w.surfaces.sample({x,y:4,z},5,1)
function settle(w){
 const body={x:3,z:3,y:5,r:.36,vx:0,vy:0,vz:0,grounded:false}
 for(let i=0;i<120;i++)w.step(body,1/60,{dx:0,dz:0})
 assert.equal(body.grounded,true)
 return body
}
const world=()=>characterWorld(datum,{extent:16,streamedTerrain:true,walkableGrounded:true})

test('native Veredas geometry revision with unchanged envelope replaces static contact; repeated same buffers retain collider',()=>{
 const {a,b,count}=pageFixture(),w=world(),cache=staticSolidContactCache(),target={id:'native-outcrop'}
 const from={x:3,y:5,z:3},to={x:3,y:0,z:3}
 try{
   assert.equal(count,9)
   w.sync([a])
   const first=probe(w),A=settle(w)
   const virgin=sweepSolidContact(from,to,[target],0,()=>a,cache)
   close(first.point.y,virgin.y)
   for(let n=0;n<60;n++){
     // A new host wrapper is not newly cooked geometry.
     w.sync([{...a,mesh:{...a.mesh}}])
     assert.equal(probe(w).handle,first.handle)
   }
   const oldCollider=cache.collider(target,a)
   assert.equal(cache.collider(target,{...a,mesh:{...a.mesh}}),oldCollider)
   w.sync([b]);const after=probe(w),B=settle(w)
   const current=sweepSolidContact(from,to,[target],0,()=>b,cache)
   assert.notEqual(after.handle,first.handle)
   assert.notEqual(cache.collider(target,b),oldCollider)
   assert.ok(A.y-B.y>.45)
   assert.ok(first.point.y-after.point.y>.45)
   close(after.point.y,current.y)
   const newCollider=cache.collider(target,b)
   for(let n=0;n<60;n++){
     w.sync([{...b,mesh:{...b.mesh}}])
     assert.equal(probe(w).handle,after.handle)
     assert.equal(cache.collider(target,{...b,mesh:{...b.mesh}}),newCollider)
   }
   console.log('Same envelope, actual KCC support',JSON.stringify({before:A.y,after:B.y,ray:current.y,geometryChange:after.handle!==first.handle}))
 }finally{cache.dispose();w.dispose()}
})

function plane(){
 return {id:'test-slab',x:0,z:0,bottom:0,top:2,r:2,yaw:0,mesh:{revision:0,
   vertices:new Float32Array([-1,0,-1,1,0,-1,1,0,1,-1,0,1]),
   indices:new Uint32Array([0,2,1,0,3,2])}}
}
test('explicit mesh revision recooks same buffer; invalid replacement leaves entire static batch and cached query intact',()=>{
 const w=world(),cache=staticSolidContactCache(),a=plane(),target={id:'test-slab'},
       primitive={id:'primitive',x:5,z:0,bottom:0,top:1,r:1}
 try{
   w.sync([a,primitive])
   const before=probe(w,0,0),p=probe(w,5,0)
   const cached=cache.collider(target,a)
   close(before.point.y,1)
   for(let i=1;i<a.mesh.vertices.length;i+=3)a.mesh.vertices[i]=.3
   // Buffer revision is explicit; no hash or array walk in an unchanged frame.
   a.mesh.revision=1
   w.sync([a,primitive])
   const next=probe(w,0,0)
   close(next.point.y,1.3)
   assert.notEqual(before.handle,next.handle)
   assert.notEqual(cache.collider(target,a),cached)
   const bad={...a,mesh:{...a.mesh,indices:new Uint32Array([0,1,9999])}}
   // A staged new shape and a scheduled primitive move precede the bad mesh.
   assert.throws(()=>w.sync([{...primitive,x:7}, {...plane(),id:'staged',x:8}, bad]),/Invalid static mesh index/)
   assert.equal(probe(w,0,0).handle,next.handle)
   close(probe(w,0,0).point.y,1.3)
   assert.equal(probe(w,5,0).handle,p.handle)
   assert.equal(probe(w,7,0),null)
   assert.equal(probe(w,8,0),null)
   const accepted=cache.collider(target,a)
   assert.throws(()=>cache.collider(target,bad),/Invalid static mesh index/)
   assert.equal(cache.collider(target,a),accepted)
   assert.throws(()=>w.sync([{...a,mesh:{...a.mesh,revision:-1}},primitive]),/Invalid static mesh revision/)
   assert.equal(probe(w,0,0).handle,next.handle)
   w.sync([a,primitive])
   assert.equal(probe(w,0,0).handle,next.handle)
 }finally{cache.dispose();w.dispose()}
})
test('native terrain stage remains the same independent edit path, with exact rollback',()=>{
 const {A,B}=pageFixture(),w=world()
 try{
   w.addTerrain('page',A.vertices,A.indices);w.sync([])
   const h=probe(w),start=settle(w)
   const edit=w.stageTerrainPartEdit('page',B.vertices,B.indices)
   edit.commit();w.sync([])
   const after=probe(w),end=settle(w)
   assert.ok(start.y-end.y>.45)
   assert.equal(h.handle,after.handle)
   edit.rollback();w.sync([])
   close(probe(w).point.y,h.point.y)
   close(settle(w).y,start.y)
 }finally{w.dispose()}
})
