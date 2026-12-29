import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
import {campaignVegetationResponse,grassReactionId,reactionMatrix,vegetationTreeObstacles,reactionLocalHeight,bindReactionDescriptor} from '../src/vegetation-response.js'
import {prepareCampaignLink} from '../src/campaign-bridge-state.js'
import {gunzipSync} from 'node:zlib'
import {readFileSync} from 'node:fs'
import {campaignTreeModel,campaignTreeVariants} from '../src/campaign-tree-visual.js'
import {vegetationProfiles} from '@travessia/engine/vegetation-reaction'
import {vegetationDescriptor} from '@travessia/engine/graphics'
const dt=1/60
const sample=new Float64Array(3)
test('sustained supported footprint bends original packed row; air/bridge does not; stationary recover and shared matrix',()=>{
  const data=new Float32Array([.12,0,.1,6,6,0,.66,.8,0,.8,6,6,0,.66])
  const h=campaignVegetationResponse(new Map([['0,0',data]]),[],[],'test')
  const id=grassReactionId('0,0',0),p={x:0,z:0,r:.39,grounded:true}
  for(let i=0;i<60;i++){h.frame();h.begin(p,.04);h.finish()}
  assert.equal(h.state.activeCount,1);h.state.sample(id,sample);assert.ok(Math.hypot(...sample)>.08)
  const d=vegetationDescriptor()(data[0],0,data[2],6,6,6,0,.66)
  d.reactionId=id;d.reactionHeight=.66
  const m=reactionMatrix(d,h.state,sample,new T.Matrix4())
  assert.deepEqual(m.elements.slice(12),d.m.elements.slice(12));assert.notDeepEqual(m.elements,d.m.elements)
  const held=h.state.revision
  for(let i=0;i<160;i++){h.frame();h.begin({...p,grounded:false},.04);h.finish()}
  h.state.sample(id,sample);assert.ok(Math.hypot(...sample)<1e-6);assert.ok(h.state.revision>held)
  for(let i=0;i<30;i++){h.frame();h.begin(p,2);h.finish()}
  assert.equal(h.state.activeCount,0)
  assert.strictEqual(reactionMatrix(d,h.state,sample,new T.Matrix4()),d.m)
})
test('only a real terminal winner by exact obstacle identity consumes vegetation energy, no replay',()=>{
 const source={kind:'tree'},descriptor={reactionId:'t:0'},h=campaignVegetationResponse(new Map(),[],[{source,descriptor}],'test')
 const b={vx:5,vy:0,vz:0,physicalStimulus:{version:1,sourceId:'test',mode:'impact',energyJ:500,radiusM:.2,durationTicks:0}}
 const hit={type:'terminated',reason:'wall',target:source,projectile:b,point:{x:0,y:0,z:0},contactId:'1:0'}
 h.frame();h.begin({grounded:false},0)
 h.impact({...hit,target:{kind:'tree'}});assert.equal(h.state.receiptCount,0)
 h.impact({...hit,reason:'terrain'});assert.equal(h.state.receiptCount,0)
 h.impact(hit);assert.equal(h.stats.lastImpact.status,'committed');assert.equal(h.stats.lastImpact.allocatedJ,500);assert.ok(h.stats.appliedJ>0&&h.stats.appliedJ<=500)
 h.impact(hit);assert.equal(h.stats.lastImpact.reason,'duplicate');h.finish()
 assert.equal(h.state.receiptCount,1);h.state.sample('t:0',sample);assert.ok(sample[0]>0)
})
test('actual campaign native KCC owns tree pressure and actual paid spell contact; pause does not advance',async()=>{
 const d=fresh('Vegetação',true);d.seeds={0:60135}
 const g=new Game(d);await g.prepareMotion();g.mode='play';g.mobs=[];g.friends=[]
 const tree=g.scenery.find(o=>o.kind==='tree'&&o.h>2&&o.r>.3)
 assert.ok(tree)
 const response=campaignVegetationResponse(new Map(),[],[{source:tree,descriptor:{reactionId:'t:0'}}],'test')
 g.vegetationResponse=response
 try{
   // CPU deterministic fixture positions relative to genuine authored tree;
   // actual native browser proof uses trusted movement instead of this setup.
   g.p.x=tree.x;g.p.z=tree.z+tree.r+g.p.r+.45;g.p.y=0;g.p.grounded=true;g.p.yaw=0;g.p.pitch=0
   g.mode='pause';g.tick(dt,{z:1});assert.equal(response.state.tick,0);g.mode='play'
   for(let i=0;i<120;i++)g.tick(dt,{z:1})
   assert.ok(response.stats.contactCount>0,JSON.stringify({p:g.p,tree,stats:response.stats}))
   response.state.sample('t:0',sample);assert.ok(Math.hypot(...sample)>0)
   g.p.x=tree.x;g.p.z=tree.z+tree.r+g.p.r+1.8;g.p.y=0;g.p.grounded=true;g.p.yaw=0;g.p.pitch=0;g.p.vx=0;g.p.vz=0
   g.equip('fire');for(let i=0;i<30;i++)g.tick(dt)
   const count=g.data.spells
   g.action('primary')
   assert.equal(g.data.spells,count+1)
   for(let i=0;i<45;i++)g.tick(dt)
   assert.equal(response.stats.lastImpact?.status,'committed',JSON.stringify(response.stats))
   assert.ok(response.stats.lastImpact.appliedJ>0)
 }finally{g.disposeMotion();response.state.dispose()}
})

