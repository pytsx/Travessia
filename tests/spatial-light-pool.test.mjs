import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {defineSpatialLightBudget,spatialPointLightCount,createSpatialPointLightPool} from '../engine/src/local-lights.js'
import {ownSceneLease,dispose} from '@travessia/engine/graphics'
const positions=[[-4.6,3.530263257,-38],[-4.6,2.833076298,27],[-4.6,2.973213621,38],[4.6,3.507059177,-38],[4.6,3.981904769,-20],[4.6,3.148267126,7],[4.6,2.736080619,27],[4.6,3.176483142,38]]
const fixture=()=>positions.map(([x,y,z])=>({x,y,z,intensity:13.1}))
const budget=defineSpatialLightBudget({low:4,high:6})
const make=(scene,sources,quality)=>createSpatialPointLightPool(scene,sources,{quality,budget,createLight:()=>new T.PointLight(0xff6f1c,13,14,1.7),intensityFor:s=>s.intensity})
const camera=(z,x=0,back=false)=>{const c=new T.PerspectiveCamera(67,1,.045,365);c.position.set(x,1.6,z);c.lookAt(x,1.6,z+(back?6:-6));c.updateMatrixWorld(true);return c}
test('bounded generic native slots use four/six by quality, never exceed sources or budget',()=>{
 assert(Object.isFrozen(budget));assert.deepEqual([0,1,2].map(q=>spatialPointLightCount(8,q,budget)),[4,4,6])
 assert.deepEqual([0,1,2].map(q=>spatialPointLightCount(2,q,budget)),[2,2,2])
 for(const bad of [{low:7,high:8},{low:6,high:4},{fadeSeconds:0},{aperture:NaN},{high:2}, {extra:true}])assert.throws(()=>defineSpatialLightBudget(bad))
 for(const q of [0,1,2])for(const count of [0,1,3,8,64]){
  const scene=new T.Scene(),sources=Array.from({length:count},(_,i)=>({x:i%8,y:2,z:i*5,intensity:12})),pool=make(scene,sources,q)
  pool.update(camera(0),1/60);assert.equal(pool.lights.length,Math.min(count,q===2?6:4))
  assert.equal(scene.children.length,pool.count);assert(pool.lights.every(l=>l.isPointLight&&!l.castShadow&&l.distance===14))
  pool.dispose();pool.dispose();assert.equal(scene.children.length,0)
 }
})
test('actual Selva source path keeps four/six unique stable slots, no positional pop and one fade',()=>{
 for(const quality of [1,2]){
  const sources=fixture(),scene=new T.Scene(),pool=make(scene,sources,quality),expected=quality===2?6:4
  let previous=null,switches=0,fade=0
  for(let i=0;i<=920;i++){
   const z=38-76*(i<=460?i/460:(920-i)/460),c=camera(z,0,i>460)
   // Smoke is allowed to mutate original array order; the pool copied stable
   // source identity before sorting and must still illuminate correct source.
   if(i%7===0)sources.reverse()
   pool.update(c,1/60)
   const rows=pool.receipt(),authored=fixture()
   assert.equal(rows.length,expected);assert.equal(new Set(rows.map(r=>r.id)).size,expected)
   assert(rows.every(r=>r.gain>=0&&r.gain<=1));assert(rows.filter(r=>r.gain<1).length<=1);assert(rows.filter(r=>r.retire).length<=1)
   for(const r of rows){const s=authored[r.id];assert.deepEqual(r.position,[s.x,s.y,s.z]);assert(Math.abs(r.intensity-s.intensity*r.gain)<1e-10)}
   if(previous)for(let j=0;j<rows.length;j++)if(rows[j].id!==previous[j].id){switches++;assert.equal(rows[j].gain,0);assert(previous[j].gain<.05);assert.equal(pool.lights[j].intensity,0)}
   fade+=rows.filter(r=>r.gain<1).length;previous=rows
  }
  assert(switches>0&&fade>0)
  const final=pool.receipt();pool.update(camera(-38),0);assert.deepEqual(pool.receipt().map(r=>r.id),final.map(r=>r.id))
  pool.dispose()
 }
})
test('scene lease disposes native slots and shadow ownership once, no cross-chapter carryover',()=>{
 const a=new T.Scene(),b=new T.Scene(),sources=fixture(),one=make(a,sources,2),two=make(b,sources.slice(0,3),1)
 let freed=0,shadows=0
 for(const l of [...one.lights,...two.lights]){const lightDispose=l.dispose.bind(l),shadowDispose=l.shadow.dispose.bind(l.shadow);l.dispose=()=>{freed++;lightDispose()};l.shadow.dispose=()=>{shadows++;shadowDispose()}}
 for(const [scene,pool] of [[a,one],[b,two]])ownSceneLease(scene,[pool,...pool.lights,...pool.lights.map(l=>l.shadow)],()=>pool.dispose())
 one.update(camera(38),.016);two.update(camera(-38),.016)
 dispose(a);assert.equal(a.children.length,0);assert.equal(freed,6);assert.equal(shadows,6);assert.equal(b.children.length,3)
 assert.throws(()=>one.update(camera(0),.016),/disposed/)
 two.update(camera(0),.016);dispose(b);assert.equal(freed,9);assert.equal(shadows,9);assert.equal(b.children.length,0)
})
