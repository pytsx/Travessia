import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {consumeFixedStep,createWorld,fixedStep,spawnCharacter} from '@travessia/engine'
import {characterController} from '@travessia/engine/character-controller'
import {blank,validate,makeWorld,simulate,studioSpec} from '../studio/world.js'

const labSource=readFileSync(new URL('../studio/lab.js',import.meta.url),'utf8').replace(/\r\n/g,'\n')
const start=labSource.indexOf('}else if (running) {')
const end=labSource.indexOf('    if (now >= metricAt)',start)
assert.ok(start>=0&&end>start)
// Use the exact host loop, not a second scheduler. Instrument the step
// callback only; a stop uses the same accumulator reset as setRunning(false).
const runLabClock=new Function('consumeFixedStep','accumulator','elapsed','running','onTick',
 `let ticks=0;function step(){ticks++;if(onTick()===false){running=false;accumulator=0}}
${labSource.slice(start+6,end)}
return {accumulator,running,ticks}`)

test('real lab loop retains AP busy guard and discards residual time on stop',()=>{
 assert.match(labSource,/!active \|\|\n      busy \|\|\n      player\.body \|\|/)
 assert.match(labSource,/const dt = fixedStep/)
 assert.match(labSource,/Math\.min\(0\.1,wall\)/)
 assert.match(labSource,/function setRunning\(run\)[\s\S]*?accumulator = 0/)
 assert.deepEqual(runLabClock(consumeFixedStep,0,.1,true,()=>false),{accumulator:0,running:false,ticks:1})
 assert.deepEqual(runLabClock(consumeFixedStep,0,.1,false,()=>{throw Error('paused')}),{accumulator:0,running:false,ticks:0})
 assert.deepEqual(runLabClock(consumeFixedStep,0,fixedStep-1e-13,true,()=>true),{accumulator:0,running:true,ticks:1})
})

test('shared step boundary consumes near-exact ticks without negative residue',()=>{
  assert.equal(consumeFixedStep(0),null)
  assert.equal(consumeFixedStep(fixedStep-2e-12),null)
  assert.equal(consumeFixedStep(fixedStep-1e-13),0)
  assert.equal(consumeFixedStep(fixedStep),0)
  assert.equal(consumeFixedStep(2*fixedStep),fixedStep)
  for(const bad of [NaN,Infinity,-1,-Number.EPSILON])assert.throws(()=>consumeFixedStep(bad),RangeError)
})

test('core preserves interruption, pause, reset, reentry and next valid frame',()=>{
  const trace=[]
  const world=createWorld([{step(dt,w){
    assert.equal(dt,fixedStep)
    assert.throws(()=>w.step(dt),/Recursive/)
    trace.push('a'+w.ticks)
    if(w.ticks===2)return false
    if(w.ticks===4)w.pause()
  }},{step(dt,w){trace.push('b'+w.ticks)}}])
  assert.equal(world.step(.1),2)
  assert.equal(world.step(fixedStep-2e-12),0)
  assert.equal(world.step(2e-12),1)
  assert.equal(world.step(.1),1)
  assert.equal(world.step(5),0)
  world.pause(false)
  assert.equal(world.step(fixedStep/2),0)
  assert.equal(world.step(fixedStep/2),1)
  assert.deepEqual(trace,['a1','b1','a2','a3','b3','a4','a5','b5'])
  world.dispose()
})

test('canonical boundary gives core and Studio native movement same pose across wall-clock cadences',()=>{
 const doc=validate(blank()),terrain=makeWorld(doc),out=[]
 for(const authority of ['helper','core'])for(const hz of [30,60,144]){
  const sim=simulate(doc,terrain),physics=characterController(studioSpec,terrain.field,{splitSupport:false})
  const body=spawnCharacter(studioSpec,doc.playerSpawn??{x:0,z:7,yaw:0})
  let count=0,pending=0,last=0,elapsed=0
  const step=()=>{physics.sync(sim.colliders());physics.step(body,fixedStep,{dx:0,dz:-.025});sim.step(fixedStep);elapsed+=fixedStep;count++}
  const clock=createWorld([{step}])
  try{
   for(let i=1;i<=hz*3;i++){
    const now=i*1000/hz,dt=Math.min(.1,(now-last)/1000);last=now
    if(authority==='core')clock.step(dt)
    else pending=runLabClock(consumeFixedStep,pending,dt,true,step).accumulator
   }
   out.push({count,elapsed,x:body.x,y:body.y,z:body.z,grounded:body.grounded})
  }finally{clock.dispose();physics.dispose();sim.dispose()}
 }
 assert.equal(out[0].count,180);assert.equal(out[0].grounded,true)
 for(const result of out)assert.deepEqual(result,out[0])
})
