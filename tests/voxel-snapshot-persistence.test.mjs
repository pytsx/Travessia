import test from 'node:test'
import assert from 'node:assert/strict'
import {createVoxelField,voxelRecipe,voxelCellRecipe} from '@travessia/engine/voxel-world'
import {createVoxelSnapshotPersistence,voxelSnapshotTextLimit} from '../engine/src/voxel-snapshot-persistence.js'
const recipe=voxelRecipe({version:1,seed:1,chunks:[1,1,1],cellSize:1,ground:5,relief:0,cave:null,materials:['dry-loam','fractured-scree']})
const initial=createVoxelField(recipe).snapshot()
function edit(field,center=[4,4,4]){return field.prepare({revision:field.revision,mode:'dig',center,radius:1,material:0}).commit()}
const fault=name=>Object.assign(Error('local storage fault'),{name})
function storage(){const data=new Map();let writeCount=0;return {data,get writes(){return writeCount},getItem:k=>data.get(k)??null,setItem(k,v){writeCount++;data.set(k,v)}}}
const key='travessia.voxel-material-preview.v1'
test('same existing key and exact payload; native edit commits independently; explicit export/import no side effects',()=>{
 const p=storage(),s=createVoxelSnapshotPersistence({recipe,key,storage:()=>p})
 assert.equal(s.read().status,'empty');const f=createVoxelField(recipe),snap=edit(f);assert.equal(f.revision,1)
 assert.deepEqual(s.write(snap),{status:'saved',revision:1,scope:'local-storage'})
 assert.equal(p.data.get(key),JSON.stringify(snap));const restored=createVoxelSnapshotPersistence({recipe,key,storage:()=>p})
 assert.deepEqual(restored.read().snapshot,snap)
 assert.deepEqual(restored.import(s.export(snap)).snapshot,snap);assert.equal(p.writes,1)
 assert.equal(restored.import(JSON.stringify({...snap,recipeKey:'foreign'})).status,'invalid')
 assert.equal(restored.import('x'.repeat(voxelSnapshotTextLimit+1)).status,'invalid')
 assert.equal(restored.write(initial).status,'conflict');assert.equal(p.writes,1)
 const snap2=edit(f,[5,4,4]);assert.equal(restored.write(snap2).status,'saved');assert.deepEqual(restored.read().snapshot,snap2)
})
test('unavailable/denied/quota and read-first protection preserve existing save, native edit unaffected',()=>{
 for(const [get,status] of [[()=>undefined,'unavailable'],[()=>{throw fault('SecurityError')},'denied']]){
  const s=createVoxelSnapshotPersistence({recipe,key,storage:get});assert.equal(s.read().status,status);assert.equal(s.write(initial).status,status)
 }
 const p=storage(),s=createVoxelSnapshotPersistence({recipe,key,storage:()=>p}),f=createVoxelField(recipe),prior=edit(f)
 p.data.set(key,JSON.stringify(prior));assert.equal(s.read().status,'loaded')
 p.setItem=()=>{throw fault('QuotaExceededError')};const next=edit(f,[5,4,4])
 assert.equal(s.write(next).status,'quota');assert.equal(f.revision,2);assert.equal(p.data.get(key),JSON.stringify(prior))
 p.setItem=()=>{throw fault('SecurityError')};assert.equal(s.write(next).status,'denied');assert.equal(p.data.get(key),JSON.stringify(prior))
})
test('malformed saved legacy value and known cross-tab divergence are not overwritten',()=>{
 const p=storage(),s=createVoxelSnapshotPersistence({recipe,key,storage:()=>p})
 p.data.set(key,'{broken');assert.equal(s.read().status,'invalid');assert.equal(s.write(initial).status,'blocked');assert.equal(p.data.get(key),'{broken')
 p.data.delete(key);assert.equal(s.read().status,'empty')
 const other=edit(createVoxelField(recipe));p.data.set(key,JSON.stringify(other))
 assert.equal(s.write(initial).status,'conflict');assert.equal(p.data.get(key),JSON.stringify(other));assert.equal(p.writes,0)
 const foreign=createVoxelField({...recipe,seed:2}).snapshot();assert.equal(s.write(foreign).status,'invalid')
})
test('failed readback is unverified, never reported as saved; separate keys stay independent',()=>{
 const p=storage(),s=createVoxelSnapshotPersistence({recipe,key,storage:()=>p}),other=createVoxelSnapshotPersistence({recipe,key:'travessia.voxel-streamed-preview.v1',storage:()=>p})
 assert.equal(s.read().status,'empty');assert.equal(other.read().status,'empty')
 const snap=edit(createVoxelField(recipe));p.setItem=(k,v)=>{p.data.set(k,v);p.getItem=()=>{throw fault('SecurityError')}}
 assert.deepEqual(s.write(snap),{status:'unverified',reason:'denied',revision:1});assert.equal(s.write(snap).status,'blocked');assert.equal(p.data.has('travessia.voxel-streamed-preview.v1'),false)
 assert.equal(p.data.get(key),JSON.stringify(snap))
})

