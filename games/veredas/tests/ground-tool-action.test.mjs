import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { voxelGeometry,raycastVoxel } from '@travessia/engine/voxel-world'
import { farm } from '../src/farming.js'
import { groundToolAuthority } from '../src/ground-tool-action.js'

async function ready(){
 const work=groundToolAuthority(),g=await farm(undefined,{authorizeToolFor:(tool,selection)=>selection&&work.supports(tool,selection)?work.authorizeTool:undefined})
 await g.settle();const w=g.world
 for(let i=0;i<60;i++)w.step(0,0)
 for(const i of [0,1,2,4,5])g.gather('0:0:'+i)
 for(const k of ['pick','hoe'])g.craft(k)
 return {work,g,w}
}
function hit(w,d=.65,yaw=Math.PI*5/24){
 const p=w.player,m=new T.MeshBasicMaterial({side:T.DoubleSide}),meshes=[...w.active.values()].filter(t=>!t.lod).map(t=>new T.Mesh(voxelGeometry(t.mesh),m))
 try{return raycastVoxel(new T.Raycaster(new T.Vector3(p.x+Math.sin(yaw)*d,8,p.z-Math.cos(yaw)*d),new T.Vector3(0,-1,0)),meshes)}
 finally{meshes.forEach(a=>a.geometry.dispose());m.dispose()}
}
for(const tool of ['hoe','pick'])test('actual Veredas authored '+tool+' fixed clock, native witness and atomic custody',async()=>{
 const {work,g,w}=await ready()
 try{
  const ray=hit(w),select=()=>g.preview(ray,tool,null,'cell',0),s=select()
  assert.equal(s.allowed,true,s.reason)
  const old=w.snapshot(),results=[]
  assert(work.preview(g,s,select()).ok);assert.deepEqual(w.snapshot(),old);assert.equal(work.record,null);assert(!work.active)
  assert.throws(()=>g.sculpt(s,select()),/autorizada/)
  const start=w.data.tick
  assert(work.start(g,s,select(),select,(shown,current)=>{results.push({tick:w.data.tick,lots:w.atomic(()=>g.sculpt(shown,current))})}))
  assert.equal(work.start(g,s,select(),select,()=>assert.fail()),false)
  for(let i=1;i<=108;i++){
   assert(w.step(0,0));const reason=work.advance(tool)
   if(i<108)assert(work.active,JSON.stringify({i,reason,player:w.player,revision:w.pages.revision}))
   if(i<Math.ceil(108*.40))assert.equal(w.pages.revision,0)
   if(work.frame)assert.equal(work.frame.phase,i/108)
  }
  assert.equal(work.active,false);assert.equal(results.length,1)
  assert.equal(work.record.finishReason,'complete');assert.equal(work.record.finishTick-start,108);assert(work.record.committed)
  assert(Math.abs(w.player.y-old.player.y)>.015,'exercise real support settling')
  assert(results[0].tick-start>=108*.40&&results[0].tick-start<=108*.75)
  const [lot]=results[0].lots
  assert.equal(lot.volumeM3,.75**3);assert.equal(lot.material,s.cells[0].material);assert.equal(w.pages.revision,1)
  assert.deepEqual(w.data.bag,old.bag);assert.deepEqual([...w.removed].sort(),old.removed)
  const reopened=await farm(w.snapshot());try{await reopened.settle();assert.deepEqual(reopened.world.pages.carried(),w.pages.carried())}finally{reopened.world.dispose()}
  console.log('ACTUAL WORK',tool,results[0].tick-start,lot)
 }finally{w.dispose()}
})
test('movement, changed tool, cancellation and stale native selection cannot spend or mutate',async()=>{
 const {work,g,w}=await ready()
 try{
  for(const why of ['move','switch','cancel','stale']){
   const ray=hit(w),s=g.preview(ray,'hoe',null,'cell',0),old=w.snapshot()
   assert(s.allowed)
   assert(work.start(g,s,s,()=>g.preview(ray,'hoe',null,'cell',0),()=>assert.fail('must not commit')))
   for(let i=0;i<18;i++){w.step(0,0);work.advance('hoe')}
   if(why==='move'){w.step(.022,0);work.advance('hoe',true);w.step(-.022,0)}
   else if(why==='switch'){w.step(0,0);work.advance('pick')}
   else if(why==='cancel')work.cancel()
   else {await w.settle({x:26,z:3});w.step(0,0);work.advance('hoe');await w.settle()}
   for(let i=0;i<110;i++){w.step(0,0);work.advance('hoe')}
   assert.equal(work.active,false)
   assert.deepEqual(w.pages.snapshot(),old.matter)
   assert.deepEqual(w.data.bag,old.bag)
  }
 }finally{w.dispose()}
})

test('native walking to actual rock, pick uses same work track; hoe resistance remains denied',async()=>{
 const {work,g,w}=await ready()
 try{
  for(const [dx,dz,n] of [[-.016,.020,32],[-.012,.018,26],[.005,.01,24],[-.006,.008,8]]){
   for(let i=0;i<n;i++)assert(w.step(dx,dz))
   for(let i=0;i<30;i++)w.step(0,0)
  }
  const ray=hit(w,.675,Math.PI*1.25),select=()=>g.preview(ray,'pick',null,'cell',0),s=select()
  assert(s.allowed,s.reason);assert.equal(s.cells[0].material,'fractured-scree')
  const denied=g.preview(ray,'hoe',null,'cell',0);assert(!denied.allowed)
  const old=w.snapshot(),start=w.data.tick,results=[]
  assert(work.start(g,s,s,select,(a,b)=>results.push({tick:w.data.tick,lots:w.atomic(()=>g.sculpt(a,b))})))
  for(let i=0;i<108;i++){assert(w.step(0,0));work.advance('pick')}
  assert.equal(results.length,1)
  const [lot]=results[0].lots
  assert.equal(lot.massKg,928.125);assert.equal(lot.volumeM3,.421875);assert.equal(lot.material,'fractured-scree')
  assert.equal(w.pages.revision,1);assert.deepEqual(w.data.bag,old.bag)
  console.log('ACTUAL ROCK MOVED',results[0].tick-start,lot)
 }finally{w.dispose()}
})

