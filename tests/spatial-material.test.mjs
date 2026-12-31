import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {paintPacked} from '../engine/src/pbr-texture.js'
import {surfaceRecipe,surfacePool,surfaceBytes} from '../engine/src/pbr-surfaces.js'
import {materialCatalogue} from '../engine/src/material-catalogue.js'
import {mossFormationOpportunity} from '../engine/src/pbr-coating.js'
import {spatialMossAtlas,spatialMossAt,spatialMaterialProjection} from '../engine/src/spatial-material.js'
import {groundRecipe,structuredGround} from '../games/veredas/src/ground-material.js'
import {landscape} from '../games/veredas/src/land.js'
import {farm,bedAt} from '../games/veredas/src/farming.js'
import {generate} from '../games/veredas/src/world.js'
import {groundToolAuthority} from '../games/veredas/src/ground-tool-action.js'
import * as T from 'three'
import {voxelGeometry,raycastVoxel} from '@travessia/engine/voxel-world'
const hash=x=>createHash('sha256').update(x).digest('hex')
const seed=4172
const land=landscape(seed,'regional-v1'),climatology=land.climatology.recipe
const moistureAt=(x,z,tick)=>bedAt(seed,x,0,z,'dry-loam',tick,climatology).moisture
const near=(a,b)=>Math.abs(a-b)<=.5/255+1e-8

test('original baked v2 material maps are byte-identical after field extraction',()=>{
 const expected={
  'moss-schist':['e368115d1716fd3fb4ff0cc4c63dd6b8f6bb6ee3a1b48addfeb2748a4b263ed7','4ded37a572d24d38c93fc3e8ce1fa32f6b97c91ab76c70e635e8a4db44bade56','dd68d572e018b4ac8668a17747807745f18e02c6607dfe6d94263223e5ef2331'],
  'moss-bark':['6be7e0db64140cada11297d58a31eb01729c198166cc00eccebc479c0d87c4a6','2873d845936184334a76d8918a1a4a9b247afb10c521c22bc5ad218d433be577','976f18abf2716b3065d76663094de0e8c0724bbb8105a162d3834969f4486b22'],
  'moss-loam':['5e01f08f92f7b626dd7b8b6a1c5d117a66787edc059237ba66543e0557b4de3f','f327c4fd3228c23f4d2faecfba349e44bc70adabf321773be6061b52e800b782','73ade034d405f8969b15a040bf99ae47cc623c57fc2d80b3007250183f52c1da']
 }
 for(const [id,h] of Object.entries(expected))assert.deepEqual(paintPacked(materialCatalogue[id].recipe,128,false).map(hash),h)
})

test('one bounded signal atlas supports genuine distinct colony formation on the same substrate',async()=>{
 const recipes=land.materials.slice(1).map(id=>surfaceRecipe(groundRecipe(land,id)))
 const altered=recipes.map(r=>({...r,morphology:{...r.morphology,coat:{...r.morphology.coat,habitat:{humidity:.9,precipitation:.9,shade:.8,exposure:.1}}}}))
 const a=await spatialMossAtlas(recipes,128),b=await spatialMossAtlas(altered,128)
 try{
  assert.equal(a.bytes,174760) // 2 RGBA8 mip chains, not six more PBR maps
  assert.deepEqual(a.texture.image.data,b.texture.image.data)
  const A=land.climatology.sampleAt(-595,-595),B=land.climatology.sampleAt(365,5)
  const lo=mossFormationOpportunity({...A,shade:.58}),hi=mossFormationOpportunity({...B,shade:.58})
  assert.equal(lo,0);assert(hi>.7)
  for(const [layer,profile] of a.layers.entries()){
   let active=0,changedHeight=0
   for(let i=0;i<128*128;i++){
    const q=Array.from(a.texture.image.data.subarray(4*(layer*128*128+i),4*(layer*128*128+i)+4),n=>n/255)
    const dry=spatialMossAt(q,lo,profile),mid=spatialMossAt(q,hi/2,profile),wet=spatialMossAt(q,hi,profile)
    assert.equal(dry.cover,0);assert.equal(dry.heightM,0)
    assert(mid.cover<=wet.cover+1e-9)
    if(wet.cover>.05)active++
    if(wet.heightM>0)changedHeight++
   }
   assert(active>80&&active<128*128*.95&&changedHeight>active/2,'not a global green tint')
  }
 }finally{a.dispose();b.dispose()}
})

test('two actual Veredas regions vary formation on the same physical loam, and moisture uses the existing weather/soil oracle',async()=>{
 const a=spatialMaterialProjection({climatology:land.climatology,moistureAt})
 const b=spatialMaterialProjection({climatology:land.climatology,moistureAt})
 let gA,gB
 try{
  const coords=[[-595,-595],[365,5]],seeds=coords.map(([x,z])=>{const s=generate(seed,{climatologyKey:'regional-v1'});s.player={x,z,y:land.heightAt(x,z)+.1,vy:0,grounded:false};return s})
  gA=await farm(seeds[0]);gB=await farm(seeds[1]);await gA.settle();await gB.settle()
  for(const [i,g] of [gA,gB].entries()){
   const [x,z]=coords[i]
   assert.equal(g.world.top(x,z).material,'dry-loam')
   assert.equal(g.world.land.climatology.recipe.seed,seed)
   const s=g.world.snapshot()
   for(let k=0;k<4;k++)assert.equal(g.groundMoistureAt(x,z),bedAt(seed,x,0,z,'dry-loam',0,climatology).moisture)
   assert.deepEqual(g.world.snapshot(),s)
  }
  await a.initialize(3600,...coords[0]);await b.initialize(3600,...coords[1])
  const A=a.sampleAtGlobal(...coords[0]),B=b.sampleAtGlobal(...coords[1])
  assert(A.resident&&B.resident)
  assert.equal(A.opportunity,0);assert(B.opportunity>.7)
  assert(near(A.moisture,moistureAt(...coords[0],3600)))
  assert(near(B.moisture,moistureAt(...coords[1],3600)))
  assert.notEqual(A.moisture,B.moisture)
 }finally{a.dispose();b.dispose();gA?.world.dispose();gB?.world.dispose()}
})