test('largest allowed streamed sampled source and 4096 validated deltas stay within text budget',()=>{
 const chunks=[8,8,8],count=65*65,recipe=voxelRecipe({version:1,seed:2,chunks,cellSize:1,ground:10,relief:0,cave:null,materials:['dry-loam','fractured-scree'],
  residency:{version:1,mode:'streamed'},heightfieldSource:{version:1,origin:[0,0,0],cellSize:1,chunks,heightsQ:Array(count).fill(20000>63*256?63*256:20000),surfaceMaterials:Array(count).fill(0),deepMaterial:1,paletteSize:2}})
 const f=createVoxelField(recipe),rows=[]
 for(let z=1;z<64&&rows.length<4096;z++)for(let y=1;y<64&&rows.length<4096;y++)for(let x=1;x<64&&rows.length<4096;x++){
  const [density,m]=f.sample(x,y,z);rows.push([x+y*65+z*65*65,density>0?-256:256,m])
 }
 const snapshot={...f.snapshot(),revision:1,deltas:rows},s=createVoxelSnapshotPersistence({recipe,key,storage:()=>storage()})
 const text=s.export(snapshot);assert.ok(text.length<voxelSnapshotTextLimit);assert.deepEqual(s.import(text).snapshot,snapshot)
 console.log('bounded maximal recipe snapshot text units',text.length)
})

// Exercise the real production boundary plugin, not just Node's package resolver.
test('persistence bundles through the production application dependency boundaries',async()=>{
 const {build}=await import('esbuild');const {boundaries}=await import('../tools/boundaries.mjs')
 const result=await build({entryPoints:['engine/src/voxel-snapshot-persistence.js'],bundle:true,write:false,format:'esm',platform:'browser',plugins:[boundaries('divina-comedia')],logLevel:'silent'})
 assert.equal(result.errors.length,0);assert.equal(result.outputFiles.length,1);assert.ok(result.outputFiles[0].contents.length>0)
})

// Reversible matter has a distinct authoritative recipe/ticket ledger.
// V1 SDF persistence must refuse both the cell contract and its snapshot.
test('canonical cell snapshot and recipe are never silently treated as SDF persistence',()=>{
 const mechanical=voxelRecipe({...recipe,mechanics:{version:1,profiles:{
  'dry-loam':{version:1,densityKgM3:1550,friction:.68,restitution:.05,excavationJPerM3:4200,placementJPerM3:1300},
  'fractured-scree':{version:1,densityKgM3:2200,friction:.82,restitution:.28,excavationJPerM3:36000,placementJPerM3:4200}}}})
 const canonical=voxelCellRecipe(mechanical),field=createVoxelField(canonical),p=storage()
 assert.throws(()=>createVoxelSnapshotPersistence({recipe:canonical,key,storage:()=>p}))
 const save=createVoxelSnapshotPersistence({recipe:mechanical,key,storage:()=>p})
 assert.equal(save.read().status,'empty');assert.equal(save.write(field.snapshot()).status,'invalid');assert.equal(save.import(JSON.stringify(field.snapshot())).status,'invalid');assert.equal(p.writes,0)
})
