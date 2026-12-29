import test from 'node:test'
import assert from 'node:assert/strict'
import {createPosedVegetationSurface} from '../engine/src/posed-vegetation-contact.js'
import {vegetationPoseSnapshot,evaluateVegetationPose} from '../engine/src/vegetation-pose.js'
import { vegetationGeometry, vegetationVertexArrays } from '../engine/src/vegetation.js'
import {sweepSolidContact,staticSolidContactCache} from '../engine/src/character-controller.js'
const I=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1],M=I.slice();M[12]=5;M[13]=2;M[14]=3
const p=(x,y,z)=>({x,y,z})
const snap=vegetationPoseSnapshot({tick:1,time:0,strength:0})
const profile={amplitude:.22,flutter:false}
const surface=createPosedVegetationSurface({positions:[0,0,0,0,2,0,0,0,2],indices:[0,1,2],bend:[0,0,0],faceMaterial:['bark:a'],profile})
const from=p(7,2.5,3.5),to=p(3,2.5,3.5)
const at=(s,q,full=false)=>s.describe({snapshot:snap,instanceMatrix:M,modelMatrix:I,...q,full})
test('native ray uses translated actual plate and does not hit its empty bounding volume',()=>{
 const hit=sweepSolidContact(from,to,['tree'],0,(_,q)=>at(surface,q))
 assert.equal(hit.body,'tree');assert.ok(Math.abs(hit.fraction-.5)<1e-6)
 assert.equal(hit.surface.plateId,'a');assert.ok(Math.abs(hit.contactPoint.x-5)<1e-6)
 assert.equal(sweepSolidContact(p(7,3.8,4.8),p(3,3.8,4.8),['tree'],0,(_,q)=>at(surface,q)),null)
 const hitBall=sweepSolidContact(from,to,['tree'],.1,(_,q)=>at(surface,q));assert.ok(Math.abs(hitBall.fraction-.475)<.0001)
 if(hitBall.surface.status==='surface')assert.ok(Math.abs(hitBall.contactPoint.x-5)<.0001)
 else assert.equal(hitBall.contactPoint,undefined)
})
test('transient surface is never persisted, classifier only executes for winner',()=>{
 let calls=0;const cache=staticSolidContactCache()
 const closer={x:6,z:3.5,r:.2,bottom:2,top:3}
 try{
  const hit=sweepSolidContact(from,to,['tree','rock'],0,(id,q)=>{
   if(id==='rock')return closer
   const solid=at(surface,q),prior=solid.mesh.classify
   solid.mesh.classify=x=>{calls++;return prior(x)}
   return solid
  },cache)
  assert.equal(hit.body,'rock');assert.equal(calls,0)
  assert.throws(()=>sweepSolidContact(from,to,['tree'],0,(_,q)=>({...at(surface,q),transient:false}),cache),/classifier/)
 }finally{cache.dispose()}
})
test('same Float32 authored geometry feeds visual shader and CPU pose without a parallel topology',()=>{
 const mesh=[[0,0,0,0,0,0,2,0,1,0,0,0,2,0,1],[0,1,2]]
 const options={bendHeight:2},arrays=vegetationVertexArrays(mesh,options),g=vegetationGeometry(mesh,options)
 assert.deepEqual(g.attributes.position.array,arrays.positions)
 assert.deepEqual(g.attributes.uv.array,arrays.uv)
 assert.deepEqual(g.attributes.bend.array,arrays.bend)
 assert.deepEqual(evaluateVegetationPose(snap,{position:[0,2,0],bend:1,...profile,instanceMatrix:M}),[5,4,3])
 g.dispose()
})
test('conservative BVH subset agrees with full native geometry across deterministic sweeps',()=>{
 const positions=[],indices=[],bend=[],faceMaterial=[]
 for(let x=0;x<5;x++)for(let y=0;y<5;y++){
  const k=positions.length/3
  positions.push(x*.45,y*.45,0,x*.45+.35,y*.45,0,x*.45,y*.45+.35,0)
  indices.push(k,k+1,k+2);bend.push(.1,.1,.1);faceMaterial.push('wood')
 }
 const s=createPosedVegetationSurface({positions,indices,bend,faceMaterial,profile})
 for(let i=0;i<256;i++){
  const x=4.9+(i%16)*.16,y=1.9+Math.floor(i/16)*.16,radius=i%2?.08:0,from=p(x,y,5),to=p(x,y,1)
  const a=sweepSolidContact(from,to,['tree'],radius,(_,q)=>at(s,q)),b=sweepSolidContact(from,to,['tree'],radius,(_,q)=>at(s,q,true))
  assert.equal(!!a,!!b,'case '+i)
  if(a)assert.ok(Math.abs(a.fraction-b.fraction)<1e-6,'case '+i)
 }
})

