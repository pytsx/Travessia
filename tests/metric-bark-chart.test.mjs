import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {generateProceduralTree,proceduralTreeVariants,barkPlateAtTriangle} from '../engine/src/procedural-trees.js'
import {barkMorphology} from '../engine/src/bark-morphology.js'
const p=(d,i)=>new Vector3().fromArray(d,i*5),pctl=(a,q)=>a.slice().sort((x,y)=>x-y)[Math.floor(q*(a.length-1))]
const projection=(d,i)=>d.slice(i*5,i*5+3)
function rings(wood,lod){const [d,,pr]=wood,tubes=[];let pairs=[]
 if(lod===0)pairs=pr.seams
 else for(let a=0;a<d.length/5;){let b=a+1;while(b<d.length/5&&d[b*5+3]!==1)b++;assert(b<d.length/5&&d[a*5+3]===0);pairs.push(a,b);a=b+1}
 for(let k=0;k<pairs.length;k+=2){const a=pairs[k],b=pairs[k+1],v=d[a*5+4],sides=b-a;let t=tubes.at(-1)
  if(v===0||!t){t={id:tubes.length,group:pr.limbGroups?.[a]??0,rings:[],sides};tubes.push(t)}
  const center=new Vector3();let circ=0;for(let j=a;j<b;j++){center.add(p(d,j));circ+=p(d,j).distanceTo(p(d,j+1))}
  assert.equal(d[a*5+3],0);assert.equal(d[b*5+3],1);assert.equal(d[a*5+4],d[b*5+4])
  t.rings.push({a,b,v,circ,center:center.multiplyScalar(1/sides)})
 }return tubes
}
function ratios(tubes){return tubes.flatMap(t=>t.rings.slice(1).map((r,i)=>{const a=t.rings[i],dv=r.v-a.v,circ=(r.circ+a.circ)*.5;return 3*r.center.distanceTo(a.center)/Math.max(1e-9,circ*dv)}))}
function jac(wood,k){const [d,ix]=wood,ids=ix.slice(k*3,k*3+3),a=p(d,ids[0]),b=p(d,ids[1]).sub(a),c=p(d,ids[2]).sub(a),u=d[ids[1]*5+3]-d[ids[0]*5+3],v=d[ids[1]*5+4]-d[ids[0]*5+4],s=d[ids[2]*5+3]-d[ids[0]*5+3],t=d[ids[2]*5+4]-d[ids[0]*5+4],det=u*t-v*s;if(Math.abs(det)<1e-13)return Infinity
 const X=b.clone().multiplyScalar(t).addScaledVector(c,-v).multiplyScalar(1/det),Y=c.clone().multiplyScalar(u).addScaledVector(b,-s).multiplyScalar(1/det),aa=X.lengthSq(),cc=Y.lengthSq(),bb=X.dot(Y),disc=Math.sqrt(Math.max(0,(aa-cc)**2+4*bb*bb));return Math.sqrt((aa+cc+disc)/Math.max(1e-20,aa+cc-disc))
}
const opts={directional:true,woodStyle:'weathered',articulated:true}
for(const [name,recipe] of Object.entries(proceduralTreeVariants))test(name+' metric bark chart retains exact substrate and trunk, fixes primary optical stretching',()=>{
 const A=generateProceduralTree(recipe,opts),B=generateProceduralTree(recipe,{...opts,barkUV:'metric'})
 assert.deepEqual(A.leaf,B.leaf);assert.deepEqual(A.sectors,B.sectors);assert.deepEqual(A.articulation,B.articulation)
 const aw=A.wood[0],bw=B.wood[0],ap=aw[2],bp=bw[2],at=rings(aw,0),bt=rings(bw,0);assert.equal(at.length,bt.length)
 assert.equal(ap.bark.substrateTriangles,bp.bark.substrateTriangles)
 for(let k=0;k<ap.bark.substrateTriangles*3;k++){
  const a=aw[1][k],b=bw[1][k]
  assert.deepEqual(projection(aw[0],a),projection(bw[0],b),'unchanged exact substrate triangle vertex positions')
  assert.equal(ap.limbGroups[a],bp.limbGroups[b]);assert.deepEqual(Array.from(ap.limbFlex.subarray(a*4,a*4+4)),Array.from(bp.limbFlex.subarray(b*4,b*4+4)),'same CPU/GPU articulation')
  assert.equal(ap.barkExposure[a],bp.barkExposure[b],'same physical weathered coating')
 }
 for(let i=0;i<6;i++)for(let j=0;j<at[i].rings.length;j++){const a=at[i].rings[j],b=bt[i].rings[j];assert.deepEqual(aw[0].slice(a.a*5,(a.b+1)*5),bw[0].slice(b.a*5,(b.b+1)*5))}
 const primaryA=at.filter(t=>t.sides===8),primaryB=bt.filter(t=>t.sides===8)
 const aRatio=pctl(ratios(primaryA),.5),bRatio=pctl(ratios(primaryB),.5)
 assert(bRatio<aRatio*.55,JSON.stringify({aRatio,bRatio}))
 // Shared canonical knot chart is independent of LOD. The first tube per
 // limb group is the primary; smaller LODs drop descendants, not V phase.
 const near=new Map(primaryB.map(t=>[t.group,t.rings.map(r=>r.v)]))
 for(let lod=1;lod<3;lod++){const seen=new Set()
  for(const t of rings(B.wood[lod],lod)){
   if(!t.group||seen.has(t.group))continue;seen.add(t.group)
   assert(near.has(t.group));for(const r of t.rings)assert(near.get(t.group).some(v=>Math.abs(v-r.v)<1e-8),'shared V knot phase through LODs')
  }
  assert.equal(seen.size,near.size)
 }
 const gA=Array.from({length:ap.grafts.bridgeTriangles},(_,i)=>jac(aw,ap.grafts.bridgeStart+i)),gB=Array.from({length:bp.grafts.bridgeTriangles},(_,i)=>jac(bw,bp.grafts.bridgeStart+i))
 assert.equal(gA.length,gB.length);assert(pctl(gB,.9)<pctl(gA,.9)*.8,JSON.stringify({a:pctl(gA,.9),b:pctl(gB,.9)}))
 const trunkPanel=x=>x.bark.panels.filter(p=>p.branch<6).map(p=>[p.id,p.outline,p.topVertexCount,p.triangleCount])
 assert.deepEqual(trunkPanel(ap),trunkPanel(bp),'stem/root morphology and geometry plate IDs unchanged')
 const oracle=barkMorphology(bp.bark.morphology);let total=0,match=0
 for(const panel of bp.bark.panels){for(let k=0;k<panel.topTriangleCount;k++){
  const ids=bw[1].slice((panel.firstTriangle+k)*3,(panel.firstTriangle+k)*3+3),u=ids.reduce((s,i)=>s+bw[0][i*5+3],0)/3,v=ids.reduce((s,i)=>s+bw[0][i*5+4],0)/3
  total++;match+=oracle.idAt(u,v)===panel.cell;assert.equal(barkPlateAtTriangle(bw,panel.firstTriangle+k)?.id,panel.id)
 }}
 assert(match/total>.97);assert(bw[1].length/3-bp.bark.substrateTriangles<=bp.bark.maxExtraTriangles)
 assert.deepEqual(B,generateProceduralTree(recipe,{...opts,barkUV:'metric'}),'deterministic new branch chart and shell')
 console.log('Metric bark',JSON.stringify({name,primaryRatio:[aRatio,bRatio],graftP90:[pctl(gA,.9),pctl(gB,.9)],plateMatch:match/total,triangles:[aw[1].length/3,bw[1].length/3],branchPanels:[ap.bark.panels.filter(p=>p.branch>=6).length,bp.bark.panels.filter(p=>p.branch>=6).length]}))
})

