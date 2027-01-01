import test from 'node:test'
import assert from 'node:assert/strict'
import {schema} from '../schema.js'
import {scene} from '../../../engine/src/scene.js'
import {angle,turn,clamp,dist,blocked} from '@travessia/engine'
import {Voyage as DefaultVoyage,pickupRadius} from '../src/voyage.js'
import {gameSpec} from '../game.js'

const dt=1/60
const authored=schema.initial(),berg=authored.entities.find(e=>e.id==='i2'),survivor=authored.entities.find(e=>e.id==='s0')
berg.size=2;survivor.x=berg.x+3.05;survivor.z=berg.z
const recipe=scene(schema).export(authored)
let native
// Use the existing embedded, validated export boundary. No injected
// obstacle/character simulation, alternate collision system or test flag.
const prior=globalThis.document
try{
 globalThis.document={getElementById:id=>id==='travessia-scene'?{textContent:recipe}:null}
 native=await import('../src/voyage.js?authored-obstacle-test')
}finally{if(prior===undefined)delete globalThis.document;else globalThis.document=prior}
const {Voyage,obstacles}=native
function setup(orientation,yaw,contextual=false){
 const g=new Voyage(true,{contextual}),t=orientation*Math.PI/180
 Object.assign(g.boat,{x:berg.x+3.8*Math.cos(t),z:berg.z+3.8*Math.sin(t),speed:0,yaw:yaw*Math.PI/180})
 assert.ok(obstacles.every(o=>dist(g.boat,o)>=o.r+g.boat.r-1e-9))
 assert.ok(dist(g.target,berg)>berg.size+g.target.r)
 return g
}
const clearance=p=>dist(p,berg)-berg.size-p.r
const receipt=g=>({state:g.state,people:g.people,transfer:g.transfer,objective:g.objectiveState,boat:{...g.boat},
 survivors:g.survivors.map(p=>[p.id,p.x,p.z,p.yaw,p.seat,p.boarded,p.senses.mode])})
test('actual authored native obstacle denies every initially blocked rescue, without ice penetration or objective credit',()=>{
 let configurations=0,minClear=Infinity
 for(const heading of [105,110,115,120,125])for(let yaw=0;yaw<360;yaw+=15){
  const g=setup(heading,yaw),p=g.target
  if(g.range>=pickupRadius||!blocked(obstacles,g.boat,p,.001))continue
  configurations++
  assert.equal(g.docking,false)
  for(let i=0;i<120;i++){
   g.tick(dt,{assist:true,brake:true})
   minClear=Math.min(minClear,clearance(p))
   assert.ok(clearance(p)>=-1e-9)
   assert.equal(g.people,0);assert.equal(g.transfer,0);assert.equal(p.seat,-1)
   assert.equal(g.target,p);assert.deepEqual(g.objectiveState.completed,[])
  }
 }
 assert.equal(configurations,72)
 console.log({configurations,minClear})
})
test('real helm navigation around iceberg restores rescue once, reset/replay retains one credit',()=>{
 function run(contextual){
  const g=setup(120,240,contextual),p=g.target
  function step(input){g.tick(dt,input);assert.ok(clearance(p)>=-1e-9);return g.state}
  for(let i=0;i<180;i++)step({assist:true,brake:true})
  assert.equal(g.transfer,0);assert.equal(g.people,0)
  function travel(x,z){
   for(let n=0;n<1000;n++){
    const dx=x-g.boat.x,dz=z-g.boat.z,d=Math.hypot(dx,dz)
    if(d<.5){for(let i=0;i<90;i++)step({brake:true});return}
    const error=turn(g.boat.yaw,Math.atan2(dx,-dz))
    step({power:Math.abs(error)<.5?Math.min(.24,d*.12):0,helm:clamp(error*2,-1,1),brake:Math.abs(error)>.6})
   }
   assert.fail('native helm route did not reach waypoint')
  }
  travel(18,45.6);travel(23,44.2)
  assert.equal(g.docking,true)
  assert.equal(blocked(obstacles,g.boat,p,p.r),false)
  for(let i=0;i<55;i++)step({assist:true,brake:true})
  assert.ok(g.transfer>0&&g.transfer<1);assert.equal(g.people,0)
  step({brake:true});assert.equal(g.transfer,0);assert.equal(g.people,0)
  for(let i=0;i<115;i++)step({assist:true,brake:true})
  assert.equal(p.seat,-1);assert.equal(g.people,0)
  for(let i=0;i<30&&p.seat<0;i++)step({assist:true,brake:true})
  assert.equal(p.seat,0);assert.equal(g.people,1);assert.equal(g.pending.length,8)
  assert.equal(g.pending.includes(p),false);assert.deepEqual(g.objectiveState.completed,[])
  for(let i=0;i<120;i++)step({assist:true,brake:true})
  assert.equal(g.people,1);assert.equal(p.seat,0)
  return receipt(g)
 }
 assert.deepEqual(run(false),run(false))
 assert.deepEqual(run(false),run(true))
})
test('full default voyage remains bit-exact versus legacy range/speed admission on the same native inputs',()=>{
 class Legacy extends DefaultVoyage{
  get docking(){return this.range<(this.pending.length?pickupRadius:gameSpec.rules.dockRadius)&&Math.abs(this.boat.speed)<=gameSpec.rules.speedLimit}
 }
 const a=new Legacy(),b=new DefaultVoyage()
 let ticks=0
 function pilot(goal,assist=false){
  for(let i=0;i<2700;i++){
   const error=turn(a.boat.yaw,angle(a.boat,goal)),stop=dist(a.boat,goal)<4.6
   const input={helm:stop?0:clamp(error*2,-1,1),power:Math.abs(error)<.27&&!stop?1:0,brake:stop||Math.abs(error)>.44,assist}
   assert.equal(a.tick(dt,input),b.tick(dt,input));ticks++
   assert.deepEqual(receipt(b),receipt(a))
   if(assist?a.target!==goal||a.state==='won':stop)return
  }
  assert.fail('ordinary voyage did not complete')
 }
 for(const route of [3,[-59,15],4,[-24,-8],[18,-9],2,[35,65],[-40,73],1]){
  if(Array.isArray(route))pilot({x:route[0],z:route[1]});else for(let i=0;i<route;i++)pilot(a.target,true)
 }
 assert.equal(a.people,9);assert.equal(a.state,'won');assert.equal(b.state,'won')
 assert.deepEqual(b.objectiveState.completed,['rescue','dock']);assert.equal(b.integrity,100)
 console.log({ticks,people:b.people,time:b.time})
})
