import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {createSurfaceWaterBed,createSurfaceBasin,triangleVolumeAt,triangleLevelAt,surfaceBasinLimits} from '@travessia/engine/surface-basin'
import {surfaceBasinView} from '@travessia/engine/surface-basin-view'
import {atmosphereDome,volume,waveTexture} from '@travessia/engine/graphics'
const near=(a,b,e=1e-8)=>assert(Math.abs(a-b)<=e,`${a} != ${b}`)
const mesh=tris=>({vertices:Float64Array.from(tris.flat(2)),indices:Uint32Array.from({length:tris.length*3},(_,i)=>i)})
const quad=(x0,x1,z0,z1,h)=>[[[x0,h,z0],[x0,h,z1],[x1,h,z0]],[[x1,h,z0],[x0,h,z1],[x1,h,z1]]]
const bed=(tris,bounds=[0,2,0,1],revision=0)=>createSurfaceWaterBed({bounds,revision,meshes:[mesh(tris)]})
const flat=()=>bed(quad(0,2,0,1,0))
function pour(b,id,volumeM3,x=.25,z=.25){return b.pour({id,revision:b.stats.revision,atTick:b.stats.tick,x,z,volumeM3})}
function run(b,end,step=6){let moved=0;for(let t=b.stats.tick+step;t<=end;t+=step){const r=b.step(t);moved+=r.movedM3;near(r.volumeM3,b.checkpoint().poured)}return moved}
test('analytic triangular capacity/inverse handles fractional wet area and flat/degenerate height intervals',()=>{
 const cell={y:[0,1,2],area:.5,mean:1}
 near(triangleVolumeAt(cell,.5),.5*.5**3/(3*1*2))
 near(triangleVolumeAt(cell,1.5),.25+.5*.5**3/(3*1*2))
 for(const ys of [[0,1,2],[0,0,2],[0,2,2],[1,1,1]]){const c={y:ys,area:.5,mean:ys.reduce((a,b)=>a+b)/3}
  for(const h of [ys[0]+.001,ys[0]+.2,ys[0]+.7,ys[0]+1.1,ys[2]+.3])near(triangleLevelAt(c,triangleVolumeAt(c,h)),h,1e-7)
 }
})
test('bounded diffusive transfer conserves source receipt and equilibrates without exceeding initial max on fixed steps',()=>{
 const surfaces=[]
 for(const stepTicks of [1,6,15]){
  const b=createSurfaceBasin({bed:flat(),stepTicks});assert.equal(pour(b,'p',.1).status,'committed')
  const high=b.stats.maxDepth;for(let t=stepTicks;t<=2400;t+=stepTicks){const r=b.step(t);near(r.volumeM3,.1);assert(b.stats.maxDepth<=high+1e-8)}
  near(b.sample(.25,.25).depth,.05,1e-4);near(b.sample(1.75,.75).depth,.05,1e-4);surfaces.push(b.sample(.25,.25).depth)
 }
 assert(Math.max(...surfaces)-Math.min(...surfaces)<1e-4)
})
test('real vertical side certifies a high crest, rejects missing wall, prevents low-head crossing',()=>{
 const left=quad(0,1,0,1,0),right=quad(1,2,0,1,.2),walls=[[[1,0,0],[1,.2,0],[1,0,1]],[[1,.2,0],[1,.2,1],[1,0,1]]]
 assert.throws(()=>bed([...left,...right]),/uncertified vertical wall/)
 const terrain=bed([...left,...right,...walls]);assert(terrain.wallSegments>0);assert(terrain.edges.some(e=>e.wall&&Math.abs(e.lo-.2)<1e-9))
 const b=createSurfaceBasin({bed:terrain});pour(b,'low',.12);run(b,2400)
 near(b.sample(.25,.25).depth,.12,1e-4);assert.equal(b.sample(1.75,.75).depth,0)
 assert.equal(pour(b,'high',.14).status,'committed');run(b,7200)
 assert(b.sample(1.75,.75).depth>.02);near(b.sample(.25,.25).surface,b.sample(1.75,.75).surface,1e-4);near(b.stats.volumeM3,.26)
})
test('missing, overlapping, foreign bed, invalid receipts and over-depth cannot invent water',()=>{
 assert.throws(()=>bed(quad(0,1,0,1,0)),/incomplete terrain coverage/)
 assert.throws(()=>bed([...quad(0,2,0,1,0),...quad(0,2,0,1,.3)]),/overlapping/)
 assert.throws(()=>createSurfaceBasin({bed:{...flat()}}),/configuration/)
 const b=createSurfaceBasin({bed:flat()})
 assert.equal(pour(b,'too-deep',.7).status,'capacity');assert.equal(b.stats.volumeM3,0)
 assert.throws(()=>pour(b,'outside',.02,3,.2),/bounds/)
 assert.throws(()=>b.step(7),/fixed/)
 assert.equal(pour(b,'valid',.03).status,'committed');const s=b.checkpoint()
 assert.equal(pour(b,'valid',.03).status,'duplicate');assert.deepEqual(b.checkpoint(),s)
 const corrupt=structuredClone(s);corrupt.receipts[0][1]=.06;assert.throws(()=>createSurfaceBasin({bed:flat(),checkpoint:corrupt}),/checkpoint/)
 const other=bed(quad(0,2,0,1,.1));assert.throws(()=>createSurfaceBasin({bed:other,checkpoint:s}),/checkpoint/)
})
test('staged terrain rebase is atomic, stale stages cannot overwrite or rollback later water',()=>{
 const b=createSurfaceBasin({bed:flat()});pour(b,'a',.05);run(b,60);const before=b.checkpoint()
 const next=bed(quad(0,2,0,1,.2),[0,2,0,1],1),plan=b.stageRebase(next,{revision:0})
 assert.deepEqual(b.checkpoint(),before);plan.commit();near(b.stats.volumeM3,.05);assert.equal(b.stats.revision,1)
 assert(plan.rollback());assert.deepEqual(b.checkpoint(),before);assert(!plan.rollback())
 const stale=b.stageRebase(next,{revision:0});b.step(66);assert.throws(()=>stale.commit(),/stale terrain stage/)
})
test('optional diagnostic view is existing waterSurface with real clipped depths, no planar capture or added fluid authority',()=>{
 const b=createSurfaceBasin({bed:flat()}),scene=new T.Scene(),clouds=volume(),ripples=waveTexture()
 scene.fog=new T.FogExp2(0xa1bdce,.016)
 const sky=atmosphereDome(scene,{clouds,pole:0x386fb4,horizon:0xc2e2ee,glow:0xffefc1,cloudDark:0x61789b,cloudLight:0xfff9ee,starDir:[.4,.8,-.44]})
 const view=surfaceBasinView(scene,b,{sky:sky.uniforms,ripples})
 try{
  assert(!view.mesh.visible);assert.equal(view.mesh.material.uniforms.mirrorMap.value,null)
  assert.equal(pour(b,'water',.05).status,'committed');assert(view.publish());assert(view.mesh.visible)
  const geom=view.mesh.geometry,depth=geom.attributes.depth,position=geom.attributes.position
  assert.equal(position.count,surfaceBasinLimits.vertices);assert(geom.drawRange.count>0&&geom.drawRange.count<=surfaceBasinLimits.vertices)
  for(let i=0;i<geom.drawRange.count;i++){assert(depth.getX(i)>=0);assert(Number.isFinite(position.getY(i)))}
  const version=position.version;assert(!view.publish());assert.equal(position.version,version)
  b.step(6);assert(view.publish());assert(position.version>version);assert.equal(view.mesh.material.uniforms.clock.value,.1)
 }finally{view.dispose();sky.dispose();ripples.dispose();clouds.dispose()}
 assert.equal(scene.children.length,0)
})

