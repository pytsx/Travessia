import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {openWorld,generate} from '../src/world.js'
import {undergrowth} from '../src/undergrowth.js'
import {exposedSurface} from '@travessia/engine/living-environment'

function roots(world,{physical=false}={}){
 const positions=[],indices=[],map=new Map(),hash=createHash('sha256')
 let extent=1,contacts=0
 for(const page of world.active.values()){
  const base=positions.length/3,p=page.mesh.vertices
  positions.push(...p)
  for(let i=0;i<p.length;i+=3)extent=Math.max(extent,Math.abs(p[i])+1,Math.abs(p[i+2])+1)
  for(const i of page.mesh.indices)indices.push(base+i)
 }
 // Actual visible mesh union, including far seam neighbours. At the outer
 // physics residency edge a far mesh is rendered but not a walkable collider.
 const surface=exposedSurface({positions:Float32Array.from(positions),indices:Uint32Array.from(indices),revision:world.pages.revision},extent)
 for(const page of [...world.active.values()].sort((a,b)=>a.key.localeCompare(b.key)))if(!page.lod){
  const layer=undergrowth(page,world)
  try{
   const m=layer.instanceMatrix.array.slice(0,layer.count*16),c=layer.instanceColor?.array.slice(0,layer.count*3)
   for(let i=0;i<layer.count;i++){
    const row=Array.from(m.subarray(i*16,i*16+16)),x=row[12],y=row[13],z=row[14],k=x+','+z
    assert.ok(surface.hasSurface(x,z),'root on actual rendered terrain')
    assert.ok(Math.abs(y+.054-surface.height(x,z))<1e-4,'root embeds at native surface, not analytical height')
    if(physical&&i%23===0&&world.editable(x,z)){
     const hit=world.surface(x,z)
     if(hit){contacts++;assert.ok(Math.abs(y+.054-hit.y)<.012,'native collider contact agrees with rendered support')}
    }
    assert.ok(!map.has(k),'distinct scatter position')
    map.set(k,{x,z,owner:page.key,row,color:Array.from(c.subarray(i*3,i*3+3))})
    m[i*16+13]=0 // exact legacy position XZ, orientation and scale
   }
   hash.update(page.key);hash.update(Buffer.from(m.buffer));if(c)hash.update(Buffer.from(c.buffer))
  }finally{layer.dispose()}
 }
 if(physical)assert.ok(contacts>70,'real Rapier contact witnesses')
 return {map,hash:hash.digest('hex'),contacts}
}

test('Veredas virgin scatter keeps legacy placement, scale, rotation and color on native terrain, including Genesis',async()=>{
 for(const [seed,genesis,count,legacy] of [
  [4172,false,6930,'b280b7bb854bef0028621fda6177af999d2ff02b1013e6599116dbf760cfe9b5'],
  [4172,true,2694,'6be3339de21065e7bb3b4664d4a9db04428ad76c1aae69074b857b42016aa989'],
  [42,false,7410,'cf95c6c442a9f6be2f3e37d362520c62d41564918135b9bbd668fddd156e274d'],
 ]){
  const world=await openWorld(generate(seed,{genesis}))
  try{await world.settle();const a=roots(world,{physical:true});assert.equal(a.map.size,count);assert.equal(a.hash,legacy)}
  finally{world.dispose()}
 }
})

test('one native dig never re-scatters distant roots; exact reopen and material restore',async()=>{
 const world=await openWorld(generate(4172));let reopened
 try{
  await world.settle();const prior=new Map(world.active),a=roots(world),center=[7,4,5],x=center[0]*.75,z=center[2]*.75
  const outside=m=>[...m.values()].filter(q=>Math.hypot(q.x-x,q.z-z)>2.25)
  const digest=rows=>createHash('sha256').update(JSON.stringify(rows)).digest('hex')
  assert.equal(world.top(x,z).material,'dry-loam')
  const item=world.edit({mode:'dig',center,revision:world.pages.revision,workBudget:1e5})
  assert.equal(world.pages.revision,1)
  const b=roots(world)
  assert.ok(b.map.size<a.map.size,'only local freshly edited roots removed')
  const ar=outside(a.map),br=outside(b.map)
  assert.equal(ar.length,br.length)
  for(let i=0;i<ar.length;i++){
   const left=ar[i].row.slice(),right=br[i].row.slice()
   // Native dual-contour remeshing changes a few nearby support samples
   // by millimetres. Follow the real surface; do not freeze old Y.
   assert.ok(Math.abs(left[13]-right[13])<.003)
   left[13]=right[13]=0
   assert.deepEqual(left,right,'distant position, scale and rotation')
   assert.deepEqual(ar[i].color,br[i].color,'distant color')
  }
  for(const [k,q] of a.map){
   const next=b.map.get(k)
   if(!next||next.row[13]!==q.row[13])assert.notEqual(world.active.get(q.owner),prior.get(q.owner),'real view reconciles every affected foliage owner')
  }
  reopened=await openWorld(JSON.parse(JSON.stringify(world.snapshot())));await reopened.settle()
  const c=roots(reopened);assert.equal(c.map.size,b.map.size);assert.equal(digest([...c.map.values()]),digest([...b.map.values()]),'edit survives reopen without reshuffle')
  reopened.dispose();reopened=null
  world.edit({mode:'fill',center,ticket:item.ticket,revision:world.pages.revision,workBudget:1e5})
  assert.equal(world.pages.snapshot().deltas.length,0)
  const restored=roots(world)
  assert.equal(restored.map.size,a.map.size);assert.equal(digest([...restored.map.values()]),digest([...a.map.values()]),'original restored lot and grass recover exact placement')
 }finally{reopened?.dispose();world.dispose()}
})
