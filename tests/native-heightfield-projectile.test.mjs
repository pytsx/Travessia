// Run on isolated candidate root, normal actual paid casts plus deterministic
// native oracle queries. Separate oracle world exists in tests ONLY.
import assert from 'node:assert/strict'
import R from '@dimforge/rapier3d-compat'
import {Game} from '../games/divina-comedia/src/jogo.js'
import {fresh} from '../games/divina-comedia/src/memoria.js'
import {prepareCampaignLink} from '../games/divina-comedia/src/campaign-bridge-state.js'
import {prepareCharacters,rapierTerrain,characterWorld} from '../engine/src/character-controller.js'
import {projectileRuntime} from '../engine/src/projectile-runtime.js'
import {contactStimulus} from '../engine/src/physical-stimuli.js'
import {gameSpec} from '../games/divina-comedia/game.js'
await prepareCharacters()
const dt=1/60,rad=.09,zero={x:0,y:0,z:0},orientation={x:0,y:0,z:0,w:1},ball=new R.Ball(rad),extent=72,resolution=288
const velocity=(a,b)=>({x:b.x-a.x,y:b.y-a.y,z:b.z-a.z})
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)
function native(coll,from,to){return coll.castShape(zero,ball,from,orientation,velocity(from,to),0,1,true)}
function sameNative(result,oracle,a,b){
 assert.equal(!!result,!!oracle)
 if(!result)return
 assert(Math.abs(result.fraction-oracle.time_of_impact)<1e-8)
 const diff=velocity(a,b),point={x:a.x+diff.x*result.fraction,y:a.y+diff.y*result.fraction,z:a.z+diff.z*result.fraction}
 assert(distance(result,point)<1e-9)
 if(result.fraction>1e-6){assert(distance(result.contactPoint,oracle.witness1)<1e-8);assert(distance(result.contactNormal,oracle.normal1)<1e-8)}
 else {assert.equal(result.contactPoint,undefined);assert.equal(result.contactNormal,undefined)}
}
const paths={
 grazing:[{x:-47.95973142609,y:11.600634756340886,z:-48.34521517623216},{x:-48.328737352964254,y:11.329773725340152,z:-48.44779990185774}],
 centerCross:[{x:-2.4959090165793896,y:.9058042426715157,z:20.650975476019084},{x:-2.784170494678559,y:.63948806242639,z:20.90315461917744}],
 clear:[{x:-33.87505786959082,y:8.081119542760442,z:42.906416626647115},{x:-33.83321459938181,y:8.525966320733733,z:42.52570920520879}]
}
async function scenario(high=false){
 const g=new Game({...fresh('Native ground'),origin:'fire',difficulty:.57,seeds:{0:234890}}),prepared=prepareCampaignLink(g)
 const w=new R.World({x:0,y:0,z:0})
 try{
  g.prepareForestVisit();await g.prepareMotion();g.mode='play'
  const coll=w.createCollider(rapierTerrain(g.field,extent,resolution))
  if(!high){
   const samples={}
   for(const [name,[a,b]] of Object.entries(paths)){assert(a.y>g.field.height(a.x,a.z)&&b.y>g.field.height(b.x,b.z));const o=native(coll,a,b),r=g.character.sweepHeightfieldContact(a,b,rad,{materialAt:p=>g.field.surfaceMaterialAt?.(p.x,p.z)??'soil'});sameNative(r,o,a,b);samples[name]=r
    if(name==='clear')assert.equal(r,null);else assert(r.fraction>0&&r.fraction<1&&r.surface?.materialId)
   }
   // Real authored mineral deposit at a native point, not optical inference.
   let found=null
   for(let z=-50;z<=50&&!found;z+=.5)for(let x=-50;x<=50;x+=.5)if(g.field.surfaceMaterialAt?.(x,z)==='river-sand'&&g.field.terrainDeposit.weightAt(x,z)>.75){found={x,z};break}
   assert(found,'actual Selva authored river-sand deposit')
   const a={...found,y:g.field.height(found.x,found.z)+.5},b={...found,y:a.y-1}
   const sand=g.character.sweepHeightfieldContact(a,b,rad,{materialAt:p=>g.field.surfaceMaterialAt?.(p.x,p.z)??'soil'});sameNative(sand,native(coll,a,b),a,b);assert.equal(sand.surface.materialId,'river-sand')
   // Bounded actual surface sweep benchmark; both endpoints above analytic
   // terrain. Native content oracle includes real steep/grazing patches.
   let seed=12345,r=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296),hits=0,clear=0,centerMiss=0,timing=[]
   for(let i=0;i<8000;i++){
    const x=r()*100-50,z=r()*100-50,a=r()*Math.PI*2,dx=Math.cos(a)*.383,dz=Math.sin(a)*.383
    if(g.field.bridge(x,z)||g.field.bridge(x+dx,z+dz))continue
    const ha=g.field.height(x,z),hb=g.field.height(x+dx,z+dz),lift=[.12,.18,.25,.65][i%4],from={x,y:ha+lift,z},to={x:x+dx,y:hb+lift,z:z+dz}
    const t=performance.now(),res=g.character.sweepHeightfieldContact(from,to,rad);timing.push(performance.now()-t)
    sameNative(res,native(coll,from,to),from,to)
    if(res){hits++;for(let j=0;j<=32;j++){const q=j/32;if(from.y+(to.y-from.y)*q<g.field.height(x+dx*q,z+dz*q)){centerMiss++;break}}}else clear++
   }
   assert(hits>300&&clear>7000&&centerMiss>0)
   timing.sort((a,b)=>a-b);console.log('NATIVE ORACLE',JSON.stringify({hits,clear,centerMiss,p50:timing[Math.floor(timing.length*.5)],p95:timing[Math.floor(timing.length*.95)],samples,sand}))
  }
  const events=[],pathsSeen=[],original=g.projectileMotion.sweep
  g.onProjectileEvent=e=>events.push(e)
  // Read-only oracle observations, not contact injection.
  g.projectileMotion.sweep=(frame,groups,opt)=>{const shot=g.shots.find(s=>s.from===g.p),res=original(frame,groups,opt)
    if(shot){const from={x:shot.x,y:shot.y,z:shot.z},to=frame.end,hit=native(coll,from,to);pathsSeen.push({from,to,hit,winning:res.hit})}return res}
  g.equip('fire');for(let i=0;i<(high?56:38);i++)g.tick(dt,{tilt:high?1:-1});const before=g.p.mana;g.tick(dt,{primary:true});assert.equal(g.data.spells,1);assert(g.p.mana<before)
  for(let i=0;i<(high?20:120)&&g.shots.length;i++)g.tick(dt,{})
  if(high){assert(g.shots.some(s=>s.from===g.p));assert(pathsSeen.every(s=>!s.hit));assert.equal(events.length,0);console.log('HIGH PAID CLEAR',JSON.stringify({steps:pathsSeen.length}));return}
  const terminal=events[0],oracle=pathsSeen.find(s=>s.hit)
  assert.equal(events.length,1);assert.equal(terminal.reason,'ground');assert(terminal.contactId);assert.equal(terminal.target.kind,'terrain');assert.equal(terminal.target.id,'heightfield');assert.equal(terminal.surfaceContact.materialId,'soil')
  sameNative({...terminal.point,fraction:oracle.winning.fraction,contactPoint:terminal.contactPoint,contactNormal:terminal.contactNormal},oracle.hit,oracle.from,oracle.to)
  assert(distance(terminal.point,terminal.contactPoint)>.08&&distance(terminal.point,terminal.contactPoint)<.1)
  assert(distance(terminal.point,oracle.to)>.1);assert(oracle.to.y<g.field.height(oracle.to.x,oracle.to.z))
  const stimulus=contactStimulus(terminal,{...terminal.projectile.physicalStimulus,version:1,tick:1,direction:[0,-1,0],shape:'sphere'})
  assert.deepEqual(stimulus.positionM,[terminal.contactPoint.x,terminal.contactPoint.y,terminal.contactPoint.z]);assert.equal(stimulus.eventId,terminal.contactId)
  console.log('PAID PRECISE',JSON.stringify({point:terminal.point,witness:terminal.contactPoint,normal:terminal.contactNormal,material:terminal.surfaceContact,oldEndpoint:oracle.to,lateDistance:distance(terminal.point,oracle.to),contactId:terminal.contactId}))
 }finally{w.free();g.disposeMotion();g.disposeForestVisit();prepared.next.disposeMotion();prepared.next.disposeForestVisit()}
}
await scenario(false);await scenario(true)

