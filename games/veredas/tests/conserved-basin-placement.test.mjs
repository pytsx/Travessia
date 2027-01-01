import test from 'node:test'
import assert from 'node:assert/strict'
import {farm} from '../src/farming.js'
import {generate} from '../src/world.js'
import {riverWetAt,riverSurfaceAt} from '../src/land.js'
import {createWaterNetworkPilot} from '../src/conserved-basin-network.js'
import {createConservedPlacementAuthority} from '../src/conserved-basin-placement.js'
import {surfaceBasinLimits} from '@travessia/engine/surface-basin'
import {materialCatalogue} from '@travessia/engine/material-catalogue'

const near=(a,b)=>assert(Math.abs(a-b)<1e-10)
const floor=(x=3.75,z=5.25)=>({kind:'floor',from:{x,z},to:{x,z},level:0,turn:0})
const point={x:3.4912500381469727,z:4.508749961853027}
async function create(save=generate(4172,{climatologyKey:'regional-v1'}),record=null,guard=true){
 let n
 const permit=createConservedPlacementAuthority(()=>n)
 const g=await farm(save,{afterTerrainEdit:tx=>n.edited(tx),soilHydrationAt:(b,t,m)=>n?.hydrationAt(b,t,m)??0,
  ...(guard?{permitWaterPlacement:permit}:{})})
 await g.settle();n=createWaterNetworkPilot(g,record)
 return {g,n,permit}
}
async function step(g,n,dx=0,dz=0){
 const w=g.world;g.update();if(w.backlog)await g.settle()
 if(!w.step(dx,dz)){await g.settle();assert(w.step(dx,dz))}
 n.tick()
}
async function walk(g,n,x,z){
 const w=g.world
 for(let i=0;i<1800;i++){const dx=x-w.player.x,dz=z-w.player.z,d=Math.hypot(dx,dz);if(d<.025)break;await step(g,n,dx/d*Math.min(.035,d),dz/d*Math.min(.035,d))}
 assert(Math.hypot(w.player.x-x,w.player.z-z)<.07)
 for(let i=0;i<30;i++)await step(g,n)
}
async function ready(guard){
 const {g,n,permit}=await create(undefined,null,guard),w=g.world
 n.tick();for(let i=0;i<60;i++)await step(g,n)
 for(const i of [0,1,2,4,5])g.gather('0:0:'+i)
 g.craft('axe');g.craft('hoe');g.gather('0:0:3','axe');g.craft('board');g.craft('board')
 // Same native paid-shaped dig as the conserved surface tests. No fake
 // water or grants: collect one actual litre through the vessel action.
 w.edit({center:w.top(3,4.5).center,mode:'dig',revision:w.pages.revision,workBudget:1e6})
 await walk(g,n,5.7,3.2)
 const z=w.player.z,centre=w.land.river(z),options=[]
 for(let x=centre-3.4;x<centre+3.4;x+=.1){
  const p=w.surface(x,z);if(!p||!riverWetAt(w.land,x,z,p.y,g.weather().state))continue
  try{g.target(x,z);options.push({x,z,depth:riverSurfaceAt(w.land,x,z,g.weather().state)-p.y})}catch{}
 }
 options.sort((a,b)=>b.depth-a.depth);assert(options[0].depth>.1)
 near(w.atomic(()=>n.transfer('collect',options[0].x,z)).amountM3,.001)
 await walk(g,n,3.75,3.46)
 return {g,n,permit}
}
function witness(n){
 const b=n.renderBasins()[0].basin,p=new Float32Array(surfaceBasinLimits.vertices*3),d=new Float32Array(surfaceBasinLimits.vertices)
 const r=b.surfaceInto(p,d);assert(r.count>=3)
 const x=(p[0]+p[3]+p[6])/3,z=(p[2]+p[5]+p[8])/3,q=b.sample(x,z)
 assert(q.depth>.05)
 return {x,z,...q,meshLevel:p[1],maxX:r.bounds[3]}
}
const box=(x,z,bottom,top,halfX=.015,halfZ=.015)=>({shape:'box',x,z,bottom,top,halfX,halfZ})
const ray=(w,p)=>{const y=(p.ground+p.surface)/2;return w.physics.toolOcclusion({x:p.x-.003,y,z:p.z},{x:p.x+.003,y,z:p.z},.01)}

