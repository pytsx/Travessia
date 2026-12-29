import test from 'node:test'
import assert from 'node:assert/strict'
import {createVoxelField} from '@travessia/engine/voxel-world'
import {createVoxelSnapshotPersistence} from '@travessia/engine/voxel-snapshot-persistence'
import {fixture,packet,terrainHash,volume,recipe} from './helpers/sdf-impact.mjs'
const lease=(id,durationTicks=2,x=-2)=>packet(id,{durationTicks,positionM:[x,2,-2]})
const same=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' vs '+b)
function advance(world){return world.advance(world.tick+1)}
const copy=s=>JSON.parse(JSON.stringify(s))

test('overlap, disjoint, identical cuts and reversed arrival have exact union, owner and marginal custody',()=>{
  for(const x of [-1.75,2,-2]){
    const snapshots=[]
    for(const reverse of [false,true]){
      const f=fixture(),one=fixture(),{world}=f
      try{
        const base=terrainHash(world),v=volume(world),h=f.height()
        const a=lease('a'),b=lease('b',4,x)
        const results=(reverse?[b,a]:[a,b]).map(p=>f.hit(p))
        for(const answer of results)assert.equal(answer.status,'committed',JSON.stringify(answer))
        one.hit(b)
        const held=results.reduce((n,r)=>n+r.ledger.heldM3,0)
        same(held,v-volume(world))
        assert.ok(f.height()<h)
        assert.equal(world.activeLeases,2)
        if(x===-2)assert.equal(results[1].ledger.workJ,0)
        snapshots.push(copy(world.snapshot()))
        assert.deepEqual(advance(world),[])
        const [first]=advance(world)
        assert.equal(first.owner,'body/a')
        assert.equal(terrainHash(world),terrainHash(one.world))
        assert.equal(f.height(),one.height())
        if(x===-2)assert.deepEqual(first.dirty,[])
        assert.deepEqual(advance(world),[])
        const [last]=advance(world)
        same(held,first.ledger.depositedM3+last.ledger.depositedM3)
        assert.equal(terrainHash(world),base)
        assert.equal(f.height(),h)
        assert.equal(world.activeLeases,0)
        assert.deepEqual(world.snapshot().timeline.leases,[])
      }finally{one.dispose();f.dispose()}
    }
    assert.deepEqual(snapshots[0],snapshots[1])
  }
})
test('permanent operation consumes shared custody and cannot be erased by an earlier lease',()=>{
  const f=fixture(),ref=fixture(),{world}=f
  try{
    const base=volume(world)
    const a=f.hit(lease('a')),p=packet('permanent',{positionM:[-1.75,2,-2]})
    assert.equal(f.hit(lease('b'),{destinationM:[2,2,2]}).reason,'temporary-transfer')
    assert.equal(f.hit(packet('b',{tick:3})).reason,'stale-tick')
    const req={revision:1,mode:'fill',center:[8,4,8],radius:1,material:0,workBudget:1e6}
    assert.equal(world.edit(req).reason,'lease-conflict')
    assert.equal(world.revision,1)
    const perm=f.hit(p)
    ref.hit(p)
    assert.ok(perm.ledger.fromHeldKg>0)
    advance(world)
    const [r]=advance(world)
    same(a.ledger.heldKg,perm.ledger.fromHeldKg+r.ledger.depositedKg)
    same(base-volume(world),perm.ledger.sinkM3)
    assert.equal(terrainHash(world),terrainHash(ref.world))
    assert.equal(f.height(),ref.height())
    assert.deepEqual(world.snapshot().deltas,ref.world.snapshot().deltas)
  }finally{f.dispose();ref.dispose()}
})
test('legacy permanent brush survives an active lease and a reload; no inverse approximation',()=>{
  const f=fixture(),ref=fixture()
  let reopened
  try{
    const held=f.hit(lease('a')).ledger
    const dig={mode:'dig',center:[9,4,8],radius:1,material:0,workBudget:1e6}
    const edit=f.world.edit({...dig,revision:1})
    assert.equal(edit.status,'committed')
    ref.world.edit({...dig,revision:0})
    reopened=fixture(copy(f.world.snapshot()))
    assert.equal(terrainHash(reopened.world),terrainHash(f.world))
    advance(reopened.world)
    const [expired]=advance(reopened.world)
    for(const flow of edit.ledger.flow){
      const start=held.material===flow.material?held.heldKg:0
      const restored=expired.ledger.flow.find(r=>r.material===flow.material)?.depositedKg??0
      same(start+flow.toHeldKg,flow.fromHeldKg+restored)
      same(flow.removedKg+flow.fromHeldKg,flow.sinkKg+flow.toHeldKg)
    }
    assert.equal(terrainHash(reopened.world),terrainHash(ref.world))
  }finally{f.dispose();ref.dispose();reopened?.dispose()}
})
test('blocked expiration retries on a simulation tick, survives reopening, and rolls back a partial native failure',()=>{
  const f=fixture()
  let g
  try{
    const h=f.height(),base=terrainHash(f.world)
    f.hit(lease('a',1))
    const opened=terrainHash(f.world)
    f.actors.push({x:-2,y:1.6,z:-2,r:.3,height:1.8})
    const [blocked]=advance(f.world)
    assert.equal(blocked.reason,'occupied-or-host-denied')
    assert.equal(terrainHash(f.world),opened)
    assert.equal(f.world.revision,1)
    const snap=copy(f.world.snapshot())
    g=fixture(snap)
    assert.equal(g.world.tick,2)
    assert.equal(g.world.activeLeases,1)
    assert.equal(terrainHash(g.world),opened)
    assert.throws(()=>g.world.advance(4),/next voxel tick/)
    g.inject(2)
    assert.throws(()=>advance(g.world),/stage refused/)
    assert.equal(g.world.activeLeases,1)
    assert.equal(terrainHash(g.world),opened)
    assert.deepEqual(g.world.snapshot().timeline.leases,snap.timeline.leases)
    assert.equal(advance(g.world)[0].status,'committed')
    assert.equal(terrainHash(g.world),base)
    assert.equal(g.height(),h)
    assert.equal(g.hit(packet('a',{tick:g.world.tick})).reason,'duplicate')
  }finally{f.dispose();g?.dispose()}
})
test('live Rapier object blocks restoration without pose correction',()=>{
  const f=fixture()
  try{
    f.hit(lease('a',1))
    f.rigid.add({id:1,shape:'ball',x:-2,y:1.8,z:-2,r:.15,height:.3,dynamic:true,solid:true})
    const pose=f.rigid.pose(1)
    assert.equal(advance(f.world)[0].reason,'occupied-or-host-denied')
    assert.deepEqual(f.rigid.pose(1),pose)
    f.rigid.removeDynamic(1)
    assert.equal(advance(f.world)[0].status,'committed')
  }finally{f.dispose()}
})
test('save before/during/after, isolated reset, stable tick conflicts, malformed deltas and reservation quota',()=>{
  const rows=new Map(),storage=()=>({getItem:k=>rows.get(k)??null,setItem:(k,v)=>rows.set(k,v),removeItem:k=>rows.delete(k)})
  const slot=key=>createVoxelSnapshotPersistence({recipe,key,storage})
  const a=slot('visit-A'),b=slot('visit-B'),f=fixture()
  let g
  try{
    a.read();b.read()
    const start=f.world.snapshot()
    assert.equal(a.write(start).status,'saved')
    assert.equal(b.write(start).status,'saved')
    const other=rows.get('visit-B')
    for(let i=0;i<8;i++)assert.equal(f.hit(lease('e'+i)).status,'committed')
    assert.equal(f.hit(lease('overflow')).reason,'lease-budget')
    const snap=f.world.snapshot()
    assert.equal(a.write(snap).status,'saved')
    assert.equal(a.read().snapshot.version,2)
    advance(f.world)
    assert.equal(a.write(f.world.snapshot()).status,'saved')
    assert.equal(a.write(snap).status,'conflict')
    for(const change of [
      s=>s.timeline.seen.pop(),s=>s.timeline.leases[0].owner='body/forged',
      s=>s.timeline.leases[0].expires=1e9,s=>s.timeline.leases[0].cuts[0][1]=0,
      s=>s.timeline.leases[0].cuts[0][0]=-1,s=>s.timeline.leases[0].cuts.reverse(),
      s=>s.timeline.leases.push(s.timeline.leases[0]),s=>s.timeline.tick=-1]){
      const bad=copy(snap);change(bad)
      assert.throws(()=>createVoxelField(recipe,bad))
      assert.equal(a.import(JSON.stringify(bad)).status,'invalid')
    }
    assert.equal(advance(f.world).length,8)
    assert.equal(a.write(f.world.snapshot()).status,'saved')
    g=fixture(a.read().snapshot)
    assert.equal(g.world.activeLeases,0)
    assert.equal(g.hit(packet('e1',{tick:g.world.tick})).reason,'duplicate')
    const stale=slot('visit-A')
    stale.read()
    assert.equal(a.reset().status,'empty')
    assert.equal(stale.reset().status,'conflict')
    assert.equal(a.read().status,'empty')
    assert.equal(rows.get('visit-B'),other)
  }finally{f.dispose();g?.dispose()}
})
