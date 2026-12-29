import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {generateWorld,finishSteps} from '@travessia/engine'
import {terrainSurfaceSteps} from '@travessia/engine/graphics'
import {terrainSectorSteps} from '../../../engine/src/terrain-sector.js'
import {proceduralTerrainMaterial} from '@travessia/engine/procedural-terrain'
import {materialCatalogue} from '../../../engine/src/material-catalogue.js'
import {surfaceBytes,surfacePool} from '@travessia/engine/pbr-surfaces'
import {gameSpec} from '../game.js'
import {relief} from '../src/relevo.js'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
const mask=(_x,_z,_ny,out)=>{out[0]=0;out[1]=1;out[2]=1}
test('authored real sand deposits share native vertices and preserve the entire height/river field across seeds',()=>{
 for(const seed of [41,42,234890,234891]){
  const orig=generateWorld({...gameSpec.world,...gameSpec.variants[0],seed}),f=relief(0,seed),b=relief(0,seed)
  assert.deepEqual(f.heights,orig.heights);assert.equal(f.terrainDeposit.bytes,37249)
  assert.equal(f.terrainDeposit.material,'river-sand');let sand=0
  for(let j=0;j<=192;j++)for(let i=0;i<=192;i++){
   const k=j*193+i,x=i*.75-72,z=j*.75-72,w=f.terrainDeposit.byteAtVertex(k)
   assert.equal(w,b.terrainDeposit.byteAtVertex(k));assert.equal(f.terrainDeposit.weightAt(x,z),w/255)
   if(w){assert.equal(f.bridge(x,z),false);assert.equal(f.depth(x,z),0);assert.ok(Math.abs(x)>13.5);assert.ok(Math.abs(x-f.path(z))>4.5);assert.ok(Math.abs(x)<52&&Math.abs(z)<52);assert.ok(f.bed(x,z)>f.surface(x)+.16)}
   if(w>=128){assert.equal(f.surfaceMaterialAt(x,z),'river-sand');sand++}else assert.equal(f.surfaceMaterialAt(x,z),undefined)
   assert.equal(f.height(x,z),orig.height(x,z));assert.equal(f.depth(x,z),orig.depth(x,z))
  }
  assert.ok(sand>40);assert.equal(f.surfaceMaterialAt(1e4,0),undefined)
  if(seed===234890){const full=finishSteps(terrainSurfaceSteps({field:f,extent:72,maskAt:mask})),tile=finishSteps(terrainSectorSteps({field:f,x:2,z:3,cells:32,maskAt:mask}));const a=full.attributes.terrainDepositWeight,t=tile.geometry.attributes.terrainDepositWeight;assert.ok(a.normalized&&t.normalized);for(let j=0;j<=32;j++)for(let i=0;i<=32;i++)assert.equal(t.array[j*33+i],a.array[(96+j)*193+64+i]);full.dispose();tile.geometry.dispose()}
 }
 assert.equal(relief(1,41).terrainDeposit,undefined)
})
test('native KCC foot contact on authored sand remains sand under wetness, with existing footprint/audio authority',()=>{
 const g=new Game({...fresh('Sand proof',true),seeds:{0:234890}})
 try{g.mobs=[];g.friends=[];g.shots=[];g.warnings=[];Object.assign(g.p,{x:17,z:18.5,y:0,yaw:0,pitch:0,vx:0,vz:0});g.disposeMotion();g.createMotion();const materials=new Set()
  for(let i=0;i<35;i++){g.tick(1/60,{z:-1});if(g.footMaterial)materials.add(g.footMaterial)}
  assert.deepEqual([...materials],['river-sand']);assert.ok(g.p.grounded&&g.p.z>20);assert.ok(g.environment.effects.some(e=>e.material==='river-sand'&&e.life===11));assert.equal(g.environment.sampleSurface({x:17,z:18.5}),'river-sand')
  g.climate.set('storm');for(let i=0;i<420;i++)g.tick(1/60,{});assert.ok(g.environment.wet>.55);assert.equal(g.environment.sampleSurface({x:17,z:18.5}),'river-sand')
 }finally{g.disposeMotion()}
})
test('catalogue PBR sand adds precisely one lease, explicit conditional gradient samples and fails closed for inadequate sampler budget',()=>{
 const options={recipe:{seed:41},quality:0}
 const pool=surfacePool()
 const base=proceduralTerrainMaterial(options)
 const deposit=proceduralTerrainMaterial({...options,depositMaterial:'river-sand'})
 const borrowed=proceduralTerrainMaterial({...options,depositMaterial:'river-sand',pool})
 try{
  assert.equal(base.maps.length,9)
  assert.equal(deposit.maps.length,12)
  assert.equal(deposit.bytes-base.bytes,surfaceBytes(0))
  const shader=()=>({uniforms:{},vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader})
  const a=shader(),b=shader(),c=shader()
  base.material.onBeforeCompile(a)
  deposit.material.onBeforeCompile(b,{capabilities:{maxTextures:16}})
  borrowed.material.onBeforeCompile(c,{capabilities:{maxTextures:16}})
  assert.equal(a.uniforms.terrainDepositColor,undefined)
  assert.equal(b.uniforms.terrainDepositColor.value,deposit.maps[9])
  assert.equal(b.uniforms.terrainDepositNormal.value,deposit.maps[10])
  assert.equal(b.uniforms.terrainDepositFrequency.value,5/materialCatalogue['river-sand'].recipe.detail.meters)
  assert.match(b.vertexShader,/vTerrainDepositWeight=terrainDepositWeight/)
  const samples=src=>[...src.matchAll(/textureGrad\(terrainDeposit(\w+),terrainDepositUV,terrainDepositDx,terrainDepositDy\)/g)].map(m=>m[1])
  assert.deepEqual(samples(c.fragmentShader),['Color','Normal','Roughness'])
  assert.deepEqual(samples(b.fragmentShader),['Color','Normal'])
  assert.match(b.fragmentShader,/if\(terrainDepositBlend>0\.\)\{\s*depositSample=textureGrad\(terrainDepositNormal/)
  assert.match(b.fragmentShader,/mix\(dryRoughness,depositSample\.a,terrainDepositBlend\)/)
  assert.match(b.fragmentShader,/vec3 depositN=depositSample\.xyz/)
  const fallback=shader()
  deposit.material.onBeforeCompile(fallback,{capabilities:{maxTextures:14}})
  assert.equal(fallback.uniforms.terrainDepositColor,undefined)
  assert.deepEqual(deposit.material.userData.terrainDepositUnavailable,{required:15,available:14})
  assert.equal(fallback.fragmentShader,a.fragmentShader)
  assert.throws(()=>proceduralTerrainMaterial({...options,depositMaterial:'not-a-material'}),RangeError)
 }finally{base.release();deposit.release();borrowed.release();pool.dispose()}
})
