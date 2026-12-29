import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {generateProceduralTree,proceduralTreeVariants} from '@travessia/engine/procedural-trees'
import {vegetationPartGeometry} from '@travessia/engine/vegetation-catalogue'

// Reconstruct native ring centers from the indexed mesh/UV seam itself.
function branches([data]){
 const result=[];let limb=null,ring=null
 for(let i=0;i<data.length;i+=5){
  if(data[i+3]===0){if(data[i+4]===0){limb=[];result.push(limb)}ring=[];limb.push(ring)}
  if(data[i+3]!==1)ring.push(new T.Vector3().fromArray(data,i))
 }
 return result.map(limb=>limb.map(ring=>({sides:ring.length,center:ring.reduce((p,v)=>p.add(v),new T.Vector3()).multiplyScalar(1/ring.length)})))
}
const segmentDistance=(point,a,b)=>{
 const ab=b.clone().sub(a),t=T.MathUtils.clamp(point.clone().sub(a).dot(ab)/ab.lengthSq(),0,1)
 return point.distanceTo(a.clone().addScaledVector(ab,t))
}
test('rounded wood changes real branch curvature, never the canopy, terminal positions, growth count or collision radius',()=>{
 for(const [id,recipe] of Object.entries(proceduralTreeVariants)){
  const legacy=generateProceduralTree(recipe,{directional:true}),rounded=generateProceduralTree(recipe,{directional:true,woodStyle:'rounded'})
  assert.deepEqual(rounded,generateProceduralTree(recipe,{directional:true,woodStyle:'rounded'}))
  assert.deepEqual(rounded.leaf,legacy.leaf);assert.deepEqual(rounded.sectors,legacy.sectors)
  for(const key of ['height','radius'])assert.equal(rounded[key],legacy[key])
  for(const key of ['branches','clumps','limbs','peakDetail'])assert.equal(rounded.stats[key],legacy.stats[key])
  assert.ok(rounded.stats.triangles[0]<=legacy.stats.triangles[0]*1.10,id)
  assert.deepEqual(rounded.stats.triangles.slice(1),legacy.stats.triangles.slice(1))
  const a=branches(legacy.wood[0]),b=branches(rounded.wood[0]);assert.equal(b.length,a.length)
  assert.equal(a[0][0].sides,10);assert.equal(b[0][0].sides,14)
  assert.equal(a[6][0].sides,6);assert.equal(b[6][0].sides,8)
  let bend=0,join=0
  for(let i=0;i<a.length;i++){
   assert.ok(a[i].at(-1).center.distanceTo(b[i].at(-1).center)<1e-10,'terminal bud moved')
   if(i<6)continue
   const center=b[i][0].center
   let closest=Infinity
   for(const prior of b.slice(0,i))for(let j=1;j<prior.length;j++)closest=Math.min(closest,segmentDistance(center,prior[j-1].center,prior[j].center))
   join=Math.max(join,closest)
   if(a[i][0].sides===6){for(const ring of b[i].slice(1,-1)){
    let d=Infinity;for(let j=1;j<a[i].length;j++)d=Math.min(d,segmentDistance(ring.center,a[i][j-1].center,a[i][j].center))
    bend=Math.max(bend,d)
   }}
  }
  assert.ok(bend>.13,'not merely more radial subdivisions')
  assert.ok(join<.035,'visible branch joins stay connected')
  for(let lod=1;lod<3;lod++)for(const [i,limb] of branches(rounded.wood[lod]).entries()){
   assert.ok(limb.at(-1).center.distanceTo(branches(legacy.wood[lod])[i].at(-1).center)<1e-10,'LOD terminal moved')
  }
  console.log(id,{near:rounded.stats.triangles[0],prior:legacy.stats.triangles[0],bend,join})
 }
})
test('UV seam has matching smooth native normals without losing the old UV/bend contract or winding',()=>{
 const recipe=proceduralTreeVariants.forest_oak_mature,model=generateProceduralTree(recipe,{woodStyle:'rounded'})
 const geo=vegetationPartGeometry('wood',model.wood[0]),normal=geo.attributes.normal,position=geo.attributes.position,uv=geo.attributes.uv,bend=geo.attributes.bend
 const a=new T.Vector3(),b=new T.Vector3()
 for(let i=0;i<model.wood[0][2].seams.length;i+=2){
  const [one,two]=model.wood[0][2].seams.slice(i,i+2)
  assert.ok(a.fromBufferAttribute(normal,one).distanceTo(b.fromBufferAttribute(normal,two))<1e-7)
  assert.ok(Math.abs(a.length()-1)<1e-6)
  assert.ok(a.fromBufferAttribute(position,one).distanceTo(b.fromBufferAttribute(position,two))<1e-7)
  assert.equal(uv.getX(one),0);assert.equal(uv.getX(two),1);assert.equal(bend.getX(one),bend.getX(two))
 }
 // The first faces on the trunk point outwards, not into the bark.
 const center=branches(model.wood[0])[0][0].center,tri=geo.index.array
 const face=new T.Vector3().fromBufferAttribute(position,tri[1]).sub(new T.Vector3().fromBufferAttribute(position,tri[0])).cross(new T.Vector3().fromBufferAttribute(position,tri[2]).sub(new T.Vector3().fromBufferAttribute(position,tri[0])))
 assert.ok(face.dot(new T.Vector3().fromBufferAttribute(position,tri[0]).sub(center))>0)
 geo.dispose()
 assert.throws(()=>generateProceduralTree(recipe,{woodStyle:'invalid'}))
})