test('global projection recenter and reload are identical, fixed visits bounded, and no partial climate frame published',async()=>{
 const a=spatialMaterialProjection({climatology:land.climatology,moistureAt})
 const b=spatialMaterialProjection({climatology:land.climatology,moistureAt})
 const c=spatialMaterialProjection({climatology:land.climatology,moistureAt})
 try{
  await a.initialize(3600,5,5);await c.initialize(0,5,5)
  const old=a.texture.image.data.slice(),start=a.stats
  assert(start.climateReads===121&&start.moistureReads===121)
  assert(Math.abs(a.sampleAtGlobal(5,5).moisture-c.sampleAtGlobal(5,5).moisture)>.05)
  let published=null
  for(let t=3601;t<=3900;t++){
   const x=t<3660?5:25,visits=a.step(t,x,5)
   assert(visits<=3);assert.equal(a.step(t,x,5),0)
   if(a.stats.tick!==3600){published=t;break}
   assert.deepEqual(a.texture.image.data,old)
   assert.equal(a.stats.tick,3600)
  }
  assert(published!==null&&published>=3820&&published<=3824)
  assert.equal(a.stats.tick,3660)
  assert.equal(a.stats.climateReads,121+22)
  assert.equal(a.stats.moistureReads,242)
  assert.equal(a.stats.maxVisits,3)
  await b.initialize(3660,25,5)
  assert.deepEqual(a.texture.image.data,b.texture.image.data)
  assert.deepEqual(a.transform.value.toArray(),b.transform.value.toArray())
  for(const x of [-15,0,5,9.9,10,10.1,35])assert.deepEqual(a.sampleAtGlobal(x,5),b.sampleAtGlobal(x,5))
  assert.equal(a.sampleAtGlobal(-10000,9999).resident,false)
 }finally{a.dispose();b.dispose();c.dispose()}
})

test('invalid physical query fails closed without partially publishing a new field',async()=>{
 let fail=false
 const a=spatialMaterialProjection({climatology:land.climatology,moistureAt:(x,z,tick)=>fail&&x>0?NaN:moistureAt(x,z,tick)})
 try{
  await a.initialize(0,5,5)
  const before=a.texture.image.data.slice(),transform=a.transform.value.toArray()
  fail=true;let failed=false
  for(let t=1;t<400;t++)try{a.step(t,5,5)}catch(e){assert.match(e.message,/authoritative soil moisture/);failed=true;break}
  assert(failed);assert.equal(a.stats.tick,0)
  assert.deepEqual(a.texture.image.data,before)
  assert.deepEqual(a.transform.value.toArray(),transform)
 }finally{a.dispose()}
})

test('default and regional Veredas physical tool callback retains material-ID admission, not the optical clock',async()=>{
 for(const key of [null,'regional-v1']){
  const work=groundToolAuthority(),g=await farm(generate(234890,{climatologyKey:key}),{
   authorizeToolFor:(tool,selection)=>selection&&work.supports(tool,selection)?work.authorizeTool:undefined
  }),w=g.world
  try{
   await g.settle();for(let t=0;t<60;t++)w.step(0,0)
   for(const i of [0,1,2,4,5])g.gather('0:0:'+i)
   g.craft('hoe')
   assert.throws(()=>g.groundMoistureAt(w.player.x,w.player.z,'dry-loam'),/Relógio/)
   const p=w.player,d=.65,yaw=Math.PI*5/24,mat=new T.MeshBasicMaterial({side:T.DoubleSide})
   const meshes=[...w.active.values()].filter(q=>!q.lod).map(q=>new T.Mesh(voxelGeometry(q.mesh),mat))
   let ray
   try{ray=raycastVoxel(new T.Raycaster(new T.Vector3(p.x+d*Math.sin(yaw),8,p.z-d*Math.cos(yaw)),new T.Vector3(0,-1,0)),meshes)}
   finally{for(const m of meshes)m.geometry.dispose();mat.dispose()}
   const select=()=>g.preview(ray,'hoe',null,'cell',0),shown=select(),before=w.snapshot(),receipts=[]
   assert(shown.allowed,shown.reason)
   assert.equal(shown.cells[0].material,'dry-loam')
   assert(work.preview(g,shown,select()).ok)
   assert(work.start(g,shown,select(),select,(a,b)=>{receipts.push(w.atomic(()=>g.sculpt(a,b)));return true}))
   for(let t=0;t<108;t++){assert(w.step(0,0));work.advance('hoe')}
   assert.equal(work.record.finishReason,'complete');assert(work.record.committed)
   assert.equal(receipts.length,1);assert.equal(receipts[0].length,1)
   assert.equal(w.pages.revision,before.matter.revision+1)
   assert.deepEqual(w.data.bag,before.bag)
  }finally{w.dispose()}
 }
})
