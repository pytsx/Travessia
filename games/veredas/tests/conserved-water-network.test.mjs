import test from 'node:test'
import assert from 'node:assert/strict'
import {farm,advanceBed} from '../src/farming.js'
import {generate} from '../src/world.js'
import {riverWetAt,riverSurfaceAt} from '../src/land.js'
import {createSurfaceWaterBed,triangleLevelAt} from '@travessia/engine/surface-basin'
import {createWaterNetworkPilot} from '../src/conserved-basin-network.js'
import {basinDomainsOverlap,discoverBasinDomain,decodeBasinDomain,surveyBasinBed,basinDomainResident} from '../src/conserved-basin-domain.js'
import {bedWaterId} from '../src/conserved-basin-soil.js'

const near=(a,b,e=1e-10)=>assert(Math.abs(a-b)<=e,`${a} != ${b}`)
async function create(seed=4172,save=generate(seed,{climatologyKey:'regional-v1'}),record=null,{scheduler=false}={}){
 let n
 const g=await farm(save,{afterTerrainEdit:tx=>n.edited(tx),soilHydrationAt:(b,tick,mode)=>n?.hydrationAt(b,tick,mode)??0,environmentalSchedule:scheduler})
 await g.settle();n=createWaterNetworkPilot(g,record)
 return {g,n}
}
function account(n){
 const s=n.balance()
 near(s.freeM3+s.retainedM3+s.evaporatedM3+s.drainedM3+s.uptakeM3+s.cargoM3,s.sourceM3)
 near(s.sourceM3-s.cargoM3,s.importedM3-s.exportedM3)
 near(s.totalM3,s.sourceM3)
 return s
}
async function step(g,n,dx=0,dz=0){
 const w=g.world;g.update();if(w.backlog)await g.settle()
 if(!w.step(dx,dz)){await g.settle();assert(w.step(dx,dz))}
 const service=n.tick()
 assert(service.visited.length<=service.budget&&service.steps<=service.budget&&service.budget===2)
 assert.deepEqual(n.tick(),service,'same world tick cannot spend another budget')
 if(w.data.tick%60===0)g.stepWaterCultivation(n.cultivatedBeds())
 g.stepEnvironment?.()
}
async function walk(g,n,x,z){
 const w=g.world
 for(let i=0;i<1800;i++){
  const dx=x-w.player.x,dz=z-w.player.z,d=Math.hypot(dx,dz)
  if(d<.025)break
  await step(g,n,dx/d*Math.min(.035,d),dz/d*Math.min(.035,d))
 }
 assert(Math.hypot(w.player.x-x,w.player.z-z)<.07,JSON.stringify({x,z,player:w.player}))
 for(let i=0;i<30;i++)await step(g,n)
}
function actualRiver(g){
 const w=g.world,z=w.player.z,centre=w.land.river(z),options=[]
 for(let x=centre-3.4;x<centre+3.4;x+=.1){
  const ground=w.surface(x,z)
  if(!ground||!riverWetAt(w.land,x,z,ground.y,g.weather().state))continue
  try{g.target(x,z);options.push({x,z,depth:riverSurfaceAt(w.land,x,z,g.weather().state)-ground.y})}catch{}
 }
 options.sort((a,b)=>b.depth-a.depth);assert(options.length&&options[0].depth>.1);return options[0]
}
function wetPoint(g,entry){
 const w=g.world,bed=createSurfaceWaterBed({bounds:entry.bounds,revision:w.pages.revision,meshes:[...w.active.values()].filter(p=>!p.lod).map(p=>p.mesh)}),cp=entry.water,options=[]
 assert.equal(bed.key,cp.bedKey)
 for(let i=0;i<bed.cells.length;i++)if(cp.volumes[i]>0){
  const c=bed.cells[i],level=triangleLevelAt(c,cp.volumes[i])
  for(const a of [.025,.05,.1,.2,.4,.6,.8,.9,.95])for(const b of [.025,.05,.1,.2,.4,.6,.8,.9,.95])if(a+b<.99){
   const pt=c.points.reduce((q,r,j)=>q.map((v,k)=>v+r[k]*[a,b,1-a-b][j]),[0,0,0])
   if(level-pt[1]>.003)try{g.target(pt[0],pt[2],level-pt[1]+.04);options.push({x:pt[0],z:pt[2],depth:level-pt[1]})}catch{}
  }
 }
 options.sort((a,b)=>b.depth-a.depth);assert(options.length,'no genuine free point in '+entry.id);return options[0]
}
function depositPoint(g,x,z,existing=[]){
 const w=g.world,domain=discoverBasinDomain(w,x,z,{existing}),options=[]
 for(const cell of domain.bed.cells){
  for(const weights of [[1/3,1/3,1/3],[.1,.1,.8],[.1,.8,.1],[.8,.1,.1]]){
   const pt=cell.points.reduce((q,r,j)=>q.map((v,k)=>v+r[k]*weights[j]),[0,0,0])
   if(Math.hypot(pt[0]-x,pt[2]-z)>.4||pt[1]>=domain.rim-.1)continue
   try{const p=g.target(pt[0],pt[2]);g.clear(p,.08);options.push({x:p.x,z:p.z,y:p.y})}catch{}
  }
 }
 options.sort((a,b)=>a.y-b.y);assert(options.length,'no actual reachable depression target '+JSON.stringify({x,z}));return options[0]
}
function dig(g,x,z){
 const w=g.world,top=w.top(x,z)
 assert(top?.material==='dry-loam')
 // CPU fixture uses native paid-shaped terrain. End-to-end browser
 // separately drives the true authored hoe contact.
 return w.edit({center:top.center,mode:'dig',revision:w.pages.revision,workBudget:1e6})
}
test('native global vessel transports one admitted litre between independent bacias, crosses streaming, soil and exact save/rollback',async()=>{
 const {g,n}=await create(),w=g.world
 let back
 try{
  n.tick();for(let i=0;i<60;i++)await step(g,n)
  for(const i of [0,1,2])g.gather('0:0:'+i)
  g.craft('hoe')
  dig(g,3,4.5)
  await walk(g,n,3.75,3.3)
  const bedA=w.atomic(()=>g.till(3,3.725))
  await walk(g,n,5.7,3.2)
  const inlet=actualRiver(g),empty=n.snapshot()
  assert.equal(empty,null)
  assert.throws(()=>w.atomic(()=>n.transfer('collect',inlet.x,inlet.z),()=>{throw Error('storage failed')}),/storage failed/)
  assert.equal(n.snapshot(),empty)
  const source=w.atomic(()=>n.transfer('collect',inlet.x,inlet.z));assert.equal(source.kind,'source');near(source.amountM3,.001)
  assert.equal(n.snapshot().basins.length,0,'world river source does not require or create a basin')
  const beforeWrong=n.snapshot()
  assert.throws(()=>w.atomic(()=>n.transfer('deposit',inlet.x,inlet.z)),/Deposite fora do rio/)
  assert.deepEqual(n.snapshot(),beforeWrong)
  assert.throws(()=>discoverBasinDomain(w,inlet.x,inlet.z,{purpose:'irrigate'}),/rio|residente/)
  assert.throws(()=>w.atomic(()=>n.transfer('collect',inlet.x,inlet.z)),/capacidade/)
  await walk(g,n,3.75,3.46)
  w.atomic(()=>g.tend(bedA,'sow'))
  const aPoint={x:3.4912500381469727,z:4.508749961853027}
  const carrying=n.snapshot(),worldBefore=w.snapshot()
  assert.throws(()=>w.atomic(()=>n.transfer('deposit',aPoint.x,aPoint.z),()=>{throw Error('storage failed')}),/storage failed/)
  assert.deepEqual(n.snapshot(),carrying);assert.deepEqual(w.snapshot(),worldBefore)
  const dropped=w.atomic(()=>n.transfer('deposit',aPoint.x,aPoint.z))
  near(dropped.amountM3,.001);assert(dropped.created);assert.equal(dropped.kind,'deposit')
  let a=n.receipt().basins[0]
  assert.equal(n.snapshot().operations.filter(r=>r[1]==='source').length,1)
  assert.deepEqual(decodeBasinDomain(a.id).bounds,a.bounds)
  assert.equal(decodeBasinDomain(a.id.replace('b:','b:0')),null)
  assert.throws(()=>discoverBasinDomain(w,aPoint.x,aPoint.z,{existing:[a],purpose:'irrigate'}),/sobreposição/)
  assert.throws(()=>w.atomic(()=>n.transfer('deposit',aPoint.x,aPoint.z)),/Recipiente vazio/)
  for(let i=0;i<120;i++)await step(g,n)
  a=n.receipt().basins[0]
  assert(a.stats.soilM3>0&&a.stats.freeM3>0);account(n)
  const aWet=wetPoint(g,a),take=w.atomic(()=>n.transfer('collect',aWet.x,aWet.z))
  assert(take.amountM3>0&&take.amountM3<.001);assert.equal(take.basinId,a.id)
  near(n.cargoM3,take.amountM3);account(n)
  await walk(g,n,19.6,3.4)
  a=n.receipt().basins[0];assert(a.paused);near(n.cargoM3,take.amountM3)
  assert(!basinDomainResident(w,a.bounds));assert.throws(()=>surveyBasinBed(w,a.bounds),/não residente/)
  const oldA=a.water
  dig(g,18.75,4.5)
  const bedB=w.atomic(()=>g.till(18.75,3.725));w.atomic(()=>g.tend(bedB,'sow'))
  const bPoint=depositPoint(g,18.75,4.5,[a]);console.log('Dynamic second target',bPoint)
  const before=n.snapshot();assert.throws(()=>w.atomic(()=>n.transfer('deposit',bPoint.x,bPoint.z),()=>{throw Error('storage failed')}),/storage failed/)
  assert.deepEqual(n.snapshot(),before)
  const moved=w.atomic(()=>n.transfer('deposit',bPoint.x,bPoint.z))
  assert(moved.created&&moved.basinId!==a.id);near(moved.amountM3,take.amountM3);near(n.cargoM3,0)
  let b=n.receipt().basins.find(e=>e.id===moved.basinId)
  assert(!basinDomainsOverlap(a.bounds,b.bounds));assert.deepEqual(n.receipt().basins.find(e=>e.id===a.id).water,oldA,'unrelated excavation/import cannot alter unloaded water')
  assert.equal(n.snapshot().operations.filter(r=>r[1]==='source').length,1)
  for(let i=0;i<60;i++)await step(g,n)
  b=n.receipt().basins.find(e=>e.id===moved.basinId)
  assert(b.stats.freeM3>0);console.log('Basin B infiltration',JSON.stringify(b.stats))
  const bWet=wetPoint(g,b),draw=w.atomic(()=>n.transfer('collect',bWet.x,bWet.z))
  assert(draw.amountM3>0&&draw.amountM3<=take.amountM3);near(n.cargoM3,draw.amountM3)
  const direct=w.atomic(()=>n.transfer('deposit',bedB.x,bedB.z,bedB))
  assert.equal(direct.kind,'irrigate');assert.equal(direct.local.receiver,bedWaterId(bedB));assert(direct.amountM3>0)
  assert(g.bedMoisture(bedB)>bedB.moisture);account(n)
  const frozen=n.snapshot(),save=w.snapshot()
  // The caller owns its JSON, not a live/resting basin. The network
  // must admit its own immutable checkpoint and reject impossible
  // dormant solver/geometry receipts before a later native visit.
  const caller=structuredClone(frozen),probe=createWaterNetworkPilot(g,caller)
  const idx=caller.basins.findIndex(e=>e[0]===a.id),first=caller.basins[idx][2].volumes.findIndex(v=>v>0);assert(first>=0)
  assert(probe.receipt().basins.find(e=>e.id===a.id).paused)
  caller.basins[idx][2].volumes[first]+=.00025
  assert.deepEqual(probe.snapshot(),frozen);near(probe.balance().totalM3,.001)
  const leaked=probe.snapshot();leaked.basins[idx][2].volumes[first]+=.00025
  assert.deepEqual(probe.snapshot(),frozen);near(probe.balance().totalM3,.001)
  for(const corrupt of [
   s=>s.stepTicks=7,
   s=>s.conductance=.5,
   s=>s.maxDepth=.7,
   s=>{const key=JSON.parse(s.bedKey);key[1].pop();s.bedKey=JSON.stringify(key)},
   s=>{const key=JSON.parse(s.bedKey);key[1][0]='bad';s.bedKey=JSON.stringify(key)},
   s=>{
    const [bounds,keys]=JSON.parse(s.bedKey),pts=keys.map(k=>k.split(';').map(JSON.parse)),rim=Math.min(...pts.flat().filter(p=>bounds.some((v,k)=>Math.abs(p[k<2?0:2]-v)<1e-6)).map(p=>p[1]))-.01
    const dry=pts.findIndex(tri=>tri.every(p=>p[1]>=rim));assert(dry>=0)
    const amount=s.volumes.reduce((a,v)=>a+v,0);assert(amount>0)
    s.volumes.fill(0);s.volumes[dry]=amount
   }
  ]){
   const bad=structuredClone(frozen);corrupt(bad.basins[idx][2])
   assert.throws(()=>createWaterNetworkPilot(g,bad),/salva|inválido/)
  }
  assert.deepEqual(n.snapshot(),frozen);assert.deepEqual(w.snapshot(),save);account(n)
  back=await create(4172,save,frozen,{scheduler:true});assert.deepEqual(back.n.snapshot(),frozen)
  for(let i=0;i<60;i++)await step(back.g,back.n)
  assert.equal(back.n.receipt().basins.length,2);account(back.n)
  const afterB=back.n.receipt().basins.find(e=>e.id===moved.basinId)
  assert(!afterB.paused&&afterB.stats.soilM3>0)
  await walk(back.g,back.n,3.75,3.46)
  const returned=back.n.receipt(),activeA=returned.basins.find(e=>e.id===a.id)
  assert(!activeA.paused&&returned.basins.find(e=>e.id===b.id).paused);account(back.n)
  const cp=back.n.snapshot();assert.equal(cp.operations.filter(r=>r[1]==='source').length,1)
  near(back.n.balance().sourceM3,.001);assert.equal(back.g.world.data.flask,w.data.flask)
  for(const mutate of [
   s=>s.operations[0][2]+=.00001,
   s=>s.operations.push([...s.operations[0]]),
   s=>s.basins[1][1]=s.basins[0][1],
   s=>s.basins[0][2].boundaryReceipts[0][0]='foreign-id',
   s=>s.basins.pop(),
   s=>s.seed++
  ]){
   const bad=structuredClone(cp);mutate(bad);assert.throws(()=>createWaterNetworkPilot(back.g,bad))
  }
  console.log('Two real basins one global source',JSON.stringify({source,drop:dropped,recap:take,moved,draw,direct,final:back.n.balance(),domains:returned.basins.map(e=>({id:e.id,bounds:e.bounds,paused:e.paused,stats:e.stats}))}))
 }finally{w.dispose();back?.g.world.dispose()}
})
test('different seed and different region can own a soil-only domain without a hardcoded pit or new source',async()=>{
 const seed=5189,{g,n}=await create(seed),w=g.world
 try{
  n.tick();for(let i=0;i<60;i++)await step(g,n)
  for(const i of [0,1,2])g.gather('0:0:'+i);g.craft('hoe')
  await walk(g,n,5.7,3.2);const src=actualRiver(g);near(w.atomic(()=>n.transfer('collect',src.x,src.z)).amountM3,.001)
  assert.equal(n.snapshot().basins.length,0)
  await walk(g,n,-5,3)
  let b
  for(const [x,z] of [[-5.75,3],[-5,4],[-5.75,3.75],[-4.25,3.75]])try{b=w.atomic(()=>g.till(x,z));break}catch{}
  assert(b,'native dry arable bed in a different generated region')
  w.atomic(()=>g.tend(b,'sow'))
  const dry=structuredClone(b),direct=w.atomic(()=>n.transfer('deposit',b.x,b.z,b))
  assert(direct.created&&direct.kind==='irrigate');assert(direct.basinId.startsWith('b:-'));near(n.balance().freeM3,0);account(n)
  const eff=g.bedMoisture(b);assert(eff>b.moisture)
  for(let i=0;i<120;i++)await step(g,n)
  advanceBed(seed,dry,w.data.tick,w.land.climatology.recipe)
  assert(b.growth>dry.growth);near(n.balance().sourceM3,.001);account(n)
  console.log('Independent seed dynamic root domain',JSON.stringify({seed,b:b.x+','+b.z,id:direct.basinId,eff,growth:b.growth,dry:dry.growth,balance:n.balance()}))
 }finally{w.dispose()}
})

