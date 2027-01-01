import test from 'node:test'
import assert from 'node:assert/strict'
import {farm} from '../src/farming.js'
import {generate} from '../src/world.js'
import {landscape,riverHalfWidth,riverSurfaceAt,water,cell} from '../src/land.js'
import {riverFootprintMayOverlap,nativeDryFootprint,savedDryElevation,riverSlopeBound} from '../src/dry-footprint.js'

function oldOverlap(land,box){
 const c=land.river(box.z),r=riverHalfWidth+riverSlopeBound*box.halfZ
 return box.x+box.halfX>=c-r&&box.x-box.halfX<=c+r
}
function certifiedGap(land,box,steps=1024){
 let gap=Infinity
 for(let k=0;k<=steps;k++){const z=box.z-box.halfZ+2*box.halfZ*k/steps,c=land.river(z);gap=Math.min(gap,Math.max(box.x-box.halfX-c-riverHalfWidth,c-riverHalfWidth-box.x-box.halfX))}
 return gap-riverSlopeBound*box.halfZ/steps
}
test('bounded refined disjoint certificate never admits an actually wet interval over native river profiles',()=>{
 let recovered=0,maximumCalls=0,samples=0
 for(const seed of [1,18,4172,8007,234890])for(const genesis of [false,true]){
  const land=landscape(seed,'regional-v1',genesis)
  for(let z=-100;z<=100;z+=5.25)for(const [halfX,halfZ] of [[.62,.62],[.75,.75],[1,.06],[1.4,1.1]])for(const sign of [-1,1]){
   let extreme=sign>0?-Infinity:Infinity
   for(let j=0;j<=256;j++){const r=land.river(z-halfZ+2*halfZ*j/256);extreme=sign>0?Math.max(extreme,r):Math.min(extreme,r)}
   const box={x:extreme+sign*(riverHalfWidth+halfX+.04),z,halfX,halfZ}
   let calls=0
   const actual=riverFootprintMayOverlap({river:p=>{calls++;return land.river(p)}},box)
   maximumCalls=Math.max(maximumCalls,calls)
   if(!actual){assert.ok(certifiedGap(land,box)>0);if(oldOverlap(land,box))recovered++}
   // Put the box's near edge inside the strip at the extreme sample.
   // At least one actual wet point exists even if it lies near an end.
   const wet={...box,x:extreme+sign*(riverHalfWidth+halfX-.001)}
   assert.equal(riverFootprintMayOverlap(land,wet),true)
   samples++
  }
 }
 assert.ok(recovered>0);assert.ok(maximumCalls<=511)
 assert(riverFootprintMayOverlap({river:()=>NaN},{x:100,z:0,halfX:.62,halfZ:.62}))
 console.log({samples,recovered,maximumCalls})
})
test('refined dry footprint keeps complete triangle coverage; uncertain or invalid sources remain closed',()=>{
 const land={river:()=>0},box={x:4.3,z:0,halfX:.5,halfZ:.5}
 assert.ok(oldOverlap(land,box));assert.equal(riverFootprintMayOverlap(land,box),false)
 function world(missing=false,source=land){
  const vertices=[],indices=[]
  for(let j=0;j<=4;j++)for(let i=0;i<=4;i++)vertices.push(3.8+i*.25,2.8,-.5+j*.25)
  for(let j=0;j<4;j++)for(let i=0;i<4;i++){const a=j*5+i,b=a+1,c=a+5,d=c+1;if(!missing||i!==1||j!==1)indices.push(a,c,b,b,c,d)}
  return {land:source,surface:()=>({y:2.8}),active:new Map([['native',{lod:0,mesh:{vertices,indices}}]])}
 }
 assert.equal(nativeDryFootprint(world(false),box),true)
 assert.equal(nativeDryFootprint(world(true),box),false)
 assert.equal(nativeDryFootprint(world(false,{river:()=>NaN}),box),false)
 const wet={...box,x:4};assert(riverFootprintMayOverlap(land,wet))
 assert.equal(savedDryElevation(land,wet,2.8),false)
})
async function walk(game,x,z){
 const w=game.world
 for(let i=0;i<1800;i++){
  const dx=x-w.player.x,dz=z-w.player.z,d=Math.hypot(dx,dz)
  if(d<.07)return
  if(i%18===0)await game.settle()
  const u=Math.min(.052,d)/d
  if(!w.step(dx*u,dz*u))await game.settle()
 }
 assert.fail('native KCC route blocked')
}
async function arrive(g){
 await g.settle()
 for(const i of [0,1,2,4,5])g.gather('0:0:'+i)
 g.craft('axe');g.craft('hoe');g.gather('0:0:3','axe');g.craft('board');g.craft('board')
 for(const [x,z] of [[4.3,3],[10.9,3],[14.4,3],[14.4,11.25]])await walk(g,x,z)
 await g.settle()
}
function nativeSupport(w,box){
 let min=Infinity,max=-Infinity
 for(let j=0;j<=20;j++)for(let i=0;i<=20;i++){
  const x=box.x-box.halfX+i*box.halfX/10,z=box.z-box.halfZ+j*box.halfZ/10,p=w.surface(x,z)
  assert.ok(p&&Number.isFinite(p.y)&&p.y>=cell)
  assert.equal(riverSurfaceAt(w.land,x,z),null)
  min=Math.min(min,p.y);max=Math.max(max,p.y)
 }
 return {min,max}
}
for(const kind of ['crop','fence'])test('real paid '+kind+' on certified dry low bank, preserves true wet denial and reopens',async()=>{
 const g=await farm(generate(4172,{climatologyKey:'regional-v1'})),w=g.world
 try{
  await arrive(g)
  const box=kind==='crop'?{x:12.60943870079822,z:11.25,halfX:.62,halfZ:.62}:{x:12.672162820029118,z:11.25,halfX:1,halfZ:.06}
  const {x,z}=box,p=w.surface(x,z),support=nativeSupport(w,box)
  assert.ok(p.y<water&&support.max-support.min<.20)
  assert.ok(certifiedGap(w.land,box)>0)
  assert.equal(oldOverlap(w.land,box),true,'old coarse midpoint could not certify this dry lowland')
  assert.equal(riverFootprintMayOverlap(w.land,box),false)
  assert.equal(savedDryElevation(w.land,box,p.y),true)
  assert.equal(nativeDryFootprint(w,box,kind==='crop'?.04:0),true)
  const before=w.snapshot()
  // Genuine native wet bank is never admitted, and no inventory changes.
  const wet={...box,x:w.land.river(z)}
  assert(riverFootprintMayOverlap(w.land,wet));assert.equal(savedDryElevation(w.land,wet,2.8),false)
  assert.throws(()=>w.atomic(()=>g.refill(x,z)),/água do rio/)
  assert.deepEqual(w.snapshot(),before)
  if(kind==='crop'){
   const bed=w.atomic(()=>g.till(x,z))
   assert.equal(bed.y,p.y);assert.equal(w.data.beds.length,1)
   w.atomic(()=>g.tend(bed,'sow'));assert.equal(bed.planted,true);assert.equal(w.data.bag.seed,before.bag.seed-1)
  }else{
   w.atomic(()=>g.build('fence',x,z))
   assert.equal(w.data.buildings[0].y,p.y);assert.equal(w.data.bag.board,before.bag.board-1)
  }
  const snap=w.snapshot(),reopened=await farm(JSON.parse(JSON.stringify(snap)))
  try{await reopened.settle();assert.deepEqual(reopened.world.snapshot(),snap);assert.equal(reopened.world.physics.terrainCount,9)}
  finally{reopened.world.dispose()}
  console.log({kind,x,z,center:p.y,support,certifiedGap:certifiedGap(w.land,box),recipe:snap.version})
 }finally{w.dispose()}
})
