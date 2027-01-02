
import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import * as T from '@travessia/engine/three'
import {blank,validate,makeWorld,simulate,studioSpec,movementProfile} from '../studio/world.js'
import {environmentDefaults} from '../studio/environment.js'
import {territory,validateTerritory,masks,distanceToStroke} from '../engine/src/territorial-intent.js'
import {drainTerritory} from '../engine/src/drainage-corridor.js'
import {terrainSurfaceSteps} from '../engine/src/terrain-surface.js'
import {mountLivingLandscape} from '../studio/living-landscape.js'
import {studioMotion} from '../studio/player-motion.js'
import {createStudioPlayerSceneBinding} from '../studio/player-scene-binding.js'
import {spawnCharacter} from '../engine/src/index.js'
const stroke=(points=[[-29,-6],[2,-8],[22,-4]])=>({kind:'river',points,radius:4,strength:1,softness:.4,erase:false})
const banks={version:1,mode:'native-graded-bank-v1',minWetAreaM2:350,minWaterCapacityM3:150}
const access={version:1,mode:'kcc-traverse-v1',points:[[0,7],[0,-14]],halfWidthM:4.5}
const fixture=(graded=true,flat=false)=>{const seed=flat?42:2027;return {...blank(),seed,relief:flat?'flat':'hills',amplitude:flat?0:1,environment:{...environmentDefaults,mode:'outdoor',surface:'procedural'},
 ecology:{...territory(seed),strokes:flat?[stroke(),stroke([[20,20],[14,1],[12,-5]])]:[stroke()],hydraulics:{version:1,mode:'section-flow-v1',apronM:1,outlet:'boundary-or-confluence-v1',maxExcavationM3:flat?2000:751.9125,maxWetAreaM2:flat?2000:500,maxWaterCapacityM3:flat?1000:250,...(!flat?{access:structuredClone(access)}:{}),...(graded?{banks:structuredClone(banks)}:{})}}}}
