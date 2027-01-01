import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createLoop,gameSystems,fixedStep} from '@travessia/engine'
import {Game} from '../games/divina-comedia/src/jogo.js'
import {gameSpec} from '../games/divina-comedia/game.js'
import {key,remember,save} from '../games/divina-comedia/src/memoria.js'
import {completedCampaignFixture} from '../games/divina-comedia/tests/campaign-link-fixtures.mjs'

const dt=fixedStep
const anchor=5000
const ordinary=completedCampaignFixture(0)
const slot=key(ordinary.name,false)
const timeTick=t=>Math.round(t*60)
const clockFields=['weatherFieldTime','weatherFieldCheckpoint','regionalMaterialState','mossEvolution','levels']
const progressFields=['chapter','seeds','kills','assists','deaths','blades','spells','parries','stars','choices','blessing','done']
const durable=data=>Object.fromEntries([...progressFields,...clockFields].map(k=>[k,structuredClone(data[k])]))
function assertCloseTree(a,b,path='state'){
  if(typeof a==='number'&&typeof b==='number'){
    assert.ok(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=1e-9,path+': '+a+' != '+b)
  }else if(a&&b&&typeof a==='object'&&typeof b==='object'){
    assert.equal(Array.isArray(a),Array.isArray(b),path)
    assert.deepEqual(Object.keys(a),Object.keys(b),path+' keys')
    for(const k of Object.keys(a))assertCloseTree(a[k],b[k],path+'.'+k)
  }else assert.deepEqual(a,b,path)
}
async function nativeHost(data,events){
  const g=new Game(structuredClone(data),(type,payload)=>{
    if(type==='save')events.push({ok:save(payload),fieldTime:payload.weatherFieldTime})
  })
  await g.prepareMotion();g.mode='play'
  let enabled=false,ticks=0,renders=0
  const loop=createLoop({apiVersion:1,prepare:()=>enabled,systems:gameSystems(gameSpec,{
    adventure:{apiVersion:1,step(interval){assert.equal(interval,dt);ticks++;g.tick(interval,{});return g.mode==='play'}}
  }),render(){renders++}})
  return {g,loop,get ticks(){return ticks},get renders(){return renders},play(value){enabled=value},dispose(){loop.dispose();g.disposeMotion();g.disposeForestVisit()}}
}
function frames(host,hz,from,seconds){
  for(let i=1;i<=hz*seconds;i++)host.loop(from+i*1000/hz)
}
function capture(host,events){
  const prior=events.length;host.g.save();assert.equal(events.length,prior+1)
  return events.at(-1)
}

test('ordinary native Divina durable clock: equal fixed cadence, pause gap, quota retry and reopened host epoch without extra ticks',async()=>{
  const main=readFileSync(new URL('../games/divina-comedia/src/main.js',import.meta.url),'utf8').replace(/\r\n/g,'\n')
  assert.match(main,/systems: gameSystems\(gameSpec,[\s\S]*?game\.tick\(dt, input\)/)
  assert.match(main,/document\.hidden/)
  const old=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  async function replay(hz,resume){
    const entries=new Map(),events=[];let deny=false,first,reopened
    Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
      getItem:k=>entries.get(k)??null,
      setItem(k,v){if(deny&&k===slot)throw Object.assign(Error('injected quota before slot mutation'),{name:'QuotaExceededError'});entries.set(k,String(v))},
      removeItem:k=>entries.delete(k)
    }})
    try{
      first=await nativeHost(ordinary,events)
      first.loop(0);first.play(true);frames(first,hz,0,1)
      assert.equal(first.ticks,60);assert.equal(timeTick(first.g.weatherEpoch+first.g.time),60)
      first.loop(1005);assert.equal(first.ticks,60)
      first.play(false);first.loop(1006);first.loop(anchor)
      assert.equal(first.ticks,60)
      assert.equal(capture(first,events).ok,true)
      const raw=entries.get(slot),checkpoint=remember(slot)
      assert.equal(raw,JSON.stringify(checkpoint))
      assert.equal(timeTick(checkpoint.weatherFieldTime),60)
      const before=durable(checkpoint)
      // A further paused wall gap is only presentation work, no admitted tick.
      first.loop(anchor+60000);assert.equal(first.ticks,60)
      assert.equal(capture(first,events).ok,true);assert.equal(entries.get(slot),raw)
      let active=first
      if(resume){
        first.dispose();first=null
        reopened=await nativeHost(remember(slot),events);active=reopened
        assert.equal(active.g.time,0);assert.equal(timeTick(active.g.weatherEpoch),60)
        active.loop(anchor+60000);assert.equal(active.ticks,0)
        assert.equal(timeTick(active.g.weatherEpoch+active.g.time),60)
        assert.deepEqual(durable(remember(slot)),before)
      }
      active.play(true);frames(active,hz,anchor+60000,1)
      assert.equal(active.ticks,resume?60:120)
      assert.equal(timeTick(active.g.weatherEpoch+active.g.time),120)
      // Same session, no competing writer: failed commit preserves exact
      // predecessor; the next successful explicit save includes actual ticks.
      deny=true;assert.equal(capture(active,events).ok,false)
      assert.equal(entries.get(slot),raw);assert.deepEqual(durable(remember(slot)),before)
      deny=false;frames(active,hz,anchor+61000,1)
      assert.equal(active.ticks,resume?120:180)
      assert.equal(capture(active,events).ok,true)
      const final=remember(slot);assert.equal(timeTick(final.weatherFieldTime),180)
      assert.equal(entries.get(slot),JSON.stringify(final))
      for(const k of progressFields)assert.deepEqual(final[k],checkpoint[k],k)
      return {before,final:durable(final),ticks:180,clock:timeTick(final.weatherFieldTime),bytes:entries.get(slot).length}
    }finally{first?.dispose();reopened?.dispose()}
  }
  try{
    const continuous=await replay(60,false)
    const reopened=await replay(60,true)
    assertCloseTree(reopened.before,continuous.before,'before')
    // Both timelines preserve the declared durable ordinary state. This
    // intentionally does not compare transient player/actor pose from the
    // default reference adventure, which does not promise arbitrary saves.
    assertCloseTree(reopened.final,continuous.final,'durable state')
    for(const hz of [30,144]){
      const candidate=await replay(hz,true)
      assertCloseTree(candidate.before,reopened.before,'cadence '+hz+' initial')
      assertCloseTree(candidate.final,reopened.final,'cadence '+hz+' final')
      assert.equal(candidate.clock,180)
    }
    console.log('Core save clock native receipt',JSON.stringify({cadences:[30,60,144],committed:60,rejectedAt:120,final:180,pausedWallMs:60000,bytes:reopened.bytes}))
  }finally{if(old)Object.defineProperty(globalThis,'localStorage',old);else delete globalThis.localStorage}
})
