// Campaign visual adaptation only: native scenery remains the authority for
// location, trunk radius, height, seed and collision. Two reusable geometries
// bound draw groups; the shared generator owns all branches and foliage.
import * as T from '@travessia/engine/three'
import {generateProceduralTree,proceduralTreeVariants} from '@travessia/engine/procedural-trees'
import {branchResponseMax,structuralBranchResponseMax} from '@travessia/engine/vegetation-branch-response'
import {vegetationWindPadding} from '@travessia/engine/graphics'
import {vegetationParts} from '@travessia/engine/vegetation-catalogue'
import {scaleRootGroundAnchors} from '@travessia/engine/root-grounding'
export const campaignTreeVariants=Object.freeze(['forest_oak_young','forest_oak_mature'])
// Approved campaign default. Explicit classic/directional test selectors remain.
export const campaignCanopy='directional'
export const campaignWoodStyle='weathered'
export const campaignArticulated=true
export const campaignLimbAmplitude=.045
export const campaignBranchImpact=true
// Candidate calibration: keep previous #395 behavior until approved.
export const campaignStructuralResponse=true
// Local candidate only; root controls publication after paired visual approval.
export const campaignCoherentWind=true
export function campaignTreeWindProfile(profile,model){return campaignCoherentWind&&model?.articulation?{...profile,coherentTree:model.coherentWindGeometry}:profile}
export function campaignTreeVariant(seed,{x,z}){
  let n=(seed^Math.imul(Math.round(x*1024),0x9e3779b1)^Math.imul(Math.round(z*1024),0x85ebca6b))>>>0
  n=Math.imul(n^(n>>>16),0x7feb352d);n=Math.imul(n^(n>>>15),0x846ca68b)
  return campaignTreeVariants[(n^(n>>>16))&1]
}
export function campaignTreeMode(testKey,experimentalPlacement=false){
  if(Object.hasOwn(proceduralTreeVariants,testKey))return testKey
  return testKey==='original'||experimentalPlacement?'original':'campaign'
}
// Raw model data has no GPU resources. One copy per selected catalogue key
// across chapter visits; the existing scene owns/disposes native geometry.
const models=new Map()
export function campaignTreeModel(key,canopy=campaignCanopy,woodStyle=campaignWoodStyle,articulated=false,{ownerGrounding=false,approvedBark=false,barkPeel,barkRim,barkEdge,rootChart}={}){
  if(typeof ownerGrounding!=='boolean'||typeof approvedBark!=='boolean')throw TypeError('Invalid terrain-owning tree model')
  if(!campaignTreeVariants.includes(key))throw TypeError('Invalid campaign tree variant')
  if(canopy!=='classic'&&canopy!=='directional')throw TypeError('Invalid campaign canopy')
  if(!['legacy','rounded','plated','weathered'].includes(woodStyle))throw TypeError('Invalid campaign wood style')
  // Branch quality is a reusable visual default. Terrain deformation is
  // only legal when Game owns the complete, preflighted forest visit;
  // unowned render/voxel/free/custom scenes cannot borrow its pose table.
  const query=typeof __TEST__!=='undefined'&&__TEST__?new URLSearchParams(globalThis.location?.search):null
  if(barkPeel!==undefined&&![false,true,'subtle','natural'].includes(barkPeel))throw TypeError('Invalid bark peel')
  // The host may explicitly select the approved bark only for a compatible
  // owned forest visit. Unowned/custom geometry keeps its previous default.
  const approved=approvedBark&&ownerGrounding&&articulated&&canopy==='directional'&&woodStyle==='weathered'
  const peel=woodStyle==='weathered'&&(barkPeel??(query?.has('barkPeel')?(query.get('barkPeel')==='v1'?'subtle':query.get('barkPeel')==='v3'?'natural':query.get('barkPeel')==='1'):approved?'natural':false))
  if(barkRim!==undefined&&typeof barkRim!=='boolean'||barkEdge!==undefined&&typeof barkEdge!=='boolean')throw TypeError('Invalid bark edge detail')
  const rim=woodStyle==='weathered'&&(barkRim??(query?.has('barkRim')?query.get('barkRim')==='1':approved))
  const edge=!!peel&&(barkEdge??(query?.has('barkEdge')?query.get('barkEdge')==='1':approved))
  const barkUV=woodStyle==='weathered'&&query?.get('barkUV')!=='original'?'metric':'original'
  const barkJunction=barkUV==='metric'&&query?.get('barkJunction')!=='original'?'fillet':'original'
  const rootGrounding=ownerGrounding&&articulated&&canopy==='directional'&&woodStyle==='weathered'&&query?.get('rootGround')!=='0'&&query?.get('proceduralBarkMaterial')!=='original'
  const rootUnion=rootGrounding&&barkJunction==='fillet'&&query?.get('rootUnion')!=='0'
  if(rootChart!==undefined&&!['legacy','continuous'].includes(rootChart))throw TypeError('Invalid root chart')
  const chart=rootUnion?(rootChart??(query?.has('rootChart')?(query.get('rootChart')==='continuous'?'continuous':'legacy'):approved?'continuous':'legacy')):'legacy'
 const cacheKey=key+':'+canopy+':'+woodStyle+':'+Number(articulated)+':'+barkUV+':'+barkJunction+':'+Number(rootGrounding)+':'+Number(rootUnion)+':'+String(peel)+':'+chart+':'+Number(rim)+':'+Number(edge)
  if(models.has(cacheKey))return models.get(cacheKey)
  const model=generateProceduralTree(proceduralTreeVariants[key],{directional:canopy==='directional',woodStyle,articulated,barkUV,barkJunction,rootGrounding,rootUnion,barkPeel:peel,barkRim:rim,barkEdge:edge,rootChart:chart}),factor=4.5/model.height
  const box=new T.Box3(),point=new T.Vector3();let padding=0,radial2=0
  const foliage=model.sectors?[model.leaf[0],...model.sectors]:model.leaf
  for(const [kind,lods] of [['wood',model.wood],['leaf',foliage]])for(const [data,,profile] of lods){
    for(let i=0;i<data.length;i+=5){
      data[i]*=factor;data[i+1]*=factor;data[i+2]*=factor
      point.set(data[i],data[i+1],data[i+2]);box.expandByPoint(point)
      if(model.sectors)radial2=Math.max(radial2,point.x*point.x+point.z*point.z)
      padding=Math.max(padding,vegetationWindPadding((Math.max(0,point.y)/vegetationParts[kind].bendHeight)**2,{...vegetationParts[kind],limbAmplitude:articulated?campaignLimbAmplitude:0,limbResponseMax:articulated&&campaignBranchImpact?(campaignStructuralResponse?structuralBranchResponseMax:branchResponseMax):0}))
    }
    if(profile?.lobes)for(let i=0;i<profile.lobes.length;i++)if(i%4!==3)profile.lobes[i]*=factor
    if(profile?.rootGroundGradient)for(let i=0;i<profile.rootGroundGradient.length;i++)if(i%4>=2)profile.rootGroundGradient[i]/=factor
    if(profile?.rootGroundSlope)for(let i=0;i<profile.rootGroundSlope.length;i++)profile.rootGroundSlope[i]/=factor
    if(profile?.limbFlex)for(let i=0;i<profile.limbFlex.length;i+=4){const a=profile.limbFlex,g=Math.hypot(a[i],a[i+1],a[i+2]);if(g>0){const scale=Math.max(.02,Math.min(20,g/factor))/g;a[i]*=scale;a[i+1]*=scale;a[i+2]*=scale}}
  }
  let actualRadial=0,maxHeight=0
  for(const lod of [...model.wood,...model.leaf,...(model.sectors??[])])for(let i=0;i<lod[0].length;i+=5){const d=lod[0];actualRadial=Math.max(actualRadial,Math.hypot(d[i],d[i+2]));maxHeight=Math.max(maxHeight,Math.abs(d[i+1]))}
  const coherentWindGeometry=Object.freeze({radius:model.radius*factor,radial:actualRadial,maxHeight})
  const result={coherentWindGeometry,...(rootGrounding?{rootGroundAnchors:scaleRootGroundAnchors(model.wood[0][2].rootGroundAnchors,factor)}:{}),...(model.articulation?{articulation:Object.freeze(model.articulation.map(r=>Object.freeze({...r,length:r.length*factor,radius:r.radius*factor,gain:Math.max(.02,Math.min(20,r.gain/factor))})))}:{}),wood:model.wood,leaf:model.leaf,sectors:model.sectors,radial:Math.sqrt(radial2),baseRadius:model.radius*factor,box,padding,stats:model.stats}
  models.set(cacheKey,result);return result
}
// Structural bark recipe is local to the approved material/geometry pair.
 // It does not select the matter terrain, climate, moss or genesis flags.