const world=d=>makeWorld(validate(d))
const bytes=a=>Buffer.from(a.buffer,a.byteOffset,a.byteLength),same=(a,b)=>assert.deepEqual(bytes(a),bytes(b))
function digest(f){const h=createHash('sha256'),r=f.ecology.river;for(const a of [f.heights,r.surface,Uint32Array.from(r.triangles)])h.update(bytes(a));h.update(JSON.stringify(r.courses));return h.digest('hex')}
function nativeMesh(field){const it=terrainSurfaceSteps({field,extent:32,uvScale:5,maskAt:field.ecology.maskAt});for(;;){const q=it.next();if(q.done)return q.value}}
function grade(ids,position,h){const [a,b,c]=ids.map(q=>[position.getX(q),position.getZ(q),h[q]]),dx=b[0]-a[0],dz=b[1]-a[1],ex=c[0]-a[0],ez=c[1]-a[1],D=dx*ez-dz*ex;return Math.hypot(((b[2]-a[2])*ez-dz*(c[2]-a[2]))/D,(dx*(c[2]-a[2])-(b[2]-a[2])*ex)/D)}
test('explicit bank profile removes the causal native escarpment without changing water head or adding terrain',()=>{
 const d=fixture(),old=world(fixture(false)).field,next=world(d).field,orig=world({...d,ecology:territory(d.seed)}).field
 assert.equal(digest(old),'e6c12f56aa61d179a56ea6152095bebba07f61fd4dbdc4b48ee8d7700aa912a7')
 assert.equal(old.ecology.river.certificate.banks,undefined);same(old.ecology.river.surface,next.ecology.river.surface)
 const r=next.ecology.river,c=r.certificate
 let restored=0
 for(let q=0;q<next.heights.length;q++){
  assert.ok(next.heights[q]>=old.heights[q]-1e-6&&next.heights[q]<=orig.heights[q]+1e-6)
  if(next.heights[q]===old.heights[q])continue
  restored++;const x=q%r.n*r.step-r.edge,z=Math.floor(q/r.n)*r.step-r.edge
  assert.equal(next.ecology.protectedAt(x,z,r.step*1.45),false)
  assert.ok(r.courses.some(course=>Math.min(distanceToStroke(x,z,course.stroke),distanceToStroke(x,z,course.extension))<=course.radius+1-r.step*1.5))
 }
 assert.equal(restored,366);assert.equal(c.banks.restoredVertices,restored)
 assert.ok(Math.abs(old.ecology.river.certificate.excavationM3-c.excavationM3-c.banks.restoredExcavationM3)<1e-7)
 assert.equal(c.events,199);assert.equal(c.bad,0);assert.equal(c.internal,0);assert.equal(c.unauthorized,0)
 assert.equal(c.minDepth,old.ecology.river.certificate.minDepth);assert.equal(c.maxSlope,old.ecology.river.certificate.maxSlope)
 assert.ok(c.wetAreaM2>370&&c.wetAreaM2<371&&c.waterCapacityM3>157&&c.waterCapacityM3<158)
 const A=nativeMesh(old),B=nativeMesh(next)
 try{
  const ids=A.index.array,position=A.attributes.position;let steep=0,oldNY=0,newNY=0,oldRock=0,newRock=0,max=0
  for(let i=0;i<ids.length;i+=3){const tri=Array.from(ids.slice(i,i+3));if(!tri.some(q=>orig.heights[q]-old.heights[q]>1e-5))continue
   const a=grade(tri,position,old.heights),b=grade(tri,position,next.heights);max=Math.max(max,b)
   if(a>2){steep++;for(const q of tri){oldNY+=A.attributes.normal.getY(q)/3;newNY+=B.attributes.normal.getY(q)/3;oldRock+=A.attributes.color.getX(q)/3;newRock+=B.attributes.color.getX(q)/3}}
  }
  assert.equal(steep,58);assert.ok(max<.85&&oldNY/steep<.61&&newNY/steep>.89&&oldRock/steep>.90&&newRock/steep<.70)
 }finally{A.dispose();B.dispose()}
})
test('explicit minimum capacity/area and mode admission fail atomically; no physical volume is assigned',()=>{
 const d=fixture(),r=d.ecology
 for(const b of [null,{}, {...banks,version:2},{...banks,mode:'unknown'},{...banks,minWetAreaM2:0},{...banks,minWetAreaM2:600},{...banks,minWaterCapacityM3:NaN},{...banks,minWaterCapacityM3:300},{...banks,storedVolumeM3:165}]){
  assert.throws(()=>validateTerritory({...r,hydraulics:{...r.hydraulics,banks:b}},32))
 }
 assert.throws(()=>validateTerritory({...r,hydraulics:{...r.hydraulics,storedVolumeM3:165}},32))
 const f=world({...d,ecology:territory(d.seed)}).field,before=f.heights.slice()
 for(const bank of [{...banks,minWaterCapacityM3:165},{...banks,minWetAreaM2:390}]){
  const recipe={...r,hydraulics:{...r.hydraulics,banks:bank}}
  assert.throws(()=>drainTerritory(recipe,masks(recipe,32,32),f,()=>false),e=>e.code==='RIVER_BANK_BUDGET'&&e.details.actual<e.details.limit)
  same(f.heights,before)
 }
 assert.ok(drainTerritory(r,masks(r,32,32),f,()=>false).certificate.banks)
 // A separately owned basin cannot be silently treated as capacity in a river.
 assert.throws(()=>world({...d,water:{x:0,z:0,size:8,depth:.32,currentX:0,currentZ:0}}))
})
test('same mode and budgets reopen deterministic native geometry, while unmodified natural flat rivers need no bank restoration',()=>{
 const d=fixture(),f=world(d).field,snapshot=f.ecology.checkpoint(),reload=makeWorld(validate(JSON.parse(JSON.stringify(d))),JSON.parse(JSON.stringify(snapshot))).field
 assert.equal(snapshot.identity,'territory/1/0f2116af');assert.equal(reload.ecology.checkpoint().identity,snapshot.identity);assert.equal(digest(reload),digest(f));assert.deepEqual(reload.ecology.river.certificate,f.ecology.river.certificate)
 const changed=fixture();changed.ecology.hydraulics.banks.minWaterCapacityM3=151;assert.throws(()=>makeWorld(validate(changed),snapshot))
 for(const separate of [false,true]){
  const a=fixture(false,true),b=fixture(true,true)
  if(separate){a.ecology.strokes[1]=stroke([[-27,22],[-14,16],[24,18]]);b.ecology.strokes[1]=structuredClone(a.ecology.strokes[1])}
  const before=world(a).field,after=world(b).field;same(before.heights,after.heights);same(before.ecology.river.surface,after.ecology.river.surface);assert.deepEqual(before.ecology.river.triangles,after.ecology.river.triangles)
  assert.equal(after.ecology.river.certificate.banks.restoredVertices,0);assert.equal(after.ecology.river.certificate.events,separate?422:299)
 }
 const steep=fixture();steep.seed=42;steep.amplitude=3;steep.ecology.seed=42;delete steep.ecology.hydraulics.access;steep.ecology.hydraulics.apronM=2;steep.ecology.hydraulics.maxExcavationM3=648.8275
 assert.throws(()=>world(steep),e=>['RIVER_SLOPE','RIVER_BUDGET','RIVER_TOPOLOGY','RIVER_PROFILE','RIVER_DRY_CENTRE','RIVER_BANK_BUDGET'].includes(e.code))
})
test('actual render channel still shares final native height, depth, velocity and wet footprint',()=>{
 const f=world(fixture()).field,r=f.ecology.river,scene=new T.Scene(),mount=mountLivingLandscape(scene,f,null,{value:0},null)
 try{
  const mesh=scene.getObjectByName('Ambiente').children[0],geo=mesh.geometry,p=geo.getAttribute('position'),v=geo.getAttribute('velocity'),depth=geo.getAttribute('depth'),idx=geo.index.array,keys=new Set(),cells=new Set()
  for(let i=0;i<r.triangles.length;i+=3)keys.add(r.triangles.slice(i,i+3).sort((a,b)=>a-b).join(','))
  for(let i=0;i<r.triangles.length;i+=6)cells.add(r.triangles[i])
  for(const [w,L] of [[0,-.068],[.5,0],[1,.068]]){
   r.setStage(w)
   for(let i=0;i<idx.length;i+=3){const ids=[idx[i],idx[i+1],idx[i+2]];for(const weights of [[.2,.3,.5],[.96,.02,.02],[.02,.96,.02],[.02,.02,.96]]){
    const x=ids.reduce((a,q,i)=>a+p.getX(q)*weights[i],0),z=ids.reduce((a,q,i)=>a+p.getZ(q)*weights[i],0),s=r.sample(x,z),d=Math.max(0,ids.reduce((a,q,i)=>a+depth.getX(q)*weights[i],L));assert.ok(s);assert.ok(Math.abs(d-s.depth)<1e-7)
    if(d>1e-8){const vx=ids.reduce((a,q,i)=>a+v.getX(q)*weights[i],0),vz=ids.reduce((a,q,i)=>a+v.getY(q)*weights[i],0);assert.ok(Math.hypot(vx-s.dx,vz-s.dz)<1e-7)}
   }}
  }
  for(let j=0;j<r.n-1;j++)for(let i=0;i<r.n-1;i++){const q=j*r.n+i;for(const ids of [[q,q+1,q+r.n],[q+r.n+1,q+r.n,q+1]])if(ids.every(p=>Number.isFinite(r.surface[p]))&&ids.some(p=>r.surface[p]+.068>f.heights[p]))assert.ok(keys.has(ids.sort((a,b)=>a-b).join(',')))}
  assert.ok(cells.size>0)
 }finally{mount.dispose()}
})
function walk(graded,wetness,offset){
 const d=fixture(graded),w=world(d),f=w.field,r=f.ecology.river;r.setStage(wetness)
 const sim=simulate(d,w),binding=createStudioPlayerSceneBinding({sim,field:f,document:d}),body=spawnCharacter(studioSpec,{x:0,z:7,yaw:0}),motion=studioMotion(movementProfile(d.movementProfile))
 let tick=0,maxX=0,maxY=0,deep=0,maxDelta=0,trace=[]
 try{
  function step(x,z){
   const bx=body.x,bz=body.z;tick++;binding.physics.sync(sim.colliders().concat(f.ecology.colliders(body.x,body.z)))
   motion.step(body,1/60,{x,z},f,binding.physics,()=>{},{time:tick/60,swell:1});sim.step(1/60);maxDelta=Math.max(maxDelta,Math.hypot(body.x-bx,body.z-bz));deep=Math.max(deep,r.submerged(body,0,1));if(body.z<0&&body.z>-15)maxX=Math.max(maxX,Math.abs(body.x));maxY=Math.max(maxY,body.y)
  }
  function go(z,target,count){let reached=false;for(let i=0;i<count;i++){step(0,z);if(z>0?body.z<=target:body.z>=target){reached=true;break}}trace.push(reached)}
  if(offset){for(let i=0;i<120&&Math.abs(body.x)<Math.abs(offset);i++)step(Math.sign(offset),0);for(let i=0;i<15;i++)step(0,0)}
  go(1,-2.7,350);go(1,-6.1,400);if(trace.at(-1))go(1,-13.4,480);go(-1,4.5,650)
  return {trace,tick,maxX,maxY,deep,maxDelta,x:body.x,z:body.z,y:body.y,grounded:body.grounded,water:r.submerged(body,0,1),radius:body.r}
 }finally{binding.releasePhysics();sim.dispose()}
}
test('all six actual Studio access traversals at LOW/HIGH remain byte-exact trajectories after the bank restoration',()=>{
 for(const level of [0,1])for(const offset of [-1,0,1]){
  const a=walk(false,level,offset),b=walk(true,level,offset)
  assert.deepEqual(b,a);assert.deepEqual(b.trace,[true,true,true,true]);assert.ok(b.grounded&&b.water===0&&b.maxX+b.radius<=access.halfWidthM&&b.maxDelta<.15)
 }
})
