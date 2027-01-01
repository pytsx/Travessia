import test from 'node:test'
import assert from 'node:assert/strict'
import {build} from 'esbuild'
import {Voyage,ocean} from '../src/voyage.js'
import {handhold} from '../src/handholds.js'

const {outputFiles:[out]}=await build({stdin:{resolveDir:process.cwd(),contents:`
 export {passengers} from './games/titanic/src/survivors.js'
 export {Group,Sprite,SpriteMaterial,Vector3} from 'three'`},
 loader:{'.gz':'binary','.webp':'empty'},bundle:true,write:false,platform:'node',format:'esm'})
const {passengers,Group,Sprite,SpriteMaterial,Vector3}=await import('data:text/javascript;base64,'+Buffer.from(out.contents).toString('base64'))
const yard={glow(parent){const o=new Sprite(new SpriteMaterial());parent.add(o);return o}}
const dt=1/60, costs=process.env.RESCUE_COST?[]:null
const snap=g=>[g.time,g.people,g.transfer,g.target.id,g.boat.x,g.boat.z,g.integrity,...g.survivors.flatMap(p=>[p.x,p.z,p.yaw,p.seat,p.boarded])]
async function attempt(id,hz,change,at=60){
 const scene=new Group(),boat=new Group(),g=new Voyage(true)
 try{
  if(id)g.select()
  g.climate.set(id?'storm':'clear')
  const p=g.target
  Object.assign(g.boat,{x:p.x,z:p.z+4.3,speed:0})
  const people=await passengers(scene,yard,g)
  const passenger=scene.getObjectByName('Passenger '+id)
  const joints=['Head','pelvis','hand_l','hand_r'].map(k=>passenger.getObjectByName(k))
  let previous,drop=0,wrist=0,neck=0,level=0,settled,paidAt,transition=0
  const final=at+42+120+48
  function draw(tick){
    const frame=snap(g),b=g.boat
    boat.position.set(b.x,g.pose.height,b.z)
    boat.rotation.set(g.pose.pitch,-b.yaw,g.pose.roll,'YXZ')
    boat.updateMatrixWorld(true)
    const start=costs&&performance.now()
    const contacts=people(g,g.time,boat,false)
    if(costs&&tick>32)costs.push(performance.now()-start)
    assert.deepEqual(snap(g),frame)
    const y=passenger.position.y-ocean.at(p.x,p.z,g.time,g.climate.state.swell)-.025
    const pts=joints.map(bone=>bone.getWorldPosition(new Vector3()))
    if(tick===at)level=y
    if(tick===at+42)settled=y
    if(tick>at&&tick<=at+42){
      drop=Math.max(drop,Math.abs(y-previous.y)*1000)
      neck=Math.max(neck,pts[0].distanceTo(previous.pts[0])*1000)
      wrist=Math.max(wrist,...[2,3].map(i=>pts[i].distanceTo(previous.pts[i])*1000))
      assert.equal(g.transfer,0)
      assert.equal(p.seat,-1)
      assert.equal(g.people,0)
      assert.ok(contacts.some(c=>c.x===p.x&&c.z===p.z&&c.strength===.73))
    }
    if(tick>at+42&&p.seat<0)transition=Math.max(transition,...[2,3].map(i=>pts[i].distanceTo(previous.pts[i])*1000))
    previous={pts,y}
  }
  draw(0)
  for(let tick=1;tick<=final;tick++){
    if(tick===at+1&&change)g.select()
    if(tick===at+43&&change)while(g.target!==p)g.select()
    assert(g.tick(dt,{assist:tick<=at||tick>at+42}))
    if(p.seat>=0)paidAt??=tick
    if(hz!==30||tick%2===0)draw(tick)
    if(hz===120)draw(tick) // second presentation of the same fixed snapshot
  }
  assert.equal(p.seat,0)
  assert.equal(g.people,1)
  assert.equal(paidAt,at+42+120)
  const palms=['l','r'].map((side,i)=>{
    const point=new Vector3(i?-.038:.038,.094,.005)
    joints[i+2].localToWorld(point)
    boat.worldToLocal(point)
    return point.distanceTo(handhold(0,side,new Vector3()))*1000
  })
  people.clearFaces()
  return {id,hz,change,at,drop,neck,wrist,transition,level,settled,palms,paidAt,swell:g.climate.state.swell}
 }finally{g.physics.dispose()}
}

test('interrupted haul, independent passenger and real moving deck on a new attempt',async()=>{
 const cases=[]
 for(const [id,change,at] of [[0,false,60],[1,true,44]])for(const hz of [30,60,120]){
   const r=await attempt(id,hz,change,at)
   cases.push(r)
   console.log('rescue',JSON.stringify(r))
 }
 if(costs){
   costs.sort((a,b)=>a-b)
   const q=x=>costs[Math.floor(costs.length*x)]
   console.log('passengerCPU',JSON.stringify({n:costs.length,p50:q(.5),p95:q(.95),p99:q(.99)}))
 }
 for(const r of cases){
   assert.ok(r.level>.09&&Math.abs(r.settled)<.0001)
   assert.ok(r.drop<15)
   assert.ok(r.neck<95&&r.wrist<145)
   assert.ok(r.id?r.swell>1.35:r.swell===1)
   assert.ok(Math.max(...r.palms)<6)
 }
})

test('a new voyage reuses the visual slot without the previous swimmer’s directed face',async()=>{
 const scene=new Group(),boat=new Group(),first=new Voyage(true),next=new Voyage(true)
 try{
  for(const g of [first,next])Object.assign(g.boat,{x:g.target.x,z:g.target.z+4.3,speed:0})
  const people=await passengers(scene,yard,first)
  const eyes=()=>{
    const values=[]
    scene.getObjectByName('Passenger 0').traverse(o=>{if(o.isMesh&&o.scale.x===.015)values.push(o.scale.y)})
    assert.equal(values.length,2)
    return values
  }
  people(first,0,boat,false)
  const handle=people.express(0,'pain',undefined,12)
  for(let i=0;i<60;i++){first.tick(dt,{assist:true});people(first,first.time,boat,false)}
  const active=eyes()
  assert.ok(active.every(y=>y<.007))
  const frame=snap(next)
  people(next,0,boat,false)
  const restored=eyes()
  const body=scene.getObjectByName('Passenger 0')
  const carry=body.position.y-ocean.at(next.target.x,next.target.z,0,next.climate.state.swell)-.025
  console.log('face',JSON.stringify({active,restored,carry}))
  assert.deepEqual(snap(next),frame)
  assert.ok(Math.abs(carry)<1e-8)
  assert.ok(restored.every(y=>y===.015))
  people.express(0,'pain',undefined,1)
  handle.cancel()
  people(next,.4,boat,false)
  assert.ok(eyes().every(y=>y<.007))
  people(next,.5,boat,false,true)
  assert.ok(eyes().every(y=>y===.015))
  people.clearFaces()
 }finally{first.physics.dispose();next.physics.dispose()}
})
