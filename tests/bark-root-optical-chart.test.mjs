import test from 'node:test'
import assert from 'node:assert/strict'
import {generateProceduralTree,proceduralTreeVariants} from '@travessia/engine/procedural-trees'
import {vegetationPartGeometry} from '@travessia/engine/vegetation-catalogue'
import {barkMorphology} from '@travessia/engine/bark-morphology'
const options={directional:true,woodStyle:'weathered',articulated:true,barkUV:'metric',barkJunction:'fillet',rootGrounding:true,rootUnion:true}
function match(wood,uv){
 const [data,indices,{bark}]=wood
 if(!bark)return [0,0]
 const field=barkMorphology(bark.morphology);let correct=0,all=0
 for(const p of bark.panels)if(p.surface==='buttress')for(let k=p.firstTriangle;k<p.firstTriangle+p.topTriangleCount;k++){
  const ids=indices.slice(k*3,k*3+3)
  for(const weights of [[1/3,1/3,1/3],[.6,.2,.2],[.2,.6,.2],[.2,.2,.6]]){
   const u=ids.reduce((sum,i,j)=>sum+uv.getX(i)*weights[j],0),v=ids.reduce((sum,i,j)=>sum+uv.getY(i)*weights[j],0)
   correct+=field.idAt(u,v)===p.cell;all++
  }
 }
 return [correct,all]
}
test('render-only continuous root UV keeps every structural vertex, collision triangle and bark ID exactly, including V3 peel',()=>{
 for(const [id,recipe] of Object.entries(proceduralTreeVariants))for(const barkPeel of [false,'natural']){
  const a=generateProceduralTree(recipe,{...options,barkPeel}),b=generateProceduralTree(recipe,{...options,barkPeel,rootChart:'continuous'})
  for(const key of ['recipe','radius','height','leaf','sectors','stats','articulation'])assert.deepEqual(a[key],b[key])
  for(let lod=0;lod<=2;lod++){
   const aw=a.wood[lod],bw=b.wood[lod],{rootOpticalV,...structural}=bw[2]
   assert.deepEqual(aw[0],bw[0]);assert.deepEqual(aw[1],bw[1]);assert.deepEqual(aw[2],structural)
   const A=vegetationPartGeometry('wood',aw),B=vegetationPartGeometry('wood',bw)
   try{
    assert.deepEqual(A.index.array,B.index.array);assert.deepEqual(Object.keys(A.attributes),Object.keys(B.attributes))
    for(const key of Object.keys(A.attributes))if(key!=='uv')assert.deepEqual(A.attributes[key].array,B.attributes[key].array)
    const av=A.getAttribute('uv'),bv=B.getAttribute('uv'),root=bw[2].rootUnion,vJoin=av.getY(root.inner[0]),allowed=new Set()
    for(let k=0;k<rootOpticalV.length;k+=2)allowed.add(rootOpticalV[k])
    assert.ok(av.getY(root.upper[0][0])>vJoin&&bv.getY(root.upper[0][0])<vJoin)
    for(let k=0;k<av.count;k++){
     assert.equal(av.getX(k),bv.getX(k));if(!allowed.has(k))assert.equal(av.getY(k),bv.getY(k))
     else assert.ok(Math.abs(bv.getY(k)-(2*vJoin-av.getY(k)))<1e-6)
    }
    if(!lod)assert.deepEqual(match(aw,av),match(bw,bv),'outer physical bark plate retains exact optical chart')
    if(!lod)console.log('root optical',id,{barkPeel,points:av.count,indices:A.index.count,rootUV:allowed.size,rootIds:aw[2].bark.panels.filter(p=>p.surface==='buttress').map(p=>p.id),logicalOpticalCellSamples:{legacy:match(aw,av),renderOnly:match(bw,bv)},vJoin,vLegacy:av.getY(root.upper[0][0]),vOptical:bv.getY(root.upper[0][0])})
   }finally{A.dispose();B.dispose()}
  }
 }
})
