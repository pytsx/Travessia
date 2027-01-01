import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Game} from '../games/divina-comedia/src/jogo.js'
import {fresh} from '../games/divina-comedia/src/memoria.js'
import {createLoop,gameSystems,fixedStep} from '@travessia/engine'
import {gameSpec} from '../games/divina-comedia/game.js'

const main=readFileSync(new URL('../games/divina-comedia/src/main.js',import.meta.url),'utf8').replace(/\r\n/g,'\n')
assert.match(main,/systems: gameSystems\(gameSpec,[\s\S]*?game\.tick\(dt, input\)/)
assert.match(main,/document\.hidden/)
const cadences=[30,60,144]
async function visit(hz,approach){
 const g=new Game({...fresh('Creature clock',true),seeds:{0:234890}})
 let loop,n=0,renders=0,enabled=false
 const states=[],hp=[]
 try{
  await g.prepareMotion();g.mode='play'
  const a=g.mobs.find(m=>m.kind==='onça'&&m.posture)
  assert.ok(a&&g.character)
  assert.deepEqual(g.mobs.filter(m=>m.posture).map(m=>m.kind),['onça','leão','loba'])
  const snapshot=()=>({n,time:g.time,mode:g.mode,player:[g.p.x,g.p.y,g.p.z,g.p.hp,g.p.grounded],creatures:g.mobs.filter(m=>m.posture).map(m=>({
    id:m.id,x:m.x,y:m.y,z:m.z,hp:m.hp,state:m.postureFrame.state,elapsed:m.postureFrame.elapsed,wait:m.wait})),
    states:structuredClone(states),hp:structuredClone(hp),poison:g.creaturePoison.active(g.p,'poison')})
  loop=createLoop({apiVersion:1,prepare:()=>enabled,systems:gameSystems(gameSpec,{
   adventure:{apiVersion:1,step(dt){
    assert.equal(dt,fixedStep)
    // A deterministic input-only pursuit of a real resident. No actor,
    // clock, health, terrain, line-of-sight or physics overrides.
    const dx=a.x-g.p.x,dz=g.p.z-a.z,d=Math.hypot(dx,dz),before=g.p.hp
    g.tick(dt,approach&&d>2?{x:dx/d,z:dz/d}:{})
    n++
    if(states.at(-1)?.[1]!==a.postureFrame.state)states.push([n,a.postureFrame.state])
    if(g.p.hp!==before)hp.push([n,g.p.hp])
    return g.mode==='play'
   }}
  }),render(){renders++}})
  loop(0);enabled=true
  const seconds=approach?18:10
  for(let i=1;i<=hz*seconds;i++)loop(i*1000/hz)
  assert.equal(n,seconds*60)
  // Preserve a nonzero sub-step remainder before disabling admission.
  loop(seconds*1000+5);assert.equal(n,seconds*60)
  const before=snapshot()
  if(approach){
   assert.ok(before.poison&&g.p.hp<100)
   assert.deepEqual([...new Set(states.map(x=>x[1]))],['patrol','alert','chase','attack','recover'])
   assert.ok(hp.length>=2)
  }else{
   assert.equal(g.p.hp,100);assert.equal(before.poison,false)
   assert.deepEqual(hp,[]);assert.ok(states.every(x=>x[1]==='patrol'))
  }
  enabled=false;loop(seconds*1000+6);loop(seconds*1000+60006)
  assert.deepEqual(snapshot(),before)
  enabled=true;const origin=seconds*1000+60006
  for(let i=1;i<=hz*2;i++)loop(origin+i*1000/hz)
  assert.equal(n,(seconds+2)*60)
  const final=snapshot()
  if(approach){assert.ok(g.p.hp<before.player[3]&&final.poison);assert.ok(hp.length>before.hp.length)}
  else{assert.equal(g.p.hp,100);assert.equal(final.poison,false)}
  const shown=renders
  loop.dispose();loop(origin+3000)
  assert.equal(renders,shown);assert.deepEqual(snapshot(),final)
  g.disposeMotion();g.disposeForestVisit();assert.equal(g.character,undefined)
  return {before,final}
 }finally{loop?.dispose();g.disposeMotion();g.disposeForestVisit()}
}

test('native Selva creatures, accepted bite and periodic poison obey admitted fixed ticks through pause and resume, independent of render cadence',async()=>{
 for(const approach of [false,true]){
  const reference=await visit(cadences[0],approach)
  for(const hz of cadences.slice(1))assert.deepEqual(await visit(hz,approach),reference)
  console.log('CORE creature clock receipt',JSON.stringify({approach,cadences,
   pausedTick:reference.before.n,finalTick:reference.final.n,pausedHp:reference.before.player[3],finalHp:reference.final.player[3],
   poison:reference.final.poison,healthEvents:reference.final.hp}))
 }
})
