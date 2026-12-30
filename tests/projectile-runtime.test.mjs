import test from 'node:test'
import assert from 'node:assert/strict'
import {projectileRuntime,validateProjectileProfiles} from '@travessia/engine/projectiles'

const profile={speed:[10,10],lifetime:3.5,clock:'remaining',gravity:0,group:'first',
  sweeps:[{id:'wall',radius:.2},{id:'actor',radius:.2}],volumes:{splash:{shape:'disc',radius:3}}}
const config={first:profile,second:{...profile,group:'second'}}
const shot=()=>({x:0,y:1,z:0,vx:0,vy:0,vz:10,life:3.5})
const body=(z=2)=>({x:0,z,r:.3})
const query=(wall=[],actor=[])=>({wall:{targets:wall},actor:{targets:actor}})
test('validation, ordered tie and nearest contact, once per pass, clock and position commit',()=>{
  const bad=structuredClone(config);bad.first.sweeps[1].id='wall'
  assert.throws(()=>validateProjectileProfiles(bad),/sweeps/)
  const invalid=structuredClone(config);invalid.first.volumes.splash.radius=Infinity
  assert.throws(()=>validateProjectileProfiles(invalid),/volume/)
  const events=[],r=projectileRuntime(config,{event:e=>events.push(e)})
  assert.throws(()=>r.launch('first',{...shot(),vz:11}),/speed/)
  const s=shot(),owner={id:1};assert.equal(r.launch('first',s,owner),s)
  const pass=r.beginPass(),f=r.begin(s,'first',.4,pass,owner)
  const wall=body(),near=body(),far=body(3)
  const q=r.sweep(f,query([wall],[far,near]))
  assert.equal(q.group,'wall');assert.equal(q.hit.body,wall);assert.equal(q.hits.actor.body,near)
  r.commitPosition(f,q.point);assert.equal(r.advanceClock(f),false)
  assert.throws(()=>r.advanceClock(f),/already/)
  const terminal=r.finish(f,'consume',{reason:'wall',contact:true})
  assert.equal(events[0],terminal);assert(Object.isFrozen(terminal)&&Object.isFrozen(terminal.point))
  assert.equal(terminal.projectile,s);assert.equal(terminal.target,wall);assert.equal(terminal.contactId,'1:0')
  assert.equal(terminal.source,owner);assert.equal(terminal.faction,'first')
  assert.equal(s.z,1.5);assert.equal(s.life,3.1)
  assert.equal(r.begin(s,'first',.4,pass,owner),null)
  assert.equal(r.begin(s,'first',.4,r.beginPass(),owner),null)
  assert.equal(events.length,1)
})
test('reflection changes owner/profile on same object, unique generation/contact, alias denied',()=>{
  const events=[],r=projectileRuntime(config,{event:e=>events.push(e)})
  const s=shot(),first={id:9},second={id:10}
  r.launch('first',s,first)
  let pass=r.beginPass(),f=r.begin(s,'first',.3,pass,first)
  const q=r.sweep(f,query([],[body()]))
  r.commitPosition(f,q.point);r.advanceClock(f)
  Object.assign(s,{vz:-10,life:3.5})
  const reflected=r.finish(f,'reflect',{reason:'actor',contact:true,nextProfile:'second',owner:second})
  assert.equal(reflected.projectile,s);assert.equal(reflected.source,first);assert.equal(reflected.owner,second)
  assert.equal(reflected.contactId,'1:0');assert.equal(reflected.nextFaction,'second')
  assert.equal(r.begin(s,'second',.2,pass,second),null)
  pass=r.beginPass();f=r.begin(s,'second',.3,pass,second)
  const q2=r.sweep(f,query([],[body(0)]));r.commitPosition(f,q2.point);r.advanceClock(f)
  const returned=r.finish(f,'consume',{reason:'actor',contact:true})
  assert.equal(returned.projectileId,reflected.projectileId);assert.equal(returned.contactId,'1:1')
  assert.equal(events.length,2)
})
test('remaining expiry can precede actor; elapsed lab contact before age and bounded surface scan',()=>{
  const config2={...config,lab:{speed:[1,250],lifetime:5,clock:'elapsed',gravity:[0,9.81],group:'lab',
    sweeps:[{id:'body',radius:.09}],extent:32,surface:{clearance:.09,partsPerCell:2,refinements:7,maxParts:256}}}
  const r=projectileRuntime(config2),s={...shot(),life:.1}
  let pass=r.beginPass(),f=r.begin(s,'first',.3,pass)
  const q=r.sweep(f,query([],[body()]));r.commitPosition(f,q.point)
  assert.equal(r.advanceClock(f),true)
  const expiry=r.finish(f,'consume',{reason:'expired'})
  assert.equal(expiry.contactId,null)
  const lab={x:0,y:1,z:0,vx:0,vy:-10,vz:0,age:5,acceleration:0}
  pass=r.beginPass();f=r.begin(lab,'lab',.2,pass)
  const surface={height:()=>0,step:.5}
  const result=r.sweep(f,{body:{targets:[]}},{surface})
  assert(result.terrain.y<=.09&&result.terrain.y>.07)
  const impact=r.finish(f,'consume',{reason:'ground',contact:true})
  assert.equal(impact.group,'surface');assert.equal(lab.age,5);assert.equal(lab.y,1)
  const moving=shot()
  pass=r.beginPass();f=r.begin(moving,'first',.1,pass)
  r.sweep(f,query());r.commitPosition(f);r.advanceClock(f);r.finish(f,'continue')
  r.beginPass()
  assert.throws(()=>r.commitPosition(f),/inactive/)
})
test('authored disc volume retains order, strict edge and live eligibility/LOS',()=>{
  const r=projectileRuntime(config),a={x:1,z:0,hp:5},b={x:2,z:0,hp:5},edge={x:3,z:0,hp:5},hidden={x:2,z:1,hp:5}
  const results=[]
  for(const target of r.volume('first','splash',{x:0,z:0},[a,b,edge,hidden],{
    eligible:m=>m.hp>0,visible:m=>m!==hidden
  })){results.push(target);b.hp=0}
  assert.deepEqual(results,[a])
})

