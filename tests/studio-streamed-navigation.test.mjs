// Integration fixture only: prove the existing 2D worldStream can own
// bounded native nav meshes over one 256m field. This is not a global route
// planner or an alternate Studio runtime. The itinerary is explicit data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { generateWorld, worldStream, spawnCharacter } from '@travessia/engine'
import { navigationGeometry, createNavigationMesh, advanceAgent } from '@travessia/engine/navigation'
import { characterWorld } from '@travessia/engine/character-controller'
import { sceneTransitionSession } from '@travessia/engine/scene-transition'
import { studioSpec } from '../studio/world.js'

test('bounded native tile mesh residency and explicit 2D seam traversal on one authoritative 256m terrain',async()=>{
 const extent=128,size=64,overlap=4
 const field=generateWorld({...studioSpec.world,size:[256,256],resolution:512,relief:[{amplitude:.6,frequency:.025}]})
 const solids=[{id:1,x:-32,z:-32,halfX:1.5,halfZ:6,r:6.2,yaw:0,bottom:field.height(-32,-32),top:field.height(-32,-32)+3},
   {id:2,x:96,z:32,halfX:6,halfZ:1.5,r:6.2,yaw:0,bottom:field.height(96,32),top:field.height(96,32)+3}]
 const motion=characterWorld(field,{extent,resolution:512,splitSupport:false})
 motion.sync(solids)
 const session=sceneTransitionSession({id:'fixture-open-region-coordinate'})
 session.prepare(()=>{});session.activate(()=>{})
 let created=0,released=0,peakNative=0,maxTriangles=0,maxRaster=0
 const live=new Map(),failures=[]
 const stream=worldStream({size,radius:1,budget:2,seed:field.seed,
  async loadSector(key,{x,z,signal}){
   if(x<-2||x>1||z<-2||z>1)return {key,outside:true}
   const cx=(x+.5)*size,cz=(z+.5)*size
   const local={height:(u,v)=>field.height(u+cx,v+cz)}
   const geometry=navigationGeometry(local,solids.map(o=>({...o,x:o.x-cx,z:o.z-cz})),{extent:size/2+overlap,spacing:.5})
   // Tile geometry has a 4m margin for safe seam endpoints. Outside
   // global field bounds triangles are removed before native construction.
   const indices=geometry.indices.filter((_,i)=>{
    const base=i-i%3
    return [0,1,2].every(j=>{const p=geometry.indices[base+j]*3;return Math.abs(geometry.positions[p]+cx)<=extent&&Math.abs(geometry.positions[p+2]+cz)<=extent})
   })
   geometry.indices=indices
   const nav=await createNavigationMesh({...geometry,cellSize:.25,cellHeight:.15})
   assert.ok(nav)
   created++
   peakNative=Math.max(peakNative,created-released)
   maxTriangles=Math.max(maxTriangles,geometry.indices.length/3)
   maxRaster=Math.max(maxRaster,(Math.ceil(2*(size/2+overlap)/.25+1))**2)
   return {key,cx,cz,nav}
  },
  unloadSector(key,tile){if(tile.nav){tile.nav.dispose();released++}if(live.get(key)===tile)live.delete(key)},
  onError:(e,key)=>failures.push([key,e.message])
 })
 async function settle(p){
  for(let i=0;i<1500;i++){
   stream.update(p)
   if(failures.length)throw Error(JSON.stringify(failures))
   if(!stream.backlog){for(const tile of stream.values())if(tile.nav)live.set(tile.key,tile);return}
   await new Promise(r=>setImmediate(r))
  }
  throw Error('Native sector preparation did not settle')
 }
 function route(key,a,b){
  const tile=live.get(key)
  assert.ok(tile?.nav,'only query a loaded bounded tile')
  // Engine's existing transition coordinate conversion, no duplicate global
  // transform. The underlying physical actor stays in one global field.
  session.rebase({x:tile.cx,y:0,z:tile.cz},()=>{})
  const local=p=>session.local({x:p.x,y:field.height(p.x,p.z),z:p.z})
  const points=tile.nav.path(local(a),local(b))
  assert.ok(points,'explicit portal must have complete native route')
  return points.map(p=>session.global(p))
 }
 const points=[{x:-112,z:-32},{x:-64,z:-32},{x:0,z:-32},{x:64,z:-32},{x:96,z:0},{x:96,z:64},{x:96,z:112}]
 const keys=['-2,-1','-1,-1','0,-1','1,-1','1,0','1,1']
 const actor=spawnCharacter(studioSpec,points[0]);actor.grounded=true
 let maxSeam=0,total=0,steps=0,waypoints=0
 try{
  for(let i=0;i<keys.length;i++){
   // Center an observer on the current tile and asynchronously prepare
   // its radius-1 neighbours (including the next authored portal).
   const [x,z]=keys[i].split(',').map(Number)
   await settle({x:(x+.5)*size,z:(z+.5)*size})
   const r=route(keys[i],points[i],points[i+1])
   waypoints+=r.length
   assert.ok(Math.hypot(r[0].x-points[i].x,r[0].z-points[i].z)<.1)
   assert.ok(Math.hypot(r.at(-1).x-points[i+1].x,r.at(-1).z-points[i+1].z)<.1)
   if(i+1<keys.length){
    const n=route(keys[i+1],points[i+1],points[i+1])
    maxSeam=Math.max(maxSeam,Math.hypot(r.at(-1).x-n[0].x,r.at(-1).z-n[0].z))
    assert.ok(maxSeam<.1,'two loaded nav tiles agree at authored seam')
   }
   for(let j=1;j<r.length;j++){
    const goal=r[j];total+=Math.hypot(goal.x-r[j-1].x,goal.z-r[j-1].z)
    let ticks=0
    while(Math.hypot(actor.x-goal.x,actor.z-goal.z)>.09&&ticks++<1500){
     advanceAgent(motion,actor,goal,1/60,{speed:5.4,range:0,index:0,urgent:true})
     steps++
     for(const o of solids)assert.ok(Math.abs(actor.x-o.x)>o.halfX-.01||Math.abs(actor.z-o.z)>o.halfZ-.01,'native KCC never enters obstacle')
    }
    assert.ok(ticks<1500,'actor reaches each native corridor corner')
   }
   assert.ok(Math.hypot(actor.x-points[i+1].x,actor.z-points[i+1].z)<.15)
  }
  assert.ok(peakNative<=11,'9 active + at most 2 replacement builders')
  assert.ok(maxRaster<262144)
  assert.ok(total>300)
  assert.ok(released>0)
  console.log('256m explicit streamed route',JSON.stringify({tiles:keys.length,created,released,peakNative,maxTriangles,maxRaster,maxSeam,distance:total,steps,waypoints,arrival:[actor.x,actor.z]}))
 }finally{stream.dispose();session.dispose();motion.dispose()}
 assert.equal(released,created,'every built native tile disposed')
 assert.deepEqual(failures,[])
})
