import test from 'node:test'
import assert from 'node:assert/strict'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
import {campaignPatrolState} from '../src/campaign-patrol.js'
import {indexObstacles} from '@travessia/engine'
const seed=7812
const make=(free=false,chapter=1,extra={})=>new Game({...fresh('Guardas da campanha',free),chapter,seeds:{[chapter]:seed}},()=>{},extra)
const step=(g,n,input)=>{for(let i=0;i<n;i++)g.tick(1/60,input)}
const sentry=g=>g.mobs.find(a=>a.id===100)
test('actual Aqueronte story first existing guard patrols visibly, tracks actual pilgrim then resumes after absence',()=>{
 const g=make()
 try{
  g.mode='play'
  step(g,181)
  const a=sentry(g),start={x:a.x,z:a.z}
  assert.equal(a.kind,'guarda');assert.equal(a.hp,90);assert.equal(g.mobs.length,1)
  const route=campaignPatrolState(a)
  assert.equal(route.points.length,4);assert.equal(route.intent.state,'patrol');assert.equal(a.senses.mode,'idle')
  assert.ok(!g.data.free)
  step(g,145)
  assert.ok(Math.hypot(a.x-start.x,a.z-start.z)>1.4)
  assert.equal(campaignPatrolState(a).intent.state,'patrol')
  for(let i=0;i<60&&a.senses.mode!=='track';i++)step(g,1,{z:1})
  assert.equal(a.senses.mode,'track');assert.equal(campaignPatrolState(a).intent.state,'alert')
  assert.equal(a.awake,true)
  // Retreat using the same actual fixed-step control input as the browser.
  let resumed=false
  for(let i=0;i<500;i++){
   step(g,1,g.p.x<24?{x:1,run:true}:{})
   if(campaignPatrolState(a).intent.state==='patrol'){resumed=true;break}
  }
  assert.ok(resumed);assert.equal(a.senses.mode,'idle');assert.equal(a.awake,false);assert.ok(a.hp>0)
  assert.equal(g.data.levels[1].dead.length,0);assert.equal(g.mission.stage,'collect')
  // The typed patrol is a transient visit binding, not a new save schema.
  g.save();const before=structuredClone(g.data),again=new Game(before)
  try{assert.equal(again.mission.stage,g.mission.stage);assert.deepEqual(again.data.levels[1],g.data.levels[1])}
  finally{again.disposeMotion()}
 }finally{g.disposeMotion()}
})
test('active arrival preserves the existing encounter dispatch and typed route ownership',()=>{
 const g=new Game({...fresh('Travessia Aqueronte'),chapter:1,seeds:{1:234891}})
 try{
  g.mode='play'
  for(let i=0;i<240&&!sentry(g);i++)step(g,1,{z:1})
  const a=sentry(g)
  assert.ok(a&&g.p.moving>2,'native running arrival reaches first wave')
  assert.equal(a.kind,'guarda');assert.equal(a.hp,90)
  assert.ok(campaignPatrolState(a),'same typed route remains available on loss of contact')
  step(g,1,{z:1})
  assert.notEqual(a.senses.mode,'idle')
  assert.equal(campaignPatrolState(a).intent.state,'alert')
 }finally{g.disposeMotion()}
})
test('the typed route uses existing obstacle steering and native KCC, retaining one physical body',()=>{
 const g=make()
 try{
  g.mode='play';step(g,181)
  const a=sentry(g),route=campaignPatrolState(a).points,from=route[0],to=route[1]
  Object.assign(g.p,{x:23,z:48});Object.assign(g.guide,{x:22,z:48})
  const block={kind:'rock',x:(from.x+to.x)/2,z:(from.z+to.z)/2,r:.63,h:1.6}
  g.obstacles=[...g.obstacles,block];indexObstacles(g.obstacles)
  let deviation=0,maxX=a.x,minGap=Infinity
  for(let i=0;i<230;i++){
   step(g,1);deviation=Math.max(deviation,Math.abs(a.z-from.z));maxX=Math.max(maxX,a.x)
   minGap=Math.min(minGap,Math.hypot(a.x-block.x,a.z-block.z))
  }
  assert.equal(campaignPatrolState(a).intent.state,'patrol')
  assert.ok(deviation>.65,'actual KCC goes around the inserted obstruction')
  assert.ok(maxX>block.x+.3,'patrol advances past the obstruction rather than freezing')
  assert.ok(minGap>=block.r+a.r-.08,'no physical penetration: '+minGap)
 }finally{g.disposeMotion()}
})
test('legacy story beasts and body research retain their previous exclusive owners; free guard only on Aqueronte',()=>{
 const a=make(true,0),b=make(true,1),c=make(true,1,{dizimoPreview:true})
 try{
  assert.ok(a.mobs.every(x=>!campaignPatrolState(x)))
  assert.ok(b.mobs.some(x=>x.kind==='guarda'&&campaignPatrolState(x)))
  assert.ok(b.mobs.filter(x=>x.kind!=='guarda').every(x=>!campaignPatrolState(x)))
  assert.ok(c.mobs.every(x=>!campaignPatrolState(x)))
 }finally{a.disposeMotion();b.disposeMotion();c.disposeMotion()}
})
