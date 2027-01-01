
import test from 'node:test'
import assert from 'node:assert/strict'
import {blank,validate,makeWorld,simulate,studioSpec,movementProfile} from '../studio/world.js'
import {environmentDefaults} from '../studio/environment.js'
import {territory,validateTerritory,masks,distanceToStroke} from '../engine/src/territorial-intent.js'
import {drainTerritory} from '../engine/src/drainage-corridor.js'
import {studioMotion} from '../studio/player-motion.js'
import {createStudioPlayerSceneBinding} from '../studio/player-scene-binding.js'
import {spawnCharacter} from '../engine/src/index.js'

const access={version:1,mode:'kcc-traverse-v1',points:[[0,7],[0,-14]],halfWidthM:4.5}
const fixture=(enable=true)=>({...blank(),seed:2027,relief:'hills',amplitude:1,environment:{...environmentDefaults,mode:'outdoor',surface:'procedural'},
 ecology:{...territory(2027),strokes:[{kind:'river',points:[[-29,-6],[2,-8],[22,-4]],radius:4,strength:1,softness:.4,erase:false}],hydraulics:{version:1,mode:'section-flow-v1',apronM:1,outlet:'boundary-or-confluence-v1',maxExcavationM3:751.9125,maxWetAreaM2:500,maxWaterCapacityM3:250,...(enable?{access:structuredClone(access)}:{})}}})
