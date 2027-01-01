import test from 'node:test'
import assert from 'node:assert/strict'
import {schema} from '../schema.js'
import {scene} from '../../../engine/src/scene.js'
import {angle,turn,clamp,dist,blocked,separateCapsule} from '@travessia/engine'
import {Voyage as NativeVoyage} from '../src/voyage.js'

const dt=1/60,authored=schema.initial(),berg=authored.entities.find(e=>e.id==='i2'),survivor=authored.entities.find(e=>e.id==='s0')
Object.assign(berg,{x:0,z:65,size:2});Object.assign(survivor,{x:0,z:61.95})
const recipe=scene(schema).export(authored)
let native
// Exercise the actual validated embedded scene. No relocated runtime boat,
// swimmer, obstacle or alternative collision implementation.
const prior=globalThis.document
try{
  globalThis.document={getElementById:id=>id==='travessia-scene'?{textContent:recipe}:null}
  native=await import('../src/voyage.js?authored-swimmer-obstacle-test')
}finally{if(prior===undefined)delete globalThis.document;else globalThis.document=prior}
const {Voyage,obstacles}=native
function measure(g,metrics){
  for(const p of g.pending){
    for(const o of obstacles)metrics.minStatic=Math.min(metrics.minStatic,dist(p,o)-p.r-o.r)
    const target={x:p.x,z:p.z}
    if(separateCapsule(target,g.boat,1.88,1.49))metrics.hull=Math.max(metrics.hull,dist(p,target))
  }
}
function checkedStep(g,input,metrics){
  const p=g.target,prev={x:p.x,z:p.z}
  g.tick(dt,input);metrics.ticks++;measure(g,metrics)
  if(p.seat<0)metrics.maxStep=Math.max(metrics.maxStep,dist(p,prev))
}
const metrics=()=>({minStatic:Infinity,hull:0,maxStep:0,ticks:0})
const receipt=g=>({state:g.state,people:g.people,transfer:g.transfer,objective:g.objectiveState,
  boat:{...g.boat},pose:{...g.pose},pending:g.pending.map(p=>p.id),
  survivors:g.survivors.map(p=>[p.id,p.x,p.z,p.yaw,p.seat,p.boarded,p.senses.mode])})

test('actual validated ocean swimmer follows a visible boat but cannot enter a permanent iceberg',()=>{
  for(const contextual of [false,true]){
    const g=new Voyage(true,{contextual}),p=g.target,m=metrics()
    try{
      assert.deepEqual([g.boat.x,g.boat.z,p.x,p.z],[0,72,0,61.95])
      assert.ok(dist(p,berg)-berg.size-p.r>.68)
      let track=0
      for(let i=0;i<3600;i++){
        checkedStep(g,{brake:true},m);if(p.senses.mode==='track')track++
      }
      assert.equal(track,3600)
      assert.ok(m.minStatic>=-1e-8&&m.hull<1e-8)
      assert.ok(dist(p,survivor)>.5,'the swimmer still moves naturally toward the obstruction')
      assert.equal(g.people,0);assert.equal(g.transfer,0);assert.equal(p.seat,-1)
      assert.deepEqual(g.objectiveState.completed,[]);assert.deepEqual([g.boat.x,g.boat.z],[0,72])
      console.log({contextual,...m,track})
    }finally{g.physics.dispose()}
  }
  assert.equal(scene(schema).export(authored),recipe)
})
test('actual helm route releases a blocked swimmer; lateral and bow squeeze contacts keep both native authorities',()=>{
  function run(contextual,xEnd){
    const g=new Voyage(true,{contextual}),p=g.target,m=metrics()
    try{
      const step=input=>checkedStep(g,input,m)
      for(let i=0;i<900;i++)step({brake:true,assist:true})
      assert.equal(g.people,0);assert.equal(g.transfer,0);assert.ok(blocked(obstacles,g.boat,p,p.r))
      function travel(x,z){
        for(let i=0;i<1800;i++){
          const dx=x-g.boat.x,dz=z-g.boat.z,d=Math.hypot(dx,dz)
          if(d<.45){for(let j=0;j<90;j++)step({brake:true});return}
          const err=turn(g.boat.yaw,Math.atan2(dx,-dz))
          step({power:Math.abs(err)<.45?Math.min(.28,d*.12):0,helm:clamp(err*2,-1,1),brake:Math.abs(err)>.6})
        }
        assert.fail('The real helm route did not reach its waypoint')
      }
      travel(6,71)
      if(xEnd===null){travel(6,64);travel(5,61.95)}
      else{travel(6,59);travel(0,58);travel(xEnd,61.1)}
      assert.equal(g.docking,true);assert.equal(blocked(obstacles,g.boat,p,p.r),false)
      for(let i=0;i<180&&p.seat<0;i++)step({brake:true,assist:true})
      assert.equal(p.seat,0);assert.equal(g.people,1);assert.equal(g.pending.length,8)
      assert.ok(m.minStatic>=-1e-8&&m.hull<1e-8&&m.maxStep<.15,'no penetration or forced relocation')
      assert.deepEqual(g.objectiveState.completed,[])
      for(let i=0;i<120;i++)step({brake:true})
      assert.equal(g.people,1);assert.equal(p.seat,0)
      console.log({contextual,xEnd,...m})
      return receipt(g)
    }finally{g.physics.dispose()}
  }
  for(const xEnd of [null,-2,-1,0,1,2])assert.deepEqual(run(false,xEnd),run(true,xEnd))
})
test('ordinary full voyage retains all nine rescues, route, time and objective in both existing behavior modes',()=>{
  const a=new NativeVoyage(false,{contextual:false}),b=new NativeVoyage(false,{contextual:true})
  try{
    let ticks=0
    function pilot(goal,assist=false){
      for(let i=0;i<2700;i++){
        const error=turn(a.boat.yaw,angle(a.boat,goal)),stop=dist(a.boat,goal)<4.6
        const input={helm:stop?0:clamp(error*2,-1,1),power:Math.abs(error)<.27&&!stop?1:0,brake:stop||Math.abs(error)>.44,assist}
        assert.equal(a.tick(dt,input),b.tick(dt,input));ticks++
        assert.deepEqual(receipt(a),receipt(b))
        if(assist?a.target!==goal||a.state==='won':stop)return
      }
      assert.fail('Ordinary native voyage did not complete')
    }
    for(const route of [3,[-59,15],4,[-24,-8],[18,-9],2,[35,65],[-40,73],1]){
      if(Array.isArray(route))pilot({x:route[0],z:route[1]});else for(let i=0;i<route;i++)pilot(a.target,true)
    }
    assert.equal(ticks,4384);assert.equal(a.people,9);assert.equal(b.people,9)
    assert.equal(a.state,'won');assert.equal(b.state,'won')
    assert.deepEqual(a.objectiveState.completed,['rescue','dock'])
    assert.equal(a.integrity,100);assert.equal(b.integrity,100)
  }finally{a.physics.dispose();b.physics.dispose()}
})