test('three neighboring physical domains obey bounded fair service and conserve separate external admissions',async()=>{
 const {g,n}=await create(),w=g.world
 try{
  n.tick();for(let i=0;i<60;i++)await step(g,n)
  for(const i of [0,1,2])g.gather('0:0:'+i);g.craft('hoe')
  const beds=[],candidates=[[3,3.75],[0,3.75],[-3,3.75],[3,.75],[0,.75],[-3,.75],[4.5,1.5],[-5.25,3],[-5.25,0]]
  for(let i=0;i<3;i++){
   await walk(g,n,5.7,3.2)
   const inlet=actualRiver(g);w.atomic(()=>n.transfer('collect',inlet.x,inlet.z))
   let received=null
   while(candidates.length&&!received){
    const [x,z]=candidates.shift()
    await walk(g,n,x+.85,z-.2)
    try{
     discoverBasinDomain(w,x,z,{existing:n.receipt().basins,purpose:'irrigate'})
     const result=w.atomic(()=>{const b=g.till(x,z);return {b,receipt:n.transfer('deposit',b.x,b.z,b)}})
     received=result.receipt;beds.push(result.b)
    }catch(e){console.log('Fairness native candidate rejected',x,z,e.message)}
   }
   assert(received?.kind==='irrigate'&&received.created);account(n)
  }
  assert.equal(n.balance().basinCount,3);assert.equal(n.snapshot().operations.filter(r=>r[1]==='source').length,3)
  await walk(g,n,2.9,3.1)
  const before=n.receipt(),ids=before.basins.map(e=>e.id),observed=new Set();let peak=0
  assert.equal(before.stats.activeCount,3)
  for(let i=0;i<30;i++){
   await step(g,n)
   const service=n.receipt().service;peak=Math.max(peak,service.visited.length);for(const id of service.visited)observed.add(id)
  }
  assert.deepEqual([...observed].sort(),ids.slice().sort());assert.equal(peak,2,'multiple due domains exercised actual budget')
  const after=n.receipt()
  for(const entry of after.basins)assert(entry.water.tick>before.basins.find(e=>e.id===entry.id).water.tick)
  account(n)
  const exposed=n.snapshot();exposed.basins[0][2].volumes.fill(999)
  assert(n.balance().totalM3<.004)
 }finally{w.dispose()}
})