test('water preview rejects an actual added foundation intersecting conserved wet volume, rechecks old ghost and preserves dry/open/elevated geometry',async()=>{
 const {g,n,permit}=await ready(true),w=g.world;let reopened
 try{
  const shown=g.previewPlan(floor());assert.equal(shown.reason,null)
  near(w.atomic(()=>n.transfer('deposit',point.x,point.z)).amountM3,.001)
  const wet=witness(n),before=w.snapshot(),water=n.snapshot()
  assert.equal(ray(w,wet),null)
  assert.equal(g.previewPlan(floor()).reason,'A construção ocupa água conservada')
  assert.throws(()=>g.construct(shown),/água conservada/)
  assert.deepEqual(w.snapshot(),before);assert.deepEqual(n.snapshot(),water)
  assert(permit([box(wet.x,wet.z,wet.meshLevel,wet.meshLevel+.4)]),'touching the upper surface is not volume overlap')
  assert(!permit([box(wet.x,wet.z,wet.meshLevel-.002,wet.meshLevel+.4)]),'finite positive penetration is refused')
  assert(permit([box(wet.maxX+.015,wet.z,wet.ground-.1,wet.surface+.1)]),'horizontal edge contact is not volume overlap')
  assert(permit([box(wet.x,wet.z,wet.ground-.4,wet.ground-.03)]),'below ground never touches water')
  assert(permit([box(3.75,5.25,wet.ground-.2,wet.surface+.2)]),'dry part of the same floor cell remains eligible')
  assert(!permit([box(wet.x,wet.z,wet.ground-.02,wet.surface+.02)]))
  assert.deepEqual(n.snapshot(),water)
  // Saved water is parked immediately after load; it remains a reservation
  // only over its persisted wet geometry, not over the whole domain.
  reopened=await create(JSON.parse(JSON.stringify(before)),JSON.parse(JSON.stringify(water)),true)
  assert.deepEqual(reopened.n.snapshot(),water)
  assert(!reopened.permit([box(wet.x,wet.z,wet.ground-.02,wet.surface+.02)]))
  assert(reopened.permit([box(wet.x,wet.z,wet.surface+.02,wet.surface+.4)]))
  assert(reopened.permit([box(3.75,5.25,wet.ground-.2,wet.surface+.2)]))
  assert.deepEqual(reopened.n.snapshot(),water)
  // Legitimate independently dry supported floor still follows the usual
  // payment/atomic rollback and actual Rapier registration.
  const dry=Array.from({length:5},(_,i)=>i).flatMap(i=>Array.from({length:5},(_,j)=>floor(.75+1.5*i,.75+1.5*j)))
    .map(c=>g.previewPlan(c)).find(p=>!p.reason&&p.cost===1)
  assert.ok(dry,'dry native floor remains available near the basin')
  assert.throws(()=>w.atomic(()=>g.construct(dry),()=>{throw Error('storage denied')}),/storage denied/)
  assert.deepEqual(w.snapshot(),before);assert.deepEqual(n.snapshot(),water)
  g.construct(dry);assert.equal(w.data.bag.board,before.bag.board-1)
  assert(w.obstacles.some(c=>c.id.startsWith('plan/')));assert.deepEqual(n.snapshot(),water)
  console.log({wet,rejected:'actual foundation',dry:dry.command,parked:true,volume:n.balance().totalM3})
 }finally{w.dispose();reopened?.g.world.dispose()}
})

test('previously admitted overlapping construction reopens untouched; finish and erase work, redo into wet volume is refused',async()=>{
 const {g,n}=await ready(false),w=g.world;let restored
 try{
  near(w.atomic(()=>n.transfer('deposit',point.x,point.z)).amountM3,.001)
  const wet=witness(n),water=n.snapshot(),shown=g.previewPlan(floor())
  assert.equal(shown.reason,null);g.construct(shown)
  const hit=ray(w,wet);assert.equal(hit.id,'plan/0/2/3/floor/1')
  assert.deepEqual(n.snapshot(),water)
  const save=w.snapshot();restored=await create(JSON.parse(JSON.stringify(save)),JSON.parse(JSON.stringify(water)),true)
  const h=restored.g,p=restored.n,hw=h.world
  assert.deepEqual(hw.snapshot(),save);assert.deepEqual(p.snapshot(),water);assert.deepEqual(ray(hw,wet),hit)
  const existing=h.pieces()[0],finish={kind:'finish',key:existing.key,level:0,slot:existing.finishSlots[0],recipe:materialCatalogue['polished-walnut'].recipe}
  const painted=h.previewPlan(finish);assert.equal(painted.reason,null);h.construct(painted)
  assert.deepEqual(p.snapshot(),water)
  const erase={kind:'erase',from:{x:3.75,z:5.25},to:{x:3.75,z:5.25},key:existing.key,level:0,turn:0}
  const removed=h.previewPlan(erase);assert.equal(removed.reason,null);h.construct(removed)
  assert.equal(ray(hw,wet),null);assert.deepEqual(p.snapshot(),water)
  const undo=h.previewPlan({kind:'undo'});assert.equal(undo.reason,'A construção ocupa água conservada')
  assert.throws(()=>h.construct(undo),/água conservada/)
  assert.equal(h.pieces().length,0);assert.deepEqual(p.snapshot(),water);near(p.balance().totalM3,.001)
  console.log({legacyCollider:hit.id,reopenExact:true,finishEraseAllowed:true,undoRefused:true})
 }finally{w.dispose();restored?.g.world.dispose()}
})
