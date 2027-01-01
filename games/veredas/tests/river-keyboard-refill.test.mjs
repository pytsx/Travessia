import test from 'node:test'
import assert from 'node:assert/strict'
import {farm} from '../src/farming.js'
import {generate} from '../src/world.js'
import {riverWetAt} from '../src/land.js'
import {gameSpec} from '../game.js'

const fixture=()=>{
  const save=generate(4172,{climatologyKey:'regional-v1'})
  save.tick=34
  // Native grounded bank pose found by a real terrain/KCC survey, not an
  // invented water surface. Exact save and clock reproduce the narrow reach.
  save.player={x:3.663388206861123,y:3.677798332479142,z:0.5000227680029639,grounded:true,vy:0}
  return save
}
const bank=Object.freeze({x:6.713612882915243,z:0.10002276800296384})
const copy=x=>JSON.parse(JSON.stringify(x))
async function open(save=fixture()){const g=await farm(copy(save));await g.settle();return g}
function legacyPoint(g){
  const w=g.world,z=w.player.z,sky=g.weather().state,river=w.land.river(z)
  return {x:Array.from({length:13},(_,i)=>river-2.4+i*.4).sort((a,b)=>Math.abs(a-w.player.x)-Math.abs(b-w.player.x))
    .find(x=>riverWetAt(w.land,x,z,w.surface(x,z)?.y,sky)),z}
}
function witness(g){
  const w=g.world,q=g.target(bank.x,bank.z)
  assert(w.player.grounded)
  assert(riverWetAt(w.land,q.x,q.z,q.y,g.weather().state))
  assert(Math.hypot(q.x-w.player.x,q.z-w.player.z)<gameSpec.rules.reach)
  return q
}

test('keyboard river refill finds a native reachable off-axis witness, explicit aim remains exact, rollback/reopen conserve flask',async()=>{
  const g=await open(),w=g.world
  let reopened
  try{
    const p=legacyPoint(g),q=witness(g),before=w.snapshot()
    assert(Math.abs(p.x-w.player.x)>gameSpec.rules.reach)
    assert.throws(()=>g.target(p.x,p.z),/Chegue mais perto/)
    // Explicit user intent is never retargeted, despite a reachable river.
    assert.throws(()=>w.atomic(()=>g.refill(p.x,p.z)),/Chegue mais perto/)
    assert.deepEqual(w.snapshot(),before)
    assert.throws(()=>w.atomic(()=>g.refill(),()=>{throw Error('disk denial')}),/disk denial/)
    assert.deepEqual(w.snapshot(),before)
    const native=w.surface
    let queries=0
    w.surface=(...a)=>{queries++;return native(...a)}
    try{w.atomic(()=>g.refill())}finally{w.surface=native}
    assert.equal(w.data.flask,3)
    assert(queries<=600)
    const after=w.snapshot()
    assert.deepEqual(after,{...before,flask:3})
    reopened=await open(after)
    assert.deepEqual(reopened.world.snapshot(),after)
    witness(reopened)
    reopened.world.atomic(()=>reopened.refill())
    assert.deepEqual(reopened.world.snapshot(),after)
    console.log({legacy:p,witness:q,queries,flask:3})
  }finally{w.dispose();reopened?.world.dispose()}
})

test('keyboard fallback never crosses an actual native collision wall or invents dry water',async()=>{
  const g=await open(),w=g.world
  let dry
  try{
    witness(g)
    // Exercise the native collision port, with a solid across every ray
    // from the actual bank toward the accessible wet lattice.
    w.sync([{id:'native-refill-wall',shape:'box',x:5.3,z:.5,halfX:.12,halfZ:3.7,bottom:2,top:5.3}])
    assert.throws(()=>g.target(bank.x,bank.z),/Caminho obstruído/)
    const before=w.snapshot()
    assert.throws(()=>w.atomic(()=>g.refill()),/Chegue mais perto|Caminho obstruído|margem/)
    assert.deepEqual(w.snapshot(),before)
    assert.throws(()=>w.atomic(()=>g.refill(bank.x,bank.z)),/Caminho obstruído/)
    assert.deepEqual(w.snapshot(),before)
    // Remove the native barrier, not the line-of-sight check.
    w.sync([])
    witness(g)
    w.atomic(()=>g.refill())
    assert.equal(w.data.flask,3)
    dry=await open(generate(4172,{climatologyKey:'regional-v1'}))
    const ds=dry.world.snapshot()
    assert.throws(()=>dry.world.atomic(()=>dry.refill()),/Chegue mais perto|Caminho obstruído|margem/)
    assert.deepEqual(dry.world.snapshot(),ds)
  }finally{w.dispose();dry?.world.dispose()}
})

test('valid original keyboard bank ray keeps the fast path and exact charge',async()=>{
  const save=fixture()
  save.tick=360
  save.player={x:4.816326685945193,y:3.489270963196468,z:3.0017191529277625,vy:0,grounded:true}
  const g=await open(save),w=g.world
  try{
    const p=legacyPoint(g),q=g.target(p.x,p.z)
    assert(riverWetAt(w.land,q.x,q.z,q.y,g.weather().state))
    const before=w.snapshot(),native=w.surface
    let queries=0
    w.surface=(...a)=>{queries++;return native(...a)}
    try{w.atomic(()=>g.refill())}finally{w.surface=native}
    assert.deepEqual(w.snapshot(),{...before,flask:3})
    assert(queries<=14,'no local lattice search on valid legacy bank ray')
    console.log({legacy:p,queries})
  }finally{w.dispose()}
})
