// Run on an isolated #399 + area candidate checkout.
// No spawn injection, no visual assets or GPU. Normal saved unlocked ability;
// actual campaign waves, movement, input, target admission, costs and damage.
import assert from 'node:assert/strict'
import {Game} from '../games/divina-comedia/src/jogo.js'
import {fresh} from '../games/divina-comedia/src/memoria.js'
import {prepareCampaignLink} from '../games/divina-comedia/src/campaign-bridge-state.js'
import {releaseRankGift} from '../games/divina-comedia/src/dons.js'
import {vegetationAreaCandidates} from '@travessia/engine/vegetation-reaction'
import {performance} from 'node:perf_hooks'
const dt=1/60,wrap=x=>Math.atan2(Math.sin(x),Math.cos(x))
const packet={version:1,sourceId:'fixture',eventId:'one',tick:1,positionM:[0,1,0],direction:[0,0,-1],shape:'sphere',radiusM:10,durationTicks:0,mode:'impact',energyJ:240}
// Generic geometry oracle: real packet and explicit selected/blocked/height/outside/behind rows.
const samples=[['front',0,1,-3],['behind',0,1,3],['outside',0,1,-11],['high',0,5,-3],['blocked',1,1,-4]]
const q=vegetationAreaCandidates(packet,{halfAngleRad:.85,heightM:2.4,query:(x,z,r,offer)=>samples.forEach(([id,a,b,c])=>offer(id,'bush',a,b,c)),visible:(origin,p)=>p.x!==1})
assert.deepEqual(q.candidates.map(c=>c.id),['front']);assert.equal(q.occluded,1)
const radial=vegetationAreaCandidates(packet,{halfAngleRad:Math.PI,heightM:2.4,query:(x,z,r,offer)=>samples.forEach(([id,a,b,c])=>offer(id,'bush',a,b,c)),visible:(origin,p)=>p.x!==1})
assert.deepEqual(radial.candidates.map(c=>c.id).sort(),['behind','front'])

