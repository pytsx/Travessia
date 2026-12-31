import test from 'node:test'
import assert from 'node:assert/strict'
import {Game} from '../games/divina-comedia/src/jogo.js'
import {fresh} from '../games/divina-comedia/src/memoria.js'
import {createCampaignForestVisit} from '../games/divina-comedia/src/campaign-forest-visit.js'
import {campaignTreeModel,campaignApprovedBarkMaterial} from '../games/divina-comedia/src/campaign-tree-visual.js'
import {campaignBarkRecipeFor} from '../games/divina-comedia/src/tree-bark-material.js'

test('approved Selva owned visit selects exact natural peel, continuous root, rim and edge without experimental query',()=>{
 const game=new Game({...fresh('Casca oficial'),origin:'fire',seeds:{0:234890}})
 let visit
 try{
  visit=createCampaignForestVisit(game);assert.ok(visit.grounding&&!visit.groundingFallback)
  for(const row of visit.manifest.trees){
   const {model}=visit.tree(row.index)
   const exact=campaignTreeModel(row.variant,'directional','weathered',true,{ownerGrounding:true,barkPeel:'natural',rootChart:'continuous',barkRim:true,barkEdge:true})
   assert.equal(model,exact,'production host selects the same cached geometry as the approved explicit recipe')
   assert.ok(campaignApprovedBarkMaterial(model))
   assert.ok(model.wood[0][2].barkRimChart)
   assert.ok(Object.hasOwn(model.wood[0][2].bark,'edgeExtraTriangles'))
   assert.ok(model.rootGroundAnchors)
  }
  assert.ok(campaignBarkRecipeFor({},true).morphology)
 }finally{visit?.dispose();game.disposeForestVisit();game.disposeMotion()}
})
test('unowned and nonapproved owned models do not inherit the Selva activation; explicit legacy overrides remain possible',()=>{
 const key='forest_oak_mature'
 const base=campaignTreeModel(key,'directional','weathered',true,{ownerGrounding:true})
 const legacy=campaignTreeModel(key,'directional','weathered',true,{ownerGrounding:true,approvedBark:true,barkPeel:false,barkRim:false,barkEdge:false,rootChart:'legacy'})
 assert.equal(base,legacy)
 assert.equal(campaignApprovedBarkMaterial(base),false)
 const loose=campaignTreeModel(key,'directional','weathered',true,{approvedBark:true})
 assert.equal(campaignApprovedBarkMaterial(loose),false);assert.ok(!loose.rootGroundAnchors)
 const garden=new Game({...fresh('Jardim anterior'),chapter:5,seeds:{5:234890}})
 try{assert.ok(!garden.forestVisit,'Jardim remains outside the Normal Selva forest owner');assert.throws(()=>createCampaignForestVisit(garden),/Normal Selva only/)}
 finally{garden.disposeForestVisit();garden.disposeMotion()}
})
