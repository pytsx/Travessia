import {test} from 'node:test'
import assert from 'node:assert/strict'
import {meteorology,climate,spatialClimate,worldClimate} from '@travessia/engine'
import {createVegetationWindClock,defineVegetationWind,applyVegetationWind} from '@travessia/engine/graphics'
import * as T from '@travessia/engine/three'

const near=(a,b,eps=1e-6)=>assert.ok(Math.abs(a-b)<eps,`${a} != ${b}`)
const channels=['pressure','temperature','humidity','cloud','gust','windX','windZ']

test('two deterministic interpolated grids share global fronts across aligned regional origins',()=>{
  const a=meteorology({seed:234890}),b=meteorology({seed:234890,originZ:-260})
  const cold=meteorology({seed:234890}),bytes=a.bytes,image=a.windImage
  assert.equal(bytes,61440)
  for(let i=1;i<=120;i++){
    a.update(i/60);b.update(i/60)
    assert.equal(a.windImage,image)
    assert.equal(a.bytes,bytes)
    const p=a.sample(7,-143),q=b.sample(7,117)
    for(const key of channels)near(p[key],q[key],1e-5)
  }
  a.update(45.12);cold.update(45.12)
  assert.deepEqual(a.sample(5,-20),cold.sample(5,-20))
  assert.deepEqual(a.windImage,cold.windImage)
  const prev=a.sample(0,30)
  a.update(45.12001)
  for(const key of channels)near(prev[key],a.sample(0,30)[key],1e-4)
  a.update(45.249999)
  const before=a.sample(0,30)
  a.update(45.25)
  for(const key of channels)near(before[key],a.sample(0,30)[key],1e-4)
  assert.notDeepEqual(a.sample(-22,33),a.sample(23,-31))
  assert.equal(a.revision,11)
})

test('actual regional dry and rainy positions coexist; manual G retains its original endpoints',()=>{
  const c=spatialClimate(climate({seed:234890}),{seed:234890,z:43})
  let maxStep=0,previous=0
  for(let i=0;i<=45*60;i++)c.update(i/60)
  const wet=c.sampleAt(0,43),dry=c.sampleAt(0,5)
  assert.ok(wet.rain>.4&&dry.rain<.005,JSON.stringify({wet,dry}))
  assert.ok(Math.hypot(wet.windX-dry.windX,wet.windZ-dry.windZ)>.15)
  const fieldRev=c.field.revision
  for(let i=0;i<=300;i++){
    const s=c.update(45+i/60,0,43-i*.11)
    if(i>0)maxStep=Math.max(maxStep,Math.abs(s.rain-previous))
    previous=s.rain
  }
  assert.ok(previous<.05&&maxStep<.03,JSON.stringify({previous,maxStep}))
  assert.ok(c.field.revision-fieldRev<=20)
  const at=c.state.rain
  assert.equal(c.next(),'rain');near(c.update(50).rain,at)
  c.update(53);near(c.state.rain,.58)
  assert.equal(c.next(),'storm');c.update(56);assert.equal(c.state.rain,1);assert.equal(c.state.storm,1)
  assert.equal(c.next(),'fog');c.update(59);assert.equal(c.state.rain,0);assert.equal(c.state.fog,1)
  assert.equal(c.next(),'clear');c.update(62);assert.equal(c.state.rain,0);assert.equal(c.state.fog,0);assert.equal(c.state.storm,0)
  assert.equal(c.next(),'auto')
})

test('checkpoint recreates the common field, mode transition and directional rain phase',()=>{
  const spec={seed:1234,weather:'auto',hour:10,daySeconds:1800}
  const a=worldClimate(spec,{spatial:{seed:1234,x:2,z:3}})
  for(let i=1;i<=100;i++)a.update(i/60)
  a.next()
  a.update(3,2,3)
  const saved=JSON.parse(JSON.stringify(a.checkpoint()))
  const b=worldClimate(spec,{spatial:{seed:1234,x:2,z:3,phaseTime:3,checkpoint:saved}})
  for(const key of Object.keys(a.state))assert.equal(a.state[key],b.state[key],key)
  a.update(3.25,3,5);b.update(.25,3,5)
  for(const key of Object.keys(a.state))near(typeof a.state[key]==='number'?a.state[key]:0,typeof b.state[key]==='number'?b.state[key]:0)
  assert.throws(()=>a.field.update(-1))
  const revision=b.field.revision;b.update(.25,3,5);assert.equal(b.field.revision,revision)
})

