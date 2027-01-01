import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {generateWorld} from '@travessia/engine'
import {characterWorld} from '@travessia/engine/character-controller'
import {createTerrainResidency} from '../engine/src/terrain-sector.js'
import {studioSpec} from '../studio/world.js'

const turn=()=>new Promise(setImmediate)
const position={x:-16,z:-16},all=['-1,-1','-1,0','0,-1','0,0']
const center=key=>{const [x,z]=key.split(',').map(Number);return {x:x*32+16,z:z*32+16}}
const leaves=e=>e instanceof AggregateError?e.errors.flatMap(leaves):[e]
async function fixture(keys){
  const field=generateWorld({...studioSpec.world,size:[256,256],resolution:512,relief:[{amplitude:.6,frequency:.025}]})
  const scene=new T.Scene(),material=new T.MeshStandardMaterial()
  const physics=characterWorld(field,{streamedTerrain:true,extent:128,resolution:512,bounds:{x:128,z:128},splitSupport:false})
  const residency=createTerrainResidency({field,scene,material,physics,cells:64,radius:1,budget:1,maxSteps:1})
  for(let i=0;i<300;i++){
    residency.update(position,keys);await turn()
    if(residency.failed)throw residency.failed.error
    if(!residency.backlog)break
  }
  assert.equal(residency.backlog,0)
  assert.deepEqual([...residency.readyKeys].sort(),[...keys].sort())
  const group=scene.getObjectByName('ResidentTerrain')
  const mesh=key=>group.children.find(o=>o.name==='TerrainSector '+key)
  const nativeRay=key=>{const p=center(key);return physics.sweepTerrainContact({...p,y:8},{...p,y:-4},.012)}
  for(const key of keys)assert.equal(nativeRay(key)?.body.id,key)
  return {scene,material,physics,residency,group,mesh,nativeRay}
}

for(const multi of [false,true])test('terrain residency completes host retirement after '+(multi?'multiple ordered':'one native')+' release fault(s)',async()=>{
  const keys=all.slice(0,multi?3:1),f=await fixture(keys),{scene,group,mesh,residency,physics,nativeRay}=f
  const order=residency.readyKeys,attempts=[],listeners=[]
  const errors=order.slice(0,multi?2:1).map(k=>new Error('geometry '+k))
  const groupError=new Error('group detached')
  const onRemove=()=>{attempts.push('group');if(multi)throw groupError}
  try{
    for(const [i,key] of order.entries()){
      const g=mesh(key).geometry,listener=()=>{attempts.push(key);if(i<errors.length)throw errors[i]}
      g.addEventListener('dispose',listener);listeners.push([g,listener])
    }
    group.addEventListener('removed',onRemove)
    // Keep one genuine admitted mesh generator pending while closing.
    residency.update(position,[...keys,all[keys.length]])
    await turn()
    assert.ok(residency.backlog>0)
    assert.throws(()=>residency.dispose(),error=>{
      if(!multi)return error===errors[0]
      return error instanceof AggregateError&&
        leaves(error).length===errors.length+1&&leaves(error).every((e,i)=>e===[...errors,groupError][i])
    })
    await turn()
    assert.deepEqual(attempts,[...order,'group'])
    assert.equal(group.parent,null);assert.equal(scene.children.length,0)
    assert.equal(residency.stats.render,0);assert.equal(residency.stats.resident,0);assert.equal(physics.terrainCount,0)
    assert.equal(residency.backlog,0);assert.ok(residency.stats.queue.cancelled>=1)
    for(const key of all){assert.equal(nativeRay(key),null);assert.equal(residency.ready(center(key)),false)}
    residency.dispose();residency.update(position,all);await turn()
    assert.deepEqual(attempts,[...order,'group'])
    assert.equal(scene.children.length,0);assert.equal(physics.terrainCount,0)
  }finally{
    for(const [g,listener] of listeners)g.removeEventListener('dispose',listener)
    group.removeEventListener('removed',onRemove)
    group.removeFromParent();physics.dispose();f.material.dispose()
  }
})

test('normal terrain owner closure releases real collider, mesh and group once',async()=>{
  const {scene,group,mesh,residency,physics,material,nativeRay}=await fixture([all[0]])
  let releases=0
  mesh(all[0]).geometry.addEventListener('dispose',()=>releases++)
  try{
    residency.dispose();residency.dispose();await turn()
    assert.equal(releases,1);assert.equal(group.parent,null);assert.equal(scene.children.length,0)
    assert.equal(residency.stats.released,1);assert.equal(residency.stats.render,0);assert.equal(residency.stats.resident,0)
    assert.equal(physics.terrainCount,0);assert.equal(nativeRay(all[0]),null);assert.equal(residency.backlog,0)
  }finally{physics.dispose();material.dispose()}
})
