import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {defineSpatialLightBudget,createSpatialPointLightPool} from '../engine/src/local-lights.js'
const positions=[[-4.6,3.530263257,-38],[-4.6,2.833076298,27],[-4.6,2.973213621,38],[4.6,3.507059177,-38],[4.6,3.981904769,-20],[4.6,3.148267126,7],[4.6,2.736080619,27],[4.6,3.176483142,38]]
const source=()=>positions.map(([x,y,z])=>({x,y,z,intensity:13.1}))
const budget=defineSpatialLightBudget({low:4,high:6})
const make=(scene,q)=>createSpatialPointLightPool(scene,source(),{quality:q,budget,createLight:()=>new T.PointLight(0xff6f1c,13,14,1.7),intensityFor:s=>s.intensity})
const cam=()=>new T.PerspectiveCamera(67,1,.045,365)
function fixture(q,kind){
 const scene=new T.Scene(),rootScene=new T.Scene(),rig=new T.Group(),child=cam(),eye=cam(),a=make(scene,q),b=make(rootScene,q);
 if(kind==='inside')scene.add(rig)
 rig.add(child)
 // Equivalent world poses: independent root reference set explicitly.
 function pose(z,yaw,x=0){
  rig.position.set(x,1.6,z);rig.rotation.y=yaw;
  child.position.set(0,0,0);child.rotation.set(0,0,0)
  // Deliberately no matrix update on child or parents; actual renderer may
  // not have traversed the rig yet. Reference camera has same world pose.
  eye.position.set(x,1.6,z);eye.rotation.set(0,yaw,0);eye.updateMatrixWorld(true)
 }
 function step(dt){
  a.update(child,dt);b.update(eye,dt)
  const p=a.receipt(),r=b.receipt()
  assert.deepEqual(p,r,'same world eye must select/fade same actual PointLights')
  assert.equal(a.lights.length,q===2?6:4)
  assert.equal(new Set(p.map(s=>s.id)).size,p.length)
  assert.equal(a.lights.reduce((n,l)=>n+Number(l.isPointLight),0),p.length)
  return p
 }
 return {pose,step,a,b,rig,child,eye,close(){a.dispose();b.dispose()}}
}
for(const kind of ['inside','external'])for(const q of [1,2])test('parented '+kind+' camera matches native World-eye slots Q'+q+' across translation/rotation without pre-updating rig',()=>{
 const f=fixture(q,kind)
 try {
  f.pose(38,0);const first=f.step(1/60)
  let switches=0,prev=first
  for(let i=1;i<=360;i++){
   f.pose(38-76*i/360,i<180?0:Math.PI,Math.sin(i*.02)*2)
   const now=f.step(1/60)
   for(let j=0;j<now.length;j++)if(now[j].id!==prev[j].id){switches++;assert.equal(now[j].gain,0)}
   prev=now
  }
  assert(switches>0)
 }finally{f.close()}
})
test('rig/child compensation leaves exact light selection unchanged, root camera avoids ancestor update',()=>{
 const f=fixture(1,'inside')
 try{
  f.pose(38,0);const initial=f.step(0)
  f.rig.position.z=45;f.child.position.z=-7
  let rootUpdates=0
  const update=f.eye.updateWorldMatrix.bind(f.eye)
  f.eye.updateWorldMatrix=(...args)=>{rootUpdates++;return update(...args)}
  for(let i=0;i<80;i++)assert.deepEqual(f.step(1/60),initial)
  assert.equal(rootUpdates,0)
 }finally{f.close()}
})
