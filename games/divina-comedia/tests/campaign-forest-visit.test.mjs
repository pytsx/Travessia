import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
import {prepareCampaignLink,adoptCampaignLink} from '../src/campaign-bridge-state.js'
import {createCampaignForestVisit} from '../src/campaign-forest-visit.js'
import {vegetationDescriptor} from '@travessia/engine/graphics'
import {solveRootGrounding} from '@travessia/engine/root-grounding'
import {campaignTreeModel,campaignTreeScale,campaignTreeBounds,campaignCanopy,campaignWoodStyle,campaignArticulated,campaignStructuralResponse} from '../src/campaign-tree-visual.js'
import {createVegetationBranchTable,branchResponseProfile,structuralBranchProfile,structuralRootProfile,structuralBranchResponseMax} from '@travessia/engine/vegetation-branch-response'
import {vegetationProfiles} from '@travessia/engine/vegetation-reaction'
import {campaignVegetationResponse,reactionLocalHeight,bindReactionDescriptor} from '../src/vegetation-response.js'
const pack=JSON.parse(gunzipSync(readFileSync(new URL('../../../engine/assets/vegetation.gz',import.meta.url)))),bushHeight=reactionLocalHeight(pack.bush.lods)
for(const seed of [234890,60135])test('Game forest owner matches independent '+(campaignStructuralResponse?'structural':'old visual')+' pressure and paid impact '+seed,()=>{
 const g=new Game({...fresh('Forest owner'),seeds:{0:seed}}),before=createCampaignForestVisit(g),prepared=prepareCampaignLink(g);assert(!before.matches(g));before.dispose()
 const visit=createCampaignForestVisit(g),make=vegetationDescriptor(),oldTrees=[],oldBush=[],structuralRoots=new Map(),expectedBranches=[]
 try{
 for(const row of visit.manifest.trees){
  const model=campaignTreeModel(row.variant,campaignCanopy,campaignWoodStyle,campaignArticulated,{ownerGrounding:true}),[sx,sy,sz]=campaignTreeScale(model,row.source),{x,y,z,h,spin}=row.source
  const d=bindReactionDescriptor(campaignTreeBounds(model,make(x,y,z,sx,sy,sz,spin,h*.86)),row.id,'tree',reactionLocalHeight(model.wood,model.leaf,model.sectors)),copy=visit.tree(row.index).descriptor
  // Independent recipe reconstruction from authored geometry, not the live owner.
  const ground=solveRootGrounding(model.rootGroundAnchors,d.m.elements,(x,z)=>g.field.height(x,z));assert(ground)
  d.rootGrounding={offsets:ground.offsets,maxAbs:ground.maxAbs,baseOffset:ground.baseOffset};d.bounds.radius+=ground.maxAbs
  assert.deepEqual(copy.rootGrounding,d.rootGrounding)
  if(campaignStructuralResponse&&model.articulation){
   const root=structuralRootProfile(row.source);structuralRoots.set(row.id,root)
   d.bounds.radius+=Math.max(0,root.response.maxDeflectionM-vegetationProfiles.tree.maxDeflectionM)
   expectedBranches.push({id:row.id,x:d.m.elements[12],z:d.m.elements[14],groups:model.articulation.map(r=>({...r,profile:branchResponseProfile(r,d.m.elements).profile,reactionId:row.id+':l:'+r.id,structure:structuralBranchProfile(r,d.m.elements)}))})
  }
  assert.deepEqual(copy.m.elements,d.m.elements);assert.equal(copy.reactionHeight,d.reactionHeight);assert.equal(copy.restRadius,d.restRadius);assert.equal(copy.bounds.radius,d.bounds.radius);assert.deepEqual(copy.bounds.center,d.bounds.center);assert.notEqual(copy.m,visit.tree(row.index).descriptor.m)
  if(row.obstacle)oldTrees.push({source:row.obstacle,descriptor:d})
 }
 for(const b of visit.manifest.bushes)oldBush.push(bindReactionDescriptor(make(...b.args),b.id,'bush',bushHeight))
 const visualBush=visit.bushesForView(bushHeight);for(let i=0;i<oldBush.length;i++){assert.deepEqual(visualBush[i].m.elements,oldBush[i].m.elements);assert.equal(visualBush[i].reactionHeight,oldBush[i].reactionHeight);assert.equal(visualBush[i].bounds.radius,oldBush[i].bounds.radius)}
 const expectedPose=campaignStructuralResponse?createVegetationBranchTable(expectedBranches,{responseMax:structuralBranchResponseMax}):null
 if(campaignStructuralResponse){assert(expectedPose);assert.notEqual(expectedPose,visit.reaction.branchPose);assert.deepEqual(visit.reaction.branchPose.keys,expectedPose.keys);for(const row of expectedBranches){const a=visit.reaction.branchPose.owner(row.id),b=expectedPose.owner(row.id);assert.deepEqual([...a.groups],[...b.groups]);assert.notEqual(a.values,b.values)}}
 const old=campaignVegetationResponse(visit.manifest.patches,oldBush,oldTrees,visit.reaction.sourceId,expectedPose,campaignStructuralResponse?structuralRoots:null),a=visit.reaction,b=old,tree=oldTrees[0],point=oldBush[0],samples=[new Float64Array(3),new Float64Array(3)],lease=visit.borrow()
 const limb=campaignStructuralResponse?expectedPose.owner(tree.descriptor.reactionId).groups.values().next().value:null;let sawLocalized=false
 try{for(let t=0;t<180;t++){
  const body={x:t%3===0?tree.source.x:point.x,z:t%3===0?tree.source.z:point.z,r:.38,grounded:t%11!==0},feet=t%3===0?g.field.height(body.x,body.z):point.m.elements[13]
  for(const state of [a,b]){state.frame();state.wall(tree.source,2,0);state.begin(body,feet);if(t===20)state.impact({type:'terminated',reason:'wall',target:tree.source,projectile:{vx:5,vy:0,vz:0,physicalStimulus:{version:1,sourceId:state.sourceId,mode:'impact',energyJ:500,radiusM:.2,durationTicks:0}},point:{x:body.x,y:feet,z:body.z},contactId:'1:0'});if(t===80&&limb){const receipt=state.impact({type:'terminated',reason:'wall',target:tree.source,projectile:{vx:5,vy:0,vz:0,physicalStimulus:{version:1,sourceId:state.sourceId,mode:'impact',energyJ:6000,radiusM:.2,durationTicks:0}},point:{x:body.x,y:feet,z:body.z},surfaceContact:{status:'surface',articulation:{group:limb.id,lever:.75}},contactId:'2:0'});assert.equal(receipt.id,limb.reactionId);assert.ok(receipt.appliedJ>0&&receipt.appliedJ<=receipt.allocatedJ)}state.finish()}
  assert.deepEqual(a.stats,b.stats);assert.deepEqual(a.inspectPressure(),b.inspectPressure())
  if(limb){assert.equal(a.branchPose.active,b.branchPose.active);assert.deepEqual(a.branchPose.values,b.branchPose.values);if(a.branchPose.active)sawLocalized=true}
  for(const row of [tree.descriptor.reactionId,point.reactionId,...(limb?[limb.reactionId]:[]),...a.inspectPressure().map(r=>r.id)]){a.state.sample(row,samples[0]);b.state.sample(row,samples[1]);assert.deepEqual(samples[0],samples[1])}
 }
 if(limb)assert(sawLocalized);else assert.equal(a.branchPose.active,0)
 const copy=visit.tree(visit.manifest.trees[0].index).descriptor;copy.leafLod=2;assert.equal(visit.tree(visit.manifest.trees[0].index).descriptor.leafLod,undefined)
 lease.dispose();assert.equal(visit.borrows,0);assert.equal(a.state.tick,180);assert(!a.state.disposed);const lease2=visit.borrow();assert.equal(a.state.tick,180);lease2.dispose()
 }finally{old.state.dispose();lease.dispose()}
 }finally{visit.dispose();visit.dispose();assert(visit.reaction.state.disposed);assert.throws(()=>visit.borrow());g.disposeMotion();g.disposeForestVisit();prepared.next.disposeMotion();prepared.next.disposeForestVisit()}
})
test('normal Game owns one fixed-step visit without visual assets; scene retirement waits for final borrower',async()=>{
 const g=new Game({...fresh('Headless forest'),seeds:{0:234890,1:60135}})
 let old=null,lease=null,next=null
 try{
  assert.equal(g.forestVisit,null);assert.equal(g.vegetationResponse,null)
  const prepared=prepareCampaignLink(g);next=prepared.next
  old=g.prepareForestVisit();assert.equal(g.vegetationResponse,old.reaction);assert.equal(g.prepareForestVisit(),old)
  lease=old.borrow();await g.prepareMotion();assert.equal(old.reaction.state.disposed,false)
  g.mode='play';g.tick(1/60,{},1);assert.equal(old.reaction.state.tick,1)
  g.mode='pause';g.tick(1/60,{},2);assert.equal(old.reaction.state.tick,1)
  g.disposeMotion();assert.equal(g.forestVisit,old);assert(!old.reaction.state.disposed)
  g.connection={active:true};assert.equal(g.prepareForestVisit(),old);g.connection=null
  g.load(0);assert.equal(g.forestVisit,null);assert.equal(old.retired,true);assert.equal(old.reaction.state.disposed,false)
  assert.throws(()=>old.borrow());lease.dispose();lease=null;assert(old.reaction.state.disposed)
  const newVisit=g.prepareForestVisit();assert.notEqual(newVisit,old);assert.equal(newVisit.reaction.state.tick,0)
  g.disposeForestVisit();g.disposeForestVisit();assert(newVisit.reaction.state.disposed)
 }finally{lease?.dispose();g.disposeForestVisit();g.disposeMotion();next?.disposeForestVisit();next?.disposeMotion()}
})
test('only supported normal Selva acquires Game ownership; exact old receiver not replaced',()=>{
 const normal={...fresh('Forest modes'),seeds:{0:42}}
 for(const g of [new Game({...normal},()=>{},{forestOwnership:false}),new Game({...normal,free:true}),new Game({...normal,chapter:1}),new Game({...normal})]){
  try{if(g.forestOwnership&&g.i===0&&!g.data.free)g.voxelMode=true;assert.equal(g.prepareForestVisit(),null)}
  finally{g.disposeForestVisit();g.disposeMotion()}
 }
 const g=new Game({...normal}),legacy={state:{disposed:false}}
 try{g.vegetationResponse=legacy;assert.equal(g.prepareForestVisit(),null);assert.equal(g.vegetationResponse,legacy)}
 finally{g.disposeForestVisit();g.disposeMotion()}
})
test('bridge topology is finalized before active ownership, same preparation is idempotent, actual adoption retires source only',async()=>{
 const g=new Game({...fresh('Forest bridge'),seeds:{0:234890,1:234891}})
 let plan=null,lease=null
 try{
  const premature=g.prepareForestVisit();assert.equal(premature.reaction.state.tick,0)
  plan=prepareCampaignLink(g);assert(premature.retired&&premature.reaction.state.disposed)
  const source=g.prepareForestVisit();lease=source.borrow()
  assert.equal(prepareCampaignLink(g,plan),plan);assert.equal(g.forestVisit,source)
  await g.prepareMotion();g.mode='play';g.tick(1/60,{},1)
  assert.equal(source.reaction.state.tick,1)
  assert.equal(prepareCampaignLink(g,plan),plan);assert.equal(g.prepareForestVisit(),source)
  const scenery=g.scenery
  g.scenery=[...scenery];assert.throws(()=>g.prepareForestVisit(),/Cannot reauthor active forest visit/);g.scenery=scenery
  const cancelled=prepareCampaignLink(g,plan).next;cancelled.disposeForestVisit();assert(!source.retired)
  g.disposeMotion();g.connection={active:true};assert.equal(g.prepareForestVisit(),source);assert(!source.retired)
  g.level.taken.push(...g.items.map(x=>x.id));g.items.forEach(x=>x.taken=true);g.level.dead.push(g.mission.bossId);g.level.heard=true;g.mission.refresh()
  assert.equal(g.mission.finished,true)
  adoptCampaignLink(g,plan.next,plan.link);assert.equal(g.i,1);assert.equal(g.forestVisit,null)
  assert(source.retired);assert(!source.reaction.state.disposed);assert.equal(source.reaction.state.tick,1)
  assert.throws(()=>source.borrow());lease.dispose();lease=null;assert(source.reaction.state.disposed)
 }finally{lease?.dispose();g.disposeForestVisit();g.disposeMotion();plan?.next.disposeForestVisit();plan?.next.disposeMotion()}
})
test('resident render reuse is authorized by equal actual packed rows and rest poses, not stale owner identity',()=>{
 const g=new Game({...fresh('Forest resident retry'),seeds:{0:234890,1:234891}})
 let plan=null,lease=null,one=null,two=null
 try{
  plan=prepareCampaignLink(g);one=createCampaignForestVisit(g);two=createCampaignForestVisit(g)
  assert(one.samePresentation(two));assert(two.samePresentation(one));assert.notEqual(one.reaction,two.reaction)
  lease=one.borrow();one.dispose();assert(one.samePresentation(two));assert(!one.reaction.state.disposed)
  const key=two.manifest.patches.keys().next().value,row=two.manifest.patches.get(key),original=row[0]
  row[0]+=1;assert(!one.samePresentation(two));row[0]=original;assert(one.samePresentation(two))
  lease.dispose();lease=null;assert(one.reaction.state.disposed)
 }finally{lease?.dispose();one?.dispose();two?.dispose();g.disposeForestVisit();g.disposeMotion();plan?.next.disposeMotion()}
})
