// Run unchanged in the reference worktree and candidate. Only the candidate
// supplies a rest-growth descriptor. The oracle uses neither solver samples
// nor its clearance policy. Units are metres.
import {Game} from '../games/divina-comedia/src/jogo.js'
import {fresh} from '../games/divina-comedia/src/memoria.js'
import {prepareCampaignLink} from '../games/divina-comedia/src/campaign-bridge-state.js'
import {vegetationVertexArrays} from '../engine/src/vegetation.js'
import {prepareVegetationPoseFrame,vegetationPoseSnapshot} from '../engine/src/vegetation-pose.js'
import {vegetationParts} from '../engine/src/vegetation-catalogue.js'
import {rootGroundOffset} from '../engine/src/root-grounding.js'
import {campaignTreeWindProfile,campaignLimbAmplitude} from '../games/divina-comedia/src/campaign-tree-visual.js'
import {structuralBranchResponseMax} from '../engine/src/vegetation-branch-response.js'
import {writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'

const seed=Number(process.env.SEED??234890),age=Number(process.env.AGE??0)
const data={...fresh('Auditoria'),seeds:{0:seed,1:(seed+0x9e3779b9)>>>0},
 ...(age?{genesis:1,genesisAge:age,genesisWindSeed:seed}:{})}
const g=new Game(data),plan=prepareCampaignLink(g),visit=g.prepareForestVisit(),f=g.field
const cache=new Map(),rows=visit.manifest.trees.map(r=>visit.tree(r.index))
const step=f.step,n=f.resolution,edge=n*step/2
const contact=1e-5
// Over a pair of piecewise-planar triangles, signed clearance is affine.
// Its extrema lie at a projected wood vertex, grid vertex inside the face
// or a wood edge crossing x, z or x+z lattice lines. Include all three.
function floorGap(A,B,C){
 let min=Math.min(A.d,B.d,C.d)
 const hi=Math.max(A.y,B.y,C.y)
 const lo=Math.min(A.y,B.y,C.y)
 const ax=Math.min(A.x,B.x,C.x),bx=Math.max(A.x,B.x,C.x)
 const az=Math.min(A.z,B.z,C.z),bz=Math.max(A.z,B.z,C.z)
 const i0=Math.floor((ax+edge)/step),i1=Math.ceil((bx+edge)/step)
 const j0=Math.floor((az+edge)/step),j1=Math.ceil((bz+edge)/step)
 let max=-Infinity
 for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++)max=Math.max(max,f.height(i*step-edge,j*step-edge))
 if(lo>max+contact)return min
 function crossing(a,b,x,y){
  if(x===y)return
  for(let k=Math.floor(Math.min(x,y)/step)+1;k*step<Math.max(x,y);k++){
    const t=(k*step-x)/(y-x)
    min=Math.min(min,a.y+t*(b.y-a.y)-f.height(a.x+t*(b.x-a.x),a.z+t*(b.z-a.z)))
  }
 }
 function line(a,b){
  crossing(a,b,a.x+edge,b.x+edge);crossing(a,b,a.z+edge,b.z+edge)
  crossing(a,b,a.x+a.z+2*edge,b.x+b.z+2*edge)
 }
 line(A,B);line(B,C);line(C,A)
 const u=B.x-A.x,v=B.z-A.z,w=C.x-A.x,t=C.z-A.z,D=u*t-v*w
 if(Math.abs(D)>1e-12)for(let j=j0+1;j<j1;j++)for(let i=i0+1;i<i1;i++){
   const x=i*step-edge,z=j*step-edge,a=((x-A.x)*t-(z-A.z)*w)/D,b=(u*(z-A.z)-v*(x-A.x))/D
   if(a>=0&&b>=0&&a+b<=1)
    min=Math.min(min,A.y+a*(B.y-A.y)+b*(C.y-A.y)-f.height(x,z))
 }
 return min
}
function run(lod,time,strength){
 const c=g.climate.field
 c.update(time)
 const snapshot=vegetationPoseSnapshot({tick:Math.round(time*60),time,strength,field:{size:c.size,bytes:c.windImage,
   bounds:[c.min,1/(c.cell*c.size),.5/c.size],blend:c.blend,revision:c.revision}})
 let roots=0,embeddedRoots=0,count=0,faces=0,neg=0,signs=0,min=Infinity,minVertex=Infinity,vertexTrees=0
 const failures=[],extremes=[]
 for(const {model,descriptor:d,row} of rows){
   const mesh=model.wood[lod]
   if(!cache.has(mesh))cache.set(mesh,vegetationVertexArrays(mesh,vegetationParts.wood))
   const {positions,indices,bend,limbGroups,limbFlex,rootGround,rootGroundExtra}=cache.get(mesh)
   const pose=prepareVegetationPoseFrame(snapshot,{...campaignTreeWindProfile({...vegetationParts.wood,space:'batch',
     limbAmplitude:campaignLimbAmplitude,limbResponseMax:structuralBranchResponseMax},model),
     instanceMatrix:Array.from(d.m.elements,Math.fround),crown:d.crown})
   const q=new Float64Array(3),points=new Array(bend.length)
   let worst=Infinity,below=0,cross=0,cut=0,buried=0,rootCount=0
   for(let i=0;i<bend.length;i++){
     const aerial=limbGroups[i]>0,root=rootGround&&(rootGround[i*3]!==21||rootGround[i*3+1]!==21)
     if(!aerial&&!root)continue
     const dy=root?rootGroundOffset(rootGround,3*i,d.rootGrounding?.offsets,rootGroundExtra):0
     pose(positions,i*3,bend[i],limbFlex,i*4,null,0,q,0,dy)
     const gap=q[1]-f.height(q[0],q[2])
     if(!aerial){rootCount++;if(gap<0)buried++;continue}
     count++;points[i]={x:q[0],y:q[1],z:q[2],d:gap}
     if(gap<-.05)below++
     worst=Math.min(worst,gap)
   }
   roots+=rootCount;embeddedRoots+=buried
   minVertex=Math.min(minVertex,worst)
   if(below)vertexTrees++
   for(let k=0;k<indices.length;k+=3){
     const a=points[indices[k]],b=points[indices[k+1]],c=points[indices[k+2]]
     if(!a||!b||!c)continue
     faces++
     if(Math.min(a.d,b.d,c.d)<0&&Math.max(a.d,b.d,c.d)>0)cross++
     if(floorGap(a,b,c)<-contact)cut++
   }
   if(cross)signs++
   neg+=cut;min=Math.min(min,worst)
   const entry={index:row.index,x:row.source.x,z:row.source.z,worst,below,cross,cut}
   if(below||cut||cross)failures.push(entry)
   extremes.push(entry)
 }
 const r={lod,time,strength,vertices:count,triangles:faces,rootVertices:roots,buriedRootVertices:embeddedRoots,
   vertexTrees,crossingTrees:signs,anyContactTrees:failures.length,cutFaces:neg,minVertex,failures,
   closest:extremes.sort((a,b)=>a.worst-b.worst).slice(0,3)}
 console.log(JSON.stringify({seed,age,owners:rows.length,lod,time,strength,vertexTrees,crossingTrees:signs,cutFaces:neg,minVertex}))
 return r
}
try{
 const frames=[]
 for(const [time,strength] of [[0,0],[2.7,2.6],[6.2,2.6],[11.9,2.6]]){
   for(const lod of [0,1,2])frames.push(run(lod,time,strength))
 }
 const report={seed,age,owners:rows.length,step,resolution:n,changed:rows.filter(r=>r.descriptor.crown?.passes).length,
  rootFallback:visit.groundingFallback,unresolved:rows.filter(r=>r.descriptor.crown?.deficit>.001).length,
  trees:rows.map(({row})=>[row.index,row.source.x,row.source.y,row.source.z,row.source.h,row.source.r,row.source.spin,row.variant,row.leaf,!!row.obstacle]),
  frames}
 writeFileSync(process.argv[2]??'dist/crown.json',JSON.stringify(report,null,2)+'\n')
 if(process.env.REFERENCE!=='1'){
   assert.equal(report.rootFallback,null)
   assert(frames.every(r=>r.buriedRootVertices>0&&r.vertices&&r.triangles&&r.anyContactTrees===0))
 }
}finally{
 for(const game of [g,plan?.next]){game?.disposeForestVisit();game?.disposeMotion()}
}