async function scenario(kind){
 const g=new Game({...fresh('Gust proof'),origin:'fire',difficulty:.57,seeds:Object.fromEntries(Array.from({length:8},(_,i)=>[i,234890])),gifts:{ranks:{gust:1}}}),prepared=prepareCampaignLink(g)
 try{
  const visit=g.prepareForestVisit(),reaction=visit.reaction;await g.prepareMotion();g.mode='play';g.equip('gust')
  const step=input=>g.tick(dt,input??{})
  assert.equal(g.book.rank('gust'),1);assert.equal(g.p.equipped,'gust');assert.equal(g.alive.length,0)
  if(kind==='no-target'){
   for(let i=0;i<40;i++)step()
   const mana=g.p.mana,progress=structuredClone(g.book.progress('gust'))
   assert.equal(g.alive.length,0)
   step({primary:true})
   const r=reaction.stats.lastArea
   assert.equal(g.data.spells,1);assert(g.p.mana<mana);assert.deepEqual(g.book.progress('gust'),progress)
   assert(r?.status==='committed'&&r.appliedJ>0,'real visible vegetation without a combat target')
   assert.equal(r.energyJ,240);assert.equal(r.eventId,'area:1');assert.equal(g.links.length,0)
   assert.equal(g.data.kills,0)
   const prior=structuredClone(r);step({primary:true});assert.equal(g.data.spells,1);assert.deepEqual(reaction.stats.lastArea,prior)
   console.log('ENVIRONMENT-ONLY',JSON.stringify({position:r.positionM,appliedJ:r.appliedJ,count:r.selected.length,occluded:r.occluded}))
   return
  }
  let target=null
  for(let i=0;i<1000;i++){
   const near=g.nearest(g.alive);if(near){const a=Math.atan2(near.x-g.p.x,-(near.z-g.p.z)),d=wrap(a-g.p.yaw);step({look:Math.max(-1,Math.min(1,d/(dt*2.15))),z:Math.abs(d)<.2?1:0})}else step({z:1})
   target=g.alive.find(e=>Math.hypot(e.x-g.p.x,e.z-g.p.z)<8&&g.canSee(g.p,e));if(target)break
  }
  assert(target,'natural campaign encounter required')
  for(let i=0;i<120;i++){const a=Math.atan2(target.x-g.p.x,-(target.z-g.p.z)),d=wrap(a-g.effectiveAim().yaw);if(Math.abs(d)<.1)break;step({look:Math.max(-1,Math.min(1,d/(dt*2.15)))})}
  assert(Math.hypot(target.x-g.p.x,target.z-g.p.z)<10&&g.canSee(g.p,target))
  const sp=g.data.spells,hp=target.hp
  if(kind==='earned'){
   reaction.frame();reaction.begin(null,NaN)
   assert.equal(releaseRankGift(g,'gust',1),true)
   reaction.finish()
   assert(target.hp<hp);assert.equal(g.data.spells,sp);assert.equal(reaction.stats.lastArea,null)
   console.log('EARNED',JSON.stringify({hpBefore:hp,hpAfter:target.hp,area:reaction.stats.lastArea}));return
  }
  // Resource-denial fixture at actual valid encounter. Restore resource only
  // to test paid path; actor/pose/terrain/target are never injected.
  if(kind==='no-mana'){g.p.mana=0;step({primary:true});assert.equal(g.data.spells,sp);assert.equal(target.hp,hp);assert.equal(reaction.stats.lastArea,null);return}
  let t0=performance.now()
  if(kind==='hold'){for(let i=0;i<120&&g.data.spells===sp;i++){t0=performance.now();step({secondary:true})}}
  else if(kind==='pointer'){g.action('primary');assert.equal(g.data.spells,sp+1);assert.equal(reaction.stats.lastArea,null);step()}
  else step({primary:true})
  const elapsed=performance.now()-t0,r=reaction.stats.lastArea
  assert.equal(g.data.spells,sp+1);assert(target.hp<hp);assert(r&&r.status==='committed');assert.equal(r.eventId,'area:'+g.data.spells)
  assert(r.appliedJ>0&&r.appliedJ<=r.energyJ);assert(Math.abs(r.appliedJ+r.unappliedJ-r.energyJ)<1e-8)
  assert(r.scanned<=8192&&r.occluded>0&&r.selected.length<=72);assert.equal(new Set(r.selected.map(c=>c.id)).size,r.selected.length)
  const counts={},peaks={},out=new Float64Array(3)
  const positions=new Map()
  for(const [key,data] of visit.manifest.patches)for(let j=0;j<data.length;j+=7)positions.set('g:'+key.replace(',','.')+':'+j/7,[data[j],data[j+1]+.35,data[j+2]])
  for(const b of visit.manifest.bushes)positions.set(b.id,[b.args[0],b.args[1]+.55,b.args[2]])
  for(const t of visit.manifest.trees){const d=visit.tree(t.index).descriptor;positions.set(t.id,[d.x,d.m.elements[13]+Math.min(1.5,d.reactionHeight*.25),d.z])}
  const [x,y,z]=r.positionM
  for(const c of r.selected){counts[c.profile]=(counts[c.profile]??0)+1;const p=positions.get(c.id);assert(p);const dx=p[0]-x,dz=p[2]-z;assert(Math.hypot(dx,p[1]-y,dz)<10);assert(Math.abs(p[1]-y)<=r.heightM);if(kind==='tap'||kind==='pointer')assert((dx*r.direction[0]+dz*r.direction[2])/Math.hypot(dx,dz)>=Math.cos(r.halfAngleRad)-1e-9)}
  assert(counts.grass>0&&counts.bush>0&&counts.tree>0)
  for(let i=0;i<60;i++){for(const c of r.selected){reaction.state.sample(c.id,out);peaks[c.profile]=Math.max(peaks[c.profile]??0,Math.hypot(...out))}step()}
  assert(peaks.grass>.02&&peaks.bush>.02&&peaks.tree>.005)
  // Duplicate identity cannot spend energy again even if submitted with new
  // tick. This calls the existing receiver directly, no new game cast.
  reaction.frame();reaction.begin(null,NaN);const total=reaction.stats.appliedJ
  const duplicate=reaction.queueArea({...packet,sourceId:reaction.sourceId,eventId:r.eventId,tick:reaction.state.tick+1,positionM:r.positionM,direction:r.direction,energyJ:r.energyJ},
   {halfAngleRad:r.halfAngleRad,heightM:r.heightM,visibility:()=>({visible:()=>true,dispose(){}})})
  assert(duplicate?.status==='denied'&&['duplicate','conflict'].includes(duplicate.reason));assert.equal(reaction.stats.appliedJ,total);reaction.finish()
  for(let i=0;i<300&&g.mode==='play';i++)step()
  const remaining={}
  for(const c of r.selected){reaction.state.sample(c.id,out);remaining[c.profile]=Math.max(remaining[c.profile]??0,Math.hypot(...out))}
  assert(remaining.tree<.001&&remaining.bush<.001,'wood and bush recover without another impulse')
  console.log('PAID',JSON.stringify({kind,counts,peaks,remaining,appliedJ:r.appliedJ,energyJ:r.energyJ,scanned:r.scanned,occluded:r.occluded,hpBefore:hp,hpAfter:target.hp,elapsed}))
 }finally{g.disposeMotion();g.disposeForestVisit();prepared.next.disposeMotion();prepared.next.disposeForestVisit()}
}
await scenario('tap')
await scenario('pointer')
await scenario('hold')
await scenario('earned')
await scenario('no-target')
await scenario('no-mana')
