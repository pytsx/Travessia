import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/jogo.js'
import { fresh } from '../src/memoria.js'
import { exit, regions } from '../src/mundo.js'

const start=(i,dispatch)=>{const data=fresh('Encounter');data.chapter=i;data.seeds={[i]:234890+i};return new Game(data,dispatch)}
test('Divina objective projection follows restored and rolled-back facts; no new save fields or rewards',()=>{
  const g=start(1),m=g.mission
  assert.equal(m.objectiveState.current,'collect')
  assert.deepEqual(m.objectiveState.completed,[])
  // Explicit fixture updates saved progression facts, not runtime stage.
  for(const o of g.items){o.taken=true;g.level.taken.push(o.id)}
  m.refresh()
  assert.equal(m.stage,'decision');assert.deepEqual(m.objectiveState.completed,['collect'])
  g.level.heard=true;m.refresh()
  assert.equal(m.stage,'guardian');assert.deepEqual(m.objectiveState.completed,['collect','decision'])
  g.level.dead.push(m.bossId);m.refresh()
  assert.equal(m.target,exit);assert.equal(m.stage,'exit')
  assert.deepEqual(m.objectiveState.completed,['collect','decision','guardian'])
  const saved=JSON.stringify(g.data)
  m.refresh();assert.equal(JSON.stringify(g.data),saved,'rebuild does not save or reward')
  const restored=new Game(JSON.parse(saved))
  assert.deepEqual(restored.mission.objectiveState,m.objectiveState)
  g.level.heard=false;m.refresh()
  assert.equal(m.stage,'decision');assert.equal(m.finished,false)
  assert.deepEqual(m.objectiveState.completed,['collect'])
  g.level.heard=true;m.refresh();assert.equal(m.stage,'exit')
})
test('each real chapter preserves exact spawn delay, quota, seeded order, no forced spawn and visit restart',()=>{
  for(let i=0;i<regions.length;i++){
    const g=start(i),w=g.waves
    assert.equal(w.delay,3);assert.equal(w.serial,0)
    w.tick(g,2);assert.equal(g.mobs.length,0);assert.equal(w.delay,1)
    w.tick(g,1);assert.equal(g.mobs.length,1);assert.equal(w.serial,1)
    const first=g.mobs[0]
    assert.equal(first.id,100)
    assert.equal(first.kind,g.region.threats[0])
    // Same seed starts exactly the same actual Wave factory position.
    const another=start(i);another.waves.tick(another,3)
    assert.deepEqual([another.mobs[0].x,another.mobs[0].z],[first.x,first.z])
    // Reject every sample via the actual terrain predicate, retaining serial.
    const depth=g.field.depth;g.field.depth=()=>1
    first.hp=0;first.fall=0
    w.tick(g,w.delay)
    assert.equal(g.mobs.length,0);assert.equal(w.serial,1);assert.equal(w.delay,1)
    g.field.depth=depth
    w.tick(g,1);assert.equal(g.mobs.length,1);assert.equal(w.serial,2)
    assert.equal(g.mobs[0].id,101)
    assert.equal(g.mobs[0].kind,g.region.threats[1%g.region.threats.length])
    w.tick(g,w.delay);assert.ok(g.mobs.length<=g.mission.pressure.cap)
  }
})

test('actual wave expiry and completion retain semantic audio emitter release from the owning game',()=>{
  const released=[],g=start(0,(type,id)=>{if(type==='audio-stop-emitter')released.push(id)})
  g.waves.tick(g,3)
  g.waves.tick(g,g.waves.delay)
  const expired=g.mobs.slice().reverse().map(m=>'actor:'+m.id)
  g.mobs.forEach(m=>{m.hp=0;m.fall=0})
  g.waves.tick(g,g.waves.delay)
  assert.deepEqual(released,expired)
  const remaining=g.mobs.map(m=>'actor:'+m.id)
  g.items.forEach(o=>{o.taken=true;g.level.taken.push(o.id)})
  g.level.heard=true;g.level.dead.push(g.mission.bossId)
  g.progress()
  assert.equal(g.mission.finished,true)
  assert.equal(g.mobs.length,0)
  assert.deepEqual(released,[...expired,...remaining])
})
