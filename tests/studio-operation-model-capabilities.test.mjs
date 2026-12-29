import test from 'node:test'
import assert from 'node:assert/strict'
import {loadGLB} from '@travessia/engine/assets'
import {authoredOperations,validateAuthoredOperations,spawnCharacter} from '@travessia/engine'
import {characterWorld,characterController} from '@travessia/engine/character-controller'
import {operationBoxCollider as collider,operationBoxGLB as bufferFor} from './fixtures/studio-operation-model.mjs'
import {history} from '../studio/history.js'
import {studioOperationActions,entityOperationActions,editStudioOperations,validateStudioOperations} from '../studio/operations-authoring.js'
import {blank,validate,makeWorld,simulate,studioSpec} from '../studio/world.js'
import {studioInteractions} from '../studio/world-interaction.js'
import {declaredOperationActions,resolvedOperationActions,canActivateCheckpoint,
  createOperationAssetResolver,requireOperationModelBindings} from '../studio/operation-model-capabilities.js'

const modelEntity=(extra={})=>({id:1,kind:'glb',asset:'glb-1',solid:true,x:0,y:0,z:5.4,scale:1,yaw:0,...extra})
const globalBounds={minX:-32,maxX:32,minZ:-32,maxZ:32}
async function entryFor(explicit=collider){
  const raw=bufferFor(explicit)
  return {model:await loadGLB(raw),bytes:new Uint8Array(raw)}
}
const dispose=entry=>entry?.model.traverse(n=>{n.geometry?.dispose();for(const m of Array.isArray(n.material)?n.material:[n.material])m?.dispose()})
const operation=(e=modelEntity(),actionId='checkpoint-switch')=>({
  entities:[e],
  operations:{version:1,id:'asset-operation',initial:'activate',
    targets:[{id:'marco',entityId:e.id,actionId,label:'Ativar modelo'}],
    markers:[],objectives:[{id:'activate',kind:'interaction',targetId:'marco',next:null}]}
})
const check=(doc,lookup)=>{
  validateAuthoredOperations(doc.operations,{actions:studioOperationActions,
    entities:doc.entities.map(e=>e.id),bounds:globalBounds})
  requireOperationModelBindings(doc,lookup)
}

test('legacy block/target/ball eligibility remains exact; GLB schema candidate is not runtime authority',()=>{
  const cases=[
    [{kind:'block',solid:true},['checkpoint-switch']],
    [{kind:'target',solid:true},['checkpoint-switch']],
    [{kind:'block',solid:true,dynamic:true},['push']],
    [{kind:'ball',solid:true},['push']],
    [{kind:'actor',solid:true},[]],
    [{kind:'target',solid:false},[]],
    [{kind:'glb',solid:true,asset:'not-a-glb'},[]],
    [modelEntity({solid:false}),[]],
    [modelEntity({wind:true}),[]],
    [modelEntity({dynamic:true}),[]],
  ]
  for(const [entity,expected] of cases){
    assert.deepEqual(declaredOperationActions(entity),expected)
    assert.deepEqual(resolvedOperationActions(entity),expected)
  }
  assert.deepEqual(declaredOperationActions(modelEntity()),['checkpoint-switch'])
  assert.deepEqual(resolvedOperationActions(modelEntity()),[])
  assert.equal(canActivateCheckpoint(modelEntity()),false)
  assert.doesNotThrow(()=>requireOperationModelBindings(operation({id:1,kind:'block',solid:true})))
  assert.doesNotThrow(()=>requireOperationModelBindings(operation({id:1,kind:'target',solid:true})))
})

