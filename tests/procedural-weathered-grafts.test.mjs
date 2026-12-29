import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {Vector3,Triangle,Box3,Ray} from 'three'
import {generateProceduralTree,proceduralTreeVariants,barkPlateAtTriangle} from '../engine/src/procedural-trees.js'
import {vegetationPartGeometry} from '../engine/src/vegetation-catalogue.js'
const approved={
 forest_oak_young:'47b1f951649df3545758ffe883a8d67803ceeb360989483663ee6c8905d3dace',
 forest_oak_crooked:'520425cc1f813d6bc26d02d1bc7f38266958b39ff3028cceeb8e319968f94214',
 forest_oak_mature:'ef75cd393f34d7ec192df24124398f803e280c1446c9a5e0bf0cf307508ead6d',
 forest_oak_spreading:'492ba350f0377c6e84117a3ecdf7b61ace5727bbc4e627dac03cc68781d31d3c'
},primary=[8,9,9,10]
for(const [n,[id,recipe]] of Object.entries(proceduralTreeVariants).entries())test('weathered graft actual authored geometry '+id,()=>{
 const a=generateProceduralTree(recipe,{directional:true,woodStyle:'plated'}),options={directional:true,woodStyle:'weathered'},b=generateProceduralTree(recipe,options)
 assert.equal(createHash('sha256').update(JSON.stringify(a)).digest('hex'),approved[id])
 assert.deepEqual(b,generateProceduralTree(recipe,options));assert.deepEqual(b.leaf,a.leaf);assert.deepEqual(b.sectors,a.sectors)
 const wood=b.wood[0],[data,indices,profile]=wood,grafts=profile.grafts,bark=profile.bark
 assert.equal(grafts.rows.length,primary[n]);assert.ok(grafts.bridgeTriangles>=primary[n]*16);assert.deepEqual(grafts.failed,[]);assert.ok(grafts.rows.every(r=>r.collar===1&&r.maxEdge<=3*r.r&&r.boundary.length===8&&r.ring.length===8))
 assert.ok(indices.length<=a.wood[0][1].length*1.02)
 assert.equal(profile.barkExposure.length,data.length/5)
 const vertices=Array.from({length:data.length/5},(_,i)=>new Vector3(...data.slice(i*5,i*5+3))),keys=vertices.map(v=>v.toArray().map(x=>Math.round(x*1e7)).join(','))
 const incidence=new Map(),bridgeEdges=new Set()
 function edge(a,b){const x=keys[a],y=keys[b];return [x<y?x+'|'+y:y+'|'+x,x<y?1:-1]}
 for(let i=0;i<3*bark.substrateTriangles;i+=3){const t=indices.slice(i,i+3);assert.ok(new Triangle(...t.map(j=>vertices[j])).getArea()>1e-10)
  for(let j=0;j<3;j++){const [key,sign]=edge(t[j],t[(j+1)%3]),count=incidence.get(key)??[0,0];count[0]++;count[1]+=sign;incidence.set(key,count);if(i/3>=grafts.bridgeStart)bridgeEdges.add(key)}
 }
 for(const key of bridgeEdges)assert.deepEqual(incidence.get(key),[2,0])
 // Independent final-substrate oracle. Check every bridge triangle against
 // every surviving non-adjacent substrate triangle, including other limbs.
 const tris=Array.from({length:bark.substrateTriangles},(_,i)=>{const p=indices.slice(i*3,i*3+3).map(j=>vertices[j]);return {p,box:new Box3().setFromPoints(p)}}),ray=new Ray(),hit=new Vector3(),dir=new Vector3()
 function crosses(a,b){
  if(!a.box.intersectsBox(b.box))return false
  if(a.p.filter(p=>b.p.some(q=>p.distanceToSquared(q)<1e-14)).length>=2)return false
  for(const [u,v] of [[a,b],[b,a]])for(let k=0;k<3;k++){const p=u.p[k],q=u.p[(k+1)%3],len=dir.copy(q).sub(p).length();if(len<1e-7)continue;ray.set(p,dir.multiplyScalar(1/len));const x=ray.intersectTriangle(...v.p,false,hit);if(x&&x.distanceTo(p)>1e-6&&x.distanceTo(q)>1e-6&&x.distanceTo(p)<len-1e-6)return true}
  return false
 }
 for(let i=grafts.bridgeStart;i<bark.substrateTriangles;i++)for(let j=0;j<i;j++)assert.equal(crosses(tris[i],tris[j]),false,id+' bridge/substrate crossing '+i+'/'+j)

 for(const plate of bark.panels){
  assert.equal(barkPlateAtTriangle(wood,plate.firstTriangle).id,plate.id)
  for(let k=plate.firstVertex;k<plate.firstVertex+plate.vertexCount;k++)assert.ok(profile.barkExposure[k]<=.38+1e-10)
 }
 for(const lod of b.wood){const e=lod[2].barkExposure;assert.ok(e.every(x=>Number.isFinite(x)&&x>=0&&x<=1));const g=vegetationPartGeometry('wood',lod);assert.equal(g.attributes.barkExposure.count,g.attributes.position.count);g.dispose()}
 for(let i=1;i<3;i++){assert.equal(a.wood[i][0].length,b.wood[i][0].length);assert.deepEqual(a.wood[i][1],b.wood[i][1]);assert.ok(b.wood[i][2].seated.every(s=>s.miss===0))}
 for(let k=0;k<profile.graftUVSeams.length;k+=2){const a=profile.graftUVSeams[k],b=profile.graftUVSeams[k+1];assert.deepEqual(data.slice(a*5,a*5+3),data.slice(b*5,b*5+3));assert.equal(profile.barkExposure[a],profile.barkExposure[b])}
})
