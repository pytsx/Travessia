import test from 'node:test'
import assert from 'node:assert/strict'
import {NavMeshQuery} from '@recast-navigation/core'
import {blank,validate,makeWorld,simulate,studioSpec} from '../studio/world.js'
import {characterController} from '@travessia/engine/character-controller'
import {createNpcPatrolSession} from '../studio/authoring/moving-npc.js'

function fixture({faultIds=[],creationFault=false,reenter=false}={}){
  const entities=[1,2].map((id,i)=>({id,kind:'actor',x:-3+6*i,z:-3,y:0,yaw:90,scale:1,solid:true}))
  const doc=validate({...blank(),entities,npcPatrols:{version:1,actors:entities.map(e=>({
    actorId:e.id,points:[{x:e.x,z:-3},{x:e.x,z:3}],speed:1.2,range:1,halfAngle:.2,memory:.4
  }))}})
  const original=JSON.stringify(doc),terrain=makeWorld(doc),sim=simulate(doc,terrain)
  const physics=characterController(studioSpec,terrain.field,{splitSupport:false})
  const attempts=[],owned=new Map(),faults=new Map(faultIds.map(id=>[id,Error('post-native release '+id)]))
  const primary=Error('second patrol owner refused'),start=sim.positions()
  const destroy=NavMeshQuery.prototype.destroy
  let retiredQueries=0,session
  NavMeshQuery.prototype.destroy=function(...args){retiredQueries++;return destroy.apply(this,args)}
  // Real host lease first. The injected failure occurs only AFTER native
  // collider reset/release. Never pretend a failed port is safe to retry.
  const port={...sim,claimNpcPose(id){
    if(creationFault&&id===2)throw primary
    const lease=sim.claimNpcPose(id);owned.set(id,lease)
    return {...lease,dispose(){
      attempts.push(id);lease.dispose()
      if(reenter)session?.dispose()
      if(faults.has(id))throw faults.get(id)
    }}
  }}
  const create=sim=>createNpcPatrolSession(doc,{sim,field:terrain.field,physics})
  const player={x:15,y:0,z:15,r:.36}
  return {doc,sim,physics,attempts,faults,primary,start,original,player,
    get retiredQueries(){return retiredQueries},
    async open(){session=await create(port);return session},
    fresh:()=>create(sim),
    advance(ticks=90){for(let i=0;i<ticks;i++){session.step(player);sim.step(1/60)}},
    cleanup(){
      try{session?.dispose()}catch{}
      for(const lease of owned.values())lease.dispose()
      physics.dispose();sim.dispose();NavMeshQuery.prototype.destroy=destroy
    }}
}
function exactError(error,expected){
  return expected.length===1?error===expected[0]:
    error instanceof AggregateError&&error.errors.length===expected.length&&error.errors.every((e,i)=>e===expected[i])
}
for(const ids of [[2],[2,1]])test('actual detached patrol leases and Detour owner retire despite independent errors '+ids.length,async()=>{
  const f=fixture({faultIds:ids,reenter:true})
  try{
    const p=await f.open()
    const before=f.retiredQueries
    for(const id of [1,2])assert.throws(()=>f.sim.claimNpcPose(id),/autorizada/)
    f.advance()
    const moved=f.sim.positions()
    for(const row of moved)assert.ok(row.z>f.start.find(s=>s.id===row.id).z+1)
    assert.throws(()=>p.dispose(),e=>exactError(e,ids.map(i=>f.faults.get(i))))
    assert.deepEqual(f.attempts,[2,1])
    assert.equal(f.retiredQueries,before+1,'real Detour query destroyed once')
    assert.deepEqual(f.sim.positions(),f.start,'every actual kinematic collider reset')
    assert.deepEqual(p.actorIds(),[]);assert.deepEqual(p.checkpoint(),{})
    assert.deepEqual(p.inspect().rows,[])
    assert.throws(()=>p.step(f.player),/encerrada/)
    p.dispose();assert.deepEqual(f.attempts,[2,1]);assert.equal(f.retiredQueries,before+1)
    const fresh=await f.fresh()
    try{
      assert.deepEqual(fresh.actorIds(),[1,2]);assert.equal(fresh.inspect().tick,0)
      for(let i=0;i<90;i++){fresh.step(f.player);f.sim.step(1/60)}
      assert.deepEqual(f.sim.positions(),moved,'same deterministic native movement after reentry')
    }finally{fresh.dispose()}
    assert.deepEqual(f.sim.positions(),f.start);assert.equal(f.retiredQueries,before+2)
    assert.equal(JSON.stringify(f.doc),f.original)
  }finally{f.cleanup()}
})
test('partial native patrol acquisition preserves primary refusal and independent cleanup failure',async()=>{
  const f=fixture({faultIds:[1],creationFault:true})
  try{
    await assert.rejects(f.open(),e=>e instanceof AggregateError&&e.errors.length===2&&e.errors[0]===f.primary&&e.errors[1]===f.faults.get(1))
    assert.deepEqual(f.attempts,[1]);assert.equal(f.retiredQueries,1)
    assert.deepEqual(f.sim.positions(),f.start)
    const fresh=await f.fresh()
    try{assert.deepEqual(fresh.actorIds(),[1,2]);assert.equal(fresh.inspect().tick,0)}
    finally{fresh.dispose()}
    assert.equal(f.retiredQueries,2);assert.deepEqual(f.sim.positions(),f.start)
    assert.equal(JSON.stringify(f.doc),f.original)
  }finally{f.cleanup()}
})
test('partial native patrol acquisition preserves single primary refusal with clean independent release',async()=>{
  const f=fixture({creationFault:true})
  try{
    await assert.rejects(f.open(),e=>e===f.primary)
    assert.deepEqual(f.attempts,[1]);assert.equal(f.retiredQueries,1)
    assert.deepEqual(f.sim.positions(),f.start)
    const fresh=await f.fresh();fresh.dispose()
    assert.equal(f.retiredQueries,2);assert.deepEqual(f.sim.positions(),f.start)
  }finally{f.cleanup()}
})
test('ordinary two-patrol teardown retires reverse-order peers once and preserves actual author document',async()=>{
  const f=fixture()
  try{
    const p=await f.open();const before=f.retiredQueries
    f.advance();p.dispose();p.dispose()
    assert.deepEqual(f.attempts,[2,1]);assert.equal(f.retiredQueries,before+1)
    assert.deepEqual(f.sim.positions(),f.start);assert.deepEqual(p.checkpoint(),{})
    assert.deepEqual(p.actorIds(),[]);assert.equal(JSON.stringify(f.doc),f.original)
  }finally{f.cleanup()}
})
