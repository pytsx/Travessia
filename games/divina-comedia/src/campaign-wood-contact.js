import * as T from '@travessia/engine/three'
import {vegetationVertexArrays,vegetationWindPadding,vegetationPoseSnapshot} from '@travessia/engine/graphics'
import {vegetationParts} from '@travessia/engine/vegetation-catalogue'
import {vegetationProfiles} from '@travessia/engine/vegetation-reaction'
import {barkPlateAtTriangle} from '@travessia/engine/procedural-trees'
import {createPosedVegetationSurface} from '@travessia/engine/posed-vegetation-contact'
import {reactionMatrix} from './vegetation-response.js'
import {branchResponseMax,structuralBranchResponseMax,structuralRootResponseMax} from '@travessia/engine/vegetation-branch-response'
import {campaignTreeVariants,campaignLimbAmplitude,campaignBranchImpact,campaignStructuralResponse,campaignTreeWindProfile} from './campaign-tree-visual.js'
const f32=a=>Array.from(a,Math.fround),identity=f32(new T.Matrix4().elements),profile=Object.freeze({...vegetationParts.wood,space:'batch'}),variants=new Map(),visits=new WeakMap()
function canonical(variant,model){
 if(!campaignTreeVariants.includes(variant))throw Error('Unsupported canonical tree variant')
 const old=variants.get(variant);if(old?.model===model)return old
 const activeProfile=campaignTreeWindProfile(model.articulation?{...profile,limbAmplitude:campaignLimbAmplitude,limbResponseMax:campaignBranchImpact?(campaignStructuralResponse?structuralBranchResponseMax:branchResponseMax):0}:profile,model),lod=model.wood[0],{positions,bend,indices,limbFlex,limbGroups,rootGround,rootGroundExtra}=vegetationVertexArrays(lod,vegetationParts.wood),faceMaterial=Array.from({length:indices.length/3},(_,i)=>{const plate=barkPlateAtTriangle(lod,i);return plate?'bark:'+plate.id:'wood'}),box=new T.Box3(),v=new T.Vector3();let peak=0
 for(let j=0;j<positions.length;j+=3){box.expandByPoint(v.fromArray(positions,j));peak=Math.max(peak,bend[j/3])}
 const result={model,surface:createPosedVegetationSurface({positions,indices,bend,faceMaterial,profile:activeProfile,limbFlex,limbGroups,rootGround,rootGroundExtra,consensusArticulation:campaignStructuralResponse}),box,restPadding:vegetationWindPadding(peak,{...activeProfile,limbResponseMax:0})+.001,padding:vegetationWindPadding(peak,activeProfile)+(campaignStructuralResponse?structuralRootResponseMax:vegetationProfiles.tree.maxDeflectionM)+.001};variants.set(variant,result);return result
}
// Native campaign instance matrix uses a world-space Y root offset. Wind
// and reaction still retain all existing isotropic margins; the ground
// contribution does not expand X/Z because the actual query cannot move there.
function rootGroundBox(box,padding,ground){box.expandByScalar(padding);box.min.y-=ground;box.max.y+=ground;return box}
export function campaignWoodSurfaceFor(variant,model){return canonical(variant,model).surface}
export function prepareCampaignWoodContact(visit){
 if(!visit||visit.retired)return null
 if(visits.has(visit))return visits.get(visit)
 const rows=new Map(),activeIds=new Map()
 for(const row of visit.manifest.trees){if(!row.obstacle)continue;if(rows.has(row.obstacle))throw Error('Ambiguous native forest owner');const {model,descriptor}=visit.tree(row.index),c=canonical(row.variant,model);const limb=visit.reaction.branchPose?.owner(descriptor.reactionId),rest=c.box.clone().applyMatrix4(descriptor.m),ground=descriptor.rootGrounding?.maxAbs??0,entry={descriptor,surface:c.surface,limbResponses:limb?.values??null,rootOffsets:descriptor.rootGrounding?.offsets??null,box:rootGroundBox(rest.clone(),c.padding+descriptor.crown.padding,ground),restBox:rootGroundBox(rest,c.restPadding+descriptor.crown.padding,ground)};rows.set(row.obstacle,entry);if(campaignStructuralResponse){activeIds.set(descriptor.reactionId,{entry,root:true});for(const group of limb?.groups.values()??[])activeIds.set(group.reactionId,{entry,root:false})}}
 const owner=Object.freeze({rows,activeIds});visits.set(visit,owner);return owner
}
function overlaps(box,from,to,radius,maxFraction=1){for(const k of ['x','y','z']){const end=from[k]+(to[k]-from[k])*maxFraction;if(Math.max(from[k],end)<box.min[k]-radius||Math.min(from[k],end)>box.max[k]+radius)return false}return true}
// Sparse per-pass envelope: committed position is immutable until fixed-tick advance.
// Root shear is bounded by measured tip norm; branch offsets are committed Float32 * [0,1].
// The hard envelope remains the fallback/diagnostic oracle, never a second narrow phase.
export function activeWoodQueryPadding(owner,state){
 const extra=new Map()
 if(campaignStructuralResponse)state.forEachActive((id,x,y,z)=>{const a=owner.activeIds.get(id);if(!a)return;const n=a.root?Math.hypot(x,y,z):Math.hypot(Math.fround(x),Math.fround(y),Math.fround(z));if(!n)return;let e=extra.get(a.entry);if(!e)extra.set(a.entry,e={root:0,branch:0});if(a.root)e.root=n;else e.branch=Math.max(e.branch,n)})
 return extra
}
export function campaignWoodContactPass(game,dt,{hardEnvelope=false}={}){
 const visit=game.forestVisit,reaction=visit?.reaction
 if(dt!==1/60||game.mode!=='play'||game.i!==0||game.data.free||game.voxelMode||game.connection?.active||!visit?.matches(game)||visit.retired||game.vegetationResponse!==reaction||reaction.state.disposed||!reaction.active)return null
 const c=game.climate,s=c.state,field=c.fieldChapter===game.i?c.field:null
 if(!s.spatial||!field)return null
 const owner=prepareCampaignWoodContact(visit);if(!owner)return null
 const {rows}=owner,branchPose=reaction.branchPose,branchRevision=branchPose?.revision,branchTick=branchPose?.tick;if(branchPose&&branchTick!==reaction.state.tick)return null;const snapshot=vegetationPoseSnapshot({tick:reaction.state.tick+1,time:s.windTravel,strength:s.windScale??s.wind,origin:[0,0],field:{size:field.size,bytes:field.windImage,bounds:[field.min,1/(field.cell*field.size),.5/field.size],blend:field.blend,revision:field.revision}})
 const tight=campaignStructuralResponse&&!hardEnvelope,extra=tight?activeWoodQueryPadding(owner,reaction.state):null,queryBox=row=>tight?row.restBox:row.box,pad=row=>{const e=extra?.get(row);return e?e.root+e.branch:0}
 const frames=new Map(),sample=new Float64Array(3),scratch=new T.Matrix4();let ordered=null,order=null,length=-1
 const refresh=()=>{if(ordered!==game.obstacles||length!==game.obstacles.length){ordered=game.obstacles;length=ordered.length;order=new Map(ordered.map((o,i)=>[o,i]))}}
 const describes=o=>rows.has(o)&&order.has(o)
 function targets(base,from,to,radius){refresh();const out=base.filter(o=>order.has(o)&&!describes(o));for(const [o,row] of rows)if(order.has(o)&&overlaps(queryBox(row),from,to,radius+pad(row)))out.push(o);return out.sort((a,b)=>order.get(a)-order.get(b))}
 function describe(o,q){const row=rows.get(o);if(!row||!order.has(o)||!overlaps(queryBox(row),q.from,q.to,q.radius+pad(row),q.maxFraction))return null;if(branchPose&&(branchPose.revision!==branchRevision||branchPose.tick!==branchTick))throw Error('Stale branch pose query');let frame=frames.get(o);if(!frame){const m=f32(reactionMatrix(row.descriptor,reaction.state,sample,scratch).elements);frame=row.surface.prepare({snapshot,instanceMatrix:m,modelMatrix:identity,limbResponses:row.limbResponses,rootOffsets:row.rootOffsets,crown:row.descriptor.crown});frames.set(o,frame)}return frame.describe(q)}
 refresh()
 if(game.obstacles.some(o=>(o.kind==='tree'||o.kind==='cypress')&&!rows.has(o)))return null
 return Object.freeze({targets,describes,describe})
}