test('only winning native contact supplies immutable terrain witness; centre remains projectile position',()=>{
  const r=projectileRuntime(config),s=shot(),pass=r.beginPass(),f=r.begin(s,'first',.2,pass)
  const real={body:{kind:'terrain',id:'surface'},fraction:.4,x:0,y:1,z:.8,contactPoint:{x:0,y:.92,z:.8}}
  const behind={body:{kind:'actor'},fraction:.6,x:0,y:1,z:1.2,contactPoint:{x:0,y:1,z:1.1}}
  const q=r.sweep(f,{wall:{targets:[],query:()=>real},actor:{targets:[],query:()=>behind}})
  r.commitPosition(f,q.point);r.advanceClock(f)
  const contact=r.finish(f,'consume',{reason:'terrain',contact:true})
  assert.deepEqual(contact.point,{x:0,y:1,z:.8});assert.deepEqual(contact.contactPoint,{x:0,y:.92,z:.8})
  assert(Object.isFrozen(contact.contactPoint));assert.equal(s.y,1)
  real.contactPoint.y=100;assert.equal(contact.contactPoint.y,.92)
  const t=shot(),g=r.begin(t,'first',.2,r.beginPass())
  const nearer={body:{id:'prop'},fraction:.1,x:0,y:1,z:.2}
  const p=r.sweep(g,{wall:{targets:[],query:()=>nearer},actor:{targets:[],query:()=>behind}})
  r.commitPosition(g,p.point);r.advanceClock(g)
  assert.equal(r.finish(g,'consume',{reason:'wall',contact:true}).contactPoint,undefined)
})

