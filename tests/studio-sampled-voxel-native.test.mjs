import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {createHash} from 'node:crypto'
import {bakeSelvaVoxelProof} from '../games/divina-comedia/src/selva-voxel-source.js'
import {createVoxelField} from '../engine/src/voxel-world.js'
import {prepareCharacters} from '../engine/src/character-controller.js'
import {spawnCharacter} from '../engine/src/game.js'
import {blank,validate,makeWorld,simulate,studioSpec,worldExtent} from '../studio/world.js'
import {environmentDefaults} from '../studio/environment.js'
import {mountStudioVoxelPreview} from '../studio/voxel-preview.js'
import {history} from '../studio/history.js'
import {commitVoxelAuthorEdit,validateStudioVoxelTerrain} from '../studio/voxel-terrain.js'

await prepareCharacters()
const json=x=>JSON.parse(JSON.stringify(x))
// Compare the actual canonical geometry in this run, never a platform
// dependent golden float/hash or a second generated terrain.
const fingerprint=(p,i,g)=>createHash('sha256')
 .update(Buffer.from(p.buffer,p.byteOffset,p.byteLength))
 .update(Buffer.from(i.buffer,i.byteOffset,i.byteLength))
 .update(JSON.stringify(g)).digest('hex')
function mesh(p){
 return p.root.children.filter(m=>m.isMesh).map(m=>fingerprint(m.geometry.attributes.position.array,m.geometry.index.array,m.geometry.groups)).sort()
}
function open(document){
 const d=validate(document),t=makeWorld(d),sim=simulate(d,t,new Map()),scene=new T.Scene()
 let p
 try{p=mountStudioVoxelPreview({scene,document:t.voxel,spec:studioSpec,field:t.field,rigidPort:sim.voxelPort,quality:0})}
 catch(e){sim.dispose();throw e}
 return {d,t,sim,p,dispose(){try{p.dispose();assert.equal(sim.voxelPort.terrainCount,0)}finally{sim.dispose()}assert.equal(scene.children.length,0)}}
}
function route(host,fine){
 const {p,sim,d}=host,q=p.beginPlay(d.playerSpawn),a={...spawnCharacter(studioSpec,q),grounded:true,support:q.support}
 sim.beginVoxelPlay()
 try{
  assert.throws(()=>p.editAuthor({revision:0}),/Saia do jogo/)
  for(let i=0;i<120;i++){
   p.physics.step(a,1/60,{dx:0,dz:fine?.03:.045});assert(a.grounded,'native support throughout route')
  }
  assert(a.z>(fine?2:4),'crosses native chunk seam')
  assert(a.z<worldExtent(d))
  return {spawn:q,x:a.x,y:a.y,z:a.z,grounded:a.grounded}
 }finally{sim.endVoxelPlay();p.endPlay()}
}
for(const fine of [false,true])test('real Selva sampled heightfield is the same Studio voxel authority, '+(fine?'fine natural':'coarse'),()=>{
 const proof=bakeSelvaVoxelProof({fine,natural:fine}),{recipe,source}=proof
 const d=validate({...blank(),environment:{...environmentDefaults,mode:'outdoor',surface:'plain'},
  voxelTerrain:{version:1,recipe:json(recipe)},playerSpawn:{version:1,x:proof.start[0],z:proof.start[2],yaw:0}})
 const f=createVoxelField(recipe),expected=f.keys.map(k=>{const m=f.mesh(k);return fingerprint(m.vertices,m.indices,m.groups)}).sort()
 const edits=history(d,{load:validate,validate})
 assert.deepEqual(edits.document.voxelTerrain.recipe.heightfieldSource,json(source))
 const [sx,sy,sz]=source.origin,n=source.chunks[0]*8
 let maxError=0
 for(let z=0;z<=n;z++)for(let x=0;x<=n;x++){
  const baked=sy+source.heightsQ[z*(n+1)+x]*source.cellSize/256
  const actual=proof.original.field.bed(sx+x*source.cellSize,sz+z*source.cellSize)
  maxError=Math.max(maxError,Math.abs(baked-actual))
 }
 assert(maxError<=source.cellSize/512+1e-8)
 assert.deepEqual(proof.transform.toVoxel(proof.transform.toSource(proof.start)),proof.start)
 let host=open(d),reopened
 try{
  assert.deepEqual(mesh(host.p),expected)
  assert.equal(host.p.stats.characterColliders,f.keys.length)
  assert.equal(host.p.stats.rigidColliders,f.keys.length)
  assert.equal(host.t.field.height(0,0),0,'datum is not the imported physical height')
  const initial=host.p.habitatInput(),trace=route(host,fine),beforeTris=host.p.stats.triangles
  const req=fine?{revision:0,mode:'dig',center:[6,6,10],radius:1,material:0,workBudget:1e9}:
   {revision:0,mode:'fill',center:[6,4,10],radius:1,material:0,workBudget:1e9}
  const apply=edit=>commitVoxelAuthorEdit({document:()=>edits.document,edit,
   nativeEdit:r=>host.p.editAuthor(r),restore:()=>{host.dispose();host=open(edits.document)},canEdit:()=>true},req)
  // Native commit precedes author document commit: the actual restore
  // callback remounts the accepted source/snapshot after failed custody.
  assert.throws(()=>apply(()=>{throw Error('document quota')}),/document quota/)
  assert.deepEqual(edits.document,d);assert.deepEqual(mesh(host.p),expected)
  assert.deepEqual(host.p.habitatInput(),initial)
  const result=apply(fn=>edits.edit(fn)),saved=json(edits.document)
  assert.equal(result.status,'committed');assert(result.changed>0)
  assert(result.dirty.length>0&&result.dirty.length<f.keys.length)
  assert.equal(saved.voxelTerrain.snapshot.revision,1)
  assert.deepEqual(saved.voxelTerrain.recipe,d.voxelTerrain.recipe)
  const modified=host.p.habitatInput(),editedTriangles=host.p.stats.triangles
  assert.notDeepEqual(modified,initial)
  const foreign=json(saved);foreign.voxelTerrain.recipe.heightfieldSource.heightsQ[300]++
  assert.throws(()=>validate(foreign),/snapshot|recipe|incompat/i)
  reopened=open(saved)
  assert.deepEqual(reopened.p.habitatInput(),modified)
  assert.deepEqual(mesh(reopened.p),mesh(host.p))
  assert.deepEqual(route(reopened,fine),trace)
  reopened.dispose();reopened=null
  edits.undo();assert.deepEqual(edits.document,d)
  const undo=open(edits.document)
  try{assert.deepEqual(mesh(undo.p),expected);assert.deepEqual(undo.p.habitatInput(),initial)}
  finally{undo.dispose()}
  edits.redo();assert.deepEqual(edits.document,saved)
  const redo=open(edits.document)
  try{assert.deepEqual(mesh(redo.p),mesh(host.p));assert.deepEqual(redo.p.habitatInput(),modified)}
  finally{redo.dispose()}
  console.log('GE64_STUDIO_SAMPLED',JSON.stringify({fine,sourceSamples:source.heightsQ.length,maxError,
   beforeTris,editedTriangles,colliders:f.keys.length,trace,changed:result.changed,dirty:result.dirty.length,
   sourceExact:true,foreignRejected:true,rollback:true,reopen:true,undoRedo:true}))
 }finally{reopened?.dispose();host.dispose()}
})
test('existing Studio resident mode rejects the streamed Selva source instead of silently substituting terrain',()=>{
 const streamed=bakeSelvaVoxelProof({fine:true,natural:true,streamed:true})
 assert.throws(()=>validateStudioVoxelTerrain({version:1,recipe:json(streamed.recipe)}),/residente/)
})
