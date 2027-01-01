import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
import {prepareVoxelGame,makeVoxelPreview} from '../src/voxel-preview.js'

const dt=1/60,turn=()=>new Promise(setImmediate)
async function arm(mode){
 const memory=new Map(),previous=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
  getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,String(v))
 }})
 const g=new Game(fresh('Weather material proof',true)),scene=new T.Scene(),sky=new T.Texture()
 try{
  prepareVoxelGame(g,'selva-natural-streamed-far')
  g.climate.set(mode)
  await g.prepareMotion()
  makeVoxelPreview(scene,{tex:{sky}},g,0)
  const v=g.voxelPreview,w=v.voxel
  async function advanceTo(target){
   // Stream preparation can yield before admitting a physical tick.
   // Compare committed ticks, not the number of calls into the host.
   for(let attempts=0;w.tick<target&&attempts<2000;attempts++){
    g.tick(dt,{});await turn()
   }
   assert.equal(w.tick,target)
  }
  await advanceTo(600)
  assert(g.p.grounded)
  g.view.look(g.p,Math.PI-g.p.yaw,-.45-g.p.pitch)
  await advanceTo(620)
  assert(v.selectTool());assert(v.selectTool())
  assert.equal(v.tool.label,'Impacto')
  const before=w.snapshot(),pose={x:g.p.x,y:g.p.y,z:g.p.z,support:g.p.support,yaw:g.p.yaw,pitch:g.p.pitch}
  // Observe the actual native request, never replace its climate authority
  // or change its fields. The ordinary action still makes the edit.
  const requests=[],impact=w.impact
  w.impact=request=>{requests.push(structuredClone(request));return impact(request)}
  g.action('primary');g.tick(dt,{});await turn()
  const result=v.lastResult,after=w.snapshot(),ledger=result.ledger,wet=g.environment.wet
  assert.equal(requests.length,1)
  assert.equal(result.status,'committed')
  assert.equal(w.revision,1)
  assert.equal(w.tick,621)
  assert.equal(w.tick,requests[0].stimulus.tick)
  assert.equal(ledger.moisture,wet)
  assert.equal(ledger.inputJ,ledger.onsetJ+ledger.workJ+ledger.remainingJ)
  assert.equal(memory.size,1)
  assert.deepEqual(JSON.parse(memory.get(g.voxelStorageKey)),after)
  return {seed:g.seed,weather:g.climate.state.mode,rain:g.climate.state.rain,wet,pose,
   request:requests[0],ledger,changed:result.changed,center:result.center,before,after}
 }finally{
  g.disposeMotion()
  scene.traverse(o=>{o.geometry?.dispose();if(o.material)for(const m of [].concat(o.material))m.dispose()})
  sky.dispose()
  if(previous)Object.defineProperty(globalThis,'localStorage',previous)
  else delete globalThis.localStorage
 }
}

test('actual far Selva weather authority changes native impact resistance with identical material, packet and save semantics',async()=>{
 const clear=await arm('clear'),storm=await arm('storm')
 assert.equal(clear.seed,234890);assert.equal(storm.seed,clear.seed)
 assert.equal(clear.weather,'clear');assert.equal(storm.weather,'storm')
 assert.equal(clear.rain,0);assert.equal(storm.rain,1)
 assert.equal(clear.wet,0);assert.ok(storm.wet>.99)
 assert.deepEqual(clear.pose,storm.pose)
 assert.deepEqual(clear.request,storm.request)
 assert.deepEqual(clear.before,storm.before)
 assert.equal(clear.ledger.material,'fractured-scree')
 assert.equal(storm.ledger.material,clear.ledger.material)
 assert.equal(clear.ledger.owner,storm.ledger.owner)
 assert.equal(clear.request.stimulus.energyJ,100000)
 assert.equal(clear.ledger.inputJ,storm.ledger.inputJ)
 assert.ok(storm.ledger.onsetJ>clear.ledger.onsetJ)
 assert.ok(storm.ledger.remainingJ<clear.ledger.remainingJ)
 // This strong tool already saturates the finite footprint. Only the
 // existing onset cost differs; do not claim a different excavation volume.
 assert.equal(clear.ledger.removedM3,storm.ledger.removedM3)
 assert.equal(clear.ledger.workJ,storm.ledger.workJ)
 assert.equal(clear.changed,storm.changed)
 assert.deepEqual(clear.after,storm.after)
 // Independent lifetimes replay the same weather, geometry and receipts.
 assert.deepEqual(await arm('clear'),clear)
 assert.deepEqual(await arm('storm'),storm)
 console.log('Native Selva weather impact',JSON.stringify({seed:clear.seed,request:clear.request,
  clear:clear.ledger,storm:storm.ledger,changes:clear.changed,replay:true}))
})
