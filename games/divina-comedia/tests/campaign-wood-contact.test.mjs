import test from 'node:test'
import assert from 'node:assert/strict'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
import {prepareCampaignLink} from '../src/campaign-bridge-state.js'
import {campaignWoodContactPass,prepareCampaignWoodContact} from '../src/campaign-wood-contact.js'
import {sweepSolidContact,prepareCharacters} from '@travessia/engine/character-controller'
import {nearby,indexObstacles} from '@travessia/engine'
const dt=1/60
await prepareCharacters()
test('normal owned Selva uses canonical woody surface without renderer; exact gap and target order',()=>{
 const g=new Game({...fresh('Owned wood'),seeds:{0:234890}},()=>{},{posedWoodContact:true}),prepared=prepareCampaignLink(g)
 try{
  const visit=g.prepareForestVisit(),reaction=visit.reaction,owner=prepareCampaignWoodContact(visit);assert(owner.rows.size>100);assert.equal(visit.borrows,0);assert.equal(campaignWoodContactPass(g,dt),null)
  g.mode='play';g.climate.update(dt,g.p.x,g.p.z,g.weatherEpoch+dt);reaction.frame();reaction.begin({grounded:false},0)
  const pass=campaignWoodContactPass(g,dt);assert(pass);assert.equal(campaignWoodContactPass(g,dt*2),null)
  const row=visit.manifest.trees.find(r=>r.obstacle&&Math.abs(r.source.x-16.2539179623)<1e-5)??visit.manifest.trees.find(r=>r.obstacle&&r.source.r>.3),o=row.obstacle
  let hit=null,gap=null
  for(const y of [.45,.7,1.1,2,3,4,5,6])for(const side of [0,.5,.85,.93,.99])for(const sign of [-1,1]){
   const a={x:o.x-2,y:row.source.y+y,z:o.z+sign*o.r*side},b={x:o.x+2,y:a.y,z:a.z},radius=.09,base=nearby(g.obstacles,a,radius+4),targets=pass.targets(base,a,b,radius)
   const legacy=sweepSolidContact(a,b,[o],radius,x=>g.motionSolid(x)),actual=sweepSolidContact(a,b,targets.filter(x=>x===o),radius,(x,q)=>pass.describe(x,q))
   if(actual){assert.equal(actual.body,o);if(actual.contactPoint)assert.equal(actual.surface.status,'surface');hit??=actual}
   if(legacy&&!actual)gap??={a,b}
   assert(targets.every((x,i)=>i===0||g.obstacles.indexOf(targets[i-1])<g.obstacles.indexOf(x)))
  }
  assert(hit,'actual woody hit');assert(gap,'legacy cylinder phantom rejected by real woody surface')
  const extra={kind:'crate',x:o.x,z:o.z,r:.01,h:.02};g.obstacles=[extra,...g.obstacles];indexObstacles(g.obstacles);const {a,b}=gap,union=pass.targets(nearby(g.obstacles,a,5),a,b,.09);assert(union.every((x,i)=>i===0||g.obstacles.indexOf(union[i-1])<g.obstacles.indexOf(x)));assert(!union.includes(o)||pass.describe(o,{from:a,to:b,radius:.09,maxFraction:1})!==undefined)
  g.connection={active:true};assert.equal(campaignWoodContactPass(g,dt),null);g.connection=null
  reaction.finish();assert.equal(campaignWoodContactPass(g,dt),null);assert.equal(visit.reaction.state.tick,1)
 }finally{g.disposeMotion();g.disposeForestVisit();prepared.next.disposeMotion();prepared.next.disposeForestVisit()}
})
test('same normal campaign physical visit and paid Brasa native terminal without a renderer',async()=>{
 const g=new Game({...fresh('Paid wood'),seeds:{0:234890}},()=>{},{posedWoodContact:true}),prepared=prepareCampaignLink(g)
 try{
  await g.prepareMotion();const visit=g.prepareForestVisit(),response=visit.reaction
  const row=visit.manifest.trees.find(r=>r.obstacle&&Math.abs(r.source.x-4.7134246956557035)<1e-7)
  assert(row);const tree=row.obstacle
  g.mode='play';g.mobs=[];g.friends=[]
  g.p.x=tree.x;g.p.z=tree.z+tree.r+g.p.r+1.8;g.p.y=0;g.p.grounded=true;g.p.yaw=0;g.p.pitch=0;g.p.vx=0;g.p.vz=0
  g.equip('fire');for(let i=0;i<30;i++)g.tick(dt)
  const events=[];g.onProjectileEvent=e=>events.push(e)
  const before=g.data.spells;g.action('primary');assert.equal(g.data.spells,before+1)
  for(let i=0;i<45;i++)g.tick(dt)
  assert.equal(response.stats.lastImpact?.status,'committed',JSON.stringify(response.stats))
  assert.equal(response.stats.lastImpact.id,row.id);assert.equal(response.stats.lastImpact.allocatedJ,500)
  assert.ok(response.stats.lastImpact.appliedJ>0&&response.stats.lastImpact.unappliedJ>0)
  const terminal=events.filter(x=>x.type==='terminated')
  assert.equal(terminal.length,1);assert.equal(terminal[0].target,tree);assert.equal(terminal[0].reason,'wall')
  assert.equal(visit.borrows,0)
 }finally{g.disposeMotion();g.disposeForestVisit();prepared.next.disposeMotion();prepared.next.disposeForestVisit()}
})
