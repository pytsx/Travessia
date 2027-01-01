
import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import * as T from '@travessia/engine/three'
import {blank,validate,makeWorld} from '../studio/world.js'
import {environmentDefaults} from '../studio/environment.js'
import {territory} from '../engine/src/territorial-intent.js'
import {mountLivingLandscape} from '../studio/living-landscape.js'

const stroke=points=>({kind:'river',points,radius:4,strength:1,softness:.4,erase:false}),main=stroke([[-29,-6],[2,-8],[22,-4]])
const access={version:1,mode:'kcc-traverse-v1',points:[[0,7],[0,-14]],halfWidthM:4.5}
const hydraulics={version:1,mode:'section-flow-v1',apronM:1,outlet:'boundary-or-confluence-v1',maxExcavationM3:751.9125,maxWetAreaM2:500,maxWaterCapacityM3:250}
const fixture=(kind)=>{
 const flat=kind==='confluence',seed=flat?42:2027
 return {...blank(),seed,relief:flat?'flat':'hills',amplitude:flat?0:1,environment:{...environmentDefaults,mode:'outdoor',surface:'procedural'},
  ecology:{...territory(seed),strokes:flat?[main,stroke([[20,20],[14,1],[12,-5]])]:[main],...(kind==='legacy'?{}:{hydraulics:flat?{...hydraulics,maxExcavationM3:2000,maxWetAreaM2:2000,maxWaterCapacityM3:1000}:{...hydraulics,access}})}}
}
const world=k=>makeWorld(validate(fixture(k))).field
function digest(f){const h=createHash('sha256'),r=f.ecology.river;for(const a of [f.heights,r.surface,Uint32Array.from(r.triangles)])h.update(Buffer.from(a.buffer,a.byteOffset,a.byteLength));h.update(JSON.stringify(r.courses));return h.digest('hex')}
test('the final native geometry, wet capacity and ordinary legacy queries are unchanged',()=>{
 const legacy=world('legacy'),hill=world('hill'),confluence=world('confluence')
 assert.equal(digest(legacy),'8d8ad74f9a6375355b5d1be1d62ae217de8d6949fdcf99c5b626fe629bfb0a3f')
 assert.equal(digest(hill),'e6c12f56aa61d179a56ea6152095bebba07f61fd4dbdc4b48ee8d7700aa912a7')
 assert.equal(digest(confluence),'e5e7c522843dece593ef5018415531f2e921d587897baea16a75cfd40d797c98')
 assert.equal(hill.ecology.river.certificate.wetAreaM2,396.91264161393286)
 assert.equal(hill.ecology.river.certificate.waterCapacityM3,167.45767167381078)
 const r=legacy.ecology.river,rows=[]
 for(const wetness of [0,.5,1]){r.setStage(wetness);for(let z=-15;z<=5;z+=.75)for(let x=-31;x<=31;x+=1.2)rows.push(r.sample(x,z),r.drift({x,z,y:0},0,1/60))}
 assert.equal(createHash('sha256').update(JSON.stringify(rows)).digest('hex'),'afad204db2347ad34767728f46c15dd098566fb121d1bd03aa1e5f8b97470141')
})
test('official mounted living-landscape mesh receives the same native flow on wet and dry companion vertices',()=>{
 for(const kind of ['hill','confluence']){
  const f=world(kind),r=f.ecology.river,scene=new T.Scene()
  // Mount the actual channel. No vegetation update is needed to read its
  // allocated native Three.js attributes and indices.
  const mount=mountLivingLandscape(scene,f,null,{value:0},null)
  try{
   const mesh=scene.getObjectByName('Ambiente').children[0],geo=mesh.geometry,pos=geo.getAttribute('position'),v=geo.getAttribute('velocity'),depth=geo.getAttribute('depth'),indices=geo.index.array,cells=new Set(),vertices=new Set(r.triangles)
   for(let i=0;i<r.triangles.length;i+=6)cells.add(r.triangles[i])
   let dryCompanions=0,wetSamples=0
   for(const [wetness,L] of [[0,-.068],[.5,0],[1,.068]]){
    r.setStage(wetness)
    for(let i=0;i<indices.length;i++){
     const p=indices[i],q=r.triangles[i],qx=q%r.n,qz=Math.floor(q/r.n),x=qx*r.step-r.edge,z=qz*r.step-r.edge,s=r.sample(x,z)
     assert.equal(pos.getX(p),x);assert.equal(pos.getY(p),r.surface[q]);assert.equal(pos.getZ(p),z)
     assert.ok(Math.abs(depth.getX(p)-(r.surface[q]-f.heights[q]))<1e-7)
     assert.ok(s,'retained native mesh vertex cannot lose its flow')
     assert.equal(s.dx,v.getX(p));assert.equal(s.dz,v.getY(p))
     const cell=Math.min(r.n-2,qz)*r.n+Math.min(r.n-2,qx)
     if(!cells.has(cell)){dryCompanions++;assert.equal(s.depth,0);assert.ok(s.baseDepth+.068<=0);assert.equal(Math.hypot(...Object.values(r.drift({x,z,y:0},0,1/60))),0)}
    }
    for(let i=0;i<indices.length;i+=3){
     const p=[indices[i],indices[i+1],indices[i+2]]
     for(const weights of [[.2,.3,.5],[.96,.02,.02],[.02,.96,.02],[.02,.02,.96]]){
      const x=p.reduce((a,q,i)=>a+pos.getX(q)*weights[i],0),z=p.reduce((a,q,i)=>a+pos.getZ(q)*weights[i],0),s=r.sample(x,z)
      assert.ok(s)
      const d=Math.max(0,p.reduce((a,q,i)=>a+depth.getX(q)*weights[i],L));assert.ok(Math.abs(d-s.depth)<1e-7)
      if(d>1e-8){wetSamples++;const vx=p.reduce((a,q,i)=>a+v.getX(q)*weights[i],0),vz=p.reduce((a,q,i)=>a+v.getY(q)*weights[i],0);assert.ok(Math.hypot(vx-s.dx,vz-s.dz)<1e-7)}
     }
    }
   }
   assert.ok(dryCompanions>0&&wetSamples>35000)
   // No off-mesh sample is invented, even if the underlying native
   // triangle plan has finite dry potential data from before final trim.
   for(let j=0;j<r.n-1;j++)for(let i=0;i<r.n-1;i++)if(!cells.has(j*r.n+i))assert.equal(r.sample((i+.5)*r.step-r.edge,(j+.5)*r.step-r.edge),null)
   for(let q=0;q<r.n*r.n;q++)if(!vertices.has(q))assert.equal(r.sample(q%r.n*r.step-r.edge,Math.floor(q/r.n)*r.step-r.edge),null)
   console.log({kind,dryCompanions,wetSamples})
  }finally{mount.dispose()}
 }
})
