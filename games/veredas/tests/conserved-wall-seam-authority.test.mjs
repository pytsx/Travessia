import test from 'node:test'
import assert from 'node:assert/strict'
import {createSurfaceWaterBed,createSurfaceBasin,triangleVolumeAt,triangleLevelAt,surfaceBasinLimits} from '@travessia/engine/surface-basin'
import {farm} from '../src/farming.js'
import {generate} from '../src/world.js'
import {riverWetAt,riverSurfaceAt} from '../src/land.js'
import {createWaterNetworkPilot} from '../src/conserved-basin-network.js'

const bounds=[1,5,1,6],near=(a,b,t=1e-8)=>assert(Math.abs(a-b)<=t,`${a} != ${b}`)
const build=(w,b=bounds)=>createSurfaceWaterBed({bounds:b,revision:w.pages.revision,meshes:[...w.active.values()].filter(p=>!p.lod).map(p=>p.mesh)})
const cross=(a,b,c)=>(b[0]-a[0])*(c[2]-a[2])-(b[2]-a[2])*(c[0]-a[0])
const center=c=>c.points.reduce((s,p)=>p.map((v,i)=>s[i]+v/3),[0,0,0])
const contains=(c,x,z)=>c.points.every((p,i)=>cross(p,c.points[(i+1)%3],[x,0,z])>=-1e-9)
function ground(c,x,z){const [a,b,d]=c.points,den=cross(a,b,d),wb=cross(a,[x,0,z],d)/den,wc=cross(a,b,[x,0,z])/den;return a[1]+wb*(b[1]-a[1])+wc*(d[1]-a[1])}
function sampleOld(b,cp,x,z){const i=b.cells.findIndex(c=>contains(c,x,z));if(i<0)return null;const c=b.cells[i],g=ground(c,x,z),h=triangleLevelAt(c,cp.volumes[i]);return {i,ground:g,surface:Math.max(g,h),depth:cp.volumes[i]>0?Math.max(0,h-g):0}}
function midpoints(bed){
 const rows=[]
 for(const e of bed.edges.filter(e=>e.wall)){
  const a=bed.cells[e.a],c=bed.cells[e.b]
  for(let i=0;i<3;i++)for(let j=0;j<3;j++){
   const p=a.points[i],q=a.points[(i+1)%3],r=c.points[j],s=c.points[(j+1)%3]
   if(Math.abs(cross(p,q,r))>1e-7||Math.abs(cross(p,q,s))>1e-7)continue
   const len=(q[0]-p[0])**2+(q[2]-p[2])**2;if(len<1e-9)continue
   const project=o=>((o[0]-p[0])*(q[0]-p[0])+(o[2]-p[2])*(q[2]-p[2]))/len
   const lo=Math.max(0,Math.min(project(r),project(s))),hi=Math.min(1,Math.max(project(r),project(s)))
   if(hi-lo<1e-5)continue
   const t=(lo+hi)/2;rows.push([p[0]+t*(q[0]-p[0]),p[2]+t*(q[2]-p[2])])
  }
 }
 return rows
}
function physicalSurface(b){const p=new Float32Array(surfaceBasinLimits.vertices*3),d=new Float32Array(surfaceBasinLimits.vertices),r=b.surfaceInto(p,d);return {r,p:p.slice(0,r.count*3),d:d.slice(0,r.count)}}
test('native two-pit wall seams use top-down support, preserve interior sampling, geometry, volume and rebased save',async()=>{
 const g=await farm(generate(4172,{climatologyKey:'regional-v1'}));await g.settle();const w=g.world;let reopened
 try{
  for(let i=0;i<60;i++)assert(w.step(0,0))
  w.edit({center:w.top(3,4.5).center,mode:'dig',revision:0,workBudget:1e6})
  let bed=build(w);const b=createSurfaceBasin({bed})
  const chosen=bed.cells.filter(c=>c.y[0]<2.85).map(c=>({c,cap:triangleVolumeAt(c,c.y[0]+.62)})).sort((a,b)=>b.cap-a.cap)[0]
  const [x,_,z]=center(chosen.c);assert.equal(b.pour({id:'metered-research-source',revision:1,atTick:0,x,z,volumeM3:.04}).status,'committed')
  for(let t=6;t<=2400;t+=6)b.step(t)
  const before=b.checkpoint(),native=w.snapshot(),request={center:w.top(3.75,4.5).center,mode:'dig',revision:1,workBudget:1e6}
  const edit=()=>{w.edit(request);const next=build(w);const stage=b.stageRebase(next,{revision:1});w.onRollback(()=>stage.rollback());stage.commit();return next}
  assert.throws(()=>w.atomic(edit,()=>{throw Error('save denied')}),/save denied/)
  assert.deepEqual(b.checkpoint(),before);assert.deepEqual(w.snapshot(),native)
  bed=w.atomic(edit);for(let t=2406;t<=4800;t+=6)b.step(t)
  const cp=b.checkpoint(),surface=physicalSurface(b),world=w.snapshot(),seams=midpoints(bed)
  assert.equal(bed.wallSegments,8);assert.equal(seams.length,8)
  let changed=0,falseWet=0
  for(const [x,z] of seams){
   const old=sampleOld(bed,cp,x,z),now=b.sample(x,z),hit=w.surface(x,z)
   const top=Math.max(...bed.cells.filter(c=>contains(c,x,z)).map(c=>ground(c,x,z)))
   assert(hit&&old&&now);near(now.ground,top,2e-6);near(now.ground,hit.y,.015)
   if(top-old.ground>.025){changed++;if(old.depth>.002){assert.equal(now.depth,0);falseWet++}}
   else assert.deepEqual(now,old)
  }
  assert.equal(changed,3);assert.equal(falseWet,1)
  for(const c of bed.cells){const [x,_,z]=center(c);assert.deepEqual(b.sample(x,z),sampleOld(bed,cp,x,z))}
  for(const e of bed.edges.filter(e=>!e.wall)){
   const a=bed.cells[e.a],c=bed.cells[e.b],shared=a.points.filter(p=>c.points.some(q=>p.every((v,i)=>Math.abs(v-q[i])<1e-6)))
   if(shared.length!==2)continue
   const x=(shared[0][0]+shared[1][0])/2,z=(shared[0][2]+shared[1][2])/2
   const incident=bed.cells.filter(c=>contains(c,x,z)).map(c=>ground(c,x,z))
   if(Math.max(...incident)-Math.min(...incident)<2e-6)assert.deepEqual(b.sample(x,z),sampleOld(bed,cp,x,z))
  }
  assert.deepEqual(b.checkpoint(),cp);assert.deepEqual(physicalSurface(b),surface);assert.deepEqual(w.snapshot(),world);near(b.stats.volumeM3,.04)
  reopened=await farm(structuredClone(world));await reopened.settle()
  const replay=createSurfaceBasin({bed:build(reopened.world),checkpoint:cp});assert.deepEqual(replay.checkpoint(),cp)
  for(const [x,z] of seams)assert.deepEqual(replay.sample(x,z),b.sample(x,z))
 }finally{w.dispose();reopened?.world.dispose()}
})

