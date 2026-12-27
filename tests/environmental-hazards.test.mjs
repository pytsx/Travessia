import test from 'node:test'
import assert from 'node:assert/strict'
import { defineEnvironmentalHazard, environmentalHazards } from '@travessia/engine/environmental-hazards'
import { prepareCharacters, characterWorld } from '../engine/src/character-controller.js'
import { attributeSession } from '../engine/src/attributes/runtime.js'
import { createWorld, fixedStep } from '../engine/src/core.js'
import { climate } from '../engine/src/climate.js'
const recipe={version:1,id:'storm-strike',effect:'electrical-contact',threshold:.5,interval:[60,120],
  warningTicks:12,radius:1.6,maxTargets:2,bounds:{minX:-.01,maxX:.01,minZ:-.01,maxZ:.01}}
const ground=p=>({...p,y:0})
const basic={session:'visit',seed:73,impactAt:ground,contacts:()=>[],apply:()=>true}
const run=(h,n,intensity=1)=>{const result=[];for(let i=0;i<n;i++)result.push(...h.advance(h.tick+1,intensity));return result}
test('bounded deterministic schedule is based on the provided fixed clock, not observers or frames',()=>{
  const a=environmentalHazards(recipe,basic),b=environmentalHazards(recipe,basic),c=environmentalHazards(recipe,{...basic,seed:74})
  const trace=run(a,3600)
  assert.deepEqual(trace,run(b,3600));assert.notDeepEqual(trace,run(c,3600))
  const warnings=trace.filter(e=>e.phase==='warning'),impacts=trace.filter(e=>e.phase==='impact')
  assert(warnings.length>20)
  warnings.forEach((w,i)=>{
    assert(Object.isFrozen(w)&&Object.isFrozen(w.point))
    assert(w.point.x>=-.01&&w.point.x<=.01&&w.point.z>=-.01&&w.point.z<=.01)
    if(i){const gap=w.tick-warnings[i-1].tick;assert(gap>=60&&gap<=120)}
    if(impacts[i]){assert.equal(impacts[i].tick-w.tick,12);assert.deepEqual(impacts[i].point,w.point)}
  })
  assert.throws(()=>a.advance(a.tick,1),/fixed host step/)
  assert.throws(()=>a.advance(a.tick+2,1),/fixed host step/)
  assert.throws(()=>a.advance(a.tick+1,NaN),/fixed host step/)
  assert.throws(()=>defineEnvironmentalHazard({...recipe,damage:100}),/recipe fields/)
  assert.throws(()=>defineEnvironmentalHazard({...recipe,warningTicks:60}),/bounds/)
  assert.throws(()=>defineEnvironmentalHazard({...recipe,maxTargets:17}),/bounds/)
})
test('clear climate, changing intensity and unavailable streamed support never cause blind damage',()=>{
  let available=true,queries=0
  const h=environmentalHazards(recipe,{...basic,impactAt:p=>available?ground(p):null,contacts:()=>{queries++;return []}})
  assert.deepEqual(run(h,600,0),[])
  let e;while(!e?.length)e=run(h,1)
  assert.equal(e[0].phase,'warning')
  assert.equal(run(h,12,0)[0].reason,'intensity');assert.equal(queries,0)
  e=[];while(!e.length)e=run(h,1)
  available=false
  assert.equal(run(h,12)[0].reason,'unavailable');assert.equal(queries,0)
  assert.deepEqual(run(h,600),[])
  h.dispose();assert.throws(()=>h.advance(h.tick+1,1),/fixed host step/)
})
test('pending checkpoint restarts identically; invalid schedule/seed/identity rejected; no duplicate effect after restore',()=>{
  const applied=[]
  const opts={...basic,contacts:()=>[{id:'alpha',distance:0,exposed:true}],apply:r=>{applied.push(r);return true}}
  const h=environmentalHazards(recipe,opts)
  let e=[];while(!e.length)e=run(h,1)
  run(h,4)
  const checkpoint=JSON.parse(JSON.stringify(h.checkpoint()))
  assert(checkpoint.pending)
  assert.throws(()=>environmentalHazards(recipe,{...opts,checkpoint:{...checkpoint,next:checkpoint.next+1}}),/identity/)
  assert.throws(()=>environmentalHazards(recipe,{...opts,seed:42,checkpoint}),/identity/)
  assert.throws(()=>environmentalHazards(recipe,{...opts,checkpoint:{...checkpoint,pending:{...checkpoint.pending,point:{x:1,y:0,z:0}}}}),/pending/)
  const resumed=environmentalHazards(recipe,{...opts,checkpoint})
  h.dispose()
  const impact=run(resumed,8)
  assert.equal(impact[0].phase,'impact');assert.equal(applied.length,1)
  const finished=environmentalHazards(recipe,{...opts,checkpoint:JSON.parse(JSON.stringify(resumed.checkpoint()))})
  assert.deepEqual(run(finished,4),[]);assert.equal(applied.length,1)
})
test('contacts stable by physical distance and id; dedup, capacity, authority rejection, and callback failure consume once',()=>{
  const contacts=[{id:'zeta',distance:.2,exposed:true},{id:'beta',distance:.2,exposed:true},
    {id:'alpha',distance:.6,exposed:true},{id:'beta',distance:.1,exposed:true},
    {id:'roofed',distance:0,exposed:false},{id:'outside',distance:1.61,exposed:true}]
  function first(list){
    const accepted=[],h=environmentalHazards(recipe,{...basic,contacts:()=>list,apply:r=>{accepted.push(r.target);return r.target!=='beta'}})
    let strike;while(!strike)strike=run(h,1).find(e=>e.phase==='impact')
    return [accepted,strike.targets]
  }
  assert.deepEqual(first(contacts),first([...contacts].reverse()))
  assert.deepEqual(first(contacts),[['beta','zeta'],[{id:'beta',accepted:false},{id:'zeta',accepted:true}]])
  let calls=0
  const h=environmentalHazards(recipe,{...basic,contacts:()=>[{id:'unit',distance:0,exposed:true}],apply:()=>{calls++;throw Error('host failed')}})
  let e=[];while(!e.length)e=run(h,1)
  assert.throws(()=>run(h,12),/host failed/)
  assert.equal(calls,1);assert.deepEqual(run(h,2),[]);assert.equal(calls,1)
})
test('real Rapier ground/roof + actual host fixed step, climate and attribute authority: exposed only',async()=>{
  await prepareCharacters()
  const native=characterWorld({height:()=>0},{extent:8,resolution:16,bounds:{x:8,z:8}})
  native.sync([{id:'roof',x:.9,z:0,halfX:.24,halfZ:.24,yaw:0,bottom:2,top:2.25}])
  const weather=climate({seed:73});weather.set('storm')
  const attrs=attributeSession({version:1,attributes:[{id:'health',type:'resource',unit:'hp',min:0,max:100,base:100,current:100,round:'none',regulation:'periodic'}],effects:[]},
    {session:'visit',authorize:r=>r.origin==='environment'&&r.source==='weather'&&r.target!=='immune'&&r.attribute==='health'})
  const actors=[{id:'exposed',x:-.6,z:0},{id:'roofed',x:.9,z:0},{id:'immune',x:0,z:0},{id:'outside',x:5,z:0}]
  for(const id of ['weather',...actors.map(x=>x.id)])attrs.register(id)
  const area={...recipe,threshold:.4,maxTargets:4}
  const requests=[],events=[]
  const h=environmentalHazards(area,{...basic,
    impactAt:p=>{
      const start={...p,y:12},end={...p,y:-1},hit=native.toolOcclusion(start,end,.01)
      assert(hit&&hit.blocking)
      return {...p,y:start.y+(end.y-start.y)*hit.fraction-.01}
    },
    contacts:strike=>actors.map(a=>({id:a.id,distance:Math.max(0,Math.hypot(a.x-strike.point.x,a.z-strike.point.z)-.35),
      exposed:native.clearSegment({...a,y:12},{...a,y:1.5})})),
    apply:r=>{
      assert.equal(r.effect,'electrical-contact');assert(Math.abs(r.point.y)<1e-4)
      const op={session:'visit',origin:'environment',source:'weather',target:r.target,operation:'e'+r.event+'-'+r.target,
        kind:'consume',attribute:'health',amount:21}
      requests.push(op);return attrs.request(op).status==='accepted'
    }})
  const world=createWorld([attrs,{step(dt,w){weather.update(w.ticks*fixedStep);events.push(...h.advance(w.ticks,weather.state.storm))},dispose(){h.dispose();native.dispose()}}])
  try{
    while(!events.some(e=>e.phase==='warning'))world.step(fixedStep)
    const warning=events.at(-1)
    world.pause();for(let i=0;i<240;i++)world.step(fixedStep)
    assert.equal(h.tick,warning.tick);assert.equal(attrs.inspect('exposed').attributes.health.current,100)
    world.pause(false)
    for(let i=0;i<12;i++)world.step(fixedStep)
    const impact=events.at(-1);assert.equal(impact.phase,'impact')
    assert.deepEqual(impact.targets,[{id:'immune',accepted:false},{id:'exposed',accepted:true}])
    for(const a of actors)assert.equal(attrs.inspect(a.id).attributes.health.current,a.id==='exposed'?79:100,a.id)
    const replay=attrs.request(requests.find(x=>x.target==='exposed'));assert.equal(replay.reason,'duplicate')
    assert.equal(attrs.inspect('exposed').attributes.health.current,79)
  }finally{world.dispose()}
})

