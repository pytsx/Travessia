import test from 'node:test'
import assert from 'node:assert/strict'
import {actorSpec,blank,validate,makeWorld,simulate} from '../studio/world.js'
import {history} from '../studio/history.js'
import {compileLibrary,saveRecipe} from '../studio/authoring/library.js'
import {performanceDraft,playerActions,commitPerformanceToolPush} from '../studio/authoring/performance.js'
import hands from '../engine/examples/hand-sequence.json' with {type:'json'}
import ember from '../studio/vfx/ember.json' with {type:'json'}

function scene(kind='ball',id=7,{blocked=false,initial=20,cost=10,legacy=false}={}){
  const doc=blank()
  doc.entities.push({id,kind,x:0,y:0,z:5,scale:1,yaw:0,solid:true,...(kind==='block'?{dynamic:true}:{})})
  if(blocked)doc.entities.push({id:id+1,kind:'block',x:0,y:0,z:6.1,scale:1,yaw:0,solid:true})
  saveRecipe(doc,'hands','gesture',hands);saveRecipe(doc,'vfx','effect',ember)
  doc.studioRecipes.performance={...performanceDraft(),hands:'gesture',vfx:'effect',tool:id,
    charge:12,recovery:12,cooldown:18,...(legacy?{}:{version:2,toolCharge:{initial,cost}})}
  return validate(doc)
}
function fixture(doc){
  const terrain=makeWorld(doc),sim=simulate(doc,terrain)
  let body={x:0,y:0,z:7},calls=0,accepted=0,fail=false,reentrant=false,present=true,actions
  const config=compileLibrary(doc,actorSpec.actions).performance, shots=[]
  actions=playerActions(config,{targetPresent:id=>present&&sim.interactionSocket(id)!==null,canFire:()=>true,fire:speed=>shots.push(speed),push:id=>{
    calls++
    if(reentrant)assert.equal(actions.start('tool'),false,'active composer denies second edge')
    if(fail)throw Error('native host unavailable before commit')
    const ok=commitPerformanceToolPush(sim,terrain.field,body,id)
    if(ok)accepted++
    return ok
  }})
  const tick=n=>{for(let i=0;i<n;i++){sim.step(1/60);actions.step()}}
  tick(40)
  return {sim,actions,tick,shots,calls:()=>calls,accepted:()=>accepted,fail:v=>fail=v,reentrant:v=>reentrant=v,present:v=>present=v,
    body:v=>body=v,dispose(){actions.dispose();sim.dispose()}}
}
const balance=f=>f.actions.inspect().target

test('v2 target authorization is opt-in, strict, and removed/decorative/dangling target fails atomically; v1 round trip exact',()=>{
  const legacy=scene('ball',7,{legacy:true}),v2=scene()
  assert.equal(legacy.studioRecipes.performance.version,1)
  assert.deepEqual(validate(JSON.parse(JSON.stringify(legacy))),legacy)
  assert.deepEqual(validate(JSON.parse(JSON.stringify(v2))),v2)
  const edit=history(v2,{load:validate,validate}),before=edit.document
  for(const mutate of [
    d=>delete d.studioRecipes.performance.toolCharge,
    d=>d.studioRecipes.performance.version=1,
    d=>d.studioRecipes.performance.toolCharge.extra=1,
    d=>d.studioRecipes.performance.toolCharge.initial=101,
    d=>d.studioRecipes.performance.toolCharge.initial=-1,
    d=>d.studioRecipes.performance.toolCharge.cost=0,
    d=>d.studioRecipes.performance.toolCharge.cost=101,
    d=>d.studioRecipes.performance.tool=0,
    d=>d.studioRecipes.performance.tool=99,
    d=>d.entities=[],
    d=>d.entities[0].solid=false,
    d=>Object.assign(d.entities[0],{kind:'block',dynamic:false}),
  ]){
    assert.throws(()=>edit.edit(mutate));assert.deepEqual(edit.document,before)
  }
  edit.edit(d=>d.studioRecipes.performance.toolCharge.initial=30)
  edit.undo();assert.deepEqual(edit.document,before);edit.redo()
  assert.equal(edit.document.studioRecipes.performance.toolCharge.initial,30)
})

