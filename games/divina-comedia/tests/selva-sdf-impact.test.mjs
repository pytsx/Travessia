import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
import {prepareVoxelGame,makeVoxelPreview} from '../src/voxel-preview.js'
import {terrainHash} from '../../../tests/helpers/sdf-impact.mjs'

const dt=1/60
async function open(){
  const game=new Game(fresh('Selva 24 m',true)),scene=new T.Scene(),sky=new T.Texture()
  prepareVoxelGame(game,'selva-natural-streamed-far')
  await game.prepareMotion()
  makeVoxelPreview(scene,{tex:{sky}},game,0)
  const preview=game.voxelPreview,world=preview.voxel
  async function steps(n,input={}){
    for(let i=0;i<n;i++){game.tick(dt,input);await new Promise(setImmediate)}
    assert.equal(game.character.terrainCount,world.stats.render)
    assert.ok(world.stats.chunks<=12)
  }
  await steps(75)
  game.view.look(game.p,Math.PI-game.p.yaw,-.45-game.p.pitch)
  await steps(24)
  assert.ok(game.p.grounded)
  function height(x=0,z=3.5){
    game.character.sync(game.obstacles)
    return game.character.surfaces.sampleFootprint({x,y:3.5,z},2,2)?.point.y
  }
  function dispose(){
    game.disposeMotion()
    scene.traverse(o=>{o.geometry?.dispose();for(const m of [].concat(o.material??[]))m.dispose()})
    sky.dispose()
  }
  return {game,preview,world,steps,height,dispose}
}
function storage(t){
  const rows=new Map(),old=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:k=>rows.get(k)??null,setItem:(k,v)=>rows.set(k,String(v)),removeItem:k=>rows.delete(k)}})
  t.after(()=>{if(old)Object.defineProperty(globalThis,'localStorage',old);else delete globalThis.localStorage})
  return rows
}
test('real Selva temporary impact survives eviction and visit, then restores collider and exact mesh at tick 600',async t=>{
  const saves=storage(t)
  let f=await open()
  try{
    const {world,preview,game,steps}=f,base=terrainHash(world),h=f.height()
    for(let i=0;i<3;i++)preview.selectTool()
    game.action('primary')
    await steps(1)
    const result=preview.lastResult
    assert.equal(result.status,'committed',JSON.stringify(result))
    const expires=result.ledger.expires,lower=f.height()
    assert.equal(expires,world.tick+600)
    assert.ok(lower<h-.1)
    const opened=terrainHash(world)
    game.view.look(game.p,-game.p.yaw,-.13-game.p.pitch)
    for(let i=0;i<600&&game.p.z>-8;i++)await steps(1,{z:1})
    assert.ok(game.p.z<=-8&&world.stats.residency.retires>0)
    while(world.tick<=expires)await steps(1)
    assert.equal(world.activeLeases,1,'offscreen restoration must wait for native occupancy')
    const tick=world.tick
    f.dispose()
    const stored=JSON.parse(saves.get(game.voxelStorageKey))
    assert.equal(stored.timeline.tick,tick)
    assert.equal(stored.timeline.leases[0].expires,expires)
    f=await open()
    assert.equal(f.world.activeLeases,0)
    assert.equal(f.height(),h)
    assert.equal(terrainHash(f.world),base)
    assert.notEqual(base,opened)
    assert.equal(f.world.revision,2)
    assert.deepEqual(JSON.parse(saves.get(game.voxelStorageKey)).timeline.leases,[])
    console.log('Selva recovery',JSON.stringify({base,opened,h,lower,expires,deferredUntil:tick,restored:f.height()}))
  }finally{f.dispose()}
})
test('active Selva visit reopens before expiry and restores on the exact fixed tick',async t=>{
  storage(t)
  let f=await open()
  try{
    const h=f.height(),base=terrainHash(f.world)
    for(let i=0;i<3;i++)f.preview.selectTool()
    f.game.action('primary')
    await f.steps(2)
    const expires=f.preview.lastResult.ledger.expires,opened=terrainHash(f.world),lower=f.height()
    f.dispose()
    f=await open()
    assert.equal(f.world.activeLeases,1)
    assert.equal(f.height(),lower)
    assert.equal(terrainHash(f.world),opened)
    while(f.world.tick<expires-1)await f.steps(1)
    assert.equal(f.height(),lower)
    await f.steps(1)
    assert.equal(f.world.tick,expires)
    assert.equal(f.world.activeLeases,0)
    assert.equal(f.height(),h)
    assert.equal(terrainHash(f.world),base)
  }finally{f.dispose()}
})
test('real Game 24 m tool, native surface, streaming, leaving and returning and reopening',async t=>{
  const saves=storage(t)
  let f=await open()
  try{
    const {game,preview,world,steps,height}=f
    const before=terrainHash(world),h=height()
    preview.selectTool();preview.selectTool()
    game.action('primary');await steps(1)
    const r=preview.lastResult
    assert.equal(r.status,'committed',JSON.stringify(r))
    assert.ok(r.ledger.removedM3>0&&r.dirty.length>1&&r.dirty.length<12)
    const saved=world.snapshot(),lower=height()
    assert.ok(lower<h-.05,JSON.stringify({h,lower,r}))
    assert.notEqual(terrainHash(world),before)
    assert.deepEqual([...saves.keys()],[game.voxelStorageKey])
    game.view.look(game.p,-game.p.yaw,-.13-game.p.pitch)
    for(let i=0;i<600&&game.p.z>-8;i++)await steps(1,{z:1})
    assert.ok(game.p.z<=-8&&world.stats.residency.retires>0)
    assert.equal(world.impact({revision:1,stimulus:{version:1,sourceId:'test',eventId:'away',tick:1000,
      positionM:[0,3.5,7],direction:[0,-1,0],shape:'sphere',radiusM:.65,durationTicks:0,
      mode:'impact',energyJ:1e5}}).reason,'unresident-footprint')
    for(let i=0;i<600&&game.p.z<-.1;i++)await steps(1,{z:-1})
    game.view.look(game.p,Math.PI-game.p.yaw,-.45-game.p.pitch)
    await steps(24)
    assert.equal(height(),lower)
    assert.deepEqual(world.snapshot(),saved)
    console.log('Selva SDF',JSON.stringify({h,lower,r,stats:world.stats}))
    f.dispose()
    f=await open()
    assert.deepEqual(f.world.snapshot(),saved)
    assert.equal(f.height(),lower)
  }finally{f.dispose()}
})