test('wind texture has fixed identity and updates only on a new grid snapshot',()=>{
  const f=meteorology({seed:1}),clock=createVegetationWindClock({spatial:true})
  const texture=clock.field.texture.value
  const shader={vertexShader:'#include <project_vertex>\n#include <worldpos_vertex>',uniforms:{}}
  const mat=new T.MeshStandardMaterial()
  const restore=applyVegetationWind(mat,defineVegetationWind({amplitude:.1,space:'batch'}),clock)
  mat.onBeforeCompile(shader)
  assert.match(shader.vertexShader,/sampleSite=instanceMatrix\[3\]\.xz/)
  assert.match(shader.vertexShader,/texture2D\(vegetationWindField,weatherUV\)/)
  assert.equal(shader.uniforms.vegetationWindField.value,texture)
  clock.updateField(f);const version=texture.version
  f.update(.1);clock.updateField(f)
  assert.equal(texture.version,version);near(clock.field.blend.value,.4)
  f.update(.25);clock.updateField(f);assert.equal(texture.version,version+1)
  assert.equal(texture,clock.field.texture.value)
  assert.equal(texture.image.data.byteLength,4096)
  restore();texture.dispose();mat.dispose()
})

test('bounded CPU update budget: fixed arrays across 120 simulated seconds',()=>{
  const field=meteorology({seed:42}),image=field.windImage,out={}
  let maxDuration=0,total=0
  for(let n=0;n<=480;n++){
    const start=performance.now()
    field.update(n/4)
    field.sample(0,30,out)
    const elapsed=performance.now()-start
    maxDuration=Math.max(maxDuration,elapsed);total+=elapsed
    assert.equal(field.windImage,image);assert.equal(field.bytes,61440)
  }
  console.log('Meteorology 4Hz 120s:',{meanMs:total/481,maxDuration,bytes:field.bytes})
})

test('coherent v1 doubles contiguous wet runs and reduces abrupt gradients without a global sky/rain switch',()=>{
  const seeds=[29,234890,...Array.from({length:40},(_,i)=>i+1000)]
  const wetLevel=x=>{const k=Math.max(0,Math.min(1,(x-.40)/.28));return k*k*(3-2*k)}
  function measure(frontProfile){
    const m={wet:0,dry:0,count:0,gradient:0,edges:0,runM:0,runs:0,dual:0,full:0}
    const scratch={}
    for(const seed of seeds){
      const f=meteorology({seed,frontProfile});f.update(45)
      assert.equal(f.bytes,61440);assert.equal(f.size,32);assert.equal(f.interval,.25);assert.equal(f.cell,10)
      const g=Array.from({length:57},(_,iz)=>Array.from({length:57},(_,ix)=>wetLevel(f.sample(ix*2-56,iz*2-56,scratch).humidity)))
      const flat=g.flat();m.count+=flat.length;m.wet+=flat.filter(v=>v>.8).length;m.dry+=flat.filter(v=>v<.05).length
      if(Math.min(...flat)<.05&&Math.max(...flat)>.8)m.dual++
      if(flat.every(v=>v>.8))m.full++
      for(const rows of [g,g.map((_,i)=>g.map(r=>r[i]))])for(const row of rows){
        let run=0
        for(let i=0;i<row.length;i++){
          if(i){m.gradient+=Math.abs(row[i]-row[i-1]);m.edges++}
          if(row[i]>.8)run++;else if(run){m.runM+=run*2;m.runs++;run=0}
        }
        if(run){m.runM+=run*2;m.runs++}
      }
    }
    return {wet:m.wet/m.count,dry:m.dry/m.count,dual:m.dual,full:m.full,gradient:m.gradient/m.edges,run:m.runM/m.runs}
  }
  const legacy=measure('legacy'),coherent=measure('coherent-v1')
  assert.ok(coherent.run>=legacy.run*1.8)
  assert.ok(coherent.gradient<=legacy.gradient*.55)
  assert.ok(coherent.wet>.20&&coherent.wet<.5&&coherent.dry>.20&&coherent.dry<.5)
  assert.ok(coherent.dual>=32&&coherent.full===0)
  console.log('Actual sampled storm-field scale:',{legacy,coherent})
  assert.throws(()=>meteorology({frontProfile:'unknown'}))
  const a=meteorology({seed:42}),b=meteorology({seed:42,frontProfile:'legacy'});a.update(45);b.update(45)
  assert.deepEqual(a.windImage,b.windImage)
  assert.deepEqual(a.sample(15,-17),b.sample(15,-17))
  const broadA=meteorology({seed:42,frontProfile:'coherent-v1'}),broadB=meteorology({seed:42,frontProfile:'coherent-v1',originZ:-260})
  broadA.update(45);broadB.update(45)
  const left=broadA.sample(0,-143),right=broadB.sample(0,117)
  for(const key of Object.keys(left))assert.ok(Math.abs(left[key]-right[key])<1e-6,key)
  const clock=spatialClimate(climate({seed:41}),{seed:41,frontProfile:'coherent-v1',z:43})
  clock.update(52);assert.ok(clock.state.rain>.35&&clock.sampleAt(0,5).rain===0)
  clock.set('rain');clock.update(55);assert.equal(clock.sampleAt(0,5).rain,.58);assert.equal(clock.sampleAt(0,43).rain,.58)
})
