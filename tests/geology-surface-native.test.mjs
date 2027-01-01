import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {terrainGrid,finishSteps} from '@travessia/engine'
import {characterWorld,prepareCharacters} from '@travessia/engine/character-controller'
import {createGeologySurface} from '../engine/src/geology-surface.js'
import {terrainSurfaceSteps,stageTerrainSurfaceEdit} from '../engine/src/terrain-surface.js'
import {terrainSectorSteps,createTerrainResidency} from '../engine/src/terrain-sector.js'
import {terrainHorizon} from '../engine/src/terrain-horizon.js'
import {sectors} from '../engine/src/sectors.js'
const n=32,extent=16,maskAt=(x,z,ny,out,k)=>{out[0]=.6*(1-ny);out[1]=(k%11)/10;out[2]=1}
const field=()=>terrainGrid(extent,n,(x,z)=>.8*Math.sin(x*.16)*Math.cos(z*.21))
const input=(heights,revision=0)=>({heights,version:1,recipeKey:'folded-research/seed99172/v1',revision,resolution:n,layerKeys:['dry-loam','weathered-rock','split-shale'],chart:{kind:'bedding-world-v1',basis:[[0,0,1],[1,0,0],[0,1,0]],origin:[0,0,0]},weights:Float32Array.from({length:3*(n+1)**2},(_,i)=>{const q=Math.floor(i/3)%17/16;return i%3===0?q:i%3===1?(1-q)*.25:(1-q)*.75})})
const on=(f,port)=>({...f,geologySurface:port})
const make=f=>finishSteps(terrainSurfaceSteps({field:f,extent,maskAt}))
const array=(g,k)=>g.attributes[k].array.slice()
const other=['position','normal','uv','color']
test('opt-in canonical optical weights do not replace masks or geometry; immutable recipe snapshot and exact sector seams',()=>{
 const f=field(),source=input(f.heights),port=createGeologySurface(source),original=source.weights.slice()
 source.weights.fill(0);source.chart.origin[0]=99;source.layerKeys[0]='foreign'
 const off=make(f),g=make(on(f,port))
 try{
  assert.equal(off.attributes.geologyWeights,undefined);assert.equal(off.userData.geologySurface,undefined)
  for(const k of other)assert.deepEqual(array(g,k),array(off,k))
  assert.deepEqual(g.index.array,off.index.array);assert.deepEqual(g.attributes.geologyWeights.array,original)
  assert.equal(g.userData.geologySurface.chart.origin[0],0);assert.equal(g.userData.geologySurface.layerKeys[0],'dry-loam')
  const cold=field();assert.notEqual(cold.heights,f.heights);assert.deepEqual(cold.heights,f.heights)
  const coldBefore=cold.heights.slice();assert.throws(()=>make(on(cold,port)),/foreign/i);assert.deepEqual(cold.heights,coldBefore)
  const coldGeometry=make(on(cold,createGeologySurface(input(cold.heights))))
  try{for(const attr of [...other,'geologyWeights'])assert.deepEqual(array(coldGeometry,attr),array(g,attr));assert.deepEqual(coldGeometry.index.array,g.index.array)}finally{coldGeometry.dispose()}
  const cells=16
  for(const [x,z] of [[0,0],[0,1],[1,0],[1,1]]){
   const tile=finishSteps(terrainSectorSteps({field:on(f,port),x,z,cells,maskAt})),legacy=finishSteps(terrainSectorSteps({field:f,x,z,cells,maskAt}))
   try{
    assert.equal(tile.geometry.userData.geologySurface,g.userData.geologySurface)
    assert.deepEqual(tile.vertices,legacy.vertices);assert.deepEqual(tile.indices,legacy.indices)
    for(const k of other)assert.deepEqual(array(tile.geometry,k),array(legacy.geometry,k))
    for(let j=0;j<=cells;j++)for(let i=0;i<=cells;i++){
      const k=j*(cells+1)+i,global=(z*cells+j)*(n+1)+x*cells+i
      assert.deepEqual(tile.geometry.attributes.geologyWeights.array.subarray(k*3,k*3+3),original.subarray(global*3,global*3+3))
    }
   }finally{tile.geometry.dispose();legacy.geometry.dispose()}
  }
 }finally{g.dispose();off.dispose()}
})
test('malformed, mismatched, noncanonical or foreign surface rejected before native mesh admission',()=>{
 const f=field()
 for(const bad of [null,{},Object.freeze({metadata:{}}),createGeologySurface({...input(new Float32Array(4)),resolution:1,weights:new Float32Array(12).fill(1/3)}),createGeologySurface(input(field().heights))]){
  assert.throws(()=>make(on(f,bad)),/geology/i)
  assert.throws(()=>finishSteps(terrainSectorSteps({field:on(f,bad),x:0,z:0,cells:16,maskAt})),/geology/i)
 }
 for(const patch of [[NaN,.5,.5],[-.1,.5,.6],[.2,.2,.2],[1.1,0,0]]){
   const i=input(f.heights);i.weights.set(patch);assert.throws(()=>createGeologySurface(i),/geology/i)
 }
 const i=input(f.heights);i.chart.basis[0]=[0,0,-1];assert.throws(()=>createGeologySurface(i),/handedness/)
 assert.throws(()=>createGeologySurface({...input(f.heights),unknown:true}),/geology/i)
})
test('native stage updates geology and height together, rejects foreign/old revision, restores exact geometry on rollback',()=>{
 const f=field(),port=createGeologySurface(input(f.heights)),g=make(on(f,port)),material=new T.MeshStandardMaterial(),mesh=new T.Mesh(g,material),sector=sectors(mesh,n,n,4,4,false,.06),horizon=terrainHorizon(mesh,n)
 sector.enableGridPositionEdits()
 const stage=(field,adapter=sector)=>stageTerrainSurfaceEdit({mesh,field,extent,maskAt,sector:adapter,horizon})
 const names=[...other,'geologyWeights'],before=Object.fromEntries(names.map(k=>[k,array(g,k)])),metadata=g.userData.geologySurface
 const nextHeights=f.heights.slice(),k=16*(n+1)+16;nextHeights[k]+=.07
 const i=input(nextHeights,1);i.weights.set([0,1,0],3*k)
 const next=on({...f,heights:nextHeights},createGeologySurface(i))
 try{
  assert.throws(()=>stage(f),/geology/i)
  assert.throws(()=>stage({...next,geologySurface:port}),/foreign/i)
  assert.throws(()=>stage({...next,geologySurface:createGeologySurface({...i,revision:0})}),/revision/i)
  assert.throws(()=>stage({...next,geologySurface:createGeologySurface({...i,recipeKey:'foreign'})}),/incompatible/i)
  const tx=stage(next),stale=stage(next)
  tx.commit();assert.equal(g.userData.geologySurface.revision,1);assert.throws(()=>stale.commit(),/stale/i)
  const fresh=make(next)
  try{for(const name of names)assert.deepEqual(array(g,name),array(fresh,name));assert.deepEqual(g.index.array,fresh.index.array)}finally{fresh.dispose()}
  tx.rollback();assert.equal(g.userData.geologySurface,metadata);for(const name of names)assert.deepEqual(array(g,name),before[name])
  let injected=true
  const fault=stage(next,{refreshPositions(vertices){sector.refreshPositions(vertices);if(injected){injected=false;throw Error('injected native stage failure')}}})
  assert.throws(()=>fault.commit(),/injected/);fault.rollback()
  assert.equal(g.userData.geologySurface,metadata);for(const name of names)assert.deepEqual(array(g,name),before[name])
 }finally{g.dispose();material.dispose()}
})
test('native streamed Rapier terrain consumes unchanged mesh, releases geometry/material lease and supports re-entry',async()=>{
 await prepareCharacters()
 const f=field(),port=createGeologySurface(input(f.heights)),scene=new T.Scene(),material=new T.MeshStandardMaterial()
 const motion=characterWorld(f,{streamedTerrain:true,extent,resolution:n,bounds:{x:extent,z:extent},splitSupport:false})
 const r=createTerrainResidency({field:on(f,port),scene,material,physics:motion,cells:16,radius:1,budget:2,frameBudget:15,maxSteps:64,maskAt})
 let disposed=0
 async function load(key){for(let i=0;i<160&&!r.readyKeys.includes(key);i++){r.update({x:4,z:4},[key]);await new Promise(resolve=>setImmediate(resolve));if(r.failed)throw r.failed.error}assert.ok(r.readyKeys.includes(key))}
 try{
   await load('0,0')
   const group=scene.getObjectByName('ResidentTerrain'),mesh=group.children.find(m=>m.name==='TerrainSector 0,0')
   assert.ok(mesh);mesh.geometry.addEventListener('dispose',()=>disposed++)
   assert.equal(mesh.geometry.userData.geologySurface,port.metadata);assert.equal(motion.terrainCount,1)
   const a=array(mesh.geometry,'geologyWeights')
   await load('-1,-1')
   for(let i=0;i<20&&r.readyKeys.includes('0,0');i++){r.update({x:-4,z:-4},['-1,-1']);await new Promise(resolve=>setImmediate(resolve))}
   assert.equal(disposed,1);assert.ok(!r.readyKeys.includes('0,0'))
   await load('0,0');const again=group.children.find(m=>m.name==='TerrainSector 0,0');assert.deepEqual(array(again.geometry,'geologyWeights'),a)
 }finally{r.dispose();motion.dispose();material.dispose()}
 assert.equal(r.stats.physics,0);assert.equal(r.stats.resident,0);assert.equal(r.stats.created,r.stats.released);assert.equal(scene.children.length,0)
})
