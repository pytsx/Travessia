import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/jogo.js'
import { fresh } from '../src/memoria.js'
import { prepareCampaignLink } from '../src/campaign-bridge-state.js'
import { gameSpec } from '../game.js'
import { climate, worldClimate } from '@travessia/engine'
import { atmosphereDome, daylight, weather, dispose } from '@travessia/engine/graphics'
import * as T from '@travessia/engine/three'

const hours=[23,17,16,2,7,11,21,10]
const seeds=Object.fromEntries(hours.map((_,i)=>[i,234890+i]))
const wrap=h=>((h%24)+24)%24
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`)
const stateUnchangedKeys=['time','mode','rain','fog','storm','wind','swell','windTravel','flash','thunder']

test('all eight actual chapters inherit 30-minute day and their authored entry hour',()=>{
  assert.equal(gameSpec.world.daySeconds,1800)
  const data={...fresh('Relógio'),origin:'fire',seeds}
  const g=new Game(data)
  try {
    for(const [i,hour] of hours.entries()){
      if(i!==0)g.load(i)
      assert.equal(g.field.spec.daySeconds,1800)
      near(g.climate.state.hour,hour)
      near(g.climate.update(75).hour,wrap(hour+1))
      near(g.climate.update(900).hour,wrap(hour+12))
      near(g.climate.update(1800).hour,hour)
    }
  }finally{g.disposeMotion()}
})

test('actual prepared bridge destination inherits the same duration, not a second clock default',()=>{
  const g=new Game({...fresh('Travessia'),origin:'ice',seeds:{...seeds}})
  let next
  try{
    next=prepareCampaignLink(g).next
    assert.equal(g.field.spec.daySeconds,1800)
    assert.equal(next.field.spec.daySeconds,1800)
    near(g.climate.update(75).hour,0)
    near(next.climate.update(75).hour,18)
  }finally{next?.disposeMotion();g.disposeMotion()}
})

test('weather, wind, thunder, flash and simulation clock stay exact against previous duration',()=>{
  const spec={...gameSpec.world,seed:1912}
  const slow=worldClimate(spec),old=worldClimate({...spec,daySeconds:360})
  for(let tick=0;tick<=21600;tick++){
    if(tick===120){slow.set('storm');old.set('storm')}
    if(tick===1200){slow.next();old.next()}
    if(tick===1800){slow.set('auto');old.set('auto')}
    const t=tick/60,s=slow.update(t),a=old.update(t)
    for(const key of stateUnchangedKeys)assert.equal(s[key],a[key],key)
  }
  near(slow.state.hour,wrap(spec.hour+4.8))
  near(old.state.hour,spec.hour)
  assert.equal(climate({hour:12}).update(360).hour,12,'the generic engine default is unchanged')
})

test('manual six-hour advance remains a continuous three-second transition and preserves time',()=>{
  const c=worldClimate(gameSpec.world)
  c.update(12)
  const before={...c.state},target=c.advance()
  near(target,wrap(before.hour+6));assert.deepEqual(c.update(12),before)
  let prev=before.hour
  for(let i=1;i<=180;i++){
    const t=12+i/60,s=c.update(t)
    // Count forward angles through midnight without interpreting wrap as reversal.
    const delta=wrap(s.hour-prev)
    assert.ok(delta>0&&delta<.06,`step ${delta}`)
    prev=s.hour
  }
  near(c.state.hour,wrap(target+3*24/1800))
  near(c.state.time,15)
})

test('actual climate-to-weather sun/shadow projection travels five times slower in daylight',()=>{
  const spec={...gameSpec.world,hour:9,weather:'clear'}
  const slow=worldClimate(spec),previous=worldClimate({...spec,daySeconds:360})
  const scene=new T.Scene()
  scene.fog=new T.FogExp2(0x728898,.024)
  const sky=atmosphereDome(scene,{clouds:new T.Data3DTexture(),starDir:[-.35,.55,-1]})
  const rig=daylight(scene,{sky:sky.uniforms,quality:1})
  const apply=weather(scene,{sky,rig,quality:1,flashes:false})
  try{
    // The engine exposes its continuous light vector. At equal solar time,
    // the slower clock reproduces the same sky/lighting and projected tip.
    const sample=(c,t)=>{
      const state=c.update(t)
      apply(state)
      const dir=sky.uniforms.starDir.value.clone()
      return {dir,tip:new T.Vector2(-3*dir.x/dir.y,-3*dir.z/dir.y),intensity:rig.sun.intensity}
    }
    const a=sample(slow,0),b=sample(previous,0)
    assert.deepEqual(a.dir,b.dir)
    const p=sample(previous,1),q=sample(slow,5)
    assert.ok(p.dir.distanceTo(q.dir)<1e-8)
    assert.ok(p.tip.distanceTo(q.tip)<1e-8)
    near(p.intensity,q.intensity)
    // Separate fresh samples for same elapsed time, not synthetic clock rewinds.
    const q1=sample(worldClimate(spec),1)
    const ratio=a.tip.distanceTo(q1.tip)/b.tip.distanceTo(p.tip)
    assert.ok(ratio>.18&&ratio<.22,`projected tip ratio ${ratio}`)
  }finally{dispose(scene)}
})

test('Selva sunrise crosses the authored hour continuously; horizon light is invisible at solar switch',()=>{
  const c=worldClimate({...gameSpec.world,weather:'clear'})
  const scene=new T.Scene()
  scene.fog=new T.FogExp2(0x728898,.024)
  const sky=atmosphereDome(scene,{clouds:new T.Data3DTexture(),starDir:[-.35,.55,-1]})
  const rig=daylight(scene,{sky:sky.uniforms,quality:1})
  const apply=weather(scene,{sky,rig,quality:1,flashes:false})
  try{
    // From 23:00 to 06:00: 7*75 seconds. Preserve the engine's existing
    // sun/moon handoff at zero direct visibility; no day-skip workaround.
    const samples=[524.9,525,525.1].map(t=>{
      const state=c.update(t);apply(state)
      return {...state,intensity:rig.sun.intensity}
    })
    near(samples[1].hour,6)
    near(samples[1].altitude,0)
    assert.equal(samples[1].intensity,0)
    assert.ok(samples[0].day<samples[1].day&&samples[1].day<samples[2].day)
    assert.ok(samples[0].intensity<.001&&samples[2].intensity<.001)
    near(samples[2].hour-samples[0].hour,.2*24/1800)
  }finally{dispose(scene)}
})
