// Full CPU evaluation across actual authored tree variants/LOD and hard
// presentation + native culling envelopes. No rendering or state mutation.
import assert from 'node:assert/strict'
import * as T from 'three'
import {Game} from '../games/divina-comedia/src/jogo.js'
import {fresh} from '../games/divina-comedia/src/memoria.js'
import {campaignStructuralResponse,campaignTreeVariants,campaignLimbAmplitude} from '../games/divina-comedia/src/campaign-tree-visual.js'
import {prepareCampaignLink} from '../games/divina-comedia/src/campaign-bridge-state.js'
import {prepareCampaignWoodContact,activeWoodQueryPadding} from '../games/divina-comedia/src/campaign-wood-contact.js'
import {reactionMatrix} from '../games/divina-comedia/src/vegetation-response.js'
import {vegetationVertexArrays,vegetationPoseSnapshot,evaluateVegetationPose} from '../engine/src/vegetation.js'
import {vegetationParts} from '../engine/src/vegetation-catalogue.js'
import {structuralBranchResponseMax,structuralRootResponseMax} from '../engine/src/vegetation-branch-response.js'
assert(campaignStructuralResponse,'Run active calibrated source')
const g=new Game({...fresh('Structural cull bound'),origin:'fire',difficulty:.57,seeds:{0:234890}}),bridge=prepareCampaignLink(g)
try{
 const visit=g.prepareForestVisit(),owner=prepareCampaignWoodContact(visit),rows=visit.manifest.trees.filter(r=>r.obstacle),picked=new Map()
 for(const id of ['t:130','t:16']){const q=rows.find(r=>r.id===id);assert(q);picked.set(q.id,q)}
 for(const variant of campaignTreeVariants){const rr=rows.filter(r=>r.variant===variant);for(const key of ['r','h']){const sorted=[...rr].sort((a,b)=>a.source[key]-b.source[key]);for(const q of [sorted[0],sorted.at(-1)])picked.set(q.id,q)}}
 const I=new T.Matrix4().elements.map(Math.fround),bytes=new Uint8Array(32*32*4).fill(255),field={size:32,bytes,bounds:[-80,1/160,.5/32],blend:1,revision:1},world=new T.Vector3()
 let tested=0,sphereSlack=Infinity,boxSlack=Infinity,tightSlack=Infinity
 for(const row of picked.values()){
  const {model,descriptor:d}=visit.tree(row.index),o=owner.rows.get(row.obstacle),arrays=[]
  for(const [kind,lods] of [['wood',model.wood],['leaf',model.sectors?[model.leaf[0],...model.leaf.slice(1),...model.sectors]:model.leaf]])for(let i=0;i<lods.length;i++)arrays.push({kind,i,a:vegetationVertexArrays(lods[i],vegetationParts[kind])})
  for(const axis of [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]])for(const amplitude of [1,.5,0]){
   const root=axis.map(x=>x*structuralRootResponseMax*amplitude),branch=axis.map(x=>Math.fround(-x*structuralBranchResponseMax*amplitude)),groups=visit.reaction.branchPose.owner(d.reactionId).groups,state={sample(id,out){out.set(root);return true},forEachActive(fn){fn(d.reactionId,...root);for(const group of groups.values())fn(group.reactionId,...branch)}},matrix=Array.from(reactionMatrix(d,state,new Float64Array(3),new T.Matrix4()).elements,Math.fround),snap=vegetationPoseSnapshot({tick:1,time:axis[0]+2*axis[1]+3*axis[2]+15,strength:2.6,field})
   const displacement=activeWoodQueryPadding(owner,state).get(o)??{root:0,branch:0},pad=displacement.root+displacement.branch
   assert.ok(Math.abs(displacement.root-structuralRootResponseMax*amplitude)<1e-8)
   assert.ok(Math.abs(displacement.branch-structuralBranchResponseMax*amplitude)<1e-6)
   for(const {kind,i,a} of arrays){const profile={...vegetationParts[kind],space:'batch',limbAmplitude:campaignLimbAmplitude,limbResponseMax:structuralBranchResponseMax}
    for(let j=0;j<a.bend.length;j++){const pos=evaluateVegetationPose(snap,{position:a.positions.subarray(j*3,j*3+3),bend:a.bend[j],limbFlex:a.limbFlex?.subarray(j*4,j*4+4)??null,limbResponse:a.limbGroups?.[j]?branch:[0,0,0],...profile,instanceMatrix:matrix,modelMatrix:I});world.fromArray(pos)
     const ss=d.bounds.radius-world.distanceTo(d.bounds.center);sphereSlack=Math.min(sphereSlack,ss);assert.ok(ss>=-.00015,JSON.stringify({row:row.id,kind,i,j,ss}));tested++
     if(kind==='wood'&&i===0){const b=o.box,bs=Math.min(world.x-b.min.x,b.max.x-world.x,world.y-b.min.y,b.max.y-world.y,world.z-b.min.z,b.max.z-world.z);boxSlack=Math.min(boxSlack,bs);assert.ok(bs>=-.00015,JSON.stringify({row:row.id,kind,i,j,bs}));const tight=o.restBox,ts=Math.min(world.x-tight.min.x,tight.max.x-world.x,world.y-tight.min.y,tight.max.y-world.y,world.z-tight.min.z,tight.max.z-world.z)+pad;tightSlack=Math.min(tightSlack,ts);assert.ok(ts>=-.00015,JSON.stringify({row:row.id,kind,i,j,ts,amplitude,pad}))}
    }
   }
  }
 }
 console.log('STRUCTURAL CULL FULL CPU',JSON.stringify({picked:[...picked.keys()],vertices:tested,sphereSlack,boxSlack,tightSlack,root:structuralRootResponseMax,branch:structuralBranchResponseMax}))
}finally{g.disposeMotion();g.disposeForestVisit();bridge.next.disposeMotion();bridge.next.disposeForestVisit()}
