import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import * as T from 'three'
import {surfacePool} from '../engine/src/pbr-surfaces.js'
import {materialCatalogue} from '../engine/src/material-catalogue.js'
import {responsiveSurface} from '../engine/src/material-relations.js'
import {terrainGrid} from '../engine/src/terrain.js'
import {territory,livingEnvironment} from '../engine/src/living-environment.js'
import {configureSceneAtmosphere} from '../engine/src/atmosphere-runtime.js'
import {configureAtmosphereOptics} from '../engine/src/layered-fog.js'
import {daylight} from '../engine/src/daylight.js'
import {atmosphereDome} from '../engine/src/sky.js'

function fixture(angular=false){
 const scene=new T.Scene()
 configureSceneAtmosphere(scene,{color:0x223344,density:.03,layer:{height:12}})
 if(angular){configureAtmosphereOptics(scene,'column-v1');scene.fog=new T.FogExp2(0x223344,.03)}
 const clouds=new T.Data3DTexture(),sky=atmosphereDome(scene,{clouds,starDir:[.4,.8,-.44]})
 const rig=daylight(scene,{sky:sky.uniforms,quality:1})
 return {scene,rig,dispose(){rig.dispose();sky.dispose();clouds.dispose()}}
}
function capture(material){
 const shader={...T.ShaderLib.standard,uniforms:{}}
 material.onBeforeCompile(shader)
 return {shader,key:material.customProgramCacheKey(),hash:createHash('sha256').update(shader.vertexShader+shader.fragmentShader).digest('hex')}
}
function match(a,b,rig){
 assert.equal(a.hash,b.hash,'shader source invariant of atlas readiness order')
 assert.equal(a.key,b.key,'program key must include live upstream variant')
 assert.deepEqual(Object.keys(a.shader.uniforms).sort(),Object.keys(b.shader.uniforms).sort())
 for(const s of [a,b]){
  const u=s.shader.uniforms
  assert.equal(u.solarDepth.value,rig.uniforms.solarDepth.value)
  assert.equal(u.solarMist.value,rig.fog.texture)
  assert.ok(u.layerFogShape&&u.spatialMossSignals&&u.surfaceSite)
  assert.equal((s.shader.fragmentShader.match(/float travessiaSolarVisibility=1\./g)??[]).length,1)
 }
 assert.equal(a.shader.uniforms.spatialMossSignals.value,b.shader.uniforms.spatialMossSignals.value)
 assert.notEqual(a.shader.uniforms.surfaceSite,b.shader.uniforms.surfaceSite)
 assert.notEqual(a.shader.uniforms.surfaceMoss,b.shader.uniforms.surfaceMoss)
}
for(const angular of [false,true])test('native atlas completion preserves earlier daylight/fog shader ownership, angular='+angular,async()=>{
 const field=terrainGrid(32,128,()=>0);field.ecology=livingEnvironment({field,recipe:{...territory(42),biome:'humid'},extent:32,readOnlyBed:true})
 const world=fixture(angular),next=fixture(!angular),pool=surfacePool(),lease=pool.acquire(materialCatalogue['split-shale'].recipe,0)
 const early=responsiveSurface(lease,{field,position:{x:1,z:2}}),late=responsiveSurface(lease,{field,position:{x:3,z:4}}),cancelled=responsiveSurface(lease,{field,position:{x:5,z:6}})
 const materials=[early.material,late.material,cancelled.material]
 try{
  world.rig.bindMaterial(early.material);world.rig.bindMaterial(cancelled.material)
  const initial=early.material.onBeforeCompile,pending=capture(early.material),beforeKey=pending.key,stats=pool.stats
  assert.ok(pending.shader.uniforms.solarDepth&&pending.shader.uniforms.layerFogShape)
  assert.equal(pending.shader.uniforms.spatialMossSignals,undefined)
  assert.equal(early.material.aoMap,lease.material.roughnessMap)
  if(!angular)assert.equal(pending.hash,'3833cc42665a3c3ae8e7207654701539664e6925089cfdd5a5219dcd5f9ecf76')
  cancelled.dispose();const cancelledKey=cancelled.material.customProgramCacheKey(),cancelledCompile=cancelled.material.onBeforeCompile
  await Promise.all([early.ready,late.ready,cancelled.ready])
  world.rig.bindMaterial(early.material);world.rig.bindMaterial(late.material)
  const a=capture(early.material),b=capture(late.material)
  if(!angular)assert.equal(b.hash,'b2a7289977a16639612701dbba2701f1c926f5bf436d43b754e98d4afca4b23e')
  match(a,b,world.rig)
  assert.equal(early.material.onBeforeCompile,initial,'do not replace native bound hook')
  assert.notEqual(a.key,beforeKey);assert.ok(a.key.includes('|relations-v1|colonists-'))
  assert.equal(early.material.aoMap,null);assert.equal(late.material.aoMap,null)
  for(const m of materials)for(const slot of ['map','normalMap','roughnessMap'])assert.equal(m[slot],lease.material[slot])
  assert.equal(early.signalBytes,87380);assert.equal(late.signalBytes,87380)
  assert.equal(cancelled.signalBytes,0);assert.equal(cancelled.material.aoMap,lease.material.roughnessMap)
  assert.equal(cancelled.material.onBeforeCompile,cancelledCompile);assert.equal(cancelled.material.customProgramCacheKey(),cancelledKey)
  assert.deepEqual(pool.stats,stats)
  // Move both actual resident materials to a different scene owner/optical
  // variant, retaining the same atlas and returning to the original key.
  for(const m of [early.material,late.material])next.rig.bindMaterial(m)
  const c=capture(early.material),d=capture(late.material);match(c,d,next.rig)
  for(const m of [early.material,late.material])world.rig.bindMaterial(m)
  const e=capture(early.material),f=capture(late.material);match(e,f,world.rig)
  assert.equal(e.hash,a.hash);assert.equal(e.key,a.key)
  assert.equal(e.shader.uniforms.spatialMossSignals.value,a.shader.uniforms.spatialMossSignals.value)
 }finally{early.dispose();late.dispose();cancelled.dispose();lease.release();pool.dispose();world.dispose();next.dispose()}
})
test('native default Three cache key snapshots distinct prior shader callback source; dynamic upstream key follows actual variant',()=>{
 const world=fixture(),a=new T.MeshStandardMaterial(),b=new T.MeshStandardMaterial(),c=new T.MeshStandardMaterial()
 try{
  a.onBeforeCompile=function(shader){shader.fragmentShader+='\n// A'}
  b.onBeforeCompile=function(shader){shader.fragmentShader+='\n// B'}
  let variant=0;c.customProgramCacheKey=()=> 'native-material-'+variant
  c.onBeforeCompile=function(shader){shader.fragmentShader+='\n// native-material-'+variant}
  const ka=a.customProgramCacheKey(),kb=b.customProgramCacheKey();assert.notEqual(ka,kb)
  for(const m of [a,b,c])world.rig.bindMaterial(m)
  assert.ok(a.customProgramCacheKey().startsWith(ka));assert.ok(b.customProgramCacheKey().startsWith(kb))
  assert.notEqual(a.customProgramCacheKey(),b.customProgramCacheKey())
  const prior=capture(c);variant=1;c.needsUpdate=true
  const changed=capture(c)
  assert.ok(prior.key.startsWith('native-material-0'));assert.ok(changed.key.startsWith('native-material-1'))
  assert.notEqual(prior.hash,changed.hash)
  variant=0;c.needsUpdate=true
  const restored=capture(c);assert.equal(restored.key,prior.key);assert.equal(restored.hash,prior.hash)
 }finally{a.dispose();b.dispose();c.dispose();world.dispose()}
})