test('fully masked lease relinquishes ownership offscreen without native edit',async t=>{
  storage(t)
  const f=await open()
  try {
    const {game,world,steps}=f
    const initial=terrainHash(world)
    const contact={version:1,sourceId:'mask-test',tick:world.tick,positionM:[0,3.3,3.5],
      direction:[0,-1,0],shape:'sphere',radiusM:.65,mode:'impact',energyJ:1e5}
    const first=world.impact({revision:world.revision,stimulus:{...contact,eventId:'first',durationTicks:400}})
    const last=world.impact({revision:world.revision,stimulus:{...contact,eventId:'last',durationTicks:900}})
    assert.equal(first.status,'committed',JSON.stringify(first))
    assert.equal(last.status,'committed',JSON.stringify(last))
    assert.notEqual(terrainHash(world),initial)
    assert.equal(last.changed,0)
    game.view.look(game.p,-game.p.yaw,-.13-game.p.pitch)
    for(let i=0;i<600&&game.p.z>-8;i++)await steps(1,{z:1})
    assert.ok(game.p.z<=-8&&world.stats.residency.retires>0)
    assert.ok(world.tick<first.ledger.expires)
    while(world.tick<first.ledger.expires-1)await steps(1)
    const revision=world.revision,remeshes=world.stats.remeshes
    await steps(1)
    assert.equal(world.activeLeases,1)
    assert.equal(world.revision,revision+1)
    assert.equal(world.stats.remeshes,remeshes)
    assert.equal(world.snapshot().timeline.leases[0].owner,'mask-test/last')
    while(world.tick<=last.ledger.expires)await steps(1)
    assert.equal(world.activeLeases,1,'actual offscreen restoration must still wait')
  } finally {f.dispose()}
})
