import {createVegetationBranchTable,branchResponseProfile,structuralBranchProfile,structuralRootProfile,structuralBranchResponseMax,structuralRootResponseMax} from '@travessia/engine/vegetation-branch-response'
import {vegetationDescriptor} from '@travessia/engine/graphics'
import {campaignForestManifest} from './campaign-forest.js'
import {campaignTreeModel,campaignTreeScale,campaignTreeBounds,campaignCanopy,campaignWoodStyle,campaignArticulated,campaignBranchImpact,campaignStructuralResponse} from './campaign-tree-visual.js'
import {campaignVegetationResponse,reactionLocalHeight,bindReactionDescriptor} from './vegetation-response.js'

// Game owns one visit's simulation rows/state. Scene objects borrow copies
// of authored rest poses. Retirement stops simulation ownership immediately;
// a still-visible transition scene may safely render the final committed pose
// until its last presentation lease is released.
export function createCampaignForestVisit(game){
 const {field,seed,i:chapter,scenery,obstacles}=game
 const manifest=campaignForestManifest({field,seed,chapter,scenery,obstacles}),make=vegetationDescriptor(),heights=new Map(),trees=new Map(),reactiveTrees=[],bushes=[],branchRows=[],rootStructures=new Map()
 for(const row of manifest.trees){
  const model=campaignTreeModel(row.variant,campaignCanopy,campaignWoodStyle,campaignArticulated),[sx,sy,sz]=campaignTreeScale(model,row.source),{x,y,z,h,spin}=row.source
  const d=campaignTreeBounds(model,make(x,y,z,sx,sy,sz,spin,h*.86))
  if(!heights.has(row.variant))heights.set(row.variant,reactionLocalHeight(model.wood,model.leaf,model.sectors))
  bindReactionDescriptor(d,row.id,'tree',heights.get(row.variant));if(campaignStructuralResponse&&model.articulation){const structure=structuralRootProfile(row.source);rootStructures.set(row.id,structure);d.bounds.radius+=Math.max(0,structure.response.maxDeflectionM-.16)}trees.set(row.index,{row,model,descriptor:d})
  if(row.obstacle)reactiveTrees.push({source:row.obstacle,descriptor:d,variant:row.variant});if(campaignBranchImpact&&model.articulation)branchRows.push({id:d.reactionId,x:d.m.elements[12],z:d.m.elements[14],groups:model.articulation.map(r=>({...r,reactionId:d.reactionId+':l:'+r.id,profile:branchResponseProfile(r,d.m.elements).profile,...(campaignStructuralResponse?{structure:structuralBranchProfile(r,d.m.elements)}:{})}))})
 }
 for(const b of manifest.bushes)bushes.push(bindReactionDescriptor(make(...b.args),b.id,'bush',0))
 const branchPose=campaignBranchImpact?createVegetationBranchTable(branchRows,{responseMax:campaignStructuralResponse?structuralBranchResponseMax:undefined}):null,reaction=campaignVegetationResponse(manifest.patches,bushes,reactiveTrees,'dante-veg-'+chapter+'-'+seed,branchPose,branchPose&&campaignStructuralResponse?rootStructures:null)
 let retired=false,borrows=0
 const release=()=>{if(retired&&borrows===0)reaction.state.dispose()}
 const copy=d=>({...d,m:d.m.clone(),bounds:d.bounds.clone()})
 const visit={manifest,reaction,
  matches:g=>!retired&&g.i===chapter&&g.seed===seed&&g.field===field&&g.scenery===scenery,
  // A retry may reuse a resident render scene only when all authored
  // poses and compact cover rows still match. Native owner references can
  // differ across visits; their visible descriptors must not.
  samePresentation(next){
   if(!next||next.retired||next.seed!==seed||next.chapter!==chapter||next.field!==field)return false
   const other=next.manifest
   if(manifest.trees.length!==other.trees.length||manifest.bushes.length!==other.bushes.length||manifest.patches.size!==other.patches.size)return false
   for(let i=0;i<manifest.trees.length;i++){
    const a=manifest.trees[i],b=other.trees[i]
    if(a.id!==b.id||a.variant!==b.variant||a.leaf!==b.leaf||['kind','x','y','z','r','h','spin'].some(k=>a.source[k]!==b.source[k]))return false
   }
   for(let i=0;i<manifest.bushes.length;i++){
    const a=manifest.bushes[i],b=other.bushes[i]
    if(a.id!==b.id||a.args.some((v,j)=>v!==b.args[j]))return false
   }
   const keys=other.patches.keys()
   for(const [key,a] of manifest.patches){if(keys.next().value!==key)return false;const b=other.patches.get(key);if(!b||a.length!==b.length||a.some((v,i)=>v!==b[i]))return false}
   return true
  },
  get seed(){return seed},get chapter(){return chapter},get field(){return field},

  tree(index){const t=trees.get(index);if(!t)throw Error('Unknown authored tree');return {model:t.model,descriptor:copy(t.descriptor),row:t.row}},
  bushesForView(localHeight){return bushes.map(d=>{const view=copy(d);view.reactionHeight=localHeight*Math.abs(view.m.elements[5]);return view})},
  borrow(){if(retired)throw Error('Forest visit retired');borrows++;let released=false;return {dispose(){if(!released){released=true;borrows--;release()}}}},
  dispose(){if(!retired){retired=true;release()}},
  get retired(){return retired},get borrows(){return borrows}
 }
 return Object.freeze(visit)
}
