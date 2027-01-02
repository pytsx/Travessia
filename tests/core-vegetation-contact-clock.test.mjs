import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createLoop,gameSystems,fixedStep} from '@travessia/engine'
import {Game} from '../games/divina-comedia/src/jogo.js'
import {fresh} from '../games/divina-comedia/src/memoria.js'
import {prepareCampaignLink} from '../games/divina-comedia/src/campaign-bridge-state.js'
import {gameSpec} from '../games/divina-comedia/game.js'

// Drive the same admitted fixed system as the normal host. No simulated
// render output or pose/HP setter; actual input walks from native spawn.
const main=readFileSync(new URL('../games/divina-comedia/src/main.js',import.meta.url),'utf8').replace(/\r\n/g,'\n')
assert.match(main,/systems: gameSystems\(gameSpec,[\s\S]*?game\.tick\(dt, input\)/)
assert.match(main,/document\.hidden/)
const cadences=[30,60,144],clamp=x=>Math.max(-1,Math.min(1,x))
async function visit(hz){
 const g=new Game({...fresh('Forest contact clock'),origin:'fire',difficulty:.57,seeds:{0:234890,1:234891}})
 let plan,loop,lease,n=0,renders=0,enabled=false,now=0
 try{
  plan=prepareCampaignLink(g);await g.prepareMotion()
  const forest=g.prepareForestVisit(),reaction=forest.reaction,{state}=reaction
  const row=forest.manifest.trees.find(r=>r.id==='t:130'),tree=row.obstacle,p=g.p
  assert.ok(row&&tree);assert.deepEqual([p.x,p.z],[0,43]);assert.equal(state.tick,0)
  lease=forest.borrow();assert.equal(forest.borrows,1)
  g.mode='play';assert.equal(g.equip('fire'),true)
  const terminals=[],trace=[],sample=new Float64Array(3)
  g.onProjectileEvent=e=>{if(e.type==='terminated')terminals.push({tick:n,reason:e.reason,target:e.target===tree,id:e.contactId})}
  function snapshot(){
   const active=[];state.forEachActive((id,x,y,z)=>active.push([id,x,y,z,state.kineticJ(id)]));active.sort((a,b)=>a[0].localeCompare(b[0]))
   state.sample(row.id,sample)
   return {n,time:g.time,pose:[p.x,p.y,p.z,p.yaw,p.pitch,p.grounded,p.hp,p.mana],spells:g.data.spells,shots:g.shots.length,
    stats:structuredClone(reaction.stats),sample:[...sample],active,receipts:state.receiptCount,
    branchPose:reaction.branchPose?{active:reaction.branchPose.active,values:Array.from(reaction.branchPose.values)}:null,terminals:structuredClone(terminals)}
  }
  loop=createLoop({apiVersion:1,prepare:()=>enabled&&g.mode==='play',systems:gameSystems(gameSpec,{
   adventure:{apiVersion:1,step(dt){
    assert.equal(dt,fixedStep);const i=++n,d=Math.hypot(tree.x-p.x,tree.z-p.z)
    const yaw=Math.atan2(tree.x-p.x,p.z-tree.z),delta=Math.atan2(Math.sin(yaw-p.yaw),Math.cos(yaw-p.yaw))
    const pitch=Math.atan2(g.field.height(tree.x,tree.z)+1.2-g.eye(p),d)
    g.tick(dt,{look:clamp(delta/(dt*2.15)),tilt:clamp((pitch-p.pitch)/(dt*1.5)),
     z:Math.abs(delta)<.1?(i<260?1:i<310&&d<2.4?-1:0):0,primary:i===350})
    assert.equal(state.tick,n);assert.equal(g.mode,'play')
    state.sample(row.id,sample)
    if(n%60===0||reaction.stats.lastImpact?.tick===n)trace.push({tick:n,deflection:[...sample],contacts:reaction.stats.contactCount,receipts:state.receiptCount,spells:g.data.spells,hp:p.hp,mana:p.mana})
    return true
   }}
  }),render(){renders++}})
  loop(now);enabled=true
  function advance(seconds){for(let i=1;i<=hz*seconds;i++)loop(now+i*1000/hz);now+=seconds*1000}
  function pause(){
   const before=snapshot(),count=renders
   loop(now+5);assert.deepEqual(snapshot(),before)
   g.mode='pause';enabled=false
   loop(now+6);loop(now+60006);now+=60006
   assert.ok(renders>=count+3,'presentation callback may continue while physical clock freezes')
   assert.deepEqual(snapshot(),before)
   // Direct native Game pause admission is also closed, independent of loop.
   g.tick(fixedStep,{z:1,primary:true});assert.deepEqual(snapshot(),before)
   g.mode='play';enabled=true
   return before
  }
  advance(4);assert.equal(n,240)
  const pressure=pause();assert.ok(Math.hypot(...pressure.sample)>.03);assert.ok(pressure.stats.contactCount>0);assert.equal(pressure.receipts,0)
  advance(2);assert.equal(n,360)
  const hit=pause();assert.equal(hit.spells,1);assert.equal(hit.receipts,1);assert.equal(hit.stats.lastImpact.id,row.id)
  assert.equal(hit.stats.lastImpact.status,'committed');assert.equal(hit.stats.lastImpact.allocatedJ,500);assert.ok(hit.stats.lastImpact.appliedJ>0)
  assert.equal(hit.terminals.length,1);assert.equal(hit.terminals[0].target,true);assert.equal(hit.terminals[0].reason,'wall');assert.ok(hit.terminals[0].id)
  assert.ok(Math.hypot(...hit.sample)>.03);assert.equal(hit.pose[6],100)
  const paid=trace.find(row=>row.tick===360);assert.ok(paid.mana<100)
  advance(2);assert.equal(n,480)
  const end=snapshot();assert.ok(Math.hypot(...end.sample)<.001);assert.equal(end.receipts,1);assert.equal(end.spells,1);assert.equal(end.terminals.length,1)
  assert.equal(end.pose[6],100);assert.equal(end.pose[7],100)
  loop.dispose();const rendered=renders;loop(now+1000);assert.equal(renders,rendered);assert.deepEqual(snapshot(),end)
  // Real Game reload is a new visit, not a persisted animated vegetation
  // pose. Existing scene borrower retains the committed old sample only.
  g.disposeMotion();g.load(0);assert.equal(forest.retired,true);assert.equal(state.disposed,false);assert.equal(state.tick,480)
  assert.throws(()=>forest.borrow(),/retired/);state.sample(row.id,sample);assert.deepEqual([...sample],end.sample)
  const next=g.prepareForestVisit();assert.notEqual(next,forest);assert.equal(next.reaction.state.tick,0);assert.equal(next.reaction.state.receiptCount,0)
  lease.dispose();lease=null;assert.equal(state.disposed,true);assert.equal(next.reaction.state.disposed,false)
  await g.prepareMotion();g.mode='play';g.tick(fixedStep,{});assert.equal(next.reaction.state.tick,1);assert.equal(next.reaction.state.receiptCount,0)
  return {pressure,hit,end,trace,revisit:{tick:next.reaction.state.tick,receipts:next.reaction.state.receiptCount,oldDisposed:state.disposed}}
 }finally{loop?.dispose();lease?.dispose();g.disposeMotion();g.disposeForestVisit();plan?.next.disposeMotion();plan?.next.disposeForestVisit()}
}
test('normal owned Selva vegetation contact, paid Brasa and elastic reaction obey fixed admission across render cadence and two pauses',async()=>{
 const reference=await visit(cadences[0]);for(const hz of cadences.slice(1))assert.deepEqual(await visit(hz),reference)
 console.log('CORE vegetation contact clock receipt',JSON.stringify({cadences,spawn:[0,43],tree:'t:130',pressureTick:reference.pressure.n,pressedDeflectionM:Math.hypot(...reference.pressure.sample),acceptedTick:reference.hit.terminals[0].tick,hitReceipt:reference.hit.stats.lastImpact,finalTick:reference.end.n,finalDeflectionM:Math.hypot(...reference.end.sample),paid:reference.end.spells,terminal:reference.end.terminals,revisit:reference.revisit}))
})