test('native edit of an active domain conserves volume and keeps identity or rolls back unsupported bed',async()=>{
 const {g,n}=await create(),w=g.world
 try{
  n.tick();for(let i=0;i<60;i++)await step(g,n)
  for(const i of [0,1,2])g.gather('0:0:'+i);g.craft('hoe');dig(g,3,4.5)
  await walk(g,n,5.7,3.2);const src=actualRiver(g);near(w.atomic(()=>n.transfer('collect',src.x,src.z)).amountM3,.001)
  await walk(g,n,3.75,3.46)
  const deposited=w.atomic(()=>n.transfer('deposit',3.4912500381469727,4.508749961853027)),id=deposited.basinId
  const prior=n.snapshot(),initial=w.snapshot(),cells=n.receipt().basins[0].water.volumes.length
  assert.throws(()=>w.atomic(()=>dig(g,3.75,4.5),()=>{throw Error('storage failure')}),/storage failure/)
  assert.deepEqual(n.snapshot(),prior);assert.deepEqual(w.snapshot(),initial)
  // A second actual native excavation joins the same surveyed region.
  const rev=w.pages.revision;dig(g,3.75,4.5)
  assert.equal(w.pages.revision,rev+1)
  const next=n.receipt().basins[0];assert.equal(next.id,id);assert.equal(next.water.revision,rev+1)
  assert(next.water.volumes.length!==cells||next.water.bedKey!==prior.basins[0][2].bedKey)
  account(n);near(n.balance().sourceM3,.001)
  for(let i=0;i<30;i++)await step(g,n)
  account(n);assert.equal(n.receipt().basins[0].id,id)
 }finally{w.dispose()}
})
