import test from 'node:test'
import assert from 'node:assert/strict'
import {farm} from '../src/farming.js'
import {generate} from '../src/world.js'
import {riverWetAt,riverSurfaceAt} from '../src/land.js'
import {createSurfaceWaterBed,triangleVolumeAt,triangleLevelAt} from '@travessia/engine/surface-basin'
import {createVesselPilot} from '../src/conserved-basin-vessel.js'
const near=(a,b,e=1e-10)=>assert(Math.abs(a-b)<e,`${a} != ${b}`)
async function walk(g,pilot,x,z){
 const w=g.world
 for(let i=0;i<1400;i++){
  const dx=x-w.player.x,dz=z-w.player.z,d=Math.hypot(dx,dz)
  if(d<.025)break
  g.update();if(w.backlog)await g.settle()
  if(!w.step(dx/d*Math.min(.035,d),dz/d*Math.min(.035,d))){await g.settle();assert(w.step(dx/d*Math.min(.035,d),dz/d*Math.min(.035,d)))}
  pilot.tick()
 }
 assert(Math.hypot(w.player.x-x,w.player.z-z)<.06,JSON.stringify({x,z,player:w.player}))
 for(let i=0;i<30;i++){assert(w.step(0,0));pilot.tick()}
}
function riverTarget(g){
 const {world:w}=g,z=w.player.z,centre=w.land.river(z),candidates=[]
 for(let x=centre-3.4;x<centre+3.4;x+=.1){
  const ground=w.surface(x,z)
  if(Math.abs(x-w.player.x)>2.5||!ground||!riverWetAt(w.land,x,z,ground.y,g.weather().state))continue
  try{g.target(x,z);candidates.push({x,z,depth:riverSurfaceAt(w.land,x,z,g.weather().state)-ground.y})}catch{}
 }
 candidates.sort((a,b)=>b.depth-a.depth);if(candidates.length&&candidates[0].depth>.1)return candidates[0];throw Error('No actual reachable deep river target')
}
test('real native river external inflow, physical vessel custody, transit save/reopen, atomic deposit and finite recapture',async()=>{
 let pilot,other
 const g=await farm(generate(4172,{climatologyKey:'regional-v1'}),{afterTerrainEdit:tx=>pilot.edited(tx)})
 const w=g.world
 try{
  await g.settle();pilot=createVesselPilot(g);pilot.tick()
  for(let i=0;i<60;i++){w.step(0,0);pilot.tick()}
  const legacy={flask:w.data.flask,beds:structuredClone(w.data.beds),bag:structuredClone(w.data.bag)}
  assert.equal(pilot.snapshot(),null)
  assert.throws(()=>w.atomic(()=>pilot.transfer('collect',3,3)),/Não há água/)
  const original=w.snapshot(),home=w.top(3,4.5).center
  assert.throws(()=>w.edit({center:[home[0],home[1]-1,home[2]],mode:'dig',revision:0,workBudget:1e6}),/overlapping upward surface/)
  assert.deepEqual(w.snapshot(),original);assert.equal(pilot.snapshot(),null)
  w.edit({center:home,mode:'dig',revision:0,workBudget:1e6});pilot.tick()
  await walk(g,pilot,5.7,3.2)
  const q=riverTarget(g),dry=pilot.snapshot(),native=w.snapshot()
  assert.throws(()=>w.atomic(()=>pilot.transfer('collect',q.x,q.z),()=>{throw Error('storage failed')}),/storage failed/)
  assert.deepEqual(pilot.snapshot(),dry);assert.deepEqual(w.snapshot(),native)
  const inlet=w.atomic(()=>pilot.transfer('collect',q.x,q.z))
  assert.equal(inlet.kind,'source');near(inlet.amountM3,.001);near(pilot.cargoM3,.001);near(pilot.receipt().stats.volumeM3,0)
  assert.throws(()=>w.atomic(()=>pilot.transfer('collect',q.x,q.z)),/capacidade/)
  await walk(g,pilot,18.6,3)
  assert(pilot.paused);near(pilot.cargoM3,.001)
  const saved=pilot.snapshot(),worldSave=w.snapshot()
  let restored;other=await farm(worldSave,{afterTerrainEdit:tx=>restored.edited(tx)});await other.settle()
  const invalid=structuredClone(saved);invalid.water.cargoM3=.01
  assert.throws(()=>createVesselPilot(other,invalid),/cargo checkpoint/)
  restored=createVesselPilot(other,saved);restored.tick();assert(restored.paused);assert.deepEqual(restored.snapshot(),saved)
  assert.throws(()=>other.world.atomic(()=>restored.transfer('deposit',3,4.5)),/não residente/)
  await walk(other,restored,3.7,3.46)
  near(restored.cargoM3,.001)
  const unchanged=restored.snapshot()
  assert.throws(()=>other.world.atomic(()=>restored.transfer('deposit',20,3)),/Terreno indisponível|bacia/)
  assert.deepEqual(restored.snapshot(),unchanged)
  assert.throws(()=>other.world.atomic(()=>restored.transfer('deposit',1,1)),/depressão|ocupado|bacia/)
  assert.deepEqual(restored.snapshot(),unchanged)
  // This is the explicitly surveyed depression; no river recharge is used.
  const bed=createSurfaceWaterBed({bounds:[1,5,1,6],revision:other.world.pages.revision,meshes:[...other.world.active.values()].filter(p=>!p.lod).map(p=>p.mesh)})
  const options=bed.cells.filter(c=>c.y[0]<2.85).map(c=>({c,capacity:triangleVolumeAt(c,Math.min(restored.rim,c.y[0]+.62))})).sort((a,b)=>b.capacity-a.capacity)
  const [x,_,z]=options[0].c.points.reduce((q,p)=>p.map((v,k)=>q[k]+v/3),[0,0,0])
  const target={x,z},before=restored.snapshot();console.log('Native vessel target survey',JSON.stringify({river:q,target,capacity:options[0].capacity,rim:restored.rim}))
  assert.throws(()=>other.world.atomic(()=>restored.transfer('deposit',target.x,target.z),()=>{throw Error('storage failed')}),/storage failed/)
  assert.deepEqual(restored.snapshot(),before)
  const drop=other.world.atomic(()=>restored.transfer('deposit',target.x,target.z))
  assert.equal(drop.kind,'deposit');near(drop.amountM3,.001);near(restored.cargoM3,0);near(restored.receipt().stats.totalM3,.001)
  for(let i=0;i<120;i++){assert(other.world.step(0,0));restored.tick()}
  const wet=restored.snapshot().water,possible=[]
  for(let i=0;i<bed.cells.length;i++)if(wet.volumes[i]>0){const c=bed.cells[i],level=triangleLevelAt(c,wet.volumes[i]);for(const a of [.025,.05,.1,.2,.4,.6,.8,.9,.95])for(const b of [.025,.05,.1,.2,.4,.6,.8,.9,.95])if(a+b<.99){const p=c.points.reduce((q,r,j)=>q.map((v,k)=>v+r[k]*[a,b,1-a-b][j]),[0,0,0]);if(level-p[1]>.003)try{other.target(p[0],p[2],level-p[1]+.04);possible.push({x:p[0],z:p[2],depth:level-p[1]})}catch{}}}
  console.log('Deposit geometry',JSON.stringify({drop,wetCells:wet.volumes.filter(v=>v>0).length,depth:restored.receipt().stats.maxDepth}));possible.sort((a,b)=>b.depth-a.depth);assert(possible.length,'actual wet point after deposit')
  console.log('Native finite wet aim',JSON.stringify(possible[0]))
  const again=other.world.atomic(()=>restored.transfer('collect',possible[0].x,possible[0].z))
  assert.equal(again.kind,'collect');assert(again.amountM3>0&&again.amountM3<.001);near(again.amountM3,wet.volumes[again.cell]);near(restored.cargoM3,again.amountM3);near(restored.receipt().stats.volumeM3,.001-again.amountM3);near(restored.receipt().stats.totalM3,.001)
  assert.equal(restored.snapshot().water.receipts.length,1);assert.equal(restored.snapshot().water.transfers.length,3)
  assert.equal(other.world.data.flask,legacy.flask);assert.deepEqual(other.world.data.beds,legacy.beds);assert.deepEqual(other.world.data.bag,legacy.bag)
  console.log('Native measured water journey',JSON.stringify({river:q,drop,again,volumeM3:restored.receipt().stats.totalM3}))
 }finally{w.dispose();other?.world.dispose()}
})
