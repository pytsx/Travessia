import test from 'node:test'
import assert from 'node:assert/strict'
import {farm} from '../src/farming.js'
import {generate} from '../src/world.js'
import {riverWetAt,riverSurfaceAt} from '../src/land.js'
import {createWaterNetworkPilot} from '../src/conserved-basin-network.js'
import {createMapWaterAuthority,createMiniMapRaster,terrainMapTile,paintValleyMap} from '../src/local-map.js'

const near=(a,b)=>assert(Math.abs(a-b)<1e-10,`${a} != ${b}`)
async function open(save=generate(4172,{climatologyKey:'regional-v1'}),record=null){
 let n
 const g=await farm(save,{afterTerrainEdit:tx=>n.edited(tx),soilHydrationAt:(b,tick,mode)=>n?.hydrationAt(b,tick,mode)??0})
 await g.settle();n=createWaterNetworkPilot(g,record);return {g,n}
}
async function step(g,n,dx=0,dz=0){
 const w=g.world;g.update();if(w.backlog)await g.settle()
 if(!w.step(dx,dz)){await g.settle();assert(w.step(dx,dz))}
 n.tick();if(w.data.tick%60===0)g.stepWaterCultivation(n.cultivatedBeds())
}
async function walk(g,n,x,z){
 const w=g.world
 for(let i=0;i<1800;i++){
  const dx=x-w.player.x,dz=z-w.player.z,d=Math.hypot(dx,dz)
  if(d<.025)break
  await step(g,n,dx/d*Math.min(.035,d),dz/d*Math.min(.035,d))
 }
 assert(Math.hypot(w.player.x-x,w.player.z-z)<.07)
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
function paint(land,point,authority){
 const cells=new Map(),arcs=[]
 const ctx={fillRect(x,z){cells.set(`${x},${z}`,this.fillStyle)},beginPath(){},arc(x,z,r){arcs.push({x,z,r})},fill(){},stroke(){}}
 paintValleyMap(ctx,{land,sky:{source:{sampleAt:()=>({rain:0})}},player:point,markers:[],authority})
 return {cells,arcs}
}
function marker(authority,pilot){
 authority.revision();const marks=authority.liquidMarkers()
 assert.equal(marks.length,1)
 const m=marks[0],rows=pilot.mapBasins();assert.equal(rows.length,1)
 assert(rows[0].basin.sample(m.x,m.z)?.depth>0,'real surface witness, not survey centre')
 return m
}
test('native conserved-water map sees only actual resident wet bacias, marks subpixel water and preserves legacy/save/rollback',async()=>{
 const {g,n}=await open(),w=g.world;let back
 try{
  n.tick();for(let i=0;i<60;i++)await step(g,n)
  for(const i of [0,1,2])g.gather('0:0:'+i)
  g.craft('hoe');const top=w.top(3,4.5);assert.equal(top?.material,'dry-loam')
  w.edit({center:top.center,mode:'dig',revision:w.pages.revision,workBudget:1e6})
  await walk(g,n,3.75,3.3);const bed=w.atomic(()=>g.till(3,3.725));w.atomic(()=>g.tend(bed,'sow'))
  await walk(g,n,5.7,3.2);const inlet=actualRiver(g),source=w.atomic(()=>n.transfer('collect',inlet.x,inlet.z));near(source.amountM3,.001)
  await walk(g,n,3.75,3.46)
  const p={x:3.4912500381469727,z:4.508749961853027},legacy=createMapWaterAuthority(w),authority=createMapWaterAuthority(w,{liquid:n}),raster=createMiniMapRaster()
  assert.equal(riverSurfaceAt(w.land,p.x,p.z),null,'bacia is outside ordinary native river strip')
  const before=terrainMapTile(w.land,p.x,p.z,legacy),carrying=n.snapshot(),old=w.snapshot(),rev=authority.revision()
  assert.notEqual(before,3);assert.equal(terrainMapTile(w.land,p.x,p.z,authority),before)
  const initial=raster(w.land,p.x,p.z,authority);assert.deepEqual(authority.liquidMarkers(),[])
  assert.throws(()=>w.atomic(()=>n.transfer('deposit',p.x,p.z),()=>{throw Error('storage failed')}),/storage failed/)
  assert.deepEqual(n.snapshot(),carrying);assert.deepEqual(w.snapshot(),old);assert.equal(authority.revision(),rev)
  assert.equal(raster(w.land,p.x,p.z,authority),initial);assert.deepEqual(authority.liquidMarkers(),[])
  const deposited=w.atomic(()=>n.transfer('deposit',p.x,p.z));near(deposited.amountM3,.001)
  const mark=marker(authority,n),sample=n.mapBasins()[0].basin.sample(mark.x,mark.z)
  assert.equal(terrainMapTile(w.land,mark.x,mark.z,authority),3)
  assert.notEqual(terrainMapTile(w.land,mark.x,mark.z,legacy),3,'old actual map omitted native free water')
  const newRaster=raster(w.land,p.x,p.z,authority);assert.notEqual(newRaster,initial)
  assert.equal(raster(w.land,p.x,p.z,authority),newRaster,'stationary unchanged domain does not redraw raster')
  const eye={x:mark.x-2,z:mark.z},a=paint(w.land,eye,legacy),b=paint(w.land,eye,authority)
  assert.notEqual(a.cells.get('256,160'),'#368d99');assert.equal(b.cells.get('256,160'),'#368d99')
  assert.equal(b.arcs.filter(v=>v.r===3).length,1);assert.equal(a.arcs.filter(v=>v.r===3).length,0)
  assert.equal(b.arcs.find(v=>v.r===3).x,256);assert.equal(b.arcs.find(v=>v.r===3).z,160)
  near(n.balance().totalM3,.001)
  const removed=w.atomic(()=>n.transfer('collect',mark.x,mark.z));near(removed.amountM3,.001)
  assert.equal(n.balance().freeM3,0);authority.revision();assert.deepEqual(authority.liquidMarkers(),[])
  assert.notEqual(terrainMapTile(w.land,mark.x,mark.z,authority),3,'same tick drain invalidates wet tile')
  near(w.atomic(()=>n.transfer('deposit',p.x,p.z)).amountM3,.001);marker(authority,n)
  const save=w.snapshot(),cp=n.snapshot()
  back=await open(JSON.parse(JSON.stringify(save)),JSON.parse(JSON.stringify(cp)))
  const freshAuthority=createMapWaterAuthority(back.g.world,{liquid:back.n})
  assert.deepEqual(back.n.snapshot(),cp);freshAuthority.revision();assert.deepEqual(freshAuthority.liquidMarkers(),[],'stored, not yet resident solver')
  for(let i=0;i<30;i++)await step(back.g,back.n)
  const resumed=marker(freshAuthority,back.n);assert.equal(terrainMapTile(back.g.world.land,resumed.x,resumed.z,freshAuthority),3);near(back.n.balance().totalM3,.001)
  await walk(g,n,19.6,3.4);authority.revision();assert.deepEqual(authority.liquidMarkers(),[]);assert.notEqual(terrainMapTile(w.land,mark.x,mark.z,authority),3)
  await walk(g,n,3.75,3.46);const returned=marker(authority,n);assert.equal(terrainMapTile(w.land,returned.x,returned.z,authority),3);near(n.balance().totalM3,.001)
  console.log({point:mark,depth:sample.depth,legacy:a.cells.get('256,160'),conserved:b.cells.get('256,160'),sourceL:n.balance().sourceM3*1000,visibleAfterResume:resumed,visibleAfterReturn:returned})
 }finally{w.dispose();back?.g.world.dispose()}
})

test('real soil-only irrigation domain never invents a surface-water tile or marker',async()=>{
 const {g,n}=await open(generate(5189,{climatologyKey:'regional-v1'})),w=g.world
 try{
  n.tick();for(let i=0;i<60;i++)await step(g,n)
  for(const i of [0,1,2])g.gather('0:0:'+i);g.craft('hoe')
  await walk(g,n,5.7,3.2);const src=actualRiver(g);near(w.atomic(()=>n.transfer('collect',src.x,src.z)).amountM3,.001)
  await walk(g,n,-5,3);const b=w.atomic(()=>g.till(-5.75,3));w.atomic(()=>g.tend(b,'sow'))
  const authority=createMapWaterAuthority(w,{liquid:n}),legacy=createMapWaterAuthority(w)
  const direct=w.atomic(()=>n.transfer('deposit',b.x,b.z,b));assert.equal(direct.kind,'irrigate')
  near(n.balance().freeM3,0);assert(n.balance().retainedM3>0)
  authority.revision();assert.deepEqual(n.mapBasins(),[]);assert.deepEqual(authority.liquidMarkers(),[])
  assert.equal(terrainMapTile(w.land,b.x,b.z,authority),terrainMapTile(w.land,b.x,b.z,legacy));assert.notEqual(terrainMapTile(w.land,b.x,b.z,authority),3)
  near(n.balance().totalM3,.001)
 }finally{w.dispose()}
})
