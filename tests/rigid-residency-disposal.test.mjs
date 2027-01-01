import test from 'node:test'
import assert from 'node:assert/strict'
import {terrainGrid} from '@travessia/engine'
import {rigidWorld,createRigidResidence} from '@travessia/engine/rigid-bodies'

function fixture(){
  const physics=rigidWorld(terrainGrid(16,32,()=>0),{extent:16,streamedTerrain:true})
  const defs=new Map(),attempts=[],faults=new Map(),restores=[]
  const ledger=createRigidResidence({
    capacity:3,capture:physics.capture,
    remove(id){attempts.push(id);if(faults.has(id)){const fault=faults.get(id);if(fault===false)return false;throw fault}return physics.removeDynamic(id)},
    restore(id,state){restores.push(id);physics.add({...defs.get(id),state});return true}
  })
  for(const id of [1,4,2,5,3]){
    const d={id,shape:'ball',x:id*2-4,y:2,z:0,height:1,r:.5,dynamic:true,solid:true,mass:1}
    defs.set(id,d);physics.add(d);const initial=physics.capture(id)
    assert.equal(physics.removeDynamic(id),true);ledger.register(id,initial)
    if(id<=3)assert.equal(ledger.activate(id,()=>true),true)
  }
  for(let i=0;i<6;i++)physics.step()
  assert.equal(physics.size,3)
  return {physics,ledger,attempts,faults,restores}
}
function assertOnly(f,ids,before){
  assert.deepEqual(f.ledger.stats,{total:ids.length,active:ids.length,suspended:0})
  assert.equal(f.physics.size,ids.length)
  for(const id of [1,2,3,4,5])if(ids.includes(id)){
    assert.equal(f.ledger.isActive(id),true);assert.deepEqual(f.ledger.state(id),before.get(id))
    assert.deepEqual(f.physics.capture(id),before.get(id))
  }else{
    assert.throws(()=>f.ledger.state(id),/Unknown rigid identity|Rigid residence disposed/)
    assert.equal(f.physics.capture(id),null)
  }
  assert.deepEqual(f.restores,[1,2,3])
}

test('rigid disposal retires unaffected native and suspended peers despite one refusal, then retries only survivor',()=>{
  const f=fixture()
  try{
    const before=new Map([1,2,3].map(id=>[id,f.physics.capture(id)]))
    f.faults.set(1,false)
    assert.throws(()=>f.ledger.dispose(),e=>e instanceof Error&&!(e instanceof AggregateError)&&e.message==='Native rigid removal refused')
    assert.deepEqual(f.attempts,[1,2,3]);assertOnly(f,[1],before)
    assert.throws(()=>f.ledger.dispose(),/Native rigid removal refused/)
    assert.deepEqual(f.attempts,[1,2,3,1]);assertOnly(f,[1],before)
    f.faults.clear();f.ledger.dispose();f.ledger.dispose()
    assert.deepEqual(f.attempts,[1,2,3,1,1]);assertOnly(f,[],before)
  }finally{f.physics.dispose()}
})

test('rigid disposal preserves primary thrown identity, removes peers and has no native duplicate',()=>{
  const f=fixture(),error=new Error('native removal port fault before mutation')
  try{
    const before=new Map([1,2,3].map(id=>[id,f.physics.capture(id)]))
    f.faults.set(2,error)
    assert.throws(()=>f.ledger.dispose(),e=>e===error)
    assert.deepEqual(f.attempts,[1,2,3]);assertOnly(f,[2],before)
    f.faults.clear();f.ledger.dispose();f.ledger.dispose()
    assert.deepEqual(f.attempts,[1,2,3,2]);assertOnly(f,[],before)
  }finally{f.physics.dispose()}
})

test('rigid disposal aggregates independent faults in registered order; completed and suspended leases are never retried',()=>{
  const f=fixture(),error=new Error('native removal port fault before mutation')
  try{
    const before=new Map([1,2,3].map(id=>[id,f.physics.capture(id)]))
    f.faults.set(1,false);f.faults.set(3,error)
    assert.throws(()=>f.ledger.dispose(),e=>e instanceof AggregateError&&e.errors.length===2&&e.errors[0].message==='Native rigid removal refused'&&e.errors[1]===error)
    assert.deepEqual(f.attempts,[1,2,3]);assertOnly(f,[1,3],before)
    f.faults.delete(1)
    assert.throws(()=>f.ledger.dispose(),e=>e===error)
    assert.deepEqual(f.attempts,[1,2,3,1,3]);assertOnly(f,[3],before)
    f.faults.clear();f.ledger.dispose();f.ledger.dispose()
    assert.deepEqual(f.attempts,[1,2,3,1,3,3]);assertOnly(f,[],before)
    assert.throws(()=>f.ledger.register(6,before.get(1)),/Invalid rigid identity registration/)
  }finally{f.physics.dispose()}
})