test('actual bridge source and Eden arrival remap cloned visual heights only to unique native author identity',()=>{
  let clones=0
  for(const chapter of [0,4]){
    const data={...fresh('Bridge trees'),chapter,seeds:Object.fromEntries(Array.from({length:8},(_,i)=>[i,234890+i]))}
    const game=new Game(data),plan=prepareCampaignLink(game)
    for(const g of [game,plan.next].filter(g=>[0,5].includes(g.i))){
      const bind=vegetationTreeObstacles(g.obstacles)
      const rows=[]
      for(const [index,visual] of g.scenery.entries()){
        if(!['tree','cypress'].includes(visual.kind))continue
        const native=bind(visual)
        if(!native)continue
        assert.ok(g.obstacles.includes(native));if(native!==visual)clones++
        rows.push({source:native,descriptor:{reactionId:'t:'+index}})
      }
      assert.ok(rows.length)
      const host=campaignVegetationResponse(new Map(),[],rows,'test')
      for(const {source} of rows){
        host.frame();host.wall(source,2,0);host.begin({x:0,z:0,r:.38,grounded:true},0);host.finish()
        assert.ok(host.stats.pressure>=1)
      }
      host.state.dispose()
    }
  }
  assert.ok(clones>20,clones)
  const o={kind:'tree',x:1,z:2,r:.5,h:5,spin:1},clone={...o,y:3}
  assert.equal(vegetationTreeObstacles([o,{...o}])(clone),null)
  assert.equal(vegetationTreeObstacles([])(clone),null)
})

test('actual bush and tree mesh LOD/sector tip displacement bounded by shared profile, anchored root, culling allowance',()=>{
  const pack=JSON.parse(gunzipSync(readFileSync(new URL('../../../engine/assets/vegetation.gz',import.meta.url))))
  const model=campaignTreeModel(campaignTreeVariants[0])
  for(const [profile,parts,sy] of [['bush',[pack.bush.lods],1.2],['grass',[pack.grass.lods],6],['tree',[model.wood,model.leaf,model.sectors],2.6]]){
    const h=reactionLocalHeight(...parts),o=vegetationDescriptor()(1,3,2,1,sy,1,.4,1)
    bindReactionDescriptor(o,'test',profile,h)
    const cap=vegetationProfiles[profile].maxDeflectionM
    assert.equal(o.bounds.radius,1+cap);assert.equal(o.restRadius,1)
    const posed=reactionMatrix(o,{sample(id,out){out[0]=cap;out[1]=0;out[2]=0;return true}},new Float64Array(3),new T.Matrix4())
    const root=new T.Vector3(0,0,0)
    assert.ok(root.clone().applyMatrix4(posed).distanceTo(root.clone().applyMatrix4(o.m))<1e-10)
    for(const lods of parts)for(const [vertices] of lods)for(let j=0;j<vertices.length;j+=5){
      const point=new T.Vector3(vertices[j],vertices[j+1],vertices[j+2])
      assert.ok(point.clone().applyMatrix4(posed).distanceTo(point.clone().applyMatrix4(o.m))<=cap+1e-9)
    }
  }
})
