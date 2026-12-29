import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
import {prepareCampaignLink} from '../src/campaign-bridge-state.js'
test('normal campaign defaults to regional climate, map salt overlaps bridge, saves retain phase',()=>{
  const g=new Game({...fresh('Meteorologia'),origin:'fire',seeds:{0:41,1:42}})
  let next,restored
  try{
    assert.equal(g.data.free,false)
    assert.equal(g.climate.state.spatial,true)
    assert.equal(g.climate.field.size,32)
    assert.equal(g.climate.field.frontProfile,"coherent-v1")
    g.mode='play';g.time=52;g.climate.update(52,g.p.x,g.p.z,52)
    assert.ok(g.climate.state.rain>.4)
    assert.equal(g.climate.sampleAt(0,5).rain,0)
    const link=prepareCampaignLink(g);next=link.next
    // Same world position/time regardless of which regional scene is active.
    next.climate.update(0,0,117,52)
    const a=g.climate.field.sample(0,-143),b=next.climate.field.sample(0,117)
    for(const k of Object.keys(a))assert.ok(Math.abs(a[k]-b[k])<1e-6,k)
    g.save()
    restored=new Game(structuredClone(g.data))
    assert.equal(restored.climate.state.spatial,true)
    assert.equal(restored.climate.state.time,g.climate.state.time)
    assert.equal(restored.climate.state.rain,g.climate.state.rain)
    assert.equal(restored.climate.state.windTravelX,g.climate.state.windTravelX)
    assert.equal(restored.climate.fieldTime,52)
    restored.mode='pause';restored.tick(1)
    assert.equal(restored.climate.fieldTime,52)
  }finally{restored?.disposeMotion();next?.disposeMotion();g.disposeMotion()}
})

test('native campaign KCC walks a real rainy-to-dry front without a weather switch',async()=>{
  const g=new Game({...fresh('Meteorologia rota'),origin:'fire',difficulty:.57,seeds:{0:41,1:42}})
  let current
  try{
    g.mode='play';g.time=52;g.climate.update(52,g.p.x,g.p.z,52);g.save()
    current=new Game(structuredClone(g.data));current.mode='play'
    await current.prepareMotion()
    const start=current.climate.state.rain,z0=current.p.z
    let previous=start,maxStep=0
    for(let tick=0;tick<600;tick++){
      const {x,z}=current.p,aim=current.field.path(z-2)
      current.tick(1/60,{x:Math.max(-.75,Math.min(.75,(aim-x)*.3)),z:1})
      const s=current.climate.state
      maxStep=Math.max(maxStep,Math.abs(previous-s.rain));previous=s.rain
      assert.equal(s.mode,'auto')
    }
    assert.ok(start>.4&&previous<.005&&z0-current.p.z>35&&maxStep<.02,
      JSON.stringify({start,previous,z0,z:current.p.z,maxStep}))
    assert.equal(current.p.hp,100)
    console.log('Native campaign walk through front:',{start,end:previous,distance:z0-current.p.z,maxStep})
  }finally{current?.disposeMotion();g.disposeMotion()}
})

test('ordinary rendered-speed walk crosses seed 41 front while spawn stays wet at the identical clock',async()=>{
  for(const pace of [1,.5,.27]){
    const source=new Game({...fresh('Meteorologia lenta'),origin:'fire',difficulty:.57,seeds:{0:41,1:42}})
    let g
    try{
      source.mode='play';source.time=52;source.climate.update(52,source.p.x,source.p.z,52);source.save()
      g=new Game(structuredClone(source.data));g.mode='play';await g.prepareMotion()
      const z0=g.p.z,start=g.climate.state.rain
      let crossed=false,prev=start,step=0,ticks=0
      for(;ticks<1500;ticks++){
        g.tick(1/60,{z:pace})
        const s=g.climate.state,origin=g.climate.sampleAt(0,z0)
        step=Math.max(step,Math.abs(s.rain-prev));prev=s.rain
        if(z0-g.p.z>20&&s.rain<=.005&&origin.rain>.30){crossed=true;break}
      }
      const s=g.climate.state,origin=g.climate.sampleAt(0,z0)
      assert.ok(crossed&&start>.35&&step<.03,JSON.stringify({pace,position:g.p.z,rain:s.rain,origin:origin.rain,step}))
      assert.equal(s.mode,'auto');assert.equal(g.p.hp,100)
      assert.ok(origin.humidity-s.humidity>.15)
      assert.ok(Math.hypot(origin.windX-s.windX,origin.windZ-s.windZ)>.1)
      console.log('Actual KCC effective pace:',{pace,ticks,distance:z0-g.p.z,rain:s.rain,originRain:origin.rain,step})
    }finally{g?.disposeMotion();source.disposeMotion()}
  }
})
