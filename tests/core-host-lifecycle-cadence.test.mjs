import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createLoop,consumeFixedStep,fixedStep,gameSystems,spawnCharacter} from '@travessia/engine'
import {characterController} from '@travessia/engine/character-controller'
import {Game} from '../games/divina-comedia/src/jogo.js'
import {fresh} from '../games/divina-comedia/src/memoria.js'
import {Voyage} from '../games/titanic/src/voyage.js'
import {gameSpec as divina} from '../games/divina-comedia/game.js'
import {gameSpec as titanic} from '../games/titanic/game.js'
import {openWorld} from '../games/veredas/src/world.js'
import {blank,validate,makeWorld,simulate,studioSpec} from '../studio/world.js'

const cadences=[30,60,144]
const source=path=>readFileSync(new URL(path,import.meta.url),'utf8').replace(/\r\n/g,'\n')
const labs=source('../studio/lab.js')
const veredas=source('../games/veredas/src/main.js')
const start=labs.indexOf('}else if (running) {'),end=labs.indexOf('    if (now >= metricAt)',start)
assert.ok(start>=0&&end>start)
const labClock=new Function('consumeFixedStep','accumulator','elapsed','running','onTick',
  `function step(){if(onTick()===false){running=false;accumulator=0}}
${labs.slice(start+6,end)}
return {accumulator,running}`)

