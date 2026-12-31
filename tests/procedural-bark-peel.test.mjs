import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3,Ray,Box3} from 'three'
import {generateProceduralTree,proceduralTreeVariants,barkPlateAtTriangle} from '@travessia/engine/procedural-trees'
import {campaignTreeModel,campaignTreeScale,campaignTreeVariants} from '../games/divina-comedia/src/campaign-tree-visual.js'
const options={directional:true,woodStyle:'weathered',articulated:true,barkUV:'metric',barkJunction:'fillet',rootGrounding:true,rootUnion:true}
const read=(a,i)=>new Vector3().fromArray(a,i*5)
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`)
function base(data,{vertices,weights}){const p=new Vector3;for(let j=0;j<3;j++)p.addScaledVector(read(data,vertices[j]),weights[j]);return p}
// Broad-phase then finite segment/triangle intersections: existing
// approximate optical outlines occasionally touch; no new pair may cross.
function plateCrossings(model){
 const [d,indices,{bark}]=model.wood[0],out=new Set(),temp=new Vector3(),ray=new Ray()
 const panels=bark.panels.map(p=>{
  const tris=[],box=new Box3()
  for(let k=p.firstTriangle;k<p.firstTriangle+p.triangleCount;k++){
   const points=indices.slice(k*3,k*3+3).map(i=>read(d,i)),bounds=new Box3().setFromPoints(points)
   tris.push({points,bounds});box.union(bounds)
  }
  return {p,box,tris}
 })
 function segment(a,b,t){
  const dir=b.clone().sub(a),len=dir.length();if(len<1e-8)return false
  ray.set(a,dir.divideScalar(len))
  const hit=ray.intersectTriangle(...t,false,temp);if(!hit)return false
  const distance=a.distanceTo(hit);return distance>1e-7&&distance<len-1e-7
 }
 function intersects(a,b){
  for(let k=0;k<3;k++)if(segment(a[k],a[(k+1)%3],b)||segment(b[k],b[(k+1)%3],a))return true
  return false
 }
 for(let i=0;i<panels.length;i++)for(let j=i+1;j<panels.length;j++){
  const a=panels[i],b=panels[j];if(!a.box.intersectsBox(b.box))continue
  pair:for(const x of a.tris)for(const y of b.tris)if(x.bounds.intersectsBox(y.bounds)&&intersects(x.points,y.points)){
   out.add(a.p.id+'|'+b.p.id);break pair
  }
 }
 return out
}
test('rare lifted bark lips preserve shell thickness, anchored majority, morphology, physical trunk and distant topology',()=>{
 for(const [id,recipe] of Object.entries(proceduralTreeVariants)){
  const a=generateProceduralTree(recipe,options),b=generateProceduralTree(recipe,{...options,barkPeel:true})
  assert.deepEqual(b,generateProceduralTree(recipe,{...options,barkPeel:true}))
  assert.deepEqual(a,generateProceduralTree(recipe,{...options,barkPeel:false}))
  for(const key of ['recipe','radius','height','leaf','sectors','stats','articulation'])assert.deepEqual(a[key],b[key])
  const [da,ia,pa]=a.wood[0],[db,ib,pb]=b.wood[0],{bark}=pb
  const beforeCross=plateCrossings(a),afterCross=plateCrossings(b)
  assert.deepEqual([...afterCross].filter(id=>!beforeCross.has(id)),[],'no new neighboring sheet intersections')
  assert.deepEqual(pa.bark,bark);assert.deepEqual(ia,ib)
  assert.deepEqual(da.slice(0,bark.substrateVertices*5),db.slice(0,bark.substrateVertices*5))
  assert.deepEqual(pa.barkExposure.slice(0,bark.substrateVertices),pb.barkExposure.slice(0,bark.substrateVertices))
  let opened=0,total=0,raisedPanels=0,maximum=0,innerWood=0
  for(const q of bark.panels){
   assert.equal(barkPlateAtTriangle(b.wood[0],q.firstTriangle),q)
   let edges=0,anchored=0
   for(const {top,bottom} of q.rim){
    const origin=base(db,q.substrate[top-q.firstVertex]),direction=read(db,top).sub(origin).normalize()
    const gap=read(db,bottom).sub(origin).dot(direction),before=read(da,bottom).sub(origin).dot(direction)
    assert.ok(before<0)
    near(read(da,top).distanceTo(read(da,bottom)),read(db,top).distanceTo(read(db,bottom)))
    for(const k of [top,bottom])assert.deepEqual(da.slice(k*5+3,k*5+5),db.slice(k*5+3,k*5+5))
    if(gap>.0005){opened++;edges++;maximum=Math.max(maximum,gap);if(pb.barkExposure[bottom]>.38)innerWood++}
    if(gap<=0)anchored++
    total++
   }
   if(edges){raisedPanels++;assert.ok(anchored>q.rim.length*.3,'each peeled sheet retains an attached end')}
  }
  assert.ok(opened>15&&opened/total<.2);assert.ok(raisedPanels>5&&raisedPanels/bark.panels.length<.6)
  assert.ok(maximum>.004&&maximum<.050);assert.ok(innerWood>0)
  const lods=[]
  for(let lod=1;lod<=2;lod++){
   const [da,ia,pa]=a.wood[lod],[db,ib,pb]=b.wood[lod]
   assert.deepEqual(ib,ia);assert.equal(db.length,da.length)
   let changed=0,max=0
   for(let k=0;k<da.length;k+=5){
    assert.equal(da[k+3],db[k+3]);assert.equal(da[k+4],db[k+4])
    const d=Math.hypot(da[k]-db[k],da[k+1]-db[k+1],da[k+2]-db[k+2])
    if(d>1e-8){changed++;max=Math.max(max,d)}
   }
   assert.ok(changed>0&&max<.050)
   lods.push({changed,max})
  }
  console.log('bark peel',id,{panels:bark.panels.length,raisedPanels,opened,total,maximum,innerWood,lods,triangles:b.stats.triangles})
 }
})
test('Divina reuses campaign model and real radius/height, without opt-in changing the original',()=>{
 for(const id of campaignTreeVariants){
  const A=campaignTreeModel(id,'directional','weathered',true,{ownerGrounding:true,barkPeel:false})
  const B=campaignTreeModel(id,'directional','weathered',true,{ownerGrounding:true,barkPeel:true})
  assert.notEqual(A,B);assert.deepEqual(campaignTreeScale(A,{r:.5,h:10}),campaignTreeScale(B,{r:.5,h:10}))
  assert.equal(A.baseRadius,B.baseRadius);assert.deepEqual(A.stats,B.stats)
  assert.deepEqual(A.wood[0][2].bark,B.wood[0][2].bark);assert.notDeepEqual(A.wood[0][0],B.wood[0][0])
 }
 assert.throws(()=>generateProceduralTree(proceduralTreeVariants.forest_oak_young,{barkPeel:true}))
})

test('natural terminal curl tapers only lifted edges and keeps every existing plate, UV, anchor and LOD index',()=>{
 for(const [id,recipe] of Object.entries(proceduralTreeVariants)){
  const baseModel=generateProceduralTree(recipe,options),v2=generateProceduralTree(recipe,{...options,barkPeel:true}),v3=generateProceduralTree(recipe,{...options,barkPeel:'natural'})
  assert.deepEqual(v3,generateProceduralTree(recipe,{...options,barkPeel:'natural'}))
  for(const key of ['recipe','radius','height','leaf','sectors','stats','articulation'])assert.deepEqual(v2[key],v3[key])
  const [a,ia,pa]=baseModel.wood[0],[b,ib,pb]=v2.wood[0],[c,ic,pc]=v3.wood[0],{bark}=pc
  assert.deepEqual(pc.bark,pb.bark);assert.deepEqual(ic,ib)
  assert.deepEqual(c.slice(0,bark.substrateVertices*5),a.slice(0,bark.substrateVertices*5))
  const before=plateCrossings(baseModel),after=plateCrossings(v3)
  assert.deepEqual([...after].filter(id=>!before.has(id)),[],'no new crossings')
  let opened=0,all=0,thinner=0,peak=0,minRatio=1,plates=0
  for(const panel of bark.panels){
   let attached=0,gaps=0
   for(const {top,bottom} of panel.rim){
    const origin=base(c,panel.substrate[top-panel.firstVertex]),direction=read(c,top).sub(origin).normalize(),gap=read(c,bottom).sub(origin).dot(direction)
    const ratio=read(c,top).distanceTo(read(c,bottom))/read(a,top).distanceTo(read(a,bottom))
    assert.ok(ratio>.63&&ratio<=1+1e-8,'thin but solid bark edge')
    if(ratio<.99){thinner++;assert.ok(ratio>0);minRatio=Math.min(minRatio,ratio)}
    if(gap>.0005){opened++;gaps++;peak=Math.max(peak,gap)}
    if(gap<=0)attached++
    for(const i of [top,bottom])assert.deepEqual(c.slice(i*5+3,i*5+5),a.slice(i*5+3,i*5+5))
    all++
   }
   if(gaps){plates++;assert.ok(attached>panel.rim.length*.3)}
  }
  for(let lod=1;lod<=2;lod++){
   assert.deepEqual(v2.wood[lod][1],v3.wood[lod][1]);assert.equal(v2.wood[lod][0].length,v3.wood[lod][0].length)
   for(let k=3;k<v2.wood[lod][0].length;k+=5)assert.deepEqual(v2.wood[lod][0].slice(k,k+2),v3.wood[lod][0].slice(k,k+2))
  }
  assert.ok(opened>12&&opened/all<.2&&plates/bark.panels.length<.6&&peak>.003&&peak<.050&&thinner>10)
  console.log('V3 natural',id,{opened,all,peak,minRatio,thinner,plates,addedCrossings:0})
 }
})