const world=d=>makeWorld(validate(d))
const bytes=a=>Buffer.from(a.buffer,a.byteOffset,a.byteLength)
const same=(a,b)=>assert.deepEqual(bytes(a),bytes(b))
test('explicit native access recipe does not silently modify original hydraulic mode or support limits',()=>{
 const d=fixture(),r=d.ecology,legacy=fixture(false).ecology
 assert.equal(validateTerritory(r,32),r);assert.equal(validateTerritory(legacy,32),legacy)
 for(const a of [null,{}, {...access,version:2},{...access,mode:'unknown'},{...access,grade:2},{...access,halfWidthM:0},{...access,halfWidthM:Infinity},{...access,points:[[0,7],[0,7]]},{...access,points:[[0,7],[100,-14]]},{...access,points:Array(2)}])
  assert.throws(()=>validateTerritory({...r,hydraulics:{...r.hydraulics,access:a}},32))
 const original=world({...d,ecology:territory(d.seed)}).field,base=world(fixture(false)).field,f=world(d).field,river=f.ecology.river
 // All access modifications restore part of an already-authorized cut,
 // never add above original, never excavate extra or touch other places.
 same(river.surface,base.ecology.river.surface)
 let changed=0
 for(let q=0;q<f.heights.length;q++){
  assert.ok(f.heights[q]>=base.heights[q]-1e-6&&f.heights[q]<=original.heights[q]+1e-6)
  if(f.heights[q]===base.heights[q])continue
  const x=q%river.n*river.step-river.edge,z=Math.floor(q/river.n)*river.step-river.edge
  assert.ok(distanceToStroke(x,z,access)<=access.halfWidthM);assert.equal(f.ecology.protectedAt(x,z,river.step*1.45),false);changed++
 }
 assert.equal(changed,189);assert.equal(base.ecology.river.certificate.access,undefined)
 const c=river.certificate
 assert.equal(c.events,220);assert.equal(c.bad,0);assert.equal(c.unauthorized,0);assert.equal(c.internal,0)
 assert.equal(c.access.restoredVertices,changed);assert.ok(c.access.maxGrade<.85&&c.minDepth>.28)
 assert.ok(c.excavationM3<494&&c.excavationM3<base.ecology.river.certificate.excavationM3)
})
test('invalid dry-only access and wet endpoints roll back actual native bed; author receipt reopens exactly',()=>{
 const d=fixture(),base={...d,ecology:territory(d.seed)},f=world(base).field,before=f.heights.slice()
 for(const points of [[[0,7],[0,15]],[[0,-7],[0,-14]]]){
  const recipe={...d.ecology,hydraulics:{...d.ecology.hydraulics,access:{...access,points}}}
  assert.throws(()=>drainTerritory(recipe,masks(recipe,32,32),f,()=>false),e=>e.code==='RIVER_ACCESS')
  same(f.heights,before)
 }
 const w=world(d),snapshot=w.field.ecology.checkpoint(),reload=makeWorld(validate(JSON.parse(JSON.stringify(d))),JSON.parse(JSON.stringify(snapshot)))
 assert.equal(snapshot.identity,'territory/1/e1ef57a9');assert.equal(reload.field.ecology.checkpoint().identity,snapshot.identity)
 same(reload.field.heights,w.field.heights);same(reload.field.ecology.river.surface,w.field.ecology.river.surface)
 assert.deepEqual(reload.field.ecology.river.triangles,w.field.ecology.river.triangles);assert.deepEqual(reload.field.ecology.river.certificate,w.field.ecology.river.certificate)
 const changed=fixture();changed.ecology.hydraulics.access.halfWidthM=5
 assert.throws(()=>makeWorld(validate(changed),snapshot))
})
test('authored access final triangles and native water depth/current remain the same authority at three stages',()=>{
 const f=world(fixture()).field,r=f.ecology.river,bed=f.heights,keys=new Set(),xy=q=>[q%r.n*r.step-r.edge,Math.floor(q/r.n)*r.step-r.edge]
 for(let i=0;i<r.triangles.length;i+=3){
  const ids=r.triangles.slice(i,i+3);keys.add(ids.slice().sort((a,b)=>a-b).join(','))
  const [a,b,c]=ids.map(q=>[...xy(q),r.surface[q]]),dx=b[0]-a[0],dz=b[1]-a[1],ex=c[0]-a[0],ez=c[1]-a[1],D=dx*ez-dz*ex,sx=((b[2]-a[2])*ez-dz*(c[2]-a[2]))/D,sz=(dx*(c[2]-a[2])-(b[2]-a[2])*ex)/D
  for(const [wetness,L] of [[0,-.068],[.5,0],[1,.068]]){r.setStage(wetness);for(const weights of [[.2,.3,.5],[.96,.02,.02],[.02,.96,.02],[.02,.02,.96]]){
   const x=ids.reduce((v,q,i)=>v+xy(q)[0]*weights[i],0),z=ids.reduce((v,q,i)=>v+xy(q)[1]*weights[i],0),depth=Math.max(0,ids.reduce((v,q,i)=>v+(r.surface[q]+L-bed[q])*weights[i],0)),s=r.sample(x,z)
   assert.ok(s);assert.ok(Math.abs(s.depth-depth)<1e-6);if(depth>1e-8){assert.ok(sx*s.dx+sz*s.dz<1e-6);assert.ok(Math.hypot(sx,sz)<=.25001)}
  }}
 }
 for(let j=0;j<r.n-1;j++)for(let i=0;i<r.n-1;i++){const q=j*r.n+i;for(const ids of [[q,q+1,q+r.n],[q+r.n+1,q+r.n,q+1]])if(ids.every(p=>Number.isFinite(r.surface[p]))&&ids.some(p=>r.surface[p]+.068>bed[p]))assert.ok(keys.has(ids.slice().sort((a,b)=>a-b).join(',')))}
})
function walk(d,wetness,offset,enabled){
 const w=world(d),f=w.field,r=f.ecology.river;r.setStage(wetness)
 const sim=simulate(d,w),binding=createStudioPlayerSceneBinding({sim,field:f,document:d}),body=spawnCharacter(studioSpec,{x:0,z:7,yaw:0}),motion=studioMotion(movementProfile(d.movementProfile))
 let tick=0,deep=0,maxX=0,maxY=0,maxDelta=0,trace=[]
 try{
  function step(x,z){
   const bx=body.x,bz=body.z;tick++
   binding.physics.sync(sim.colliders().concat(f.ecology.colliders(body.x,body.z)))
   motion.step(body,1/60,{x,z},f,binding.physics,()=>{},{time:tick/60,swell:1})
   sim.step(1/60);maxDelta=Math.max(maxDelta,Math.hypot(body.x-bx,body.z-bz))
   deep=Math.max(deep,r.submerged(body,0,1));if(body.z<0&&body.z>-15)maxX=Math.max(maxX,Math.abs(body.x));maxY=Math.max(maxY,body.y)
  }
  function go(z,target,count){let reached=false;for(let i=0;i<count;i++){step(0,z);if(z>0?body.z<=target:body.z>=target){reached=true;break}}trace.push(reached)}
  if(offset){for(let i=0;i<120&&Math.abs(body.x)<Math.abs(offset);i++)step(Math.sign(offset),0);for(let i=0;i<15;i++)step(0,0)}
  go(1,-2.7,350);go(1,-6.1,400);if(trace.at(-1))go(1,-13.4,480);go(-1,4.5,650)
  return {trace,tick,deep,maxX,maxY,maxDelta,body:{x:body.x,z:body.z,y:body.y,grounded:body.grounded,water:r.submerged(body,0,1)},footprintInside:maxX+body.r<=access.halfWidthM}
 }finally{binding.releasePhysics();sim.dispose()}
}
test('real native Studio motion traverses six high/low crossing lanes without teleport or a change in KCC',()=>{
 const blocked=walk(fixture(false),.5,0,false);assert.ok(!blocked.trace.every(Boolean),'reproduce the unassisted R40 hill bank')
 for(const level of [0,1])for(const offset of [-1,0,1]){
  const result=walk(fixture(),level,offset,true)
  assert.deepEqual(result.trace,[true,true,true,true]);assert.ok(result.tick>600&&result.tick<700)
  assert.ok(result.deep>.58&&result.deep<.74&&result.footprintInside&&result.maxY<.1)
  assert.ok(result.body.grounded&&result.body.water===0&&Math.abs(result.body.y)<.015)
  assert.ok(result.maxDelta<.15,'bounded native step, not a warp')
 }
})