// These native state probes drive the real public simulations through their
// clocks and manifest ordering. They do not load browser DOM/graphics/input.
for(const kind of ['Divina','Titanic'])test(kind+' native ordered host clock: equal cadence, paused remainder, capped catch-up and dispose',async()=>{
 const spec=kind==='Divina'?divina:titanic
 const main=source(kind==='Divina'?'../games/divina-comedia/src/main.js':'../games/titanic/src/main.js')
 assert.match(main,/systems: gameSystems\(gameSpec,/)
 assert.match(main,/document\.hidden/)
 assert.match(main,/game\.tick\(dt,/)
 const replay=async hz=>{
  const g=kind==='Divina'?new Game({...fresh('Clock lifecycle'),origin:'fire',seeds:{0:234890,1:234891}}):new Voyage(true)
  let playing=false,ticks=0,frames=0,nativeSteps=0
  const order=[]
  let loop
  const state=()=>kind==='Divina'?{time:g.time,x:g.p.x,y:g.p.y,z:g.p.z,hp:g.p.hp,grounded:g.p.grounded}
    :{time:g.time,boat:{...g.boat},people:g.people,integrity:g.integrity,pose:{...g.pose}}
  try{
   if(kind==='Divina'){
    g.mode='play';await g.prepareMotion()
    assert.ok(g.character&&typeof g.character.step==='function')
    // The ordinary heightfield is not counted among streamed terrain parts.
    // Count the actual native player-controller call without replacing work.
    const native=g.character.step
    g.character.step=(body,...args)=>{if(body===g.p)nativeSteps++;return native(body,...args)}
   }
   else assert.ok(g.physics)
   const step=dt=>{
    ticks++;assert.equal(dt,fixedStep)
    if(kind==='Divina'){g.tick(dt,{z:1});return g.mode==='play'}
    g.tick(dt,{power:.8,helm:.4});return g.state==='play'
   }
   const registry=kind==='Divina'?{adventure:{apiVersion:1,step}}
     :{pilot:{apiVersion:1,step(){order.push(ticks)}},rescue:{apiVersion:1,step}}
   loop=createLoop({apiVersion:1,prepare:()=>playing,systems:gameSystems(spec,registry),render:()=>frames++})
   loop(0);playing=true
   for(let i=1;i<=hz;i++)loop(i*1000/hz)
   assert.equal(ticks,60)
   const before=state()
   loop(1005);assert.equal(ticks,60)
   playing=false;loop(1006);loop(5000)
   assert.equal(ticks,60);assert.deepEqual(state(),before)
   playing=true
   for(let i=1;i<=hz*2;i++)loop(5000+i*1000/hz)
   assert.equal(ticks,180)
   loop(9000);assert.equal(ticks,187) // the existing .12 s cap
   if(kind==='Titanic')assert.deepEqual(order,Array.from({length:187},(_,i)=>i))
   else assert.equal(nativeSteps,187)
   const receipt=state()
   playing=false;loop(9050);loop.dispose();const presented=frames
   loop(9100);assert.equal(ticks,187);assert.equal(frames,presented)
   assert.deepEqual(state(),receipt)
   return receipt
  }finally{loop?.dispose();if(kind==='Divina'){g.disposeMotion();g.disposeForestVisit()}else g.physics.dispose()}
 }
 const baseline=await replay(cadences[0])
 for(const hz of cadences.slice(1))assert.deepEqual(await replay(hz),baseline)
})

test('Studio native clock: pause, capped catch-up, stop inside a batch and reset/reenter are cadence invariant',()=>{
 assert.match(labs,/Math\.min\(0\.1,wall\)/)
 assert.match(labs,/function setRunning\(run\)[\s\S]*?accumulator = 0/)
 const doc=validate(blank()),terrain=makeWorld(doc)
 const replay=hz=>{
  const sim=simulate(doc,terrain),physics=characterController(studioSpec,terrain.field,{splitSupport:false})
  const p=spawnCharacter(studioSpec,doc.playerSpawn??{x:0,z:7,yaw:0})
  let tick=0,last=0,acc=0,running=true,stop=false
  const read=()=>({tick,x:p.x,y:p.y,z:p.z,grounded:p.grounded})
  const frame=now=>{
   const elapsed=Math.min(.1,(now-last)/1000);last=now
   const result=labClock(consumeFixedStep,acc,elapsed,running,()=>{
    physics.sync(sim.colliders());physics.step(p,fixedStep,{dx:0,dz:-.025});sim.step(fixedStep);tick++
    return !stop
   })
   acc=result.accumulator;running=result.running
  }
  try{
   for(let i=1;i<=hz;i++)frame(i*1000/hz)
   assert.equal(tick,60);frame(1005);assert.equal(tick,60)
   running=false;acc=0
   const before=read();frame(5000);assert.deepEqual(read(),before)
   running=true;for(let i=1;i<=hz*2;i++)frame(5000+i*1000/hz)
   assert.equal(tick,180)
   frame(9000);assert.equal(tick,186) // Studio retains its .1 s cap
   stop=true;frame(9100);assert.equal(tick,187);assert.equal(acc,0);assert.equal(running,false)
   frame(9200);assert.equal(tick,187);stop=false;running=true;frame(9200+1000/60)
   assert.equal(tick,188);assert.equal(p.grounded,true)
   return read()
  }finally{physics.dispose();sim.dispose()}
 }
 const baseline=replay(cadences[0])
 for(const hz of cadences.slice(1))assert.deepEqual(replay(hz),baseline)
})

test('Veredas native clock: distinct elapsed cap, missing terrain rejects without durable ticks, reentry and reopen exact',async()=>{
 assert.match(veredas,/Math\.min\(\.15,elapsed\/1000\)/)
 assert.match(veredas,/while\(\(next=consumeFixedStep\(pending\)\)!==null\) \{\n      pending=next/)
 const replay=async hz=>{
  const w=await openWorld()
  try{
   await w.settle()
   let pending=0,last=0
   const frame=now=>{
    pending+=Math.min(.15,Math.max(0,now-last)/1000);last=now
    let next
    while((next=consumeFixedStep(pending))!==null){pending=next;assert.equal(w.step(.01,0),true)}
   }
   for(let i=1;i<=hz;i++)frame(i*1000/hz)
   assert.equal(w.data.tick,60);frame(3000);assert.equal(w.data.tick,69)
   const saved=w.snapshot(),home={x:w.player.x,z:w.player.z}
   await w.settle({x:home.x+48,z:home.z+48})
   assert.equal(w.physics.terrainCount,9)
   assert.equal(w.active.has('0,0'),false)
   for(let i=0;i<120;i++)assert.equal(w.step(.01,0),false)
   assert.deepEqual(w.snapshot(),saved)
   await w.settle(home);assert.equal(w.step(.01,0),true)
   const next=w.snapshot();assert.equal(next.tick,70)
   const reopened=await openWorld(next)
   try{await reopened.settle();assert.deepEqual(reopened.snapshot(),next)}finally{reopened.dispose()}
   return next
  }finally{w.dispose()}
 }
 const baseline=await replay(cadences[0])
 for(const hz of cadences.slice(1))assert.deepEqual(await replay(hz),baseline)
})
