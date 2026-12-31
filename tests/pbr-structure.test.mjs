import test from 'node:test'
import assert from 'node:assert/strict'
import {structuralProfile,fractureNetwork,cavityAt} from '../engine/src/pbr-structure.js'

test('bounded substrate, canonical identity and genuinely toroidal cells',()=>{
  const raw={version:2,substrate:'stone',fissility:.63}
  assert.ok(Object.isFrozen(structuralProfile(raw,'stone')))
  for(const bad of [{version:1},{substrate:'soil'},{density:NaN},{widthMm:0},{x:0},{depthMm:null}])
    assert.throws(()=>structuralProfile({...raw,...bad},'stone'))
  const sample=fractureNetwork(13,7,13),other=fractureNetwork(13,7,12)
  for(let k=-20;k<80;k++){
    const x=k/64,y=k/128
    assert.deepEqual(sample(x,y,{}),sample(x+2,y-1,{}))
    assert.notEqual(sample(x,y,{}).value,other(x,y,{}).value)
  }
})
test('occlusion follows depressions, not facing direction or constant grade',()=>{
  const n=64,h=Float32Array.from({length:n*n},(_,i)=>.25*(i%n)+.5*Math.floor(i/n))
  assert.equal(cavityAt(h,n,32,32,2),1)
  h[n*32+32]-=6
  assert.ok(cavityAt(h,n,32,32,2)<.5)
  h[n*32+32]+=12
  assert.equal(cavityAt(h,n,32,32,2),1)
})