import {vegetationVertexArrays} from '../engine/src/vegetation.js'
import {vegetationPoseSnapshot} from '../engine/src/vegetation-pose.js'
import {createPosedVegetationSurface} from '../engine/src/posed-vegetation-contact.js'
import {sweepSolidContact} from '../engine/src/character-controller.js'
import {vegetationParts} from '../engine/src/vegetation-catalogue.js'
const I=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]
test('metric branch shell uses same native posed mesh, stable substrate and subset/full contacts',()=>{
 const profile={...vegetationParts.wood,space:'batch',limbAmplitude:.045,limbResponseMax:.65}
 let hits=0,substrateHits=0,branches=0,plates=0
 for(const id of ['forest_oak_young','forest_oak_mature']){
  const A=generateProceduralTree(proceduralTreeVariants[id],opts).wood[0],B=generateProceduralTree(proceduralTreeVariants[id],{...opts,barkUV:'metric'}).wood[0]
  const create=(wood,substrate=false)=>{const a=vegetationVertexArrays(wood,vegetationParts.wood),n=substrate?wood[2].bark.substrateTriangles:a.indices.length/3,ix=a.indices.slice(0,n*3)
   return createPosedVegetationSurface({...a,indices:ix,profile,faceMaterial:Array.from({length:n},(_,i)=>{const p=barkPlateAtTriangle(wood,i);return p?'bark:'+p.id:'wood'}),consensusArticulation:true})}
  const a=create(A,true),b=create(B,true),surface=create(B)
  if(id==='forest_oak_mature'){
   // Regression: old metric draft put a clipped plate over the graft
   // collar boundary. Native sphere full/subset TOI differed by .48 mm.
   const from=new Vector3(-.18968266564512642,2.5557495430686665,.2366888495120258),to=new Vector3(-.19636423606994624,2.509495353407404,.06286161759643047),radius=.01,snapshot=vegetationPoseSnapshot({tick:27,time:27*.23,strength:0})
   const cast=full=>sweepSolidContact(from,to,['tree'],radius,(_,q)=>surface.describe({snapshot,instanceMatrix:I,modelMatrix:I,...q,full}))
   const full=cast(true),subset=cast(false);assert(full&&subset);assert(Math.abs(full.fraction-subset.fraction)<2e-6,JSON.stringify({gate:'previous-collar-sphere',full:full.fraction,subset:subset.fraction}));assert(!B[2].bark.panels.some(p=>p.id==='49:0:24:0'))
  }
  const faces=[];for(let k=0;k<B[2].bark.substrateTriangles;k++){const ix=B[1].slice(k*3,k*3+3);if(ix.every(i=>B[2].limbGroups[i]&&B[2].limbFlex[i*4+3]>.15))faces.push(k)}
  const targets=faces.filter((_,i)=>i%Math.max(1,Math.floor(faces.length/24))===0).slice(0,24)
  // Actual shell faces from corrected primary morphology, where present.
  for(const p of B[2].bark.panels.filter(p=>p.branch>=6))targets.push(p.firstTriangle)
  for(const [i,k] of targets.entries()){
   const ids=B[1].slice(k*3,k*3+3),va=p(B[0],ids[0]),vb=p(B[0],ids[1]),vc=p(B[0],ids[2]),mid=va.clone().add(vb).add(vc).multiplyScalar(1/3),normal=vb.clone().sub(va).cross(vc.clone().sub(va)).normalize()
   const from=mid.clone().addScaledVector(normal,.12),to=mid.clone().addScaledVector(normal,-.06),radius=i%3===0?.01:0,snapshot=vegetationPoseSnapshot({tick:i,time:i*.23,strength:0}),matrix=I
   const cast=(s,full)=>sweepSolidContact(from,to,['tree'],radius,(_,q)=>s.describe({snapshot,instanceMatrix:matrix,modelMatrix:I,...q,full}))
   const ab=cast(a,false),bb=cast(b,false),whole=cast(surface,true),narrow=cast(surface,false)
   assert.equal(!!ab,!!bb,JSON.stringify({id,k,i,gate:'substrate-presence'}));if(ab){substrateHits++;assert(Math.abs(ab.fraction-bb.fraction)<2e-6,JSON.stringify({id,k,i,gate:'substrate-fraction',a:ab.fraction,b:bb.fraction}));assert.equal(ab.surface.status,bb.surface.status,JSON.stringify({id,k,i,gate:'substrate-status'}))}
   assert.equal(!!whole,!!narrow,JSON.stringify({id,k,i,gate:'candidate-presence'}));if(whole){hits++;assert(Math.abs(whole.fraction-narrow.fraction)<2e-6,JSON.stringify({id,k,i,gate:'candidate-fraction',a:whole.fraction,b:narrow.fraction}));if(narrow.surface.articulation)branches++;if(narrow.surface.materialId==='bark'){plates++;assert(B[2].bark.panels.some(p=>p.id===narrow.surface.plateId));if(whole.surface.materialId==='bark')assert.equal(whole.surface.plateId,narrow.surface.plateId)}}
  }
 }
 assert(hits>25&&substrateHits>25&&branches>15&&plates>2,JSON.stringify({hits,substrateHits,branches,plates}))
 console.log('Actual native metric bark contact',JSON.stringify({hits,substrateHits,branches,plates}))
})
