import {solveCrownGrowth} from '@travessia/engine/crown-growth'
import {finishSteps} from '@travessia/engine'
import {createCampaignMossEvolution} from './campaign-moss-evolution.js'
import {createVegetationBranchTable,branchResponseProfile,structuralBranchProfile,structuralRootProfile,structuralBranchResponseMax,structuralRootResponseMax} from '@travessia/engine/vegetation-branch-response'
import {vegetationDescriptor} from '@travessia/engine/graphics'
import {campaignForestManifest} from './campaign-forest.js'
import {solveRootGrounding} from '@travessia/engine/root-grounding'
import {campaignTreeModel,campaignTreeScale,campaignTreeBounds,campaignCanopy,campaignWoodStyle,campaignArticulated,campaignBranchImpact,campaignStructuralResponse} from './campaign-tree-visual.js'
import {campaignVegetationResponse,reactionLocalHeight,bindReactionDescriptor} from './vegetation-response.js'

// Game owns one visit's simulation rows/state. Scene objects borrow copies
// of authored rest poses. Retirement stops simulation ownership immediately;
// a still-visible transition scene may safely render the final committed pose
// until its last presentation lease is released.
export function createCampaignForestVisit(game){
 return finishSteps(createCampaignForestVisitSteps(game))
}
export function* createCampaignForestVisitSteps(game){
 const {field,seed,i:chapter,scenery,obstacles}=game
 const manifest=campaignForestManifest({field,seed,chapter,scenery,obstacles}),make=vegetationDescriptor(),heights=new Map(),trees=new Map(),reactiveTrees=[],bushes=[],branchRows=[],rootStructures=new Map(),rootRows=[]
 // Preflight before any simulation/render lease or native mesh exists.
 // A root model and owner pose must be consistent across the visit's
 // instanced variant groups. Extreme unsupported owners select a single
 // previous non-grounded presentation for the whole visit, explicitly.
 const prepare=(row,ownerGrounding)=>{
  const model=campaignTreeModel(row.variant,campaignCanopy,campaignWoodStyle,campaignArticulated,{ownerGrounding,approvedBark:chapter===0&&ownerGrounding}),[sx,sy,sz]=campaignTreeScale(model,row.source.mature??row.source),{x,y,z,h,spin}=row.source
  const d=campaignTreeBounds(model,make(x,y,z,sx,sy,sz,spin,h*.86)),solved=model.rootGroundAnchors?solveRootGrounding(model.rootGroundAnchors,d.m.elements,(x,z)=>field.height(x,z)):null
  return {row,model,d,solved}
 }
 let prepared=[]
 for(const row of manifest.trees){
  prepared.push(prepare(row,true))
  if(field.cover&&prepared.length%12===0)yield
 }
 const outOfBounds=prepared.filter(x=>x.model.rootGroundAnchors&&!x.solved)
 const groundingFallback=outOfBounds.length?Object.freeze({reason:'root-terrain-pose-limit',limitM:8,owners:Object.freeze(outOfBounds.map(x=>x.row.id)),chapter,seed}):null
 if(groundingFallback){console.warn('Forest terrain pose unsupported; using previous root presentation for entire visit',groundingFallback);prepared=manifest.trees.map(row=>prepare(row,false))}
 for(const {row,model,d,solved} of prepared){
  if(field.cover&&trees.size%6===0)yield
  d.crown=solveCrownGrowth(model,d.m.elements,field,row.source.oak)
  if(!heights.has(row.variant))heights.set(row.variant,reactionLocalHeight(model.wood,model.leaf,model.sectors))
  bindReactionDescriptor(d,row.id,'tree',heights.get(row.variant));if(solved){d.rootGrounding=Object.freeze({offsets:solved.offsets,maxAbs:solved.maxAbs,baseOffset:solved.baseOffset});d.bounds.radius+=solved.maxAbs;rootRows.push({id:d.reactionId,ground:d.rootGrounding,gradient:!!model.wood[0][2].rootGroundGradient})}if(campaignStructuralResponse&&model.articulation){const structure=structuralRootProfile(row.source);rootStructures.set(row.id,structure);d.bounds.radius+=Math.max(0,structure.response.maxDeflectionM-.16)}trees.set(row.index,{row,model,descriptor:d})
  if(row.obstacle)reactiveTrees.push({source:row.obstacle,descriptor:d,variant:row.variant});if(campaignBranchImpact&&model.articulation)branchRows.push({id:d.reactionId,x:d.m.elements[12],z:d.m.elements[14],groups:model.articulation.map(r=>({...r,reactionId:d.reactionId+':l:'+r.id,profile:branchResponseProfile(r,d.m.elements).profile,...(campaignStructuralResponse?{structure:structuralBranchProfile(r,d.m.elements)}:{})}))})
 }
 for(const b of manifest.bushes)bushes.push(bindReactionDescriptor(make(...b.args),b.id,'bush',0))
 if(field.cover)yield
 const branchPose=campaignBranchImpact?createVegetationBranchTable(branchRows,{responseMax:campaignStructuralResponse?structuralBranchResponseMax:undefined}):null,reaction=campaignVegetationResponse(manifest.patches,bushes,reactiveTrees,'dante-veg-'+chapter+'-'+seed,branchPose,branchPose&&campaignStructuralResponse?rootStructures:null)
 const grounding=rootRows.length?(()=>{if(!branchPose||rootRows.length!==manifest.trees.length)throw Error('Missing complete root terrain owner table');const values=new Float32Array(branchPose.rows*24);let maxAbs=0;for(const row of rootRows){const owner=branchPose.owner(row.id);if(!owner)throw Error('Missing root terrain owner');values.set(row.ground.offsets,owner.slot*24);maxAbs=Math.max(maxAbs,row.ground.maxAbs)}return Object.freeze({rows:branchPose.rows,values,maxAbs,gradient:rootRows.some(r=>r.gradient)})})():null
 let retired=false,borrows=0
 const release=()=>{if(retired&&borrows===0)reaction.state.dispose()}
 const copy=d=>({...d,m:d.m.clone(),bounds:d.bounds.clone()})
 const visit={manifest,reaction,grounding,groundingFallback,mossEvolution:createCampaignMossEvolution(game,manifest,{enabled:game.mossEvolutionEnabled}),
  matches:g=>!retired&&g.i===chapter&&g.seed===seed&&g.field===field&&g.scenery===scenery,
  // A retry may reuse a resident render scene only when all authored
  // poses and compact cover rows still match. Native owner references can
  // differ across visits; their visible descriptors must not.
  samePresentation(next){
   if(!next||next.retired||next.seed!==seed||next.chapter!==chapter||next.field!==field||!!grounding!==!!next.grounding)return false
   if(grounding&&(grounding.values.length!==next.grounding.values.length||grounding.values.some((v,i)=>v!==next.grounding.values[i])))return false
   if(JSON.stringify(groundingFallback)!==JSON.stringify(next.groundingFallback))return false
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