test('real decoded GLB registry: explicit collider only, no decorative fallback or mismatched metadata',async()=>{
  const valid=await entryFor()
  const cylinder=await entryFor({shape:'cylinder',radius:.4,height:1})
  const noColliderRaw=bufferFor(undefined),decorative={model:await loadGLB(noColliderRaw),bytes:new Uint8Array(noColliderRaw)}
  const registry=new Map([['glb-1',valid],['glb-2',decorative],['glb-3',cylinder]])
  const resolve=createOperationAssetResolver(id=>registry.get(id))
  try{
    assert.equal(resolve('glb-4').reason,'missing-model')
    assert.equal(resolve('bad').reason,'invalid-asset-id')
    const actual=resolve('glb-1')
    assert.deepEqual(actual.collider,collider);assert.ok(actual.ready&&Object.isFrozen(actual.collider))
    assert.equal(resolve('glb-1').collider,actual.collider,'same native source evidence cached')
    assert.equal(canActivateCheckpoint(modelEntity(),resolve),true)
    assert.equal(canActivateCheckpoint(modelEntity({asset:'glb-2'}),resolve),false)
    assert.equal(resolve('glb-2').reason,'no-explicit-collider')
    // Fabricating userData.collider on a decorative asset does not give
    // it interaction authority; explicit validated bytes still required.
    decorative.model.userData.collider={...collider}
    assert.equal(resolve('glb-2').reason,'no-explicit-collider')
    assert.ok(canActivateCheckpoint(modelEntity({asset:'glb-3'}),resolve))
    assert.deepEqual(resolve('glb-3').collider,{shape:'cylinder',radius:.4,height:1})
    assert.equal(canActivateCheckpoint(modelEntity({solid:false}),resolve),false)
    assert.equal(canActivateCheckpoint(modelEntity({wind:true}),resolve),false)
    valid.model.userData.collider={...collider,height:.75}
    assert.equal(resolve('glb-1').reason,'collider-mismatch')
    valid.model.userData.collider={...collider}
    assert.ok(resolve('glb-1').ready)
    // Registry replacement invalidates the memo; actual source and
    // decoded model must agree, not just the entity's asset string.
    registry.set('glb-1',{bytes:valid.bytes,model:cylinder.model})
    assert.equal(resolve('glb-1').reason,'collider-mismatch')
    registry.set('glb-1',{bytes:new Uint8Array(4),model:valid.model})
    assert.equal(resolve('glb-1').reason,'invalid-model')
    registry.set('glb-1',valid)
    assert.ok(resolve('glb-1').ready)
  }finally{for(const e of [valid,cylinder,decorative])dispose(e)}
})

test('model registry remap and authoring history reject unavailable/invalid targets atomically; legacy unbound decor valid',async()=>{
  const valid=await entryFor(),raw=bufferFor(undefined),decorative={model:await loadGLB(raw),bytes:new Uint8Array(raw)}
  // Incoming map keeps the original file key during the pre-history
  // validation; the actual Studio remaps to a new asset ID on commit.
  const incoming=new Map([['glb-1',{id:'glb-7',...valid}],['glb-2',{id:'glb-8',...decorative}]])
  const stagedResolver=createOperationAssetResolver(id=>incoming.get(id))
  const imported=operation()
  const before=structuredClone(imported)
  try{
    check(imported,stagedResolver)
    assert.deepEqual(imported,before)
    assert.throws(()=>check(operation(modelEntity({asset:'glb-2'})),stagedResolver),/no-explicit-collider/)
    assert.throws(()=>check(operation(modelEntity({asset:'glb-9'})),stagedResolver),/missing-model/)
    assert.throws(()=>check(operation(modelEntity({solid:false})),stagedResolver),/não suporta/)
    assert.throws(()=>check(operation(modelEntity(),'push'),stagedResolver),/não suporta/)
    const registry=new Map([...incoming.values()].map(e=>[e.id,e]))
    const resolve=createOperationAssetResolver(id=>registry.get(id))
    const remapped=structuredClone(imported)
    remapped.entities[0].asset=incoming.get(remapped.entities[0].asset).id
    check(remapped,resolve)
    assert.equal(resolve('glb-7').collider,stagedResolver('glb-1').collider,'same staged entry does not parse its native bytes again after remap')
    assert.equal(remapped.operations.targets[0].id,'marco')
    assert.equal(remapped.operations.targets[0].entityId,1)
    assert.deepEqual(remapped.operations,imported.operations)
    const edits=history(remapped,{load:d=>{check(d,resolve);return structuredClone(d)},validate:d=>check(d,resolve)})
    for(const mutate of [
      d=>d.entities[0].asset='glb-8',
      d=>d.entities[0].asset='glb-9',
      d=>d.entities[0].solid=false,
      d=>d.entities[0].wind=true,
      d=>d.entities=[]
    ]){
      assert.throws(()=>edits.edit(mutate))
      assert.deepEqual(edits.document,remapped)
      assert.equal(edits.canUndo,false)
    }
    edits.edit(d=>{d.entities[0].x=.2})
    edits.undo();assert.deepEqual(edits.document,remapped)
    edits.redo();assert.equal(edits.document.entities[0].x,.2)
    // Untargeted decorative assets are not rejected by this interaction
    // capability; old docs without operations remain fully compatible.
    assert.doesNotThrow(()=>requireOperationModelBindings({entities:[modelEntity({asset:'glb-8',solid:false})]},resolve))
  }finally{dispose(valid);dispose(decorative)}
})

