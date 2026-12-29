import test from 'node:test'
import assert from 'node:assert/strict'
import { advanceOverdampedAxis } from '@travessia/engine/elastic-response'
import { createVegetationReaction, vegetationProfiles } from '@travessia/engine/vegetation-reaction'
const contact=(id,kind='grass',weight=1,direction=[1,0,0])=>({id,profile:kind,weight,direction})
const packet=(eventId,tick,energyJ=1,direction=[1,0,0])=>({version:1,sourceId:'visit-1',eventId,tick,positionM:[0,0,0],direction,shape:'sphere',radiusM:1,durationTicks:0,mode:'impact',energyJ})
const out=new Float64Array(3)
const pose=(r,id)=>{r.sample(id,out);return [...out]}
const advance=(r,tick,grounded=false,candidates=[])=>{r.begin(tick,grounded,candidates);return r.advance(tick)}

test('extracted overdamped recurrence is byte-exact to previous camera arithmetic',()=>{
  const x=[.11,-.2,.01],v=[.7,2,-.3],xx=[...x],vv=[...v],attack=30,recovery=8
  for(let t=0;t<240;t++){
    const dt=[1/60,1/120,.035,1/30][t%4],a=Math.exp(-attack*dt),b=Math.exp(-recovery*dt)
    for(let i=0;i<3;i++){
      const slow=(v[i]+attack*x[i])/(attack-recovery),fast=x[i]-slow
      x[i]=slow*b+fast*a;v[i]=-recovery*slow*b-attack*fast*a
      advanceOverdampedAxis(xx,vv,i,attack,recovery,a,b)
    }
    assert.deepEqual(xx,x);assert.deepEqual(vv,v)
  }
})
test('grounded pressure approaches target continuously; airborne pressure cannot establish deformation; exact rest frees slot',()=>{
  const r=createVegetationReaction(),c=contact('patch:0:row:12')
  advance(r,1,false,[c]);assert.equal(r.activeCount,0);assert.deepEqual(pose(r,c.id),[0,0,0])
  let previous=0
  for(let t=2;t<=180;t++){
    advance(r,t,true,[c]);const x=pose(r,c.id)[0]
    assert.ok(x>=previous-1e-12&&x<=vegetationProfiles.grass.pressureM+1e-12);previous=x
  }
  assert.ok(previous>.179);assert.ok(r.kineticJ(c.id)<1e-12)
  const rev=r.revision
  advance(r,181,false,[c]);assert.ok(pose(r,c.id)[0]<previous);assert.ok(r.revision>rev)
  for(let t=182;t<=480;t++)advance(r,t)
  assert.equal(r.activeCount,0);assert.deepEqual(pose(r,c.id),[0,0,0]);assert.equal(r.kineticJ(c.id),0)
})
test('stable IDs and canonical admission survive candidate order and render slot changes; no eviction',()=>{
  const a=createVegetationReaction({capacity:2}),b=createVegetationReaction({capacity:2})
  const c=[contact('patch:9:row:300'),contact('patch:1:row:5'),contact('patch:2:row:7')]
  for(let t=1;t<=10;t++){advance(a,t,true,c);advance(b,t,true,[c[2],c[0],c[1]])}
  for(const k of c)assert.deepEqual(pose(a,k.id),pose(b,k.id))
  assert.ok(pose(a,c[1].id)[0]>0&&pose(a,c[2].id)[0]>0);assert.deepEqual(pose(a,c[0].id),[0,0,0])
  advance(a,11,true,[contact('aaa')]);assert.equal(a.activeCount,2);assert.deepEqual(pose(a,'aaa'),[0,0,0])
  assert.throws(()=>a.begin(12,true,[c[1],c[1]]),RangeError);assert.equal(a.tick,11)
  assert.throws(()=>a.begin(12,true,[contact(c[1].id,'tree')]),RangeError)
  advance(a,12,true,[c[1]]);assert.equal(a.tick,12)
})
test('one impact apportions actual energy among admitted plants even with existing motion; replay or conflict cannot mutate',()=>{
  const r=createVegetationReaction(),plants=[contact('a','grass',.3),contact('b','bush',.7)]
  const kinetic=()=>r.kineticJ('a')+r.kineticJ('b')
  r.begin(1)
  const s=packet('hit',1,.001),receipt=r.impact(s,.001,plants)
  assert.equal(receipt.status,'committed');assert.equal(receipt.accepted,2);assert.ok(Math.abs(r.kineticJ('a')-.0003)<1e-12);assert.ok(Math.abs(r.kineticJ('b')-.0007)<1e-12)
  assert.ok(Math.abs(kinetic()-.001)<1e-12);const before=kinetic()
  assert.equal(r.impact(s,.001,plants).reason,'duplicate')
  assert.equal(r.impact({...s,energyJ:.002},.001,plants).reason,'conflict');assert.equal(kinetic(),before)
  const next=r.impact(packet('another',1,.001),.001,[...plants].reverse())
  assert.ok(Math.abs(kinetic()-before-.001)<1e-12);assert.ok(next.appliedJ<=next.allocatedJ);assert.equal(next.appliedJ+next.unappliedJ,next.allocatedJ)
  const oppositeBefore=kinetic(), opposite=r.impact(packet('reversed',1,.0005,[-1,0,0]),.0005,plants)
  assert.ok(kinetic()-oppositeBefore<=.0005+1e-12);assert.ok(opposite.appliedJ<=opposite.allocatedJ)
  r.advance(1);assert.ok(Number.isFinite(pose(r,'a')[0])&&Number.isFinite(pose(r,'b')[0]))
  r.begin(2);assert.equal(r.impact(s,.001,plants).reason,'stale');r.advance(2)
})
test('admission, quota, unsupported, bad candidate, and no-admission receipts fail closed',()=>{
  const r=createVegetationReaction({capacity:1,receiptCapacity:2});r.begin(1)
  assert.throws(()=>r.impact(packet('bad',1),1.1,[contact('a')]),RangeError)
  assert.throws(()=>r.impact(packet('bad',1),1,[contact('a'),contact('a')]),RangeError)
  assert.equal(r.activeCount,0);assert.equal(r.receiptCount,0)
  const s=packet('empty',1),thermal={...s,eventId:'thermal',mode:'thermal',heatJ:1};delete thermal.energyJ
  assert.equal(r.impact(thermal,1,[contact('a')]).reason,'unsupported')
  assert.equal(r.impact(s,1,[]).reason,'no-admission');assert.equal(r.impact(s,1,[contact('a')]).reason,'duplicate');assert.equal(r.activeCount,0)
  const hit=r.impact(packet('full',1),1,[contact('z'),contact('a')]);assert.equal(hit.accepted,1);assert.ok(r.kineticJ('a')>0);assert.equal(r.kineticJ('z'),0)
  const before=r.kineticJ('a');assert.equal(r.impact(packet('quota',1),1,[contact('a')]).reason,'quota');assert.equal(r.kineticJ('a'),before);r.advance(1)
})
test('huge sustained impulses saturate without exceeding effective spring bounds, recover, reset and dispose',()=>{
  const r=createVegetationReaction();assert.equal(r.stateBytes,21760)
  const p=vegetationProfiles.tree;assert.ok(Object.isFrozen(p));assert.equal(p.stiffnessNpm,p.massKg*p.attackRate*p.recoveryRate);assert.equal(p.dampingNsPm,p.massKg*(p.attackRate+p.recoveryRate))
  for(let t=1;t<=120;t++){
    r.begin(t,true,[contact('tree-1','tree',1,[0,-1,0])]);const receipt=r.impact(packet('big-'+t,t,1e9,[.6,0,.8]),1e9,[contact('tree-1','tree')])
    assert.equal(receipt.status,'committed');assert.ok(receipt.appliedJ<=receipt.allocatedJ);r.advance(t)
    assert.ok(Math.hypot(...pose(r,'tree-1'))<=p.maxDeflectionM+1e-12);assert.ok(r.kineticJ('tree-1')<=.5*p.massKg*p.maxSpeedMps**2+1e-12)
  }
  for(let t=121;t<=480;t++)advance(r,t)
  assert.deepEqual(pose(r,'tree-1'),[0,0,0]);assert.equal(r.activeCount,0);assert.equal(r.receiptCount,120)
  r.reset(500);assert.equal(r.tick,500);assert.equal(r.receiptCount,0);assert.throws(()=>r.begin(502),RangeError)
  advance(r,501,true,[contact('x')]);assert.equal(r.activeCount,1);r.dispose();r.dispose();assert.equal(r.activeCount,0);assert.equal(r.disposed,true);assert.throws(()=>r.begin(502),RangeError)
})
test('validated profiles, fixed tick contract and caller-owned output',()=>{
  assert.throws(()=>createVegetationReaction({capacity:257}),RangeError)
  assert.throws(()=>createVegetationReaction({profiles:{...vegetationProfiles,grass:{...vegetationProfiles.grass,attackRate:1}}}),RangeError)
  assert.throws(()=>createVegetationReaction({profiles:{}}),RangeError)
  const r=createVegetationReaction({initialTick:20});assert.throws(()=>r.begin(1),RangeError)
  r.begin(21,true,[contact('b','bush',1,[0,0,1])]);assert.throws(()=>r.begin(22),RangeError);assert.throws(()=>r.advance(22),RangeError);r.advance(21)
  const scratch=new Float32Array([7,7,7,7,7]);assert.equal(r.sample('b',scratch,1),true);assert.equal(scratch[0],7);assert.equal(scratch[4],7);assert.ok(scratch[3]>0)
  assert.equal(r.sample('absent',scratch,1),false);assert.deepEqual([...scratch],[7,0,0,0,7])
})
test('subnormal allocations, direction tolerance and impulse provenance remain finite',()=>{
  const r=createVegetationReaction();r.begin(1)
  const tiny=r.impact(packet('tiny',1,Number.MIN_VALUE),Number.MIN_VALUE,[contact('x','tree')])
  assert.ok(Number.isFinite(tiny.appliedJ));assert.ok(Number.isFinite(r.kineticJ('x')))
  const s=packet('bounded',1,1,[1.0000005,0,0]);delete s.energyJ;s.massKg=1;s.impulseNs=.1
  const b=r.impact(s,.004,[contact('g','grass',1)])
  assert.ok(b.appliedJ<=.004 && r.kineticJ('g')<=.004+1e-12);r.advance(1)
})
test('an infinitesimal opposite-energy packet cannot reverse an already moving plant',()=>{
  const r=createVegetationReaction();const c=[contact('blade')]
  r.begin(1)
  r.impact(packet('forward',1,.006),.006,c);const k=r.kineticJ('blade')
  r.impact(packet('tiny-opposite',1,1e-20,[-1,0,0]),1e-20,c)
  assert.ok(Math.abs(k-r.kineticJ('blade'))<1e-10)
  r.advance(1);assert.ok(pose(r,'blade')[0]>0)
})
