import test from 'node:test'
import assert from 'node:assert/strict'
import {createSurfaceWaterBed,createSurfaceBasin,validateSurfaceBasinLedger} from '@travessia/engine/surface-basin'
const near=(a,b,e=1e-10)=>assert(Math.abs(a-b)<=e,`${a} != ${b}`)
const mesh=tris=>({vertices:Float64Array.from(tris.flat(2)),indices:Uint32Array.from({length:tris.length*3},(_,i)=>i)})
const terrain=height=>createSurfaceWaterBed({bounds:[0,2,0,1],revision:0,meshes:[mesh([[[0,height,0],[0,height,1],[2,height,0]],[[2,height,0],[0,height,1],[2,height,1]]])]})
const root={id:'crop-1',capacityM3:.001,roomM3:.0007,bounds:[0,1,0,1],infiltrationMPerSecond:.0001,
 evaporationM3PerSecond:0,drainageM3PerSecond:0,uptakeM3PerSecond:0,minTransferM3:1e-6}
const newB=(bed=terrain(0),checkpoint=null)=>createSurfaceBasin({bed,checkpoint,cargoCapacityM3:.001,soilEnabled:true})
const transfer=(b,kind,id,extra={})=>b.stageCargo({kind,id,revision:b.stats.revision,atTick:b.tick,x:.2,z:.2,volumeM3:.001,...extra})
const accounting=b=>{const s=b.stats;near(s.volumeM3+s.cargoM3+s.soilM3+s.evaporatedM3+s.surfaceEvaporatedM3+s.drainedM3+s.uptakeM3,s.sourceM3);near(s.totalM3,s.sourceM3)}
test('direct metered soil irrigation saturates, leaves custody, and rolls back / validates independently',()=>{
 const bed=terrain(0),b=newB(bed)
 assert.equal(transfer(b,'irrigate','empty',{receiver:root}).status,'empty')
 assert.equal(transfer(b,'source','source').commit().amountM3,.001)
 const before=b.checkpoint()
 const staged=transfer(b,'irrigate','to-root',{receiver:root})
 assert.equal(staged.status,'ready');near(staged.amountM3,.0007)
 const r=staged.commit();near(r.amountM3,.0007);near(r.soilM3,.0007);accounting(b)
 assert.equal(transfer(b,'irrigate','saturated',{receiver:root}).status,'saturated');assert.equal(transfer(b,'irrigate','to-root',{receiver:root}).status,'duplicate')
 near(b.cargoM3,.0003);assert(staged.rollback());assert.deepEqual(b.checkpoint(),before)
 transfer(b,'irrigate','to-root',{receiver:root}).commit()
 const cp=b.checkpoint();assert.equal(cp.version,3);assert.equal(validateSurfaceBasinLedger(cp,{soilEnabled:true,cargoCapacityM3:.001}),true)
 assert.deepEqual(newB(bed,cp).checkpoint(),cp)
 assert.throws(()=>createSurfaceBasin({bed,checkpoint:cp,cargoCapacityM3:.001}),/checkpoint/)
 for(const mutate of [s=>s.soil[0][2]+=.0001,s=>s.soil[0][4]+=.0001,s=>s.transfers.at(-1)[7]='other',s=>s.soilTick=1,s=>s.soil.push([...s.soil[0]])]){
  const bad=structuredClone(cp);mutate(bad);assert.throws(()=>newB(bed,bad),/soil|conservation/)
 }
})
test('actual wet polygon infiltration bounded by overlap, vertical lift and pore room; output mass is conserved',()=>{
 const bed=terrain(0),b=newB(bed)
 transfer(b,'source','source').commit();transfer(b,'deposit','drop').commit();accounting(b)
 const cp=b.checkpoint()
 const dry={...root,id:'not-near',bounds:[3,4,3,4]},deep={...root,id:'too-high',minWaterSurfaceY:.4},valid={...root,id:'near'}
 b.step(6,[dry,deep,valid])
 assert.equal(b.soilAt(dry.id),0);assert.equal(b.soilAt(deep.id),0);assert(b.soilAt(valid.id)>0);accounting(b)
 const first=b.soilAt(valid.id)
 assert.throws(()=>b.step(12,[valid,valid]),/soil rates/)
 assert.equal(b.tick,6);near(b.soilAt(valid.id),first);accounting(b)
 for(let tick=12;tick<=600;tick+=6)b.step(tick,[valid])
 assert(b.soilAt(valid.id)>first);assert(b.soilAt(valid.id)<=valid.roomM3+1e-10);accounting(b)
 const full=b.soilAt(valid.id),before=b.stats
 b.step(606,[{...valid,roomM3:.0001,infiltrationMPerSecond:0,evaporationM3PerSecond:.00002,uptakeM3PerSecond:.00001,drainageM3PerSecond:.00003}])
 const after=b.stats
 near(after.drainedM3-before.drainedM3,full-.0001+.000003)
 near(after.evaporatedM3,.000002);near(after.uptakeM3,.000001);near(after.soilM3,.000094);accounting(b)
 const saved=b.checkpoint(),back=newB(bed,saved);assert.deepEqual(back.checkpoint(),saved)
 back.resume(1000,bed);assert.deepEqual(back.checkpoint().volumes,saved.volumes);near(back.soilAt(valid.id),after.soilM3);accounting(back)
 // Water at a genuine wet point can be recaptured, not the soil or exits.
 const point=[.2,.2];if(back.sample(...point).depth>=.002){const r=transfer(back,'collect','recap').commit();assert(r.amountM3>0);accounting(back)}
 // Deterministic update order: equivalent receiver lists do not change the ledger.
 const a=newB(bed,cp),c=newB(bed,cp)
 a.step(6,[valid,dry]);c.step(6,[dry,valid]);assert.deepEqual(a.checkpoint(),c.checkpoint())
})
test('v2 surface/cargo checkpoint can open in opt-in soil solver without inventing water',()=>{
 const bed=terrain(0),old=createSurfaceBasin({bed,cargoCapacityM3:.001})
 transfer(old,'source','source').commit();transfer(old,'deposit','drop').commit()
 const migrated=newB(bed,old.checkpoint());assert.equal(migrated.checkpoint().version,3);assert.deepEqual(migrated.checkpoint().soil,[]);accounting(migrated)
})

test('surface evaporation removes only wetted volume and a bad local rate rolls back the entire coupled tick',()=>{
 const b=newB()
 transfer(b,'source','source').commit();transfer(b,'deposit','drop').commit()
 const before=b.checkpoint()
 assert.throws(()=>b.step(6,[root],()=>NaN),/surface evaporation/)
 assert.deepEqual(b.checkpoint(),before)
 let queried=0
 b.step(6,[root],(x,z)=>{assert(x>=0&&x<=2&&z>=0&&z<=1);queried++;return .000001})
 assert(queried>0);assert(b.stats.surfaceEvaporatedM3>0);accounting(b)
 const bad=structuredClone(b.checkpoint());bad.surfaceEvaporatedM3+=.001
 assert.throws(()=>newB(terrain(0),bad),/conservation/)
})