test('actual vessel source/deposit and native edited seam continue to deny dry collection without changing the ledger',async()=>{
 let n;const g=await farm(generate(4172,{climatologyKey:'regional-v1'}),{afterTerrainEdit:tx=>n.edited(tx),soilHydrationAt:(b,t,m)=>n?.hydrationAt(b,t,m)??0});await g.settle();n=createWaterNetworkPilot(g);n.tick();const w=g.world
 async function step(dx=0,dz=0){g.update();if(w.backlog)await g.settle();if(!w.step(dx,dz)){await g.settle();assert(w.step(dx,dz))}n.tick()}
 async function walk(x,z){for(let i=0;i<1800;i++){const dx=x-w.player.x,dz=z-w.player.z,d=Math.hypot(dx,dz);if(d<.025)break;await step(dx/d*Math.min(.035,d),dz/d*Math.min(.035,d))}assert(Math.hypot(w.player.x-x,w.player.z-z)<.08);for(let i=0;i<30;i++)await step()}
 try{
  for(let i=0;i<60;i++)await step();for(const i of [0,1,2])g.gather('0:0:'+i);g.craft('hoe')
  w.edit({center:w.top(3,4.5).center,mode:'dig',revision:0,workBudget:1e6})
  await walk(5.7,3.2);const z=w.player.z,ctr=w.land.river(z),options=[]
  for(let x=ctr-3.4;x<ctr+3.4;x+=.1){const p=w.surface(x,z);if(!p||!riverWetAt(w.land,x,z,p.y,g.weather().state))continue;try{g.target(x,z);options.push({x,z,d:riverSurfaceAt(w.land,x,z,g.weather().state)-p.y})}catch{}}
  const source=options.sort((a,b)=>b.d-a.d)[0];assert(source)
  near(w.atomic(()=>n.transfer('collect',source.x,source.z)).amountM3,.001)
  await walk(3.75,3.46);near(w.atomic(()=>n.transfer('deposit',3.4912500381469727,4.508749961853027)).amountM3,.001)
  for(let i=0;i<120;i++)await step()
  w.edit({center:w.top(3.75,4.5).center,mode:'dig',revision:1,workBudget:1e6})
  const entry=n.renderBasins()[0],x=3.5899914503097534,zSeam=4.125,point=entry.basin.sample(x,zSeam),hit=w.surface(x,zSeam)
  near(point.ground,hit.y,.015);assert.equal(point.depth,0)
  const cp=n.snapshot(),world=w.snapshot()
  assert.throws(()=>w.atomic(()=>n.transfer('collect',x,zSeam)),/Não há água/)
  assert.deepEqual(n.snapshot(),cp);assert.deepEqual(w.snapshot(),world);near(n.balance().totalM3,.001)
  const domain=cp.basins[0],bed=build(w,domain[1]),cells=domain[2].volumes
  const wet=[]
  for(let i=0;i<cells.length;i++)if(cells[i]>0){
   const c=bed.cells[i],level=triangleLevelAt(c,cells[i])
   for(const weights of [[1/3,1/3,1/3],[.025,.025,.95],[.025,.95,.025],[.95,.025,.025],[.1,.1,.8],[.1,.8,.1],[.8,.1,.1]]){
    const pt=c.points.reduce((s,p,j)=>p.map((v,k)=>s[k]+v*weights[j]),[0,0,0]);if(level-pt[1]<.003)continue
    try{g.target(pt[0],pt[2],level-pt[1]+.04);wet.push({x:pt[0],z:pt[2],depth:level-pt[1]})}catch{}
   }
  }
  const target=wet.sort((a,b)=>b.depth-a.depth)[0];assert(target)
  assert.throws(()=>w.atomic(()=>n.transfer('collect',target.x,target.z),()=>{throw Error('storage denied')}),/storage denied/)
  assert.deepEqual(n.snapshot(),cp);assert.deepEqual(w.snapshot(),world)
  const take=w.atomic(()=>n.transfer('collect',target.x,target.z));assert(take.amountM3>0);near(n.balance().totalM3,.001)
 }finally{w.dispose()}
})