test('isolated native GLB host proposal: actual Rapier collider/LOS, marker tick, cancellation and metadata loss deny commit',async()=>{
  const entry=await entryFor()
  const registry=new Map([['glb-1',entry]])
  const resolve=createOperationAssetResolver(id=>registry.get(id))
  const doc=operation(),e=doc.entities[0]
  check(doc,resolve)
  const {collider:c}=resolve(e.asset)
  // Native character collision uses the exact dimensions validated from
  // the actual loaded GLB, not the default fallback for decorative props.
  const physics=characterWorld({resolution:32,step:1,height:()=>0})
  const target={id:1,shape:c.shape,x:e.x,z:e.z,bottom:e.y,top:e.y+c.height,halfX:c.halfX,halfZ:c.halfZ,r:Math.hypot(c.halfX,c.halfZ)}
  const wall={id:2,shape:'box',x:0,z:6.25,bottom:0,top:2,halfX:.5,halfZ:.12,r:.52}
  const p={x:0,y:0,z:7,yaw:0,r:.36,grounded:true}
  const actor=()=>({...p,y:p.y+.9})
  const activated=new Set(),commits=[]
  // A test host supplying the same existing engine authority ports. The
  // production Studio host wiring is deliberately not installed yet.
  const runtime=authoredOperations(doc.operations,{actions:studioOperationActions,entities:[1],bounds:globalBounds,
    visit:'model-anchor-proof',sourceId:'player',host:{
      actor,position:id=>id===1?{x:e.x,y:e.y+c.height/2,z:e.z}:null,
      authorize:(_,t)=>canActivateCheckpoint(e,resolve)&&!activated.has(t.entityId),
      visible:(_,from,t,to)=>physics.clearSegment(from,to,t.entityId),
      commit:(event,t)=>{
        if(!canActivateCheckpoint(e,resolve)||activated.has(t.entityId))return false
        activated.add(t.entityId);commits.push(event);return true
      },
      canReach:()=>p.grounded
    }})
  const step=(dx=0,dz=0)=>{physics.step(p,1/60,{dx,dz});return runtime.step(runtime.tick+1)}
  try{
    physics.sync([target,wall]);step()
    assert.equal(runtime.resolve(),null)
    assert.equal(runtime.request(1,{targetId:'marco',actionId:'checkpoint-switch'}).accepted,false)
    physics.sync([target]);step()
    assert.equal(runtime.resolve().targetId,'marco')
    assert.ok(runtime.request(2,runtime.resolve()).accepted)
    runtime.cancel('input-lost')
    for(let i=0;i<8;i++)step()
    assert.equal(activated.size,0)
    assert.ok(runtime.request(3,runtime.resolve()).accepted)
    entry.model.userData.collider={...collider,height:.7}
    for(let i=0;i<8;i++)step()
    assert.equal(activated.size,0);assert.equal(runtime.status().objective.current,'activate')
    entry.model.userData.collider={...collider}
    assert.ok(runtime.request(4,runtime.resolve()).accepted)
    for(let i=0;i<3;i++)assert.equal(step(),null)
    assert.equal(commits.length,0)
    assert.equal(step().from,'activate')
    assert.equal(runtime.status().objective.current,null)
    assert.deepEqual([...activated],[1]);assert.equal(commits.length,1)
    assert.equal(runtime.resolve(),null)
    assert.equal(runtime.request(5,{targetId:'marco',actionId:'checkpoint-switch'}).accepted,false)
    for(let i=0;i<8;i++)step()
    assert.equal(commits.length,1)
  }finally{runtime.dispose();physics.dispose();dispose(entry)}
})