import {campaignTreeModel,campaignTreeVariants} from '../games/divina-comedia/src/campaign-tree-visual.js'
import {vegetationParts} from '../engine/src/vegetation-catalogue.js'
import {barkPlateAtTriangle} from '../engine/src/procedural-trees.js'
import {Matrix4,Vector3,Quaternion,Euler} from 'three'
test('both actual campaign wood variants: posed surface subset vs full native, including nonuniform scale, wind, and nearer competing solid',()=>{
 const images=new Uint8Array(32*32*4)
 for(let i=0;i<images.length;i+=4){images[i]=160+(i%13);images[i+1]=110;images[i+2]=220;images[i+3]=150}
 let rnd=734929;const random=()=>((rnd=Math.imul(rnd,1664525)+1013904223>>>0)/4294967296)
 let hits=0,unknown=0,precise=0,maximum=0
 for(const variant of campaignTreeVariants){
  const wood=campaignTreeModel(variant).wood[0],a=vegetationVertexArrays(wood,vegetationParts.wood),p0={...vegetationParts.wood,space:'batch'}
  const s=createPosedVegetationSurface({...a,profile:p0,faceMaterial:Array.from({length:a.indices.length/3},(_,i)=>{const plate=barkPlateAtTriangle(wood,i);return plate?'bark:'+plate.id:'wood'})})
  for(let i=0;i<240;i++){
   const windy=vegetationPoseSnapshot({tick:i,time:i*.35,strength:[0,.83,2.6][i%3],field:{size:32,bytes:images,bounds:[-155,1/320,1/64],blend:(i%17)/16,revision:1}})
   const matrix=new Matrix4().compose(new Vector3(7,1.2,-6),new Quaternion().setFromEuler(new Euler(.025*(i%4),i*.23,.014*(i%5))),new Vector3(1.7,2.9,1.7)).elements.map(Math.fround)
   // Aim across different vertical/radial slices of the same real surface,
   // alternating between rays and spherical native contacts.
   const y=1.2+random()*13,theta=random()*6.283,radius=i%2?.08:0
   const from=p(7+Math.cos(theta)*9,y,-6+Math.sin(theta)*9),to=p(7-Math.cos(theta)*9,y,-6-Math.sin(theta)*9)
   const rock={x:(from.x+7)/2,z:(from.z-6)/2,r:.4,bottom:y-.3,top:y+.3}
   const targets=i%5===0?['rock','tree']:['tree']
   const cast=full=>sweepSolidContact(from,to,targets,radius,(id,q)=>{
     if(id==='rock')return rock
     const d=s.describe({snapshot:windy,instanceMatrix:matrix,modelMatrix:I,...q,full})
     if(d&&!full)maximum=Math.max(maximum,d.candidateCount)
     return d
   })
   const narrow=cast(false),full=cast(true)
   assert.equal(narrow?.body,full?.body,variant+' case '+i)
   if(full){assert.ok(Math.abs(full.fraction-narrow.fraction)<2e-6,variant+' case '+i);if(full.body==='tree'){hits++;if(narrow.surface.status==='surface'){precise++;assert.ok(narrow.contactPoint);if(full.surface.status==='surface')assert.equal(narrow.surface.materialId,full.surface.materialId)}else{unknown++;assert.equal(narrow.contactPoint,undefined)}}}
  }
 }
 assert.ok(hits>100&&precise>20&&unknown>0&&maximum<5500)
 console.log('Actual wood native parity',JSON.stringify({cases:480,hits,precise,unknown,maximum}))
})
