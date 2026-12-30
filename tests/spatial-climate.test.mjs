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

test('air-mass v2 supports broader, persistent pressure systems and high-sky coverage with unchanged field resources',()=>{
 const seeds=[41,42,234890,234896,...Array.from({length:12},(_,i)=>1000+i)]
 const wet=h=>{const k=Math.max(0,Math.min(1,(h-.40)/.28));return k*k*(3-2*k)}
 function measure(frontProfile,cell){
  let runM=0,runs=0,trans=0,rows=0,grad=0,edges=0,authority=0,rays=0,duration=0,durations=0,domainDual=0
  for(const seed of seeds){
   const f=meteorology({seed,frontProfile,cell,sky:true}),bytes=f.bytes,image=f.skyImage
   assert.equal(bytes,65536);assert.equal(f.size,32);assert.equal(f.interval,.25)
   for(const time of [45,135,225]){
    f.update(time);assert.equal(f.skyImage,image);assert.equal(f.bytes,bytes)
    const grid=Array.from({length:57},(_,j)=>Array.from({length:57},(_,i)=>wet(f.sample(i*2-56,j*2-56).humidity)))
    for(const lines of [grid,grid.map((_,j)=>grid.map(row=>row[j]))])for(const line of lines){
     let run=0,prev=-1,last=-1;rows++
     for(const v of line){if(prev>=0){grad+=Math.abs(v-prev);edges++}prev=v
      const c=v>.8?1:v<.05?0:-1;if(c>=0){if(last>=0&&last!==c)trans++;last=c}
      if(v>.8)run++;else if(run){runM+=run*2;runs++;run=0}}
     if(run){runM+=run*2;runs++}
    }
    let min=1,max=0
    for(let z=f.min;z<=f.max;z+=cell)for(let x=f.min;x<=f.max;x+=cell){const v=wet(f.sample(x,z).humidity);min=Math.min(min,v);max=Math.max(max,v)}
    domainDual+=min<.05&&max>.8
    for(const h of [70,116])for(const [ox,oy,oz] of [[0,2,43],[56,5,56]])for(const dy of [.34,.45,.55,.65,.75])for(let i=0;i<60;i++){
     const az=i*Math.PI/30,d=(h-oy)/dy*Math.sqrt(1-dy*dy),x=ox+Math.cos(az)*d,z=oz+Math.sin(az)*d
     const edge=Math.max(0,Math.min(1,Math.min(x-f.min,f.max-x,z-f.min,f.max-z)/(cell*2)))
     authority+=edge*edge*(3-2*edge)>=.9;rays++
    }
   }
   let run=0;for(let time=0;time<=720;time+=6){f.update(time);if(wet(f.sample(0,43).humidity)>.8)run++;else if(run){duration+=run*6;durations++;run=0}}if(run){duration+=run*6;durations++}
  }
  return {run:runM/runs,trans:trans/rows,gradient:grad/edges,authority:authority/rays,duration:duration/durations,domainDual:domainDual/(seeds.length*3)}
 }
 const old=measure('coherent-v1',10),macro=measure('air-mass-v2',26)
 assert.ok(macro.trans<old.trans*.5);assert.ok(macro.gradient<old.gradient*.6)
 assert.ok(macro.run>old.run*1.3);assert.ok(macro.duration>old.duration*1.8)
 assert.ok(macro.authority>.9&&macro.authority>old.authority+.25);assert.ok(macro.domainDual>.85)
 console.log('Air mass scale, continuity and high-sky field coverage:',{old,macro})
})

test('air-mass automatic envelope shares absolute meteorological phase across regions while manual and solar clocks remain independent',()=>{
 const spec={weather:'auto',hour:23,daySeconds:1800,seed:41},spatial={seed:41,cell:26,frontProfile:'air-mass-v2',sky:true},a=worldClimate(spec,{spatial}),b=worldClimate({...spec,hour:17,seed:42},{spatial:{...spatial,originZ:-260}})
 a.update(100,0,-143,100);b.update(0,0,117,100)
 const va=a.sampleAt(0,-143),vb=b.sampleAt(0,117)
 for(const k of ['pressure','temperature','humidity','cloud','rain','fog','storm','wind','windX','windZ'])near(va[k],vb[k])
 assert.equal(a.skyField().from[0],b.skyField().from[0]);assert.notEqual(a.state.hour,b.state.hour)
 const c=climate(spec),slow=climate({...spec,automaticSpanScale:3});c.update(35);slow.update(105)
 for(const k of ['rain','fog','storm'])near(c.state[k],slow.state[k])
 c.update(36);slow.update(108);for(const k of ['rain','fog','storm'])near(c.state[k],slow.state[k]);assert.notEqual(c.state.hour,slow.state.hour)
 // Extra positional arguments on the historical non-spatial update remain ignored.
 const plain=climate(spec),legacy=climate(spec);plain.update(45,-20,30,90);legacy.update(45);assert.deepEqual(plain.state,legacy.state)
 for(const mode of ['rain','storm','fog','clear']){
  a.set(mode);b.set(mode);const next=a.state.time+3;a.update(next,0,-143,next);b.update(next-100,0,117,next)
  near(a.state.rain,b.state.rain);near(a.state.fog,b.state.fog);near(a.state.storm,b.state.storm)
 }
 assert.equal(a.state.rain,0);assert.equal(a.state.fog,0)
})
