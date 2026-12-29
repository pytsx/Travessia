// Query-only stress using actual Game-paid Meteoro, pre/post active same
// canonical tree. Bench is not FPS, no injected geometry or hit/response.
import assert from 'node:assert/strict'
import {Game} from '../games/divina-comedia/src/jogo.js'
import {fresh} from '../games/divina-comedia/src/memoria.js'
import {prepareCampaignLink} from '../games/divina-comedia/src/campaign-bridge-state.js'
import {campaignWoodContactPass,prepareCampaignWoodContact} from '../games/divina-comedia/src/campaign-wood-contact.js'
import {campaignStructuralResponse} from '../games/divina-comedia/src/campaign-tree-visual.js'
import {sweepSolidContact,prepareCharacters,staticSolidContactCache} from '@travessia/engine/character-controller'
import {nearby} from '@travessia/engine'
await prepareCharacters()
const dt=1/60,wrap=x=>Math.atan2(Math.sin(x),Math.cos(x)),g=new Game({...fresh('Structural query budget'),origin:'fire',difficulty:.57,seeds:Object.fromEntries(Array.from({length:8},(_,i)=>[i,234890]))}),prepared=prepareCampaignLink(g),cache=staticSolidContactCache()
function step(input={}){g.tick(dt,input)}
function aim(yaw,pitch){for(let i=0;i<180;i++){const dy=wrap(yaw-g.p.yaw),dp=pitch-g.p.pitch;if(Math.abs(dy)<1e-6&&Math.abs(dp)<1e-6)return;step({look:Math.max(-1,Math.min(1,dy/(dt*2.15))),tilt:Math.max(-1,Math.min(1,dp/(dt*1.5)))})}throw Error('aim timeout')}
function wait(test,max=1800){for(let i=0;i<max;i++){if(test())return true;step()}return test()}
try{
 const t0=performance.now(),visit=g.prepareForestVisit(),preparedMs=performance.now()-t0;await g.prepareMotion();g.mode='play'
 const owner=prepareCampaignWoodContact(visit),tree=g.scenery[130],rows=visit.manifest.trees.filter(r=>r.obstacle),stats={idle:[],active:[],post:[],candidates:[],hits:0}
 aim(Math.atan2(tree.x-g.p.x,-(tree.z-g.p.z)),-.20);for(let i=0;i<200;i++){step({z:1});if(Math.hypot(g.p.x-tree.x,g.p.z-tree.z)<tree.r+g.p.r+.12)break}for(let i=0;i<30;i++)step({z:-1});for(let i=0;i<40;i++)step();g.equip('fire');assert(wait(()=>g.p.switchTime===0))
 const x=-1.6373986916481478,y=7.679418760001138,z=40.80863416873194;aim(Math.atan2(x-g.p.x,-(z-g.p.z)),Math.atan2(y-(g.eye(g.p)-.1),Math.hypot(x-g.p.x,z-g.p.z)));assert(wait(()=>g.book.remaining('fire',g.time)===0&&g.p.mana>=20&&g.p.wait<=0))
 // Repeated deterministic query manifest, 4 near active target + 4 general
 // owner queries. The query pass samples the existing committed fixed pose.
 let seed=5181;const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
 const queries=Array.from({length:80},()=>Array.from({length:8},(_,i)=>{
  if(i<4){const theta=rnd()*Math.PI*2,h=(rnd()-.5)*.8,a={x:x+Math.cos(theta)*.45,y:y+h,z:z+Math.sin(theta)*.45},b={x:x-Math.cos(theta)*.15,y:y+h,z:z-Math.sin(theta)*.15};return {a,b,r:.09}}
  const row=rows[Math.floor(rnd()*rows.length)],o=row.obstacle,theta=rnd()*Math.PI*2,yy=row.source.y+.4+rnd()*3,a={x:o.x+Math.cos(theta)*(o.r+.2),y:yy,z:o.z+Math.sin(theta)*(o.r+.2)},b={x:a.x-Math.cos(theta)*.3833333333,y:yy,z:a.z-Math.sin(theta)*.3833333333};return {a,b,r:.09}
 }))
 function measure(kind,frame,record=true,hardEnvelope=false){
  const shots=queries[frame%queries.length]
  const start=performance.now(),pass=campaignWoodContactPass(g,dt,{hardEnvelope});assert(pass)
  let hits=0,candidates=0;const results=[],orders=[]
  for(const {a,b,r} of shots){
   const base=nearby(g.obstacles,a,r+.7+(g.projectileRockMargin??1)),targets=pass.targets(base,a,b,r),hit=sweepSolidContact(a,b,targets,r,(o,q)=>pass.describes(o)?pass.describe(o,q):g.projectileSolid(o),cache)
   results.push(hit);orders.push(targets);candidates+=targets.length;if(hit){hits++;assert(Number.isFinite(hit.fraction)&&hit.fraction>=0&&hit.fraction<=1)}
  }
  const elapsed=performance.now()-start
  if(record){stats[kind].push(elapsed);stats.candidates.push(candidates);stats.hits+=hits}
  return {elapsed,candidates,results,orders}
 }
 const paid=g.data.spells;for(let i=0;i<120&&g.data.spells===paid;i++)step({secondary:true});assert.equal(g.data.spells,paid+1)
 assert(wait(()=>!g.shots.some(s=>s.from===g.p),600));const receipt=visit.reaction.stats.lastImpact;assert.equal(receipt?.id,'t:130:l:1')
 assert(visit.reaction.branchPose.active>0)
 // Query state is held fixed for timing and never progressed after artificial
 // begin. This freezes actual accepted branch state, not simulated contact.
 visit.reaction.frame();visit.reaction.begin(null,NaN)
 const paired=process.argv.includes('--paired'),hard=[],tight=[],hc=[],tc=[];let compared=0,witnesses=0
 for(let i=0;i<80;i++){
  if(!paired){measure('active',i,i>=10);continue}
  const hardFirst=i%4===0||i%4===3
  const a=measure('active',i,false,hardFirst),b=measure('active',i,false,!hardFirst)
  const h=hardFirst?a:b,t=hardFirst?b:a
  assert(t.candidates<=h.candidates)
  for(let j=0;j<h.results.length;j++){
   assert.equal(t.results[j]?.body,h.results[j]?.body)
   assert.deepEqual(t.results[j],h.results[j])
   assert(t.orders[j].every(o=>h.orders[j].includes(o)))
   if(!campaignStructuralResponse)assert.deepEqual(t.orders[j],h.orders[j])
   if(h.results[j]?.surface?.status==='surface'){assert.deepEqual(t.results[j].contactPoint,h.results[j].contactPoint);witnesses++}
   compared++
  }
  if(i>=10){hard.push(h.elapsed);tight.push(t.elapsed);hc.push(h.candidates);tc.push(t.candidates)}
 }
 visit.reaction.finish()
 if(paired){assert.equal(compared,640);assert(witnesses>0);if(!campaignStructuralResponse)assert.deepEqual(hc,tc)}
 const summary=a=>{const q=[...a].sort((x,y)=>x-y);return {n:q.length,p50:q[Math.floor(q.length*.5)],p95:q[Math.floor(q.length*.95)],max:q.at(-1)}}
 if(paired)console.log('STRUCTURAL QUERY PAIRED',JSON.stringify({candidate:campaignStructuralResponse,compared,witnesses,hard:summary(hard),tight:summary(tight),hardCandidates:hc.reduce((a,b)=>a+b,0)/hc.length,tightCandidates:tc.reduce((a,b)=>a+b,0)/tc.length}))
 console.log('STRUCTURAL QUERY ACTIVE',JSON.stringify({candidate:campaignStructuralResponse,seed:234890,receipt,active:summary(stats.active),meanCandidates:stats.candidates.reduce((a,b)=>a+b,0)/stats.candidates.length,hits:stats.hits,trees:owner.rows.size,preparedMs}))
}finally{cache.dispose();g.disposeMotion();g.disposeForestVisit();prepared.next.disposeMotion();prepared.next.disposeForestVisit()}