test('classified surface receipt belongs exclusively to the winning native contact, unknown has no witness',()=>{
 const runtime=projectileRuntime(config)
 const real={body:{kind:'tree'},fraction:.4,x:0,y:1,z:.8,contactPoint:{x:0,y:.92,z:.8}}
 real.surface={status:'surface',materialId:'bark',plateId:'0:0:34:0',triangle:17,point:real.contactPoint}
 function run(wall,actor,contact=true){
  const s=shot(),f=runtime.begin(s,'first',.2,runtime.beginPass())
  const result=runtime.sweep(f,{wall:{targets:[],query:()=>wall},actor:{targets:[],query:()=>actor}})
  runtime.commitPosition(f,result.point);runtime.advanceClock(f)
  return runtime.finish(f,'consume',{reason:contact?'wall':'expired',contact})
 }
 const event=run(real,null)
 assert.deepEqual(event.surfaceContact,{status:'surface',materialId:'bark',plateId:'0:0:34:0',triangle:17});assert(Object.isFrozen(event.surfaceContact));assert.deepEqual(event.contactPoint,real.contactPoint)
 assert.equal(run(real,{body:body(),fraction:.2,x:0,y:1,z:.4}).surfaceContact,undefined)
 assert.equal(run(real,null,false).surfaceContact,undefined)
 const guided={...real,surface:{...real.surface,articulation:{group:3,lever:.7}}};const receipt=run(guided,null);assert.deepEqual(receipt.surfaceContact.articulation,{group:3,lever:.7});assert(Object.isFrozen(receipt.surfaceContact.articulation));assert.equal(run(guided,{body:body(),fraction:.2,x:0,y:1,z:.4}).surfaceContact,undefined);assert.throws(()=>run({...real,surface:{...real.surface,articulation:{group:0,lever:1}}},null),/contact result/);const unknown={body:real.body,fraction:.4,x:0,y:1,z:.8,surface:{status:'unknown'}}
 const u=run(unknown,null);assert.deepEqual(u.surfaceContact,{status:'unknown'});assert.equal(u.contactPoint,undefined)
 assert.throws(()=>run({...unknown,contactPoint:real.contactPoint},null),/contact result/)
 assert.throws(()=>run({...real,surface:{...real.surface,point:{x:0,y:99,z:0}}},null),/contact result/)
})

test('distance budget truncates actual swept path in 3D at all fixed-step sizes, no fake contact',()=>{
 for(const dt of [.016666666666666666,.075,.73,2]){
  const r=projectileRuntime(config),s={...shot(),vx:6,vy:8,vz:0}
  r.launch('first',s,{}, {maxDistanceM:2.35})
  let terminal
  for(let i=0;i<200&&!terminal;i++){
   const f=r.begin(s,'first',dt,r.beginPass())
   const result=r.sweep(f,query())
   assert.equal(result.hit,null);r.commitPosition(f);const ended=r.advanceClock(f)
   if(ended)terminal=r.finish(f,'consume',{reason:f.rangeExpired?'range':'expired'})
   else r.finish(f,'continue')
  }
  assert(terminal);assert.equal(terminal.reason,'range');assert.equal(terminal.contactId,null);assert.equal(terminal.target,null)
  assert(Math.abs(Math.hypot(s.x,s.y-1,s.z)-2.35)<1e-9)
  assert.equal(r.begin(s,'first',dt,r.beginPass()),null)
 }
})
test('distance counts bent path, not distance from origin; rebasing does not consume budget',()=>{
 const r=projectileRuntime(config),s=shot()
 r.launch('first',s,{}, {maxDistanceM:3})
 let f=r.begin(s,'first',.2,r.beginPass());r.sweep(f,query());r.commitPosition(f);r.advanceClock(f);r.finish(f,'continue')
 // World origin rebase and a changed travel direction do not add or erase range.
 s.z+=260;s.vz=-10
 f=r.begin(s,'first',.5,r.beginPass());assert.deepEqual(f.end,{x:0,y:1,z:261});assert(f.rangeExpired)
 r.sweep(f,query());r.commitPosition(f);assert(r.advanceClock(f))
 const terminal=r.finish(f,'consume',{reason:'range'})
 assert.equal(terminal.point.z,261);assert.equal(terminal.contactId,null)
})
test('range and time boundaries constrain all sweep groups and permit earlier valid contact',()=>{
 for(const options of [{maxDistanceM:2}, {maxDistanceM:30}]){
  const r=projectileRuntime(config),s={...shot(),life:.2}
  r.launch('first',s,{},options)
  const f=r.begin(s,'first',1,r.beginPass()),near=body(1.4),far=body(3)
  assert.equal(f.end.z,2)
  const q=r.sweep(f,query([far],[near]));assert.equal(q.hit.body,near);assert.equal(q.hits.wall,null)
  r.commitPosition(f,q.point);assert(r.advanceClock(f))
  const t=r.finish(f,'consume',{reason:'actor',contact:true});assert.equal(t.target,near);assert.equal(t.contactId,'1:0')
 }
 const r=projectileRuntime(config)
 for(const maxDistanceM of [0,-1,Infinity,NaN,'3'])assert.throws(()=>r.launch('first',shot(),{},{maxDistanceM}),/distance budget/)
})
