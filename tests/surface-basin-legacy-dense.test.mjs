import test from 'node:test'
import assert from 'node:assert/strict'
import {createSurfaceWaterBed,createSurfaceBasin,validateSurfaceBasinLedger} from '@travessia/engine/surface-basin'
const mesh={vertices:new Float32Array([0,0,0,0,0,1,1,0,0,1,0,1]),indices:new Uint32Array([0,1,2,2,1,3])}
const bed=()=>createSurfaceWaterBed({bounds:[0,1,0,1],revision:0,meshes:[mesh]})
const options=[{}, {cargoCapacityM3:.001}, {cargoCapacityM3:.001,soilEnabled:true}, {soilEnabled:true,boundaryEnabled:true}]
function seeded(opt){
 const b=createSurfaceBasin({bed:bed(),...opt}),request={revision:0,atTick:0,x:.1,z:.1,volumeM3:.001}
 if(opt.boundaryEnabled)b.stageBoundary({...request,id:'dep',kind:'deposit'}).commit()
 else if(opt.cargoCapacityM3){
  b.stageCargo({...request,id:'src',kind:'source'}).commit()
  b.stageCargo({...request,id:'dep',kind:'deposit'}).commit()
 }else b.pour({...request,id:'src'})
 return b
}
test('legacy v1–4 dry slot holes and inherited entries cannot admit a non-finite native water ledger',()=>{
 for(let i=0;i<options.length;i++){
  const opt=options[i],b=seeded(opt),cp=b.checkpoint(),raw=JSON.stringify(cp)
  assert.equal(cp.version,i+1);assert.deepEqual(cp.volumes,[.001,0])
  assert.equal(validateSurfaceBasinLedger(cp,opt),true)
  assert.equal(JSON.stringify(createSurfaceBasin({bed:bed(),...opt,checkpoint:cp}).checkpoint()),raw)
  for(const corrupt of [
   s=>delete s.volumes[1],s=>delete s.volumes[0],
   s=>s.volumes[1]=NaN,s=>s.volumes[1]=Infinity,
   s=>{const proto=Object.create(Array.prototype);proto[1]=0;delete s.volumes[1];Object.setPrototypeOf(s.volumes,proto)},
   s=>s.volumes[1]=.0001,
  ]){
   const bad=structuredClone(cp);corrupt(bad)
   assert.throws(()=>validateSurfaceBasinLedger(bad,opt),/checkpoint/)
   assert.throws(()=>createSurfaceBasin({bed:bed(),...opt,checkpoint:bad}),/checkpoint/)
   assert.equal(JSON.stringify(b.checkpoint()),raw)
  }
  if(opt.boundaryEnabled||opt.cargoCapacityM3){
   const req={id:'take',kind:'collect',revision:0,atTick:0,x:.1,z:.1,volumeM3:.0002}
   const stage=(opt.boundaryEnabled?b.stageBoundary:b.stageCargo)(req)
   assert.equal(stage.status,'ready');stage.commit();assert.notEqual(JSON.stringify(b.checkpoint()),raw);stage.rollback()
   assert.equal(JSON.stringify(b.checkpoint()),raw)
  }
  const restored=createSurfaceBasin({bed:bed(),...opt,checkpoint:cp})
  if(opt.soilEnabled)restored.step(6,[]);else restored.step(6)
  assert.ok(Math.abs(restored.accounting.freeM3-.001)<1e-9)
 }
})
