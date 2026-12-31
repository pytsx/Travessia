import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3,Vector2,Ray,Box3} from 'three'
import {generateProceduralTree,proceduralTreeVariants,barkPlateAtTriangle} from '@travessia/engine/procedural-trees'
import {vegetationPartGeometry} from '@travessia/engine/vegetation-catalogue'
const options={directional:true,woodStyle:'weathered',articulated:true,barkUV:'metric',barkJunction:'fillet',rootGrounding:true,rootUnion:true,barkPeel:'natural',rootChart:'continuous'}
function det(g,k){
 const uv=[0,1,2].map(i=>new Vector2().fromBufferAttribute(g.attributes.uv,g.index.getX(k*3+i))),x=uv[1].clone().sub(uv[0]),y=uv[2].clone().sub(uv[0]);return x.x*y.y-x.y*y.x
}
function tuple(attr,id){return Array.from(attr.array.subarray(id*attr.itemSize,(id+1)*attr.itemSize))}
test('metric rim ribbon repairs every zero-area UV without changing any physical triangle, top UV or pose',()=>{
 for(const [id,r] of Object.entries(proceduralTreeVariants)){
  const a=generateProceduralTree(r,options),b=generateProceduralTree(r,{...options,barkRim:true})
  const [d,i,p]=b.wood[0],{barkRimChart,...meta}=p
  assert.equal(barkRimChart,true);assert.deepEqual([d,i,meta],a.wood[0]);assert.deepEqual(b.wood.slice(1),a.wood.slice(1));assert.deepEqual(a.stats,b.stats)
  const A=vegetationPartGeometry('wood',a.wood[0]),B=vegetationPartGeometry('wood',b.wood[0])
  try{
   assert.equal(A.index.count,B.index.count);assert.deepEqual(Object.keys(A.attributes),Object.keys(B.attributes))
   const rim=new Set()
   for(const panel of p.bark.panels)for(let k=panel.firstTriangle+panel.topTriangleCount;k<panel.firstTriangle+panel.triangleCount;k++)rim.add(k)
   let repaired=0
   for(let k=0;k<A.index.count/3;k++){
    if(rim.has(k)){assert.ok(det(A,k)===0);assert.ok(det(B,k)<-1e-10);repaired++}
    for(let j=0;j<3;j++){
     const x=A.index.getX(k*3+j),y=B.index.getX(k*3+j)
     for(const name of Object.keys(A.attributes)){
      if(rim.has(k)&&['uv','normal','barkExposure'].includes(name))continue
      assert.deepEqual(tuple(A.attributes[name],x),tuple(B.attributes[name],y))
     }
     if(rim.has(k))assert.ok(Math.abs(new Vector3().fromBufferAttribute(B.attributes.normal,y).length()-1)<1e-5)
    }
   }
   const expected=p.bark.panels.reduce((sum,panel)=>sum+panel.rim.length+2,0)
   assert.equal(B.attributes.position.count-A.attributes.position.count,expected)
   console.log('rim ribbon',id,{repaired,oldVertices:A.attributes.position.count,newVertices:B.attributes.position.count,duplicates:expected,triangles:A.index.count/3})
  }finally{A.dispose();B.dispose()}
 }
})
function crossings(model){
 const [d,inds,{bark}]=model.wood[0],read=i=>new Vector3().fromArray(d,i*5),out=new Set(),temp=new Vector3(),ray=new Ray()
 const panels=bark.panels.map(p=>{const tris=[],box=new Box3();for(let k=p.firstTriangle;k<p.firstTriangle+p.triangleCount;k++){const points=inds.slice(k*3,k*3+3).map(read),bounds=new Box3().setFromPoints(points);tris.push({points,bounds});box.union(bounds)}return {p,box,tris}})
 function segment(a,b,t){const dir=b.clone().sub(a),l=dir.length();if(l<1e-8)return false;ray.set(a,dir.divideScalar(l));const hit=ray.intersectTriangle(...t,false,temp);if(!hit)return false;const dist=a.distanceTo(hit);return dist>1e-7&&dist<l-1e-7}
 function intersect(a,b){for(let k=0;k<3;k++)if(segment(a[k],a[(k+1)%3],b)||segment(b[k],b[(k+1)%3],a))return true;return false}
 for(let i=0;i<panels.length;i++)for(let j=i+1;j<panels.length;j++){const a=panels[i],b=panels[j];if(!a.box.intersectsBox(b.box))continue;pair:for(const x of a.tris)for(const y of b.tris)if(x.bounds.intersectsBox(y.bounds)&&intersect(x.points,y.points)){out.add(a.p.id+'|'+b.p.id);break pair}}
 return out
}
const perimeter=p=>p.reduce((sum,v,j)=>{const q=p[(j+1)%p.length];return sum+Math.hypot(v[0]-q[0],v[1]-q[1])},0)
test('selective same-field contour refinement increases irregularity without changing IDs, base or distant topology',()=>{
 for(const [id,r] of Object.entries(proceduralTreeVariants)){
  const a=generateProceduralTree(r,options),b=generateProceduralTree(r,{...options,barkRim:true,barkEdge:true}),[da,ia,pa]=a.wood[0],[db,ib,pb]=b.wood[0],old=pa.bark,next=pb.bark
  assert.deepEqual(a.leaf,b.leaf);assert.deepEqual(a.sectors,b.sectors);assert.deepEqual(a.articulation,b.articulation);assert.equal(a.radius,b.radius);assert.equal(a.height,b.height)
  assert.equal(old.substrateVertices,next.substrateVertices);assert.deepEqual(da.slice(0,old.substrateVertices*5),db.slice(0,next.substrateVertices*5))
  assert.equal(old.substrateTriangles,next.substrateTriangles);assert.deepEqual(ia.slice(0,old.substrateTriangles*3),ib.slice(0,next.substrateTriangles*3))
  assert.deepEqual(old.panels.map(p=>p.id),next.panels.map(p=>p.id))
  const before=crossings(a),after=crossings(b);assert.deepEqual([...after].filter(x=>!before.has(x)),[])
  let refined=0,perimeterGain=0
  for(let j=0;j<next.panels.length;j++){
   const p=next.panels[j],q=old.panels[j]
   assert.equal(barkPlateAtTriangle(b.wood[0],p.firstTriangle).id,p.id);assert.equal(barkPlateAtTriangle(b.wood[0],p.firstTriangle+p.triangleCount-1).id,p.id)
   if(p.outline.length>q.outline.length){refined++;perimeterGain+=perimeter(p.outline)-perimeter(q.outline)}
  }
  assert.ok(refined>0&&perimeterGain>0);assert.ok(next.edgeExtraTriangles>0&&next.edgeExtraTriangles<=144)
  assert.equal(b.stats.triangles[0]-a.stats.triangles[0],next.edgeExtraTriangles)
  for(let lod=1;lod<=2;lod++){assert.deepEqual(a.wood[lod][1],b.wood[lod][1]);assert.equal(a.wood[lod][0].length,b.wood[lod][0].length);assert.equal(a.stats.triangles[lod],b.stats.triangles[lod])}
  const g=vegetationPartGeometry('wood',b.wood[0])
  try{
   for(const p of next.panels)for(let k=p.firstTriangle+p.topTriangleCount;k<p.firstTriangle+p.triangleCount;k++)assert.ok(det(g,k)<-1e-10)
   console.log('edge detail',id,{refined,perimeterGain,extraTriangles:next.edgeExtraTriangles,renderVertices:g.attributes.position.count,duplicates:g.userData.barkRimChart.duplicateVertices,lods:b.stats.triangles,addedCrossings:0})
  }finally{g.dispose()}
 }
})