test('production Studio host uses actual interactive GLB, denies missing assets and wall, accepts one commit with unchanged authored data',async()=>{
  const valid=await entryFor()
  const raw=bufferFor(undefined),decor={model:await loadGLB(raw),bytes:new Uint8Array(raw)}
  const assets=new Map([['glb-1',valid],['glb-2',decor]])
  const resolve=createOperationAssetResolver(id=>assets.get(id))
  const plainDoc={...blank(),entities:[modelEntity(),modelEntity({id:2,asset:'glb-2',x:4,solid:true})]}
  const command={type:'add',step:{kind:'interaction',entityId:1,actionId:'checkpoint-switch',label:'Modelo original'}}
  try{
    assert.deepEqual(entityOperationActions(plainDoc,plainDoc.entities[0],resolve),['checkpoint-switch'])
    assert.deepEqual(entityOperationActions(plainDoc,plainDoc.entities[1],resolve),[])
    assert.throws(()=>editStudioOperations(plainDoc,command),/missing-model/)
    assert.throws(()=>editStudioOperations(plainDoc,{...command,step:{...command.step,entityId:2}},resolve),/no-explicit-collider/)
    const doc=validate({...plainDoc,operations:editStudioOperations(plainDoc,command,resolve).recipe})
    assert.equal(validateStudioOperations(doc).targets[0].entityId,1)
    const before=structuredClone(doc),terrain=makeWorld(doc)
    assert.throws(()=>simulate(doc,terrain),/missing-model/)
    assert.throws(()=>simulate(doc,terrain,new Map([['glb-1',decor]])),/no-explicit-collider/)
    const fixture=world=>{
      const terrain=makeWorld(world),sim=simulate(world,terrain,assets)
      const physics=characterController(studioSpec,terrain.field,{splitSupport:false})
      const player=spawnCharacter(studioSpec,{z:7})
      const actor=()=>({...player,y:terrain.field.height(player.x,player.z)+player.y+.9})
      const r=studioInteractions(sim,{actor,clearSegment:(a,b,id)=>physics.clearSegment(a,b,id),document:world,
        canReach:()=>player.grounded===true&&Math.abs(player.y)<=.45})
      const tick=(use=false)=>{physics.sync(sim.colliders());physics.step(player,1/60,{dx:0,dz:0});r.step(use);sim.step(1/60)}
      return {sim,r,tick,dispose(){r.dispose();physics.dispose();sim.dispose()}}
    }
    const blocked=fixture(validate({...doc,entities:[...doc.entities,{id:3,kind:'block',x:0,z:6.1,y:0,scale:1,yaw:0,solid:true}]}))
    try{
      blocked.tick();assert.equal(blocked.r.status.target,undefined)
      blocked.tick(true);for(let i=0;i<10;i++)blocked.tick()
      assert.equal(blocked.r.status.committed,0)
      assert.equal(blocked.r.status.operations.state.objective.current,'objective-1')
    }finally{blocked.dispose()}
    const f=fixture(doc)
    try{
      const session=f.sim.openOperationSession()
      assert.equal(session.canActivate(1),true);assert.equal(session.canActivate(2),false)
      session.dispose()
      f.tick();assert.equal(f.r.status.target,1)
      f.tick(true);f.r.cancel();for(let i=0;i<8;i++)f.tick()
      assert.equal(f.r.status.committed,0)
      f.tick(true)
      valid.model.userData.collider={...collider,height:.75}
      for(let i=0;i<8;i++)f.tick()
      assert.equal(f.r.status.committed,0)
      valid.model.userData.collider={...collider}
      f.tick();f.tick(true)
      // The request tick counts as the first fixed step; commitTick is 4.
      for(let i=0;i<2;i++){f.tick();assert.equal(f.r.status.committed,0)}
      f.tick()
      assert.equal(f.r.status.committed,1)
      assert.deepEqual(f.r.status.operations.switches,[1])
      assert.deepEqual(f.r.status.operations.state.objective.completed,['objective-1'])
      f.tick(true);for(let i=0;i<9;i++)f.tick()
      assert.equal(f.r.status.committed,1)
      assert.deepEqual(doc,before)
    }finally{f.dispose()}
  }finally{dispose(valid);dispose(decor)}
})
