import test from 'node:test'
import assert from 'node:assert/strict'
import {vegetationDescriptor,vegetationPoseSnapshot} from '@travessia/engine/graphics'
import {solveCrownGrowth,growPoint} from '@travessia/engine/crown-growth'
import {campaignTreeModel,campaignTreeScale,campaignTreeVariants} from '../src/campaign-tree-visual.js'
import {prepareCampaignWoodContact} from '../src/campaign-wood-contact.js'
import {prepareCampaignLink} from '../src/campaign-bridge-state.js'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'

test('both approved oaks follow steep banks at every LOD, with all five buttresses fixed',()=>{
 const field={height:(x,z)=>2.3*Math.max(0,x-.55)+.3*z},p=[]
 let wouldIntersect=0,roots=0
 for(const key of campaignTreeVariants){
  const model=campaignTreeModel(key,'directional','weathered',true,{ownerGrounding:true,approvedBark:true})
  for(const yaw of [0,1.6,3.9,4.75,5.5])for(const [r,h] of [[.54,7],[.72,8],[.32,14]]){
   const m=vegetationDescriptor()(0,0,0,...campaignTreeScale(model,{r,h}),yaw,5).m.elements
   const solved=solveCrownGrowth(model,m,field)
   assert(solved.deficit<.001)
   const gap=(x,y,z)=>m[5]*y-field.height(x*m[0]+z*m[8],x*m[2]+z*m[10])
   for(const [v,,a] of model.wood)for(let i=0;i<a.limbGroups.length;i++){
    const x=v[5*i],y=v[5*i+1],z=v[5*i+2]
    growPoint(solved.data,x,y,z,p)
    if(a.rootGround[i*3]!==21||a.rootGround[i*3+1]!==21){
      roots++
      assert(p[0]===x&&p[1]===y&&p[2]===z)
    }
    if(a.limbGroups[i]){
      if(gap(x,y,z)<0)wouldIntersect++
      assert(gap(...p)>0)
    }
   }
  }
 }
 assert(wouldIntersect>0&&roots>0)
})

test('actual swept wood uses the lifted shell in the narrow phase and retains authored obstacles',()=>{
 const g=new Game({...fresh('Encosta'),seeds:{0:234890,1:234891}}),plan=prepareCampaignLink(g)
 try{
  const trees=g.prepareForestVisit(),owner=prepareCampaignWoodContact(trees)
  const row=trees.manifest.trees.find(r=>r.obstacle&&Math.abs(r.source.x+43.2767873)<.001)
  const {model,descriptor}=trees.tree(row.index),{crown}=descriptor
  const entry=owner.rows.get(row.obstacle),m=Array.from(descriptor.m.elements,Math.fround)
  const options={snapshot:vegetationPoseSnapshot({tick:0,time:0,strength:0}),instanceMatrix:m,
   modelMatrix:[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1],rootOffsets:entry.rootOffsets}
  const surface=entry.surface.prepare({...options,crown}),raw=entry.surface.prepare(options)
  const [data,ix,a]=model.wood[0],q=[]
  const world=([x,y,z])=>({x:m[12]+m[0]*x+m[8]*z,y:m[13]+m[5]*y,z:m[14]+m[2]*x+m[10]*z})
  let hits=0
  for(const i of new Set(ix)){
    if(!a.limbGroups[i])continue
    const src=data.slice(i*5,i*5+3),old=world(src)
    if(old.y>g.field.height(old.x,old.z)-.5)continue
    const p=world(growPoint(crown.data,...src,q))
    assert(p.y>g.field.height(p.x,p.z))
    assert(surface.nearest(p,.001)?.distance<.0001)
    assert.equal(raw.nearest(p,.002),null)
    const query={from:p,to:{...p,y:p.y+.25},radius:.012}
    const local=surface.describe(query),full=surface.describe({...query,full:true})
    const face=ix.indexOf(i)
    assert(local?.faceIds.includes(Math.floor(face/3)))
    assert.equal(full.faceIds.length,ix.length/3)
    if(++hits===4)break
  }
  assert.equal(hits,4)
 }finally{for(const game of [g,plan.next]){game.disposeForestVisit();game.disposeMotion()}}
})