// Portable custody is a second bounded compartment of the SAME solver.
// It changes neither external source accounting nor v1 basin-only saves.
test('portable water custody admits measured external input, moves finite water, and rolls back/reopens exactly',()=>{
 const terrain=flat(),b=createSurfaceBasin({bed:terrain,cargoCapacityM3:.01})
 const cargo=(kind,id,x=.25,z=.25,volumeM3=.01,maxLevel=Infinity)=>b.stageCargo({kind,id,x,z,volumeM3,maxLevel,revision:b.stats.revision,atTick:b.tick})
 assert.equal(cargo('collect','dry').status,'dry')
 assert.equal(cargo('deposit','empty').status,'empty')
 const src=cargo('source','river-1');assert.equal(src.status,'ready');src.commit()
 assert.equal(cargo('source','river-1').status,'duplicate');assert.equal(cargo('source','river-2').status,'capacity')
 near(b.stats.cargoM3,.01);near(b.stats.volumeM3,0);near(b.stats.totalM3,.01)
 const saved=b.checkpoint();assert.equal(saved.version,2)
 assert.throws(()=>createSurfaceBasin({bed:terrain,checkpoint:saved}),/checkpoint/)
 const restored=createSurfaceBasin({bed:terrain,checkpoint:saved,cargoCapacityM3:.01});assert.deepEqual(restored.checkpoint(),saved)
 assert.equal(cargo('deposit','above-rim',.25,.25,.01,-.1).status,'capacity')
 const deposit=cargo('deposit','deposit-1'),stale=cargo('deposit','stale');deposit.commit()
 near(b.stats.cargoM3,0);near(b.stats.volumeM3,.01);near(b.sourceM3,.01)
 assert.throws(()=>stale.commit(),/stale cargo/)
 assert(deposit.rollback());assert.deepEqual(b.checkpoint(),saved)
 cargo('deposit','deposit-1').commit()
 const draw=cargo('collect','withdraw-1');assert.equal(draw.status,'ready');const transfer=draw.commit()
 near(transfer.amountM3,.01);near(b.stats.cargoM3,.01);near(b.stats.volumeM3,0);near(b.sourceM3,.01)
 assert.equal(cargo('deposit','withdraw-1').status,'duplicate');assert.equal(pour(b,'withdraw-1',.01).status,'duplicate')
 cargo('deposit','deposit-2',1.75,.75,.004).commit()
 for(let tick=6;tick<=600;tick+=6){b.step(tick);near(b.stats.totalM3,.01)}
 near(b.stats.cargoM3,.006);near(b.stats.volumeM3,.004)
 const next=bed(quad(0,2,0,1,.02),[0,2,0,1],1),rebase=b.stageRebase(next,{revision:0});rebase.commit()
 near(b.stats.totalM3,.01);near(b.stats.cargoM3,.006)
 const cp=b.checkpoint(),copy=createSurfaceBasin({bed:next,checkpoint:cp,cargoCapacityM3:.01});assert.deepEqual(copy.checkpoint(),cp)
 for(const corrupt of [s=>s.cargoM3+=.001,s=>s.transfers[0][2]=.009,s=>s.transfers.push([...s.transfers[0]])]){
  const bad=structuredClone(cp);corrupt(bad);assert.throws(()=>createSurfaceBasin({bed:next,checkpoint:bad,cargoCapacityM3:.01}),/cargo|conservation/)
 }
})
