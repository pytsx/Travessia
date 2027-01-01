import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {generateWorld,worldStream} from '@travessia/engine'
import {createTerrainResidency} from '../engine/src/terrain-sector.js'
import {characterWorld} from '@travessia/engine/character-controller'
import {studioSpec} from '../studio/world.js'

const turn=()=>new Promise(setImmediate)
const old=['-2,-2','-2,-1','-1,-2','-1,-1'],wanted=['-1,-1','0,0','0,1','1,0']
const a={x:-40,z:-40},b={x:4,z:4},keep='-1,-1'
const sorted=values=>[...values].sort()
async function settle(resident,position,keys){
  for(let i=0;i<120;i++){
    resident.update(position,keys);await turn()
    if(resident.failed)throw resident.failed.error
    if(!resident.backlog)return
  }
  assert.fail('Native terrain never settled')
}
const isExpected=(error,errors)=>errors.length===1?error===errors[0]:
  error instanceof AggregateError&&error.errors.length===errors.length&&error.errors.every((e,i)=>e===errors[i])

for(const failCount of [1,2])test('native terrain stream retires all obsolete collider and mesh leases despite '+failCount+' release fault(s)',async()=>{
  const f=generateWorld({...studioSpec.world,size:[256,256],resolution:512,relief:[{amplitude:.6,frequency:.025}]})
  const scene=new T.Scene(),material=new T.MeshStandardMaterial()
  const physics=characterWorld(f,{streamedTerrain:true,extent:128,resolution:512,bounds:{x:128,z:128},splitSupport:false})
  const resident=createTerrainResidency({field:f,scene,material,physics,cells:64,radius:1,budget:2})
  const listeners=[],attempts=[]
  try{
    await settle(resident,a,old)
    assert.deepEqual(sorted(resident.readyKeys),sorted(old))
    const group=scene.getObjectByName('ResidentTerrain')
    const owner=key=>group.children.find(mesh=>mesh.name==='TerrainSector '+key)
    const retained=owner(keep),obsolete=resident.readyKeys.filter(key=>!wanted.includes(key))
    const errors=obsolete.slice(0,failCount).map(key=>new Error('release '+key))
    for(const [i,key] of obsolete.entries()){
      const mesh=owner(key),release=()=>{attempts.push(key);if(i<failCount)throw errors[i]}
      mesh.geometry.addEventListener('dispose',release);listeners.push([mesh.geometry,release])
      const [x,z]=key.split(',').map(Number),point={x:x*32+16,z:z*32+16}
      assert.equal(resident.ready(point),true)
      assert.equal(physics.sweepTerrainContact({...point,y:8},{...point,y:-4},.012)?.body.id,key)
    }
    // A genuine Three disposal event fails after the host has removed one
    // native collider. Every other obsolete key still needs its own release.
    assert.throws(()=>resident.update(b,wanted),e=>isExpected(e,errors))
    assert.deepEqual(attempts,obsolete)
    assert.deepEqual(resident.readyKeys,[keep])
    assert.equal(physics.terrainCount,1);assert.deepEqual(group.children,[retained])
    // Same observer/explicit pin signature must not strand old active keys.
    await settle(resident,b,wanted)
    assert.deepEqual(sorted(resident.readyKeys),sorted(wanted))
    assert.equal(resident.stats.physics,wanted.length)
    assert.equal(resident.stats.render,wanted.length)
    assert.equal(owner(keep),retained)
    for(const key of obsolete){
      const [x,z]=key.split(',').map(Number),point={x:x*32+16,z:z*32+16}
      assert.equal(resident.ready(point),false)
      assert.equal(physics.sweepTerrainContact({...point,y:8},{...point,y:-4},.012),null)
    }
    resident.update(b,wanted);await turn();assert.deepEqual(attempts,obsolete)
  }finally{
    for(const [geometry,release] of listeners)geometry.removeEventListener('dispose',release)
    resident.dispose();physics.dispose();material.dispose()
  }
  assert.equal(resident.stats.resident,0);assert.equal(resident.stats.render,0);assert.equal(scene.children.length,0)
})

test('world stream disposal aborts pending work and attempts all independent real geometry leases once, reporting ordered errors',async()=>{
  const scene=new T.Scene(),attempts=[],leases=new Map(),signals=new Map()
  const bad=new Map([['0,0',new Error('first release')],['1,0',new Error('second release')]])
  let finish
  function create(key){
    const geometry=new T.BoxGeometry(),material=new T.MeshBasicMaterial(),mesh=new T.Mesh(geometry,material)
    geometry.addEventListener('dispose',()=>{if(bad.has(key))throw bad.get(key)})
    const lease={key,mesh};leases.set(key,lease);scene.add(mesh);return lease
  }
  const stream=worldStream({size:1,radius:0,budget:4,lodFor:()=>0,
    loadSector(key,{signal}){
      signals.set(key,signal)
      return key==='3,0'?new Promise(resolve=>{finish=()=>resolve(create(key))}):create(key)
    },
    unloadSector(key,lease){
      assert.equal(leases.get(key),lease)
      attempts.push(key);lease.mesh.removeFromParent();lease.mesh.material.dispose();lease.mesh.geometry.dispose()
    }})
  try{
    stream.update({x:0,z:0},['0,0','1,0','2,0','3,0']);await turn()
    assert.equal(stream.count,3);assert.equal(typeof finish,'function')
    const order=[...stream.values()].map(v=>v.key),expected=order.filter(k=>bad.has(k)).map(k=>bad.get(k))
    const revision=stream.revision
    assert.throws(()=>stream.dispose(),e=>isExpected(e,expected))
    assert.deepEqual(attempts,order);assert.equal(stream.revision,revision+3)
    assert.equal(stream.count,0);assert.equal(scene.children.length,0)
    assert.equal(signals.get('3,0').aborted,true)
    stream.dispose();assert.deepEqual(attempts,order)
    finish();await turn()
    assert.deepEqual(attempts,[...order,'3,0'])
    assert.equal(stream.count,0);assert.equal(stream.backlog,0);assert.equal(scene.children.length,0)
  }finally{
    bad.clear();stream.dispose()
    if(typeof finish==='function'&&!leases.has('3,0')){finish();await turn()}
    for(const mesh of [...scene.children]){mesh.removeFromParent();mesh.material.dispose();mesh.geometry.dispose()}
  }
})