export function campaignApprovedBarkMaterial(model){
 const profile=model?.wood?.[0]?.[2]
 return !!profile?.barkRimChart&&Object.hasOwn(profile.bark??{},'edgeExtraTriangles')
}
export function campaignTreeScale(model,{r,h}){
  // Use the actual authored collision trunk radius instead of inferring it
  // from height. Roots penetrate the ground, branches can lean/overhang.
  if(!(r>0&&h>0&&Number.isFinite(r)&&Number.isFinite(h)))throw TypeError('Invalid authored tree extent')
  return [r/model.baseRadius,h/4.5,r/model.baseRadius]
}
export function campaignTreeBounds(model,descriptor){
  // All visual LODs, with native batch-space wind allowance. Union with the
  // original culling sphere: the new canopy never clips early.
  if(model.sectors){
    // A rotated AABB plus a sphere over-counted invisible trees along the
    // camera edges. Enclose the actual local cylinder once. The campaign
    // has yaw only, with the same radial X/Z scale and a separate height.
    const {min,max}=model.box,m=descriptor.m.elements
    const center=new T.Vector3(0,(min.y+max.y)*.5,0).applyMatrix4(descriptor.m)
    const radius=Math.hypot(model.radial*Math.hypot(m[0],m[2]),(max.y-min.y)*.5*m[5])
    descriptor.bounds.union(new T.Sphere(center,radius+Math.sqrt(3)*model.padding))
    return descriptor
  }
  const box=model.box.clone().applyMatrix4(descriptor.m).expandByScalar(model.padding)
  descriptor.bounds.union(box.getBoundingSphere(new T.Sphere()))
  return descriptor
}
