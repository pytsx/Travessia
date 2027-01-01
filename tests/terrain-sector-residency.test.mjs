import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {generateWorld,finishSteps,spawnCharacter} from '@travessia/engine'
import {terrainSectorSteps,terrainSurfaceSteps,createTerrainResidency} from '@travessia/engine/graphics'
import {characterWorld} from '@travessia/engine/character-controller'
import {createTiledNavigationMesh,navigationTileGeometry,advanceAgent} from '@travessia/engine/navigation'
import {studioSpec} from '../studio/world.js'
const field=()=>generateWorld({...studioSpec.world,size:[256,256],resolution:512,relief:[{amplitude:.6,frequency:.025}]})
const cfg={originX:-128,originZ:-128,minY:-2,maxY:4,columns:4,rows:4,tileSize:64}
const point=(f,x,z)=>({x,y:f.height(x,z),z})
test('adjacent native terrain sector geometry shares exact positions, world UV, normals and authored mask at both seams',()=>{
 const f=field(),cells=128,maskAt=(x,z,ny,out,k)=>{out[0]=ny;out[1]=(k%11)/10;out[2]=1}
 const tiles=[[1,1],[2,1],[1,2]].map(([x,z])=>finishSteps(terrainSectorSteps({field:f,x,z,cells,maskAt})))
 const [a,b,c]=tiles
 for(let i=0;i<=cells;i++){
  const east=i*(cells+1)+cells,west=i*(cells+1),south=cells*(cells+1)+i,north=i
  for(const attr of ['position','normal','uv','color']){
   const aa=a.geometry.attributes[attr],bb=b.geometry.attributes[attr],cc=c.geometry.attributes[attr]
   const get=(v,k)=>Array.from(v.array.subarray(k*v.itemSize,(k+1)*v.itemSize))
   assert.deepEqual(get(aa,east),get(bb,west))
   assert.deepEqual(get(aa,south),get(cc,north))
  }
 }
 for(const tile of tiles){assert.equal(tile.vertices.length,(cells+1)**2*3);assert.equal(tile.indices.length,cells**2*6);tile.geometry.dispose()}
})

test('nonlinear Studio terrain sectors preserve monolithic native normal and material masks at every edge',()=>{
 const maskAt=(x,z,ny,out)=>{out[0]=Math.max(0,Math.min(1,(.977-ny)*3.5));out[1]=1;out[2]=.96+.04*Math.cos(z*.41+x*.38)}
 for(const seed of [42,234890]){
  const f=generateWorld({...studioSpec.world,size:[256,256],resolution:512,seed,relief:[{amplitude:6.4,frequency:.085},{amplitude:1.6,frequency:.19}]})
  const full=finishSteps(terrainSurfaceSteps({field:f,extent:128,maskAt})),cells=128
  try{
   for(const [x,z] of [[0,0],[1,1],[2,1],[1,2],[3,3]]){
    const tile=finishSteps(terrainSectorSteps({field:f,x,z,cells,maskAt}))
    try{
     for(let j=0;j<=cells;j++)for(let i=0;i<=cells;i++){
      if(i&&i!==cells&&j&&j!==cells)continue
      const k=j*(cells+1)+i,g=(z*cells+j)*(f.resolution+1)+x*cells+i
      for(const attr of ['position','normal','uv','color']){
       const a=tile.geometry.attributes[attr],b=full.attributes[attr]
       assert.deepEqual(Array.from(a.array.subarray(k*a.itemSize,(k+1)*a.itemSize)),
        Array.from(b.array.subarray(g*b.itemSize,(g+1)*b.itemSize)),seed+' '+x+','+z+' vertex '+i+','+j+' '+attr)
      }
     }
     assert.deepEqual(tile.vertices,tile.geometry.attributes.position.array)
     assert.deepEqual(tile.indices,Uint32Array.from(tile.geometry.index.array))
    }finally{tile.geometry.dispose()}
   }
  }finally{full.dispose()}
 }
})