for(const [kind,id] of [['ball',7],['block',28]]){
  test('native '+kind+' target spends once per accepted physical marker, not player, cancellation/cooldown/depletion and reset',()=>{
    const doc=scene(kind,id),before=JSON.stringify(doc),f=fixture(doc)
    try{
      const a=f.actions,target0={id,attribute:'energia',unit:'pt',current:20,available:20,reserved:0}
      assert.deepEqual(balance(f),target0)
      assert.ok(f.sim.canPush(id),'real supported dynamic collider')
      assert.ok(a.start('tool'));f.tick(3);a.cancel();f.tick(25)
      assert.equal(f.calls(),0);assert.deepEqual(balance(f),target0);assert.equal(a.inspect().resource,100)
      const start=f.sim.interactionPosition(id)
      assert.ok(a.start('tool'));f.reentrant(true)
      for(let i=0;i<12;i++){assert.equal(a.start('tool'),false);f.tick(1)}
      assert.equal(f.calls(),1);assert.equal(f.accepted(),1)
      assert.equal(balance(f).current,10);assert.equal(balance(f).reserved,0)
      assert.equal(a.inspect().resource,100);assert.equal(a.inspect().speed,24)
      assert.equal(a.start('cast'),false,'same composer and cooldown')
      f.tick(18)
      const moved=f.sim.interactionPosition(id)
      assert.ok(Math.hypot(start.x-moved.x,start.z-moved.z)>.01,'actual physical displacement')
      assert.equal(f.calls(),1,'recovery/late ticks cannot spend again')
      // A distinct actor position at the native marker, not authored teleport of the target.
      f.body({x:moved.x,y:0,z:moved.z+1.5})
      assert.ok(a.start('tool'));f.tick(30)
      assert.equal(f.calls(),2);assert.equal(f.accepted(),2);assert.equal(balance(f).current,0);assert.equal(balance(f).reserved,0)
      assert.equal(a.start('tool'),false,'depleted target prevents a new impulse')
      f.tick(50);assert.equal(f.calls(),2)
      assert.ok(a.start('cast'));f.tick(12);a.release();f.tick(30)
      assert.equal(f.shots.length,1);assert.equal(a.inspect().resource,90)
      assert.equal(balance(f).current,0,'player spend is a separate entity')
      assert.equal(JSON.stringify(doc),before)
    }finally{f.dispose()}
    const reset=fixture(validate(JSON.parse(before)))
    try{assert.deepEqual(balance(reset),{id,attribute:'energia',unit:'pt',current:20,available:20,reserved:0})}finally{reset.dispose()}
  })
}
test('native LOS denial, late out of reach, host failure release every reservation and never activate boost/cooldown',()=>{
  for(const variant of ['wall','late','throw']){
    const doc=scene('ball',7,{blocked:variant==='wall'}),f=fixture(doc)
    try{
      const a=f.actions,initial=balance(f)
      assert.ok(a.start('tool'));f.tick(4)
      if(variant==='late')f.body({x:0,y:0,z:20})
      if(variant==='throw')f.fail(true)
      f.tick(30)
      assert.equal(f.calls(),1);assert.equal(f.accepted(),0)
      assert.deepEqual(balance(f),initial);assert.equal(a.inspect().speed,18);assert.equal(a.inspect().remaining,0)
      if(variant!=='wall'){
        f.body({x:0,y:0,z:7});f.fail(false)
        assert.ok(a.start('tool'));f.tick(30)
        assert.equal(f.accepted(),1);assert.equal(balance(f).current,10)
      }
    }finally{f.dispose()}
  }
})

test('operation quota is denied before the native push, including capacity for release or settlement and legacy boost',()=>{
  const doc=scene(),config=compileLibrary(doc,actorSpec.actions).performance
  let pushes=0
  const actions=playerActions(config,{targetPresent:()=>true,push(){pushes++;return true}})
  try{
    for(let i=0;i<4094;i++)assert.ok(actions.expose({target:'player',effect:'exposure',event:'quota-'+i},.0001))
    assert.equal(actions.start('tool'),false)
    assert.equal(pushes,0);assert.equal(actions.inspect().target.current,20)
    assert.equal(actions.inspect().target.reserved,0)
  }finally{actions.dispose()}
})

test('unavailable target before a late marker is fail-closed; balance is not exposed while unavailable and returns unchanged when resident',()=>{
  const f=fixture(scene())
  try{
    const initial=balance(f)
    assert.ok(f.actions.start('tool'));f.tick(3);f.present(false);f.tick(30)
    assert.equal(f.calls(),0);assert.equal(f.accepted(),0)
    assert.equal(f.actions.inspect().target,undefined);assert.equal(f.actions.inspect().targetUnavailable,7)
    assert.equal(f.actions.start('tool'),false)
    f.present(true);assert.deepEqual(balance(f),initial)
    assert.ok(f.actions.start('tool'));f.tick(30)
    assert.equal(f.accepted(),1);assert.equal(balance(f).current,10)
  }finally{f.dispose()}
})

test('legacy v1 and opted-in v2 first accepted impulse remain exactly the same physical motion and player modifier',()=>{
  const v1=fixture(scene('ball',7,{legacy:true})),v2=fixture(scene())
  try{
    for(const f of [v1,v2]){assert.ok(f.actions.start('tool'));f.tick(30)}
    assert.equal(v1.accepted(),1);assert.equal(v2.accepted(),1)
    assert.deepEqual(v1.sim.interactionPosition(7),v2.sim.interactionPosition(7))
    const {target,...ordinary}=v2.actions.inspect()
    assert.deepEqual(v1.actions.inspect(),ordinary);assert.equal(target.current,10)
    assert.equal(Object.hasOwn(v1.actions.inspect(),'target'),false)
  }finally{v1.dispose();v2.dispose()}
})