// Synthetic flat/edge/initial penetration and native normal witness contract.
const flat={height:()=>0,resolution:8,step:.5},world=characterWorld(flat,{extent:2,resolution:8})
try{
 const a={x:.25,y:.4,z:.25},b={x:.25,y:-.4,z:.25},hit=world.sweepHeightfieldContact(a,b,rad,{materialAt:()=> 'stone'})
 assert(hit&&hit.contactNormal.y>.99&&Math.abs(hit.contactPoint.y)<.001&&hit.surface.materialId==='stone')
 assert.equal(world.sweepHeightfieldContact({...a,y:.5},{...b,y:.5},rad),null)
 const overlap=world.sweepHeightfieldContact({...a,y:.02},b,rad);assert.equal(overlap.fraction,0);assert.equal(overlap.contactPoint,undefined);assert.equal(overlap.contactNormal,undefined)
 const terrain=hit,target={kind:'actor'}
 for(const fraction of [terrain.fraction-.05,terrain.fraction,terrain.fraction+.05]){
  const events=[],rt=projectileRuntime(gameSpec.projectiles,{event:e=>events.push(e)}),p=gameSpec.projectiles.friendly,shot={...a,vx:0,vy:p.speed[0],vz:0,life:1},owner={}
  rt.launch('friendly',shot,owner);const frame=rt.begin(shot,'friendly',dt,rt.beginPass(),owner),actor={body:target,x:a.x,y:a.y,z:a.z,fraction}
  const {hit:winner}=rt.sweep(frame,{wall:{targets:[terrain.body],query:()=>terrain},actor:{targets:[target],query:()=>actor}})
  assert.equal(winner,fraction<terrain.fraction?actor:terrain)
  rt.commitPosition(frame,winner);rt.advanceClock(frame);const result=rt.finish(frame,'consume',{reason:winner===actor?'actor':'ground',contact:true})
  assert.equal(result.target,winner.body);assert.equal(!!result.contactNormal,winner===terrain);assert.equal(events.length,1)
 }
}finally{world.dispose()}