test('same fixed work pose and actual soil contact across four world headings',async()=>{
 for(const yaw of [Math.PI*.25,Math.PI*.75,Math.PI*1.25,Math.PI*1.75]){
  const {work,g,w}=await ready()
  try{
   const ray=hit(w,.65,yaw),select=()=>g.preview(ray,'hoe',null,'cell',0),s=select()
   assert(s.allowed,s.reason);let committed=0
   assert(work.start(g,s,s,select,(a,b)=>{w.atomic(()=>g.sculpt(a,b));committed++}))
   for(let i=0;i<108;i++){w.step(0,0);work.advance('hoe')}
   assert.equal(committed,1,'yaw '+yaw);assert.equal(w.pages.revision,1)
  }finally{w.dispose()}
 }
})

test('successive native work actions use fresh selection/revision after support moves',async()=>{
 const {work,g,w}=await ready()
 try{
  for(const [tool,yaw,i]of [['hoe',Math.PI*5/24,1],['pick',Math.PI*.75,2]]){
   const ray=hit(w,.65,yaw),select=()=>g.preview(ray,tool,null,'cell',0),s=select()
   assert(s.allowed,s.reason);if(i===2){assert(work.start(g,s,s,select,()=>assert.fail('cancelled second action')));for(let j=0;j<18;j++){w.step(0,0);work.advance(tool)}work.cancel();assert.equal(w.pages.revision,1)}
   assert(work.start(g,s,s,select,(a,b)=>w.atomic(()=>g.sculpt(a,b))))
   for(let j=0;j<108;j++){assert(w.step(0,0));work.advance(tool)}
   assert.equal(work.record.finishReason,'complete');assert.equal(work.record.afterRevision,i)
   assert.equal(w.pages.revision,i);assert.equal(w.pages.carried().length,i)
  }
 }finally{w.dispose()}
})

test('new authority admits exactly single upper-face shovel/pick selections; other legal operations retain their own contract',()=>{
 const work=groundToolAuthority(),top={operation:'dig',brush:'cell',normal:[0,1,0]}
 for(const tool of ['hoe','pick']){
  assert(work.supports(tool,top))
  assert(!work.supports(tool,{...top,brush:'line'}))
  assert(!work.supports(tool,{...top,brush:'ramp'}))
  assert(!work.supports(tool,{...top,normal:[1,0,0]}))
  assert(!work.supports(tool,{...top,operation:'fill'}))
 }
 assert(!work.supports('axe',top));assert(!work.supports('place',top))
})


test('ground route shifted by a preceding tree visit: denied stance and a real alternate stance on the same soil home',async()=>{
 const {work,g,w}=await ready()
 const mat=new T.MeshBasicMaterial({side:T.DoubleSide}),meshes=[...w.active.values()].filter(t=>!t.lod).map(t=>new T.Mesh(voxelGeometry(t.mesh),mat))
 try{
  const walk=(x,z)=>{for(let i=0;i<300;i++){const dx=x-w.player.x,dz=z-w.player.z,d=Math.hypot(dx,dz);if(d<.001)break;assert(w.step(dx/d*Math.min(.025,d),dz/d*Math.min(.025,d)))}for(let i=0;i<30;i++)assert(w.step(0,0))}
  const select=(x,z)=>g.preview(raycastVoxel(new T.Raycaster(new T.Vector3(x,8,z),new T.Vector3(0,-1,0)),meshes),'hoe',null,'cell',0)
  walk(2.16005,4.44629)
  const denied=select(2.68,4.93)
  assert.equal(denied.cells[0].home,'4,4,7');assert(denied.allowed);assert.equal(work.preview(g,denied,denied).ok,false)
  // Three 0.495 m rightward and one diagonal 0.495 m pulse match the
  // measured CI movement lattice. This avoids the post-edit lip/support.
  for(let i=0;i<3;i++)walk(w.player.x+.495,w.player.z)
  walk(w.player.x+.495/Math.SQRT2,w.player.z+.495/Math.SQRT2)
  const boundary=select(3.30,4.93)
  assert.equal(boundary.cells[0].home,denied.cells[0].home);assert(boundary.allowed)
  assert.equal(work.preview(g,boundary,boundary).ok,false)
  for(const x of [3.33,3.34,3.35])for(const z of [4.91,4.93,4.95]){
   const interior=select(x,z);assert.equal(interior.cells[0].home,denied.cells[0].home)
   assert(interior.allowed);assert(work.preview(g,interior,interior).ok,JSON.stringify({x,z}))
  }
  const good=select(3.34,4.93)
  assert.equal(good.cells[0].home,denied.cells[0].home);assert(good.allowed)
  assert(work.preview(g,good,good).ok)
  const before=w.snapshot();assert(work.start(g,good,good,()=>select(3.34,4.93),(shown,current)=>{w.atomic(()=>g.sculpt(shown,current))}))
  for(let i=0;i<108;i++){assert(w.step(0,0));work.advance('hoe')}
  assert(work.record.committed);assert.equal(work.record.finishReason,'complete')
  assert.equal(w.pages.revision,before.matter.revision+1)
  assert.equal(w.pages.carried()[0].home,'4,4,7')
 }finally{meshes.forEach(q=>q.geometry.dispose());mat.dispose();w.dispose()}
})
