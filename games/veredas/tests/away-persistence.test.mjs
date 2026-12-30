import test from 'node:test'
import assert from 'node:assert/strict'
import {farm,advanceBed} from '../src/farming.js'
import {generate} from '../src/world.js'
const keys=['seed','version','generator','recipe','climatologyKey','climatology','matter','bag','plan','removed','flask','buildings']
async function step(game,dx=0,dz=0){
 const w=game.world
 game.update();if(w.backlog)await game.settle()
 if(!w.step(dx,dz)){await game.settle();assert(w.step(dx,dz),'Native step unavailable')}
 game.weather()
}
async function go(game,x){
 const w=game.world
 for(let n=0;n<1200;n++){
  const delta=x-w.player.x
  if(Math.abs(delta)<.055){await game.settle();game.update();return}
  await step(game,Math.sign(delta)*Math.min(.052,Math.abs(delta)),0)
 }
 assert.fail('Actual native route blocked')
}
test('save while edited home is unloaded; exact persisted authority and crop replay against continuous native journey',async()=>{
 const a=await farm(generate(4172,{climatologyKey:'regional-v1'})),w=a.world
 let reopened
 try{
  await a.settle()
  for(const i of [0,1,2,4,5])a.gather('0:0:'+i)
  a.craft('axe');a.craft('hoe');a.gather('0:0:3','axe')
  for(let i=0;i<4;i++)a.craft('board')
  const shown=a.previewPlan({kind:'room',from:{x:.75,z:2.25}})
  assert.equal(shown.reason,null);a.construct(shown)
  const beforeHeight=w.surface(3,5.25).y
  const lot=w.edit({center:w.top(3,5.25).center,mode:'dig',revision:0,workBudget:1e6})
  const height=w.surface(3,5.25).y
  assert(height<beforeHeight&&lot.volumeM3===.421875)
  const bed=a.till(3,1.5);a.tend(bed,'sow')
  await go(a,4.85);w.atomic(()=>a.refill());w.atomic(()=>a.tend(bed,'water'))
  assert.equal(w.data.flask,2)
  await go(a,18.60)
  assert(!w.active.has('0,0'));assert.equal(w.surface(3,5.25),null)
  assert.equal(w.obstacles.filter(o=>o.id.startsWith('plan/')).length,0)
  const away=w.snapshot(),serialized=JSON.stringify(away)
  assert(away.matter.deltas.length&&away.matter.carried.length===1&&away.plan.parts.length===6)
  assert(away.removed.includes('0:0:3'));assert.equal(away.beds[0].planted,true);assert.equal(away.flask,2)
  reopened=await farm(JSON.parse(serialized));const r=reopened.world
  await reopened.settle()
  assert.deepEqual(r.snapshot(),away)
  assert(!r.active.has('0,0'));assert.equal(r.surface(3,5.25),null)
  assert.equal(r.obstacles.filter(o=>o.id.startsWith('plan/')).length,0)
  // Two real worlds, one continuous and one loaded from the far-side
  // checkpoint. The same actual fixed inputs, not simulated clock edits.
  for(let i=0;i<120;i++){await step(a);await step(reopened)}
  for(let i=0;i<290;i++){await step(a,-.052,0);await step(reopened,-.052,0)}
  await a.settle();await reopened.settle();a.update();reopened.update()
  assert(w.active.has('0,0')&&r.active.has('0,0'))
  assert.equal(w.surface(3,5.25).y,height);assert.equal(r.surface(3,5.25).y,height)
  assert(w.obstacles.some(o=>o.id.startsWith('plan/'))&&r.obstacles.some(o=>o.id.startsWith('plan/')))
  const live=w.snapshot(),back=r.snapshot()
  assert.equal(live.tick,back.tick)
  for(const key of keys){assert.deepEqual(live[key],away[key]);assert.deepEqual(back[key],away[key])}
  assert.deepEqual(back.beds,live.beds)
  const replay=structuredClone(away.beds[0])
  for(let tick=replay.last+60;tick<=back.beds[0].last;tick+=60)
   advanceBed(away.seed,replay,tick,away.climatology)
  assert.deepEqual(back.beds,[replay]);assert(back.beds[0].last>away.beds[0].last&&back.beds[0].age>away.beds[0].age)
  assert.deepEqual(back.player,live.player)
  // The original material ticket is still usable, but can be consumed
  // exactly once. Compare identical restored home and native terrain.
  const [carried]=r.pages.carried()
  assert.equal(carried.ticket,lot.ticket)
  assert.equal(carried.home,lot.home)
  for(const game of [a,reopened]){
   game.world.atomic(()=>game.place(3,5.25,carried.ticket))
   assert.equal(game.world.pages.carried().length,0)
   const filled=game.world.snapshot()
   assert.throws(()=>game.world.atomic(()=>game.place(3,5.25,carried.ticket)),/Sem matéria/)
   assert.deepEqual(game.world.snapshot(),filled)
   assert.equal(game.world.surface(3,5.25).y,beforeHeight)
  }
  assert.deepEqual(w.snapshot(),r.snapshot())
  console.log(JSON.stringify({away:{tick:away.tick,player:away.player,bed:away.beds[0],flask:away.flask,cargo:away.matter.carried.length},
    return:{tick:back.tick,player:back.player,bed:back.beds[0],flask:back.flask,height,continuous:live.player},exact:true}))
 }finally{reopened?.world.dispose();w.dispose()}
})
