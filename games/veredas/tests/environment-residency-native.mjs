// Native Rapier CPU route, no browser or pose writes.
import assert from 'node:assert/strict'
import {farm,advanceBed} from '../src/farming.js'
import {prepareEnvironmentalGarden,environmentSeed as seed} from './environment-reference.mjs'
const initial=await prepareEnvironmentalGarden({single:true}),g=await farm(initial,{environmentalSchedule:true}),w=g.world
let r
async function step(g,dx=0,dz=0){const w=g.world;g.update();if(w.backlog)await g.settle();if(!w.step(dx,dz)){await g.settle();assert(w.step(dx,dz))}g.stepEnvironment()}
async function go(g,x){const w=g.world;for(let i=0;i<1200;i++){const dx=x-w.player.x;if(Math.abs(dx)<.055){await g.settle();g.update();return}await step(g,Math.sign(dx)*Math.min(.052,Math.abs(dx)),0)}assert.fail('route blocked')}
try{
 await g.settle();g.update();await go(g,18.6)
 assert(!w.active.has('0,0'));const away=structuredClone(w.data.beds[0]);const tick=w.data.tick
 for(let i=0;i<120;i++)await step(g)
 assert.deepEqual(w.data.beds[0],away);assert(!w.active.has('0,0'));assert.equal(g.environmentReceipt().resident,0)
 const checkpoint=w.snapshot();r=await farm(JSON.parse(JSON.stringify(checkpoint)));await r.settle()
 assert.deepEqual(r.world.snapshot(),checkpoint)
 await go(g,3);await go(r,3)
 for(let i=0;i<12;i++){await step(g);await step(r)}
 assert(w.active.has('0,0')&&r.world.active.has('0,0'))
 const replay=structuredClone(away);advanceBed(seed,replay,w.data.tick,w.data.climatology)
 assert.deepEqual(w.data.beds[0],replay);assert.deepEqual(r.world.snapshot(),w.snapshot())
 console.log(JSON.stringify({awayTick:tick,awayOwnerTick:away.last,absentTicks:120,returnedTick:w.data.tick,returnedOwnerTick:replay.last,exact:true,checkpoint:checkpoint.environmentalSchedule}))
}finally{r?.world.dispose();w.dispose()}