test('256m real native tiled path through streamed physical terrain and actual scene meshes, one continuous actor and bounded residency',async()=>{
 const f=field(),scene=new T.Scene(),material=new T.MeshStandardMaterial({color:0x709060})
 const motion=characterWorld(f,{streamedTerrain:true,extent:128,resolution:512,bounds:{x:128,z:128},splitSupport:false})
 assert.equal(motion.terrainCount,0)
 const solids=[{id:1,x:-64,z:-32,halfX:2,halfZ:6,r:6.5,bottom:f.height(-64,-32),top:f.height(-64,-32)+3,yaw:0},
   {id:2,x:32,z:0,halfX:8,halfZ:2,r:8.3,bottom:f.height(32,0),top:f.height(32,0)+3,yaw:0}]
 motion.sync(solids)
 const resident=createTerrainResidency({field:f,scene,material,physics:motion,radius:1,budget:2,frameBudget:3})
 const nav=await createTiledNavigationMesh(cfg)
 const start=point(f,-112,-96),goal=point(f,100,100),actor=spawnCharacter(studioSpec,{x:start.x,z:start.z});actor.grounded=true
 let ticks=0,paused=0,largest=0,worstY=0,path,visited=new Set()
 try{
  // Native global graph built from 16 bounded tile inputs, independent of
  // the smaller render/physics residency. No fixed portal itinerary.
  for(let z=0;z<4;z++)for(let x=0;x<4;x++)assert.ok(nav.add(x,z,navigationTileGeometry(f,solids,{...cfg,tileX:x,tileZ:z,spacing:.5,border:2})))
  path=nav.path(start,goal);assert.ok(path?.length>=2)
  assert.ok(nav.path(goal,start))
  assert.equal(resident.ready(actor),false)
  let index=1
  for(let frames=0;frames<12000&&index<path.length;frames++){
   resident.update(actor);await new Promise(r=>setImmediate(r))
   if(resident.failed)throw resident.failed.error
   const target=path[index],d=Math.hypot(target.x-actor.x,target.z-actor.z)
   if(d<.09){index++;continue}
   const amount=Math.min(d,5.4/60),proposed={x:actor.x+(target.x-actor.x)/d*amount,z:actor.z+(target.z-actor.z)/d*amount}
   if(!resident.ready(actor,proposed,actor.r)){paused++;continue}
   const before={x:actor.x,z:actor.z};advanceAgent(motion,actor,target,1/60,{speed:5.4,range:0,index:0,urgent:true});ticks++
   largest=Math.max(largest,Math.hypot(actor.x-before.x,actor.z-before.z));worstY=Math.max(worstY,Math.abs(actor.y))
   visited.add(Math.floor(actor.x/64)+','+Math.floor(actor.z/64))
   for(const o of solids)assert.ok(Math.abs(actor.x-o.x)>o.halfX-.01||Math.abs(actor.z-o.z)>o.halfZ-.01)
   assert.equal(resident.stats.resident,resident.stats.physics)
   assert.equal(resident.stats.resident,resident.stats.render)
   assert.ok(resident.stats.resident<=9)
   assert.ok(Number.isFinite(actor.y)&&Math.abs(actor.y)<.13,'streamed native support does not fall or jump at seam')
  }
  assert.equal(index,path.length);assert.ok(Math.hypot(actor.x-goal.x,actor.z-goal.z)<.15)
  assert.ok(visited.size>=4&&largest<.14&&ticks>2000)
  assert.ok(resident.stats.released>0&&resident.stats.peak<=9)
  assert.ok(scene.getObjectByName('ResidentTerrain').children.every(m=>m.material===material&&m.geometry.attributes.position.count===129**2))
  console.log('Actual sector terrain and global Detour',JSON.stringify({navTiles:nav.nativeCount,pathPoints:path.length,ticks,paused,visited:visited.size,largestStep:largest,worstRelativeY:worstY,arrival:[actor.x,actor.z],...resident.stats}))
 }finally{resident.dispose();nav.dispose();motion.dispose()}
 assert.equal(resident.stats.resident,0);assert.equal(resident.stats.render,0);assert.equal(resident.stats.physics,0)
 assert.equal(resident.stats.created,resident.stats.released);assert.equal(scene.children.length,0)
 material.dispose()
})