test('real pooled VFX warning geometry precedes the exact impact event, stops on cancel, and never applies damage',async()=>{
  const { Scene }=await import('three')
  const {compileVfx,createVfx}=await import('@travessia/engine/vfx')
  const scene=new Scene(),fx=createVfx(scene,{particles:32,effects:4,segments:256,spheres:2})
  const warning=compileVfx({version:1,components:[{type:'ring',size:recipe.radius,width:.04,duration:recipe.warningTicks/60,color:'#ffce71',opacity:.9}]})
  const flash=compileVfx({version:1,components:[{type:'beam',size:.05,length:8,direction:[0,1,0],duration:.12,color:'#dceeff'}]})
  let applied=0,token=0,impactToken=0
  const h=environmentalHazards(recipe,{...basic,contacts:()=>[{id:'unit',distance:0,exposed:true}],apply:()=>{applied++;return true}})
  function present(events){
    for(const e of events){
      if(e.phase==='warning'){token=fx.play(warning,{position:e.point});assert(token)}
      else{assert(fx.stop(token));token=0;if(e.phase==='impact')impactToken=fx.play(flash,{position:e.point})}
    }
    fx.update(0)
  }
  try{
    let events=[];while(!events.length)events=run(h,1);present(events)
    assert(fx.stats.segments>=40);assert.equal(applied,0)
    for(let i=0;i<recipe.warningTicks-1;i++){
      present(run(h,1))
      fx.update(fixedStep)
      assert(fx.stats.segments>=40);assert.equal(applied,0)
    }
    present(run(h,1))
    assert(impactToken&&fx.stats.segments>=1);assert.equal(applied,1)
    fx.stop(impactToken)
    events=[];while(!events.length)events=run(h,1);present(events)
    for(let i=0;i<recipe.warningTicks-1;i++)present(run(h,1,0))
    present(run(h,1,0))
    assert.equal(fx.stats.drawCalls,0);assert.equal(applied,1)
  }finally{fx.dispose();h.dispose()}
  assert.equal(scene.children.length,0)
})

test('host may save a consumed strike during accepted damage; visit cancellation cannot replay',()=>{
  let saved,h
  h=environmentalHazards(recipe,{...basic,contacts:()=>[{id:'unit',distance:0,exposed:true}],
    apply:()=>{saved=h.checkpoint();return true}})
  let e=[];while(!e.length)e=run(h,1)
  run(h,12);assert.equal(saved.pending,null);assert.equal(saved.tick,e[0].impactTick)
  const restored=environmentalHazards(recipe,{...basic,checkpoint:saved})
  assert.deepEqual(run(restored,4),[])
  e=[];while(!e.length)e=run(restored,1)
  assert.equal(restored.cancelPending()[0].reason,'visit-suspended')
  assert.equal(restored.checkpoint().pending,null)
  assert.deepEqual(run(restored,12),[])
})
