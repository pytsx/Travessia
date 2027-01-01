import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import * as T from '@travessia/engine/three'
import {blank,makeWorld,validate,simulate,studioSpec,movementProfile} from '../studio/world.js'
import {environmentDefaults} from '../studio/environment.js'
import {studioMotion} from '../studio/player-motion.js'
import {characterController} from '@travessia/engine/character-controller'
import {spawnCharacter,finishSteps} from '@travessia/engine'
import {defaultRiverCrossing,riverSurfaceGeometry,mountRiverCrossing} from '@travessia/engine/river-crossing'
import {terrainSurfaceSteps} from '../engine/src/terrain-surface.js'
import {atmosphereDome} from '@travessia/engine/graphics'
const option={surfaceDomain:'native-terrain-v1'},dt=1/60
function document(seed,radius){
 const terrainProfile={version:1,size:[32,32],margin:0,resolution:64,seed,biome:'river',weather:'clear',hour:12,valley:{radius,amplitude:4,crossingOffset:0,pathEnd:15,start:15,end:-15},water:{components:[],sharpness:0,current:[.52,0]}}
 return validate({...blank(),terrainProfile,riverCrossing:{...defaultRiverCrossing},environment:{...environmentDefaults,mode:'outdoor'}})
}
const signature=g=>{const h=createHash('sha256');for(const a of [...Object.values(g.attributes),g.index])h.update(Buffer.from(a.array.buffer,a.array.byteOffset,a.array.byteLength));return h.digest('hex')}
const key=(p,i)=>[p.getX(i),p.getY(i),p.getZ(i)].join(',')
function* edges(geometry){
 const counts=new Map(),ix=geometry.index,n=geometry.attributes.position.count
 for(let i=0;i<ix.count;i+=3)for(let j=0;j<3;j++){
  const a=ix.getX(i+j),b=ix.getX(i+(j+1)%3),lo=Math.min(a,b),hi=Math.max(a,b),key=lo*n+hi
  counts.set(key,(counts.get(key)??0)+1)
 }
 for(const [key,count] of counts)yield {a:Math.floor(key/n),b:key%n,count}
}
function widthArea(geometry,limit){
 const p=geometry.attributes.position,ix=geometry.index
 function clip(poly,edge,sign){const out=[];for(let i=0;i<poly.length;i++){
  const a=poly[i],b=poly[(i+1)%poly.length],u=sign*(a[1]-edge),v=sign*(b[1]-edge)
  if(u>=0)out.push(a)
  if((u>=0)!==(v>=0))out.push([a[0]+(b[0]-a[0])*u/(u-v),edge])
 }return out}
 let area=0
 for(let i=0;i<ix.count;i+=3){
  const triangle=[ix.getX(i),ix.getX(i+1),ix.getX(i+2)].map(k=>[p.getX(k),p.getZ(k)])
  const poly=clip(clip(triangle,-limit,1),limit,-1)
  let local=0;for(let j=0;j<poly.length;j++){const a=poly[j],b=poly[(j+1)%poly.length];local+=a[0]*b[1]-a[1]*b[0]}
  area+=Math.abs(local)*.5
 }
 return area
}
function verifySeams(oldGeometry,newGeometry,extent){
 const p=oldGeometry.attributes.position,q=newGeometry.attributes.position
 const boundary=Array.from(edges(oldGeometry)).filter(e=>e.count===1).map(({a,b})=>[p.getX(a),p.getZ(a),p.getX(b),p.getZ(b)])
 for(const e of edges(newGeometry)){
  assert(e.count<=2,'non-manifold water mesh')
  if(e.count!==1)continue
  const a=[q.getX(e.a),q.getZ(e.a)],b=[q.getX(e.b),q.getZ(e.b)]
  if(Math.abs(a[1])===extent&&a[1]===b[1])continue
  const x=(a[0]+b[0])*.5,z=(a[1]+b[1])*.5
  assert(boundary.some(([x0,z0,x1,z1])=>{
   const dx=x1-x0,dz=z1-z0,t=Math.max(0,Math.min(1,((x-x0)*dx+(z-z0)*dz)/(dx*dx+dz*dz)))
   return Math.hypot(x-x0-t*dx,z-z0-t*dz)<1e-5
  }),'unwelded interior water seam')
 }
 assert(Math.abs(widthArea(oldGeometry,extent)-widthArea(newGeometry,extent))<1e-3,'clipped area invariant')
}
test('native crossing surface domain opt-in clips water outside real terrain without walls or collapsed triangles',()=>{
 let clipped=0,unchanged=0,outside=0,afterTriangles=0,beforeTriangles=0
 for(const seed of [42,4172,234890,123456])for(const width of [12,8,5]){
  const doc=document(seed,width),field=makeWorld(doc).field,bed=field.heights.slice()
  const a=riverSurfaceGeometry(field,doc.riverCrossing),b=riverSurfaceGeometry(field,doc.riverCrossing,option),p=a.geometry.attributes.position,q=b.geometry.attributes.position
  try{
   const before=new Map();let over=0
   for(let i=0;i<p.count;i++){if(Math.abs(p.getZ(i))>16)over++;else before.set(key(p,i),i)}
   outside+=over;beforeTriangles+=a.geometry.index.count/3;afterTriangles+=b.geometry.index.count/3
   if(!over){unchanged++;assert.deepEqual(b.grid,a.grid);assert.equal(signature(b.geometry),signature(a.geometry))}
   else{clipped++;assert.equal(b.grid,undefined);if(seed===42&&width===12)verifySeams(a.geometry,b.geometry,16);else assert(Math.abs(widthArea(a.geometry,16)-widthArea(b.geometry,16))<1e-3)}
   const ix=b.geometry.index,d=b.geometry.attributes.depth,u=b.geometry.attributes.uv
   for(let i=0;i<q.count;i++){
    const x=q.getX(i),y=q.getY(i),z=q.getZ(i),orig=before.get(key(q,i))
    assert(Math.abs(z)<=16&&Math.abs(y-field.surface(x))<1e-6)
    if(orig!==undefined){assert.equal(d.getX(i),a.geometry.attributes.depth.getX(orig));assert.equal(u.getX(i),a.geometry.attributes.uv.getX(orig));assert.equal(u.getY(i),a.geometry.attributes.uv.getY(orig))}
    else{assert.equal(Math.abs(z),16);assert(Math.abs(d.getX(i)-Math.max(0,field.surface(x)-field.bed(x,z)))<1e-5)}
   }
   for(let i=0;i<ix.count;i+=3){
    const [a,b,c]=[ix.getX(i),ix.getX(i+1),ix.getX(i+2)],x=q.getX(a),z=q.getZ(a)
    const area=(q.getX(b)-x)*(q.getZ(c)-z)-(q.getX(c)-x)*(q.getZ(b)-z)
    assert(area<0,'nondegenerate upward triangle; no vertical wall')
   }
   assert.deepEqual(field.heights,bed)
  }finally{a.geometry.dispose();b.geometry.dispose()}
 }
 assert(clipped>=11&&unchanged>=1);assert(outside>0)
 console.log({clipped,unchanged,outside,beforeTriangles,afterTriangles})
})
test('positive native course may leave the terrain with no invented connecting water; inverted width is rejected only opt-in',()=>{
 const profile=(seed,radius)=>({version:1,size:[40,40],margin:0,resolution:64,seed,biome:'river',weather:'clear',hour:12,valley:{radius,amplitude:4,crossingOffset:-7,pathEnd:20,start:20,end:-20},water:{components:[],sharpness:0,current:[.52,0]}})
 const create=(seed,radius)=>validate({...blank(),terrainProfile:profile(seed,radius),riverCrossing:{...defaultRiverCrossing,bankPadding:.25},environment:{...environmentDefaults,mode:'outdoor'}})
 const valid=create(25,1.2),field=makeWorld(valid).field,base=riverSurfaceGeometry(field,valid.riverCrossing),next=riverSurfaceGeometry(field,valid.riverCrossing,option)
 try{
  const p=next.geometry.attributes.position
  assert(p.array.every(Number.isFinite))
  assert(Math.min(...Array.from({length:p.count},(_,i)=>p.getX(i)))> -14,'no fake water through the wholly outside stretch')
  for(let i=0;i<p.count;i++)assert(Math.abs(p.getZ(i))<=20)
  verifySeams(base.geometry,next.geometry,20)
 }finally{base.geometry.dispose();next.geometry.dispose()}
 const bad=create(4,.5),f=makeWorld(bad).field,old=f.heights.slice(),legacy=riverSurfaceGeometry(f,bad.riverCrossing)
 legacy.geometry.dispose()
 assert.throws(()=>riverSurfaceGeometry(f,bad.riverCrossing,option),/width is not positive/)
 assert.deepEqual(f.heights,old)
})
test('actual Studio mount uses the existing water renderer and native bed/crossing physics; repeated opt-in player and document exact',()=>{
 const doc=document(42,12),original=JSON.stringify(doc)
 function run(authored){
  const t=makeWorld(authored),f=t.field,simulation=simulate(authored,t),scene=new T.Scene(),clouds=new T.Data3DTexture(),sky=atmosphereDome(scene,{clouds,starDir:[0,1,0]}),ripples=new T.Texture()
  const bedGeo=finishSteps(terrainSurfaceSteps({field:f,extent:16,maskAt:()=>{}})),bed={vertices:bedGeo.attributes.position.array,indices:bedGeo.index.array}
  let activated=0,released=0,kcc,water
  try{
   water=mountRiverCrossing(scene,f,authored.riverCrossing,{...option,sky:sky.uniforms,ripples,activatePhysics(native,{collision}){
    assert.equal(native,f);activated++;const release=simulation.attachRiverTerrain(bed,collision)
    kcc=characterController(studioSpec,f,{extent:16,streamedTerrain:true,splitSupport:false})
    kcc.addTerrain('bed',bed.vertices,bed.indices);kcc.addTerrain('bridge',collision.vertices,collision.indices);kcc.sync(simulation.colliders())
    return ()=>{released++;release();kcc.dispose()}
   }})
   assert(water.active&&simulation.riverActive);assert.equal(activated,1)
   const body=spawnCharacter(studioSpec,{x:6,z:f.river(6)}),motion=studioMotion(movementProfile('explore')),start=body.x
   for(let i=0;i<120;i++){
    motion.step(body,dt,{},f,kcc,undefined,{time:i*dt,swell:1});simulation.step(dt)
   }
   assert(body.grounded&&body.x>start+.05&&f.riverWater.submerged(body,2,1)>.1)
   const r={geometry:signature(water.water.mesh.geometry),body:{x:body.x,z:body.z,y:body.y,grounded:body.grounded},triangles:water.water.mesh.geometry.index.count/3}
   const camera=new T.PerspectiveCamera(60,1,.1,40);camera.position.set(0,5,10);camera.lookAt(0,0,0);camera.updateMatrixWorld(true)
   water.cull(camera);water.update(2,[]);assert.equal(water.water.mesh.material.uniforms.clock.value,2)
   water.dispose();assert.equal(released,1);assert.equal(simulation.riverActive,false)
   assert.throws(()=>simulation.step(dt),/ativação/)
   return r
  }finally{water?.dispose();simulation.dispose();sky.dispose();ripples.dispose();clouds.dispose();bedGeo.dispose()}
 }
 const a=run(doc),b=run(validate(JSON.parse(original)))
 assert.deepEqual(a,b);assert.equal(JSON.stringify(doc),original)
 console.log(a)
})
