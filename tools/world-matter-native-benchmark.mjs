// Controlled serial CPU timings, not GPU frame times or production FPS.
// Real engine field, native terrain ports and shared PBR geometry. No mock
// terrain or edit work, no automatic mutation of existing user saves.
import assert from 'node:assert/strict'
import * as T from 'three'
import {cpus} from 'node:os'
import {performance} from 'node:perf_hooks'
import {createVoxelField,createVoxelScene} from '../engine/src/voxel-world.js'
import {prepareCharacters,characterWorld} from '../engine/src/character-controller.js'
import {rigidWorld,createTerrainPortGroup} from '../engine/src/rigid-bodies.js'
import {bakeSelvaVoxelProof} from '../games/divina-comedia/src/selva-voxel-source.js'
import {recipe as cellRecipe,src,dst,position as cellPosition} from '../tests/helpers/voxel-cells-far-fixture.mjs'
await prepareCharacters()
const turn=()=>new Promise(setImmediate)
const out={cpu:cpus()[0].model,node:process.version,samples:{}}
function summary(ms){const sorted=ms.slice().sort((a,b)=>a-b),p=q=>sorted[Math.ceil(q*sorted.length)-1];return {n:ms.length,p50:p(.5),p95:p(.95),p99:p(.99),max:sorted.at(-1)}}
async function run(recipe,fn){
 const scene=new T.Scene(),datum={height:()=>0,step:.5,resolution:24},settings={streamedTerrain:true,terrainOcclusion:true},character=characterWorld(datum,settings),rigid=rigidWorld(datum,settings),ports=createTerrainPortGroup([character,rigid]),world=createVoxelScene({recipe,scene,physics:ports,admitEdit:()=>true,homogeneousTerrainMaterials:true})
 const timings={dig:[],fill:[],streamChanged:[],streamIdle:[]}
 async function load(position,pins,timed=true){
   for(let i=0;i<30;i++){
     const old=world.stats.residency,begin=performance.now();world.updateResidency(position,pins);await turn();const after=world.stats.residency,elapsed=performance.now()-begin
     if(timed)timings[after.loads>old.loads||after.retires>old.retires?'streamChanged':'streamIdle'].push(elapsed)
     assert.ok(after.attached<=12&&after.loads-old.loads<=2);assert.equal(ports.terrainCount,scene.getObjectByName('VoxelWorld').children.length)
     if(!after.backlog)break
   }
   character.sync([]);assert.equal(world.stats.residency.backlog,0);assert.equal(world.stats.residency.attached,pins.length)
 }
 function edit(mode,center,extra,timed=true){
   const start=performance.now(),response=world.edit({revision:world.revision,mode,center,workBudget:1e6,...extra}),elapsed=performance.now()-start
   assert.equal(response.status,'committed',JSON.stringify(response));if(timed)timings[mode].push(elapsed);return response
 }
 try{await fn({world,load,edit});return Object.fromEntries(Object.entries(timings).filter(([,v])=>v.length).map(([k,v])=>[k,summary(v)]))}
 finally{world.dispose();ports.dispose();character.dispose();rigid.dispose()}
}
out.samples.canonicalCells=await run(cellRecipe,async({world,load,edit})=>{
 const all=createVoxelField(cellRecipe).keys,initial=world.snapshot()
 await load(cellPosition,all,false)
 for(let i=-3;i<50;i++){
   edit('dig',src,{},i>=0);const a=world.cells.lastChange.cargo
   edit('fill',dst,{ticket:a.ticket},i>=0);edit('dig',dst,{},i>=0);const b=world.cells.lastChange.cargo
   assert.equal(a.home,b.home);assert.equal(a.massKg,b.massKg);edit('fill',src,{ticket:b.ticket},i>=0)
   assert.deepEqual(world.snapshot().deltas,initial.deltas);assert.deepEqual(world.snapshot().carried,[])
   await load(cellPosition,[],i>=0);await load(cellPosition,all,i>=0)
 }
})
const selva=bakeSelvaVoxelProof({fine:true,natural:true,streamed:true}).recipe
out.samples.selvaSignedSphere=await run(selva,async({world,load,edit})=>{
 const pure=createVoxelField(selva),center=pure.lattice(0,3,4),request={revision:0,mode:'dig',center,radius:2,material:1,workBudget:1e6},pins=world.keysForBounds(pure.prepare(request).bounds)
 const near={x:0,y:3.4,z:4},away={x:-10,y:3,z:-10},remote=['0,0,0','0,1,0']
 await load(near,pins,false)
 for(let i=-3;i<100;i++){
   edit('dig',center,{radius:2,material:1},i>=0);edit('fill',center,{radius:2,material:1},i>=0)
   await load(away,remote,i>=0);await load(near,pins,i>=0)
 }
})
console.log(JSON.stringify(out,null,2))
