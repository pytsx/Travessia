import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import * as T from '@travessia/engine/three'
import {waveTexture} from '../engine/src/ripples.js'
import {volume,atmosphereDome,shallowWaterSurface} from '@travessia/engine/graphics'
import {blank,makeWorld,validate,defaultBasin} from '../studio/world.js'
import {environmentDefaults} from '../studio/environment.js'

const expected='568af973881ee5c384450737b72a5aa8565f47211bd800c3cb19bdf7809b8692'
const hash=tex=>createHash('sha256').update(tex.image.data).digest('hex')
test('Canonical wave pixels are generated once; each texture retains private mutable bytes, sampler and lifetime',()=>{
 const first=waveTexture()
 assert.equal(first.image.data.length,256*256*4);assert.equal(hash(first),expected)
 let floors=0,second,third;const floor=Math.floor
 Math.floor=x=>{floors++;return floor(x)}
 try{second=waveTexture();third=waveTexture()}finally{Math.floor=floor}
 console.log('Warm waveTexture generation floor calls',floors)
 // Deterministic operation count, not machine-specific timing. The legacy
 // recipe performs 4,915,200 floors per bake; no per-texel work is needed
 // for a warm canonical copy, but unrelated Three bookkeeping is allowed.
 assert.ok(floors<1000)
 try{
  for(const t of [first,second,third]){assert.equal(hash(t),expected);assert.equal(t.minFilter,T.LinearMipmapLinearFilter);assert.equal(t.magFilter,T.LinearFilter);assert.equal(t.wrapS,T.RepeatWrapping);assert.equal(t.wrapT,T.RepeatWrapping);assert.equal(t.generateMipmaps,true)}
  assert.notEqual(first,second);assert.notEqual(first.source,second.source);assert.notEqual(first.image.data,second.image.data);assert.notEqual(second.image.data,third.image.data)
  const v=second.source.version;first.image.data[0]^=255;first.minFilter=T.NearestFilter;first.needsUpdate=true
  assert.notEqual(hash(first),expected);assert.equal(hash(second),expected);assert.equal(second.source.version,v);assert.equal(second.minFilter,T.LinearMipmapLinearFilter)
  let disposed=0;first.addEventListener('dispose',()=>disposed++);first.dispose();assert.equal(disposed,1)
  const fourth=waveTexture();try{assert.equal(hash(fourth),expected);assert.notEqual(fourth.source,second.source)}finally{fourth.dispose()}
 }finally{second.dispose();third.dispose()}
})

test('Reopened Studio native basin uses identical depths, wave receiver and material; disposal does not retire another world texture',()=>{
 const doc=validate({...blank(),environment:{...environmentDefaults,mode:'outdoor'},water:{...defaultBasin}})
 const make=()=>{
  const terrain=makeWorld(JSON.parse(JSON.stringify(doc))),scene=new T.Scene(),clouds=volume(),ripples=waveTexture()
  scene.fog=new T.FogExp2(0xa1bdce,.016)
  const sky=atmosphereDome(scene,{clouds,pole:0x386fb4,horizon:0xc2e2ee,glow:0xffefc1,cloudDark:0x61789b,cloudLight:0xfff9ee,starDir:[.4,.8,-.44]})
  const water=shallowWaterSurface(scene,terrain.water,{sky:sky.uniforms,ripples})
  return{terrain,scene,sky,ripples,clouds,water}
 }
 const a=make(),b=make();let retiredA=0,retiredB=0
 a.ripples.addEventListener('dispose',()=>retiredA++);b.ripples.addEventListener('dispose',()=>retiredB++)
 const dispose=o=>{o.water.dispose();o.sky.dispose();o.ripples.dispose();o.clouds.dispose();assert.equal(o.scene.children.length,0)}
 try{
  const A=a.water.mesh,B=b.water.mesh
  assert.equal(hash(a.ripples),expected);assert.equal(hash(b.ripples),expected);assert.notEqual(a.ripples.source,b.ripples.source)
  assert.equal(A.material.uniforms.ripples.value,a.ripples);assert.equal(B.material.uniforms.ripples.value,b.ripples)
  assert.equal(A.material.vertexShader,B.material.vertexShader);assert.equal(A.material.fragmentShader,B.material.fragmentShader)
  assert.deepEqual(A.geometry.attributes.position.array,B.geometry.attributes.position.array);assert.deepEqual(A.geometry.attributes.depth.array,B.geometry.attributes.depth.array)
  assert.deepEqual(a.terrain.field.heights,b.terrain.field.heights)
  assert.deepEqual(A.material.uniforms.spectrum.value,B.material.uniforms.spectrum.value)
  a.water.update(.72);b.water.update(.72);assert.equal(A.material.uniforms.clock.value,B.material.uniforms.clock.value)
  dispose(a);assert.equal(retiredA,1);assert.equal(retiredB,0)
  b.water.update(.81);assert.equal(B.material.uniforms.clock.value,.81);assert.equal(hash(b.ripples),expected)
  const c=make();try{assert.equal(hash(c.ripples),expected);assert.deepEqual(c.water.mesh.geometry.attributes.depth.array,B.geometry.attributes.depth.array)}finally{dispose(c)}
 }finally{if(!retiredA)dispose(a);dispose(b);assert.equal(retiredB,1)}
})