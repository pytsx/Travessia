// Local deterministic native query budget on actual normal Selva authoring.
// CPU timings are not FPS and do not claim a user's hardware measurement.
import {Game} from '../games/divina-comedia/src/jogo.js'
import {fresh} from '../games/divina-comedia/src/memoria.js'
import {prepareCampaignLink} from '../games/divina-comedia/src/campaign-bridge-state.js'
import {campaignWoodContactPass,prepareCampaignWoodContact} from '../games/divina-comedia/src/campaign-wood-contact.js'
import {sweepSolidContact,prepareCharacters,staticSolidContactCache} from '@travessia/engine/character-controller'
import {nearby} from '@travessia/engine'
import assert from 'node:assert/strict'
await prepareCharacters()
const dt=1/60,g=new Game({...fresh('Budget native wood'),seeds:{0:234890}},()=>{},{posedWoodContact:true}),prepared=prepareCampaignLink(g),cache=staticSolidContactCache()
try{
 const t0=performance.now(),visit=g.prepareForestVisit(),first=performance.now()-t0
 const rows=visit.manifest.trees.filter(r=>r.obstacle),owner=prepareCampaignWoodContact(visit)
 g.mode='play';g.climate.update(dt,g.p.x,g.p.z,g.weatherEpoch+dt)
 let seed=5181;const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
 const records={legacy:[],posed:[],candidates:[],fullRows:rows.length,preparedMs:first},r=.09
 let maxCandidates=0
 for(let frame=0;frame<80;frame++){
  g.climate.update((frame+2)*dt,g.p.x,g.p.z,g.weatherEpoch+(frame+2)*dt)
  visit.reaction.frame();visit.reaction.begin({grounded:false},0)
  const shots=Array.from({length:8},(_,i)=>{
   const row=rows[Math.floor(rnd()*rows.length)],o=row.obstacle,theta=rnd()*Math.PI*2,y=row.source.y+.4+rnd()*3
   const a={x:o.x+Math.cos(theta)*(o.r+.2),y,z:o.z+Math.sin(theta)*(o.r+.2)},b={x:a.x-Math.cos(theta)*.3833333333,y,z:a.z-Math.sin(theta)*.3833333333}
   return {a,b,base:nearby(g.obstacles,a,r+.384+(g.projectileRockMargin??1))}
  })
  for(const exact of frame%2?['posed','legacy']:['legacy','posed']){
   const start=performance.now(),pass=exact==='posed'?campaignWoodContactPass(g,dt):null
   if(exact==='posed')assert(pass)
   for(const {a,b,base} of shots){
    const targets=pass?pass.targets(base,a,b,r):base
    const hit=sweepSolidContact(a,b,targets,r,(o,q)=>pass?.describes(o)?pass.describe(o,q):g.projectileSolid(o),cache)
    if(hit)assert(Number.isFinite(hit.fraction)&&hit.fraction>=0&&hit.fraction<=1)
    if(pass){maxCandidates=Math.max(maxCandidates,targets.length);records.candidates.push(targets.length)}
   }
   if(frame>=10)records[exact].push(performance.now()-start)
  }
  visit.reaction.finish()
 }
 const summary=a=>{const x=[...a].sort((a,b)=>a-b);return {median:x[Math.floor(x.length*.5)],p95:x[Math.floor(x.length*.95)],max:x.at(-1)}}
 console.log('Native normal Selva query-only stress: 8 near-tree swept spells per frame, 70 measured frames',JSON.stringify({legacy:summary(records.legacy),posed:summary(records.posed),maxCandidates,meanCandidates:records.candidates.reduce((a,b)=>a+b,0)/records.candidates.length,trees:owner.rows.size,preparedMs:first}))
}finally{cache.dispose();g.disposeMotion();g.disposeForestVisit();prepared.next.disposeMotion();prepared.next.disposeForestVisit()}
