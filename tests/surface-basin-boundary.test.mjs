import test from 'node:test'
import assert from 'node:assert/strict'
import {createSurfaceWaterBed,createSurfaceBasin,validateSurfaceBasinLedger} from '@travessia/engine/surface-basin'
const near=(a,b,e=1e-10)=>assert(Math.abs(a-b)<=e,`${a} != ${b}`)
const mesh=tris=>({vertices:Float64Array.from(tris.flat(2)),indices:Uint32Array.from({length:tris.length*3},(_,i)=>i)})
const terrain=(offset=0,revision=0)=>createSurfaceWaterBed({bounds:[offset,offset+1,0,1],revision,meshes:[mesh([[[offset,0,0],[offset,0,1],[offset+1,0,0]],[[offset+1,0,0],[offset,0,1],[offset+1,0,1]]])]})
const open=(bed,checkpoint=null)=>createSurfaceBasin({bed,checkpoint,soilEnabled:true,boundaryEnabled:true})
const transfer=(b,kind,id,amount,x=.2,extra={})=>b.stageBoundary({kind,id,revision:b.stats.revision,atTick:b.tick,x,z:.2,volumeM3:amount,...extra})
const root={id:'bed-B',capacityM3:.004,roomM3:.003,bounds:[10,11,0,1],infiltrationMPerSecond:.0001,evaporationM3PerSecond:0,drainageM3PerSecond:0,uptakeM3PerSecond:0}
function balanced(b){const s=b.stats;near(s.volumeM3+s.soilM3+s.evaporatedM3+s.surfaceEvaporatedM3+s.drainedM3+s.uptakeM3,s.localAccountedM3);near(s.localAccountedM3+s.exportedM3,s.importedM3);assert(!Object.hasOwn(s,'cargoM3'));assert(!Object.hasOwn(s,'sourceM3'))}
test('local boundary exchange uses one existing geometry transaction, no local source or portable custody',()=>{
 const bedA=terrain(),bedB=terrain(10),a=open(bedA),b=open(bedB)
 assert.throws(()=>a.pour({id:'forged',revision:0,atTick:0,x:.2,z:.2,volumeM3:.01}),/pour receipt/)
 assert.throws(()=>a.stageCargo({kind:'source',id:'forged',revision:0,atTick:0,x:.2,z:.2,volumeM3:.01}),/cargo request/)
 assert.throws(()=>transfer(a,'source','forged',.01),/cargo request/)
 // A caller owns one finite portable volume; local exchange receipts do
 // not create additional external sources when that volume crosses domains.
 let cargo=.01
 const drop=transfer(a,'deposit','water-1',cargo).commit();cargo-=drop.amountM3
 near(cargo,0);near(a.stats.importedM3,.01);assert.equal(a.sourceM3,0);balanced(a)
 const old=a.checkpoint(),take=transfer(a,'collect','water-2',.004)
 assert.equal(take.status,'ready')
 const result=take.commit();near(result.amountM3,.004);cargo+=result.amountM3;balanced(a)
 assert(take.rollback());cargo-=result.amountM3;assert.deepEqual(a.checkpoint(),old)
 const taken=transfer(a,'collect','water-2',.004).commit();cargo+=taken.amountM3
 const toSoil=transfer(b,'irrigate','water-3',cargo,10.2,{receiver:root}).commit();cargo-=toSoil.amountM3
 near(toSoil.amountM3,.003);near(cargo,.001);near(b.soilAt(root.id),.003);balanced(a);balanced(b)
 assert.equal(transfer(b,'irrigate','saturated',cargo,10.2,{receiver:root}).status,'saturated')
 assert.equal(transfer(a,'collect','water-2',.001).status,'duplicate')
 const toPond=transfer(b,'deposit','water-4',cargo,10.2).commit();cargo-=toPond.amountM3
 near(cargo,0);near(a.stats.localAccountedM3+b.stats.localAccountedM3+cargo,.01)
 for(let tick=6;tick<=60;tick+=6){a.step(tick,[],.000001);b.step(tick,[root],.000001);balanced(a);balanced(b);near(a.stats.localAccountedM3+b.stats.localAccountedM3+cargo,.01)}
 const aSave=a.checkpoint(),bSave=b.checkpoint();assert.equal(aSave.version,4);assert.equal(bSave.version,4)
 assert.equal(validateSurfaceBasinLedger(aSave,{soilEnabled:true,boundaryEnabled:true}),true)
 assert.deepEqual(open(bedA,aSave).checkpoint(),aSave);assert.deepEqual(open(bedB,bSave).checkpoint(),bSave)
 assert.throws(()=>createSurfaceBasin({bed:bedA,checkpoint:aSave,soilEnabled:true,cargoCapacityM3:.01}),/checkpoint/)
 for(const change of [s=>s.exportedM3+=.001,s=>s.boundaryReceipts[1][2]+=.001,s=>s.boundaryReceipts.push([...s.boundaryReceipts[0]]),s=>s.receipts.pop()]){
  const corrupt=structuredClone(aSave);change(corrupt);assert.throws(()=>open(bedA,corrupt),/checkpoint|receipt|conservation/)
 }
 const badSoil=structuredClone(bSave);badSoil.boundaryReceipts[0][7]='absent'
 assert.throws(()=>open(bedB,badSoil),/soil/)
})
test('local boundary tracks independent terrain revisions and rejects stale/overlapping stage without mass loss',()=>{
 const bed=terrain(),a=open(bed)
 transfer(a,'deposit','op-1',.01).commit();const before=a.checkpoint()
 const stale=transfer(a,'collect','op-2',.005)
 const replacement=terrain(0,1),rebase=a.stageRebase(replacement,{revision:0});rebase.commit()
 assert.throws(()=>stale.commit(),/stale cargo/)
 assert(rebase.rollback());assert.deepEqual(a.checkpoint(),before)
 assert.equal(transfer(a,'deposit','outside',.001,2).status,'outside')
 assert.equal(transfer(a,'collect','dry',.001,.9,{z:.9}).status,'dry')
 balanced(a)
})
