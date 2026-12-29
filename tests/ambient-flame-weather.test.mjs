import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {ambientFlameWeatherProfile,resolveAmbientFlameWeather,createVfxFlames} from '@travessia/engine/vfx'
test('optional strict flame exposure is neutral dry/protected and bounded by real source weather and flicker',()=>{
 const p=ambientFlameWeatherProfile({version:1,exposed:true,minGain:.8}),protectedProfile=ambientFlameWeatherProfile({version:1,exposed:false,minGain:.8}),wet={rain:.75,windX:-.4,windZ:2.23}
 assert(Object.isFrozen(p));assert.equal(ambientFlameWeatherProfile(undefined),undefined)
 for(const bad of [null,{...p,extra:1},{...p,minGain:.799},{...p,minGain:1.01},{...p,version:2},{...p,exposed:1}])assert.throws(()=>ambientFlameWeatherProfile(bad),RangeError)
 assert.equal(resolveAmbientFlameWeather(undefined,wet,.7),1);assert.equal(resolveAmbientFlameWeather(protectedProfile,wet,.7),1)
 assert.equal(resolveAmbientFlameWeather(p,{...wet,rain:0},.7),1);assert.equal(resolveAmbientFlameWeather(p,null,.7),1)
 assert.equal(resolveAmbientFlameWeather(p,{rain:.75,windX:NaN,windZ:1},.7),1)
 const g=resolveAmbientFlameWeather(p,wet,.7)
 assert.ok(g>=.8&&g<1);assert.ok(resolveAmbientFlameWeather(p,{...wet,rain:1},.7)<g);assert.ok(resolveAmbientFlameWeather(p,{...wet,windX:0,windZ:0},.7)>g)
 assert.ok(resolveAmbientFlameWeather(p,wet,.3)<g)
 assert.ok(resolveAmbientFlameWeather(p,{rain:1,windX:99,windZ:99},0)>=.8)
})
test('optional gain uses immutable source identity slot, no matrix/shape/legacy shader change',()=>{
 const a=new T.Scene(),b=new T.Scene(),f0={x:4.6,y:2.2,z:38},f1={x:-4.6,y:2.2,z:-38},sources=[f0,f1]
 const old=createVfxFlames(a,sources,0xff6f1c),next=createVfxFlames(b,sources,0xff6f1c,{sourceGain:true})
 try{
  assert.equal(old.mesh.geometry.getAttribute('flameSourceGain'),undefined);assert.equal(old.setSourceGain,undefined)
  assert.doesNotMatch(old.mesh.material.vertexShader,/sourceEmissionGain/);assert.doesNotMatch(old.mesh.material.fragmentShader,/sourceEmissionGain/)
  const g=next.mesh.geometry.getAttribute('flameSourceGain'),mat=next.mesh.material,matrices=Array.from(next.mesh.instanceMatrix.array)
  assert.deepEqual([...g.array],[1,1]);assert.equal(next.instanceSlot(f0),0);assert.equal(next.instanceSlot(f1),1)
  sources.reverse();const version=g.version
  next.setSourceGain(f0,.84);assert.equal(g.getX(0),Math.fround(.84));assert.equal(g.getX(1),1);assert.equal(g.version,version+1)
  next.setSourceGain(f0,.84);assert.equal(g.version,version+1)
  assert.deepEqual(Array.from(next.mesh.instanceMatrix.array),matrices);assert.deepEqual(matrices,Array.from(old.mesh.instanceMatrix.array))
  assert.match(mat.vertexShader,/st=uv;sourceEmissionGain=flameSourceGain/);assert.match(mat.fragmentShader,/alpha\*sourceEmissionGain\*exp\(-mist\*mist\)/)
  assert.equal(mat.transparent,old.mesh.material.transparent);assert.equal(mat.blending,old.mesh.material.blending);assert.equal(mat.depthWrite,old.mesh.material.depthWrite)
  assert.throws(()=>next.setSourceGain(f1,.79),RangeError);assert.throws(()=>next.setSourceGain({},.9),RangeError)
  assert.throws(()=>createVfxFlames(b,[f0,f0],0xff6f1c,{sourceGain:true}),RangeError)
 }finally{old.dispose();next.dispose()}
})
