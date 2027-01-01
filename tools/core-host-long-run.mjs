// Optional native endurance proof. No browser/render performance claim and
// no product change: this drives real host simulations and admitted fixed ticks.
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
import {openWorld,streaming} from '../games/veredas/src/world.js'
import {blank,validate,makeWorld,simulate,studioSpec} from '../studio/world.js'

const target=36000,source=path=>readFileSync(new URL(path,import.meta.url),'utf8').replace(/\r\n/g,'\n')
const lab=source('../studio/lab.js'),veredas=source('../games/veredas/src/main.js')
const start=lab.indexOf('}else if (running) {'),end=lab.indexOf('    if (now >= metricAt)',start)
assert.ok(start>=0&&end>start)
const labClock=new Function('consumeFixedStep','accumulator','elapsed','running','onTick',
  'function step(){onTick()}\n'+lab.slice(start+6,end)+'\nreturn accumulator')
assert.match(lab,/Math\.min\(0\.1,wall\)/)
assert.match(lab,/function setRunning\(run\)[\s\S]*?accumulator = 0/)
assert.match(veredas,/Math\.min\(\.15,elapsed\/1000\)/)
assert.match(veredas,/while\(\(next=consumeFixedStep\(pending\)\)!==null\) \{\n      pending=next/)
const finite=(...values)=>assert.ok(values.every(Number.isFinite))
const pulse=tick=>{const phase=(tick-1)%3600;return phase<20?1:phase<40?-1:0}
function closeClock(time,ticks){assert.ok(Math.abs(time-ticks*fixedStep)<1e-6,'native clock drift: '+time+' for '+ticks)}
function timeline(frame){
  let now=0
  return {advance(ms){now+=ms;frame(now)},segment(hz,seconds){const base=now;for(let i=1;i<=hz*seconds;i++)frame(base+i*1000/hz);now=base+seconds*1000},get now(){return now}}
}
function pause(owner,time){
  const before=owner.read(),ticks=owner.ticks
  owner.pause(true);time.advance(1);time.advance(10000)
  assert.equal(owner.ticks,ticks);assert.deepEqual(owner.read(),before)
  owner.pause(false)
}
async function endurance(owner,{cap,gap}={}){
  const time=timeline(owner.frame),started=performance.now(),samples=[]
  if(owner.pause)owner.pause(false)
  // Every 10 admitted seconds alternate actual presentation timestamp rates
  // 30, 60 and 144 Hz, not altered native physics dt.
  const initial=owner.ticks
  let first
  for(let block=0;block<59;block++){
    const hz=[30,60,144][block%3],before=owner.ticks
    time.segment(hz,10)
    assert.equal(owner.ticks,before+600)
    if(block===0)first=owner.read()
    if(block===5||block===35){if(owner.pause)pause(owner,time)}
    if(block===29&&gap)await gap(owner,time)
    if((block+1)%6===0){owner.verify();samples.push(owner.ticks)}
  }
  assert.equal(owner.ticks,initial+35400)
  time.advance(5000);assert.equal(owner.ticks,initial+35400+cap)
  // The production cap discards excess wall time. Consume exactly the
  // remaining admitted native ticks, never force a clock/tick assignment.
  for(let i=0;i<600&&owner.ticks<initial+target;i++)time.advance(1000/60)
  assert.equal(owner.ticks,initial+target);owner.verify()
  return {ticks:owner.ticks-initial,simulatedSeconds:(owner.ticks-initial)*fixedStep,
    wallMs:performance.now()-started,samples,cap,first,last:owner.read(),time}
}
function runReference(owner){
  const clock=timeline(owner.frame)
  if(owner.pause)owner.pause(false)
  clock.segment(30,10)
  assert.equal(owner.ticks,600);owner.verify()
  return owner.read()
}
async function orderedHost(kind){
  const isDivina=kind==='Divina',spec=isDivina?divina:titanic
  const main=source(isDivina?'../games/divina-comedia/src/main.js':'../games/titanic/src/main.js')
  assert.match(main,/systems: gameSystems\(gameSpec,/);assert.match(main,/document\.hidden/);assert.match(main,/game\.tick\(dt,/)
  const game=isDivina?new Game({...fresh('Core long native proof'),origin:'fire',seeds:{0:234890,1:234891}}):new Voyage(true)
  let ticks=0,frames=0,playing=false,disposed=false,disposeCount=0,nativeSteps=0,pilot=0
  if(isDivina){
    // Same native entry boundary after the host's presentation intro as
    // the integrated cadence proof. No pose, time, HP or progress setters.
    game.mode='play';await game.prepareMotion()
    const native=game.character.step
    game.character.step=(body,...args)=>{if(body===game.p)nativeSteps++;return native(body,...args)}
  }
  const physics=isDivina?game.character:game.physics
  const bodyKeys=isDivina?null:{hull:game.hull.length,debris:game.debris.length}
  const nativeStep=dt=>{
    assert.equal(dt,fixedStep);ticks++
    if(isDivina)game.tick(dt,{z:pulse(ticks)*.25})
    else {
      assert.equal(pilot,ticks)
      const phase=(ticks-1)%3600
      game.tick(dt,phase<40?{power:.15,helm:.2}:phase<80?{brake:true}:{})
    }
    assert.equal(isDivina?game.mode:game.state,'play','native terminal in bounded fixture')
  }
  const registry=isDivina?{adventure:{apiVersion:1,step:nativeStep}}:
    {pilot:{apiVersion:1,step(){pilot++}},rescue:{apiVersion:1,step:nativeStep}}
  const loop=createLoop({apiVersion:1,prepare:()=>playing,systems:gameSystems(spec,registry),render:()=>frames++,
    dispose(){disposeCount++;if(isDivina){game.disposeMotion();game.disposeForestVisit()}else game.physics.dispose()}})
  loop(0)
  const read=()=>isDivina?{time:game.time,x:game.p.x,y:game.p.y,z:game.p.z,hp:game.p.hp,grounded:game.p.grounded}
    :{time:game.time,boat:{...game.boat},people:game.people,integrity:game.integrity,pose:{...game.pose},objective:game.objectiveState}
  return {frame:loop,get ticks(){return ticks},pause(value){playing=!value},read,
    verify(){
      closeClock(game.time,ticks)
      if(isDivina){assert.equal(game.character,physics);assert.equal(nativeSteps,ticks);finite(game.p.x,game.p.y,game.p.z,game.p.hp);assert.ok(game.p.hp>0)}
      else {assert.equal(game.physics,physics);assert.deepEqual({hull:game.hull.length,debris:game.debris.length},bodyKeys);assert.equal(pilot,ticks);finite(game.boat.x,game.boat.z,game.boat.speed,game.integrity);assert.equal(game.integrity,100)}
    },
    dispose(now){
      if(disposed)return
      disposed=true;const last=read(),count=frames,steps=ticks
      loop.dispose();loop.dispose();loop(now+1000)
      assert.equal(disposeCount,1);assert.equal(frames,count);assert.equal(ticks,steps);assert.deepEqual(read(),last)
      if(isDivina){assert.equal(game.character,undefined);assert.equal(game.forestVisit,null)}
    }}
}
for(const kind of ['Divina','Titanic'])test(kind+' 600 simulated seconds of real ordered native host ticks, caps, pause and fresh return',async()=>{
  const a=await orderedHost(kind)
  let r
  try{r=await endurance(a,{cap:7})}finally{a.dispose(r?.time.now??700000)}
  const b=await orderedHost(kind)
  try{assert.deepEqual(runReference(b),r.first)}finally{b.dispose(10000)}
  console.log('CORE endurance',JSON.stringify({host:kind,...r,time:undefined,first:undefined,freshReferenceExact:true}))
})

function studioHost(){
  const doc=validate(blank()),terrain=makeWorld(doc),sim=simulate(doc,terrain)
  const physics=characterController(studioSpec,terrain.field,{splitSupport:false})
  const p=spawnCharacter(studioSpec,doc.playerSpawn??{x:0,z:7,yaw:0})
  let last=0,acc=0,ticks=0,running=false,closed=false,frames=0
  const read=()=>({ticks,x:p.x,y:p.y,z:p.z,grounded:p.grounded,objects:sim.positions()})
  const frame=now=>{
    if(closed)return
    frames++;const elapsed=Math.min(.1,(now-last)/1000);last=now
    acc=labClock(consumeFixedStep,acc,elapsed,running,()=>{
      const k=ticks+1;physics.sync(sim.colliders());physics.step(p,fixedStep,{dx:0,dz:.025*pulse(k)})
      sim.step(fixedStep);ticks++
    })
  }
  return {frame,get ticks(){return ticks},pause(value){running=!value;acc=0},read,
    verify(){finite(p.x,p.y,p.z);assert.equal(p.grounded,true);assert.equal(sim.positions().length,0)},
    dispose(now){
      if(closed)return
      closed=true;const row=read(),count=frames
      physics.dispose();sim.dispose();sim.dispose();frame(now+1000)
      assert.equal(frames,count);assert.equal(ticks,row.ticks)
      // Actual simulation has released the native world; no scene/GL claim.
      assert.throws(()=>sim.step(fixedStep),/Simulação encerrada\./)
    }}
}
test('Studio 600 simulated seconds through the literal lab clock and native KCC, pause and fresh return',async()=>{
  const a=studioHost();let r
  try{r=await endurance(a,{cap:6})}finally{a.dispose(r?.time.now??700000)}
  const b=studioHost()
  try{assert.deepEqual(runReference(b),r.first)}finally{b.dispose(10000)}
  console.log('CORE endurance',JSON.stringify({host:'Studio',...r,time:undefined,first:undefined,freshReferenceExact:true}))
})

async function veredasHost(save){
  const world=await openWorld(save);await world.settle()
  let last=0,pending=0,denied=0,closed=false,frames=0,focus=null
  const initial=world.data.tick
  const read=()=>world.snapshot()
  const frame=now=>{
    if(closed)return
    frames++;pending+=Math.min(.15,Math.max(0,now-last)/1000);last=now
    world.update(focus??world.player)
    let next
    while((next=consumeFixedStep(pending))!==null){
      pending=next;const k=world.data.tick-initial+1
      if(!world.step(.025*pulse(k),0))denied++
    }
  }
  return {world,frame,get ticks(){return world.data.tick},get denied(){return denied},read,
    setObserver(value){focus=value},
    verify(){finite(world.player.x,world.player.y,world.player.z);assert.equal(world.active.size,(streaming.radius*2+1)**2);assert.equal(world.physics.terrainCount,9);assert.equal(world.backlog,0)},
    dispose(now){
      if(closed)return
      closed=true;const count=frames,ticks=world.data.tick
      world.dispose();frame(now+1000);assert.equal(world.active.size,0);assert.equal(frames,count);assert.equal(world.data.tick,ticks)
    }}
}
test('Veredas 600 admitted native seconds, unavailable terrain refuses without durable ticks, exact reopen and continue',async()=>{
  const a=await veredasHost();let r,checkpoint
  async function gap(owner,time){
    const {world}=owner,before=owner.read(),tick=owner.ticks,denied=owner.denied
    const home={x:world.player.x,z:world.player.z}
    const away={x:home.x+48,z:home.z+48};owner.setObserver(away)
    await world.settle(away)
    assert.equal(world.active.has('0,0'),false)
    // This host does not globally freeze on menus. Physical steps without
    // the required resident terrain are denied by its native authority.
    time.segment(60,2)
    assert.equal(owner.ticks,tick);assert.equal(owner.denied,denied+120)
    assert.deepEqual(owner.read(),before)
    owner.setObserver(null);await world.settle(home);assert.deepEqual(owner.read(),before)
  }
  try{
    r=await endurance(a,{cap:9,gap})
    assert.equal(a.denied,120);checkpoint=a.read()
  }finally{a.dispose(r?.time.now??700000)}
  const b=await veredasHost(checkpoint)
  try{
    assert.deepEqual(b.read(),checkpoint)
    const clock=timeline(b.frame);clock.segment(60,2)
    assert.equal(b.ticks,checkpoint.tick+120);assert.equal(b.denied,0);b.verify()
  }finally{b.dispose(2000)}
  console.log('CORE endurance',JSON.stringify({host:'Veredas',ticks:r.ticks,simulatedSeconds:r.simulatedSeconds,wallMs:r.wallMs,
    samples:r.samples,cap:r.cap,denied:120,reopenExact:true,continued:120,nearNative:9,descriptors:(streaming.radius*2+1)**2}))
})
