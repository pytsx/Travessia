import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {defineWaterBedOptics,sampleWaterBedOptics} from '../engine/src/water.js'
import {waterBedDepthAttribute,waterBedLight} from '../engine/src/water-bed-light.js'
import {proceduralTerrainMaterial} from '../engine/src/terrain-procedural.js'
import {campaignWaterBedOptics} from '../games/divina-comedia/src/water-presentation.js'
import {relief} from '../games/divina-comedia/src/relevo.js'
const p=campaignWaterBedOptics(0)
test('physical optical path has Fresnel head-on versus grazing, depth and weather, preserves true shallow bed',()=>{
 assert.equal(p.version,2);assert.throws(()=>defineWaterBedOptics({...p,bodyExtinction:0}),RangeError)
 const shallow=sampleWaterBedOptics(p,{depth:.05,refractedY:.85}),channel=sampleWaterBedOptics(p,{depth:.69,refractedY:.85})
 assert.ok(shallow.transmission>.8&&channel.transmission>.35&&channel.transmission<.5)
 assert.ok(shallow.reflection>.02&&shallow.reflection<.021)
 const grazing=sampleWaterBedOptics(p,{depth:.69,refractedY:.66,fresnel:.9**5})
 assert.ok(grazing.reflection>.58&&grazing.transmission<channel.transmission)
 assert.ok(sampleWaterBedOptics(p,{depth:.69,waterOffset:.09,refractedY:.85}).transmission<channel.transmission)
 assert.ok(sampleWaterBedOptics(p,{depth:.69,rain:1}).transmission<channel.transmission*.35)
 for(const profile of [p,campaignWaterBedOptics(1),campaignWaterBedOptics(5)])for(const d of [0,.05,.3,.69,3])for(const f of [0,.2,.6,1]){
  const o=sampleWaterBedOptics(profile,{depth:d,fresnel:f});assert.ok(o.reflection+o.transmission<=1+1e-9);assert.equal(o.caustics,0)
 }
 assert.ok(campaignWaterBedOptics(1).clarity<p.clarity)
})
test('actual native terrain receiver signed depth and direct sun hook, zero additional sampler or geometry',()=>{
 const f=relief(0,234890),n=f.resolution,geo=new T.PlaneGeometry(144,144,n,n);geo.rotateX(-Math.PI/2);const pos=geo.attributes.position
 for(let i=0;i<pos.count;i++)pos.setY(i,f.heights[i]);const bytes=waterBedDepthAttribute(geo,{surface:f.surface,bank:f.bank}),a=geo.attributes.waterBedDepth
 assert.equal(bytes,pos.count*4);assert.equal(a.count,pos.count);let wet=0,dry=0;for(let i=0;i<pos.count;i++){const x=pos.getX(i),z=pos.getZ(i),d=a.getX(i);assert.ok(Math.abs(d-Math.min(f.surface(x)-pos.getY(i),1.9-f.bank(x,z)))<.00002);if(d>0){wet++;assert.ok(f.bank(x,z)<1.9)}else dry++}
 assert.ok(wet>100&&dry>wet*5)
 const sky={starDir:{value:new T.Vector3(0,1,0)},rain:{value:0},overcast:{value:0},night:{value:0}},light=waterBedLight(p,sky),surface=proceduralTerrainMaterial({recipe:{seed:41},quality:0,depositMaterial:'river-sand',regionalWetness:{bounds:{minX:-20,maxX:20,minZ:-20,maxZ:20}}})
 try{const s=()=>({uniforms:{},vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader});const base=s(),candidate=s();surface.material.onBeforeCompile(base);light.attach(surface.material);surface.material.onBeforeCompile(candidate,{capabilities:{maxTextures:16}});assert.match(candidate.fragmentShader,/directLight.color\*=bedLightFactor/);assert.match(candidate.fragmentShader,/if\(depth<=\.015\)return 1/);assert.match(candidate.fragmentShader,/if\(gate>\.003\)/);assert.match(candidate.fragmentShader,/travessiaSolarVisibility/);assert.equal(candidate.uniforms.bedLightRain,sky.rain);assert.equal(candidate.uniforms.bedLightSun,sky.starDir);assert.equal(Object.keys(candidate.uniforms).filter(k=>candidate.uniforms[k].value?.isTexture).length,Object.keys(base.uniforms).filter(k=>base.uniforms[k].value?.isTexture).length);light.update(3.5);assert.equal(candidate.uniforms.bedLightClock.value,3.5);assert.equal(waterBedLight(undefined,sky),null)}finally{surface.release();geo.dispose()}
})
