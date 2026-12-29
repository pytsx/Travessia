import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {spawnCharacter} from '@travessia/engine'
import {studioMotion} from './player-motion.js'
import {writeStudioInteractionHint} from './interaction-hint.js'
import {defaultPlayProfile} from './play-profile.js'
import {createVoxelField,voxelRecipe} from '@travessia/engine/voxel-world'
import {prepareCharacters} from '@travessia/engine/character-controller'
import {history} from './history.js'
import {blank,validate,makeWorld,simulate,studioSpec,worldExtent,physicalTerrainExtent,isSectorWorld} from './world.js'
import {voxelPreset,createVoxelTerrainAuthor,validateStudioVoxelTerrain,commitVoxelAuthorEdit} from './voxel-terrain.js'
import {mountVoxelTerrainPanel} from './voxel-terrain-panel.js'
import {mountStudioVoxelPreview} from './voxel-preview.js'
const environment={mode:'outdoor',weather:'clear',hour:10,hdr:true,ground:0x657949,surface:'plain'}
const ordinary=()=>({...blank(),environment:{...environment}})
const recipe=voxelPreset()
const doc=()=>({...ordinary(),voxelTerrain:{version:1,recipe:structuredClone(recipe)}})
test('legacy world byte identity, authoring one revision and invalid mixed-mode edit atomic',()=>{
 const legacy=ordinary(),bytes=JSON.stringify(legacy),edits=history(legacy,{load:validate,validate})
 assert.equal(JSON.stringify(edits.document),bytes)
 assert.equal(worldExtent(legacy),32);assert.equal(isSectorWorld(legacy),false)
 const author=createVoxelTerrainAuthor({document:()=>edits.document,edit:fn=>edits.edit(fn)})
 assert.equal(author.apply(recipe),true)
 assert.equal(worldExtent(edits.document),8.75);assert.equal(physicalTerrainExtent(edits.document),10)
 assert.equal(author.apply(recipe),false)
 assert.deepEqual(validate(JSON.parse(JSON.stringify(edits.document))),edits.document)
 const before=edits.document
 for(const update of [
  d=>d.voxelTerrain.recipe.chunks=[2,1,3],
  d=>d.voxelTerrain.recipe.materials.push('missing'),
  d=>d.voxelTerrain.recipe.mechanics.profiles['dry-loam'].friction=5,
  d=>d.voxelTerrain.recipe.cellSize=3,
  d=>d.worldSize=256,d=>d.terrainProfile={},d=>d.riverCrossing={},d=>d.water={},
  d=>d.entities.push({id:1,kind:'block',x:0,z:0,y:0,scale:1,yaw:0,solid:true}),
  d=>d.environment.mode='lab',d=>d.environment.surface='procedural'
 ]){assert.throws(()=>edits.edit(update));assert.deepEqual(edits.document,before)}
 edits.undo();assert.equal(JSON.stringify(edits.document),bytes);edits.redo();assert.deepEqual(edits.document,before)
 assert.equal(author.reset(),true);assert.equal(JSON.stringify(edits.document),bytes)
 edits.undo();assert.deepEqual(edits.document,before)
 const local=history({...blank()},{load:validate,validate}),bad=createVoxelTerrainAuthor({document:()=>local.document,edit:fn=>local.edit(fn)})
 assert.throws(()=>bad.apply(recipe));assert.equal(local.canUndo,false)
})
test('canonical field delta persisted exactly; mismatched recipe fails before history and reset explicit',()=>{
 const r=voxelRecipe(recipe),field=createVoxelField(r)
 const proposal=field.prepare({revision:0,mode:'dig',center:[4,6,4],radius:1,material:1,workBudget:1e9})
 assert.ok(proposal.changed>0);proposal.commit()
 const d=doc();d.voxelTerrain.snapshot=field.snapshot()
 const normalized=validate(JSON.parse(JSON.stringify(d)))
 assert.deepEqual(normalized.voxelTerrain.snapshot,field.snapshot())
 assert.deepEqual(createVoxelField(normalized.voxelTerrain.recipe,normalized.voxelTerrain.snapshot).mesh('0,0,0'),field.mesh('0,0,0'))
 const bad=structuredClone(normalized);bad.voxelTerrain.recipe.seed++
 assert.throws(()=>validate(bad))
 const edits=history(normalized,{load:validate,validate}),author=createVoxelTerrainAuthor({document:()=>edits.document,edit:fn=>edits.edit(fn)})
 const next={...recipe,seed:recipe.seed+1};assert.throws(()=>author.apply(next));assert.equal(edits.canUndo,false)
 assert.equal(author.apply(next,{resetSnapshot:true}),true);assert.equal(edits.document.voxelTerrain.snapshot,undefined)
 edits.undo();assert.deepEqual(edits.document,normalized)
 assert.throws(()=>validateStudioVoxelTerrain({version:1,recipe,snapshot:null}))
})
await prepareCharacters()
test('same native core triangles, actual PBR meshes + character and rigid ports, raycast matches actual support and cleanup',()=>{
 const d=validate(doc()),terrain=makeWorld(d),sim=simulate(d,terrain,new Map()),scene=new T.Scene()
 const mounted=mountStudioVoxelPreview({scene,document:terrain.voxel,spec:studioSpec,field:terrain.field,rigidPort:sim.voxelPort,quality:0})
 try{
  assert.throws(()=>sim.step(1/60),/apenas para autoria/);assert.throws(()=>sim.fire({x:0,y:10,z:0},{x:0,y:-1,z:0},10,0),/apenas para autoria/)
  const stats=mounted.stats
  assert.equal(stats.render,stats.characterColliders);assert.equal(stats.render,stats.rigidColliders)
  assert.equal(stats.materials.materials,3);assert.equal(stats.materials.textures,9);assert.equal(stats.materials.bytes,786420)
  assert.equal(mounted.root.name,'VoxelWorld');assert.equal(scene.children.length,1)
  const field=createVoxelField(recipe),nativeCounts=field.keys.map(k=>field.mesh(k).triangles).reduce((a,b)=>a+b,0)
  assert.equal(stats.triangles,nativeCounts);assert.equal(mounted.navigationInput().indices.length/3,nativeCounts)
  scene.updateMatrixWorld(true)
  const x=-3.1,z=-3.2,ray=new T.Raycaster(new T.Vector3(x,16,z),new T.Vector3(0,-1,0))
  const visual=ray.intersectObject(mounted.root,true)[0],support=mounted.sample({x,y:9,z},6,6)
  assert.ok(visual&&support);assert.ok(Math.abs(visual.point.y-support.point.y)<1e-4)
  assert.ok(support.point.y>5&&terrain.field.height(x,z)===0,'datum is not render/native support')
  assert.throws(()=>mountStudioVoxelPreview({scene,document:terrain.voxel,spec:studioSpec,field:terrain.field,rigidPort:sim.voxelPort}))
  console.log(JSON.stringify({stats,actualMeshY:visual.point.y,actualNativeY:support.point.y,datum:0}))
 }finally{mounted.dispose();mounted.dispose();assert.equal(scene.children.length,0);assert.equal(sim.voxelPort.terrainCount,0);sim.dispose()}
})

class Element {
 constructor(tag,dom){this.tagName=tag;this.ownerDocument=dom;this.children=[];this.dataset={};this.listeners={};this.value='';this.checked=false;this.disabled=false}
 append(...nodes){for(const n of nodes){this.children.push(n);n.parent=this}}
 setAttribute(){}
 addEventListener(k,v){this.listeners[k]=v}
 remove(){this.parent.children=this.parent.children.filter(a=>a!==this)}
 get valueAsNumber(){return this.value===''?NaN:Number(this.value)}
}
test('typed inspector draft and apply, invalid draft atomic, reset/undo and explicit edit gate',()=>{
 const edits=history(ordinary(),{load:validate,validate}),dom={createElement:tag=>new Element(tag,dom)},container=dom.createElement('div')
 let editable=true,calls=0
 const panel=mountVoxelTerrainPanel(container,{document:()=>edits.document,edit:fn=>{edits.edit(fn);calls++},canEdit:()=>editable})
 const find=(fn,node=container)=>fn(node)?node:node.children.map(n=>find(fn,n)).find(Boolean)
 const seed=find(n=>n.dataset.field==='seed'),apply=find(n=>n.textContent==='Aplicar terreno volumétrico'),restore=find(n=>n.textContent==='Voltar ao terreno legado')
 assert.equal(edits.document.voxelTerrain,undefined);assert.equal(restore.disabled,true)
 seed.value=12345;assert.equal(calls,0);apply.onclick();assert.equal(calls,1);assert.equal(edits.document.voxelTerrain.recipe.seed,12345)
 find(n=>n.dataset.field==='chunkZ').value=3
 const before=edits.document;apply.onclick();assert.equal(calls,1);assert.deepEqual(edits.document,before)
 edits.undo();panel.sync();assert.equal(edits.document.voxelTerrain,undefined)
 edits.redo();panel.sync();assert.equal(Number(seed.value),12345)
 editable=false;panel.sync();assert.equal(apply.disabled,true);apply.onclick();assert.equal(calls,1)
 editable=true;panel.sync();restore.onclick();assert.equal(calls,2);assert.equal(edits.document.voxelTerrain,undefined)
 panel.dispose();assert.equal(container.children.length,0)
})

test('native reserved first-person spawn and locomotion use exactly the editor collider world',()=>{
 const d=doc();d.playProfile={...defaultPlayProfile,camera:{...defaultPlayProfile.camera,startPOV:'third'}}
 assert.throws(()=>validate(d),/primeira pessoa/)
 const good=validate(doc()),terrain=makeWorld(good),sim=simulate(good,terrain,new Map()),scene=new T.Scene()
 const mounted=mountStudioVoxelPreview({scene,document:terrain.voxel,spec:studioSpec,field:terrain.field,rigidPort:sim.voxelPort,quality:0})
 try{
  assert.throws(()=>mounted.resolveSpawn({x:10,z:10,yaw:0}),/apoio/)
  const spawn=mounted.beginPlay();sim.beginVoxelPlay()
  assert.ok(spawn.y>5&&spawn.grounded);assert.equal(terrain.field.height(spawn.x,spawn.z),0)
  assert.throws(()=>mounted.editAuthor({revision:0,mode:'dig',center:[4,6,4],radius:1,material:1,workBudget:1e9}),/Saia do jogo/)
  const body={...spawnCharacter(studioSpec,spawn),grounded:true,support:spawn.support},motion=studioMotion({walk:2.35,sprint:5.4,dash:null})
  let nGround=0
  for(let i=0;i<45;i++){motion.step(body,1/60,{x:1,z:0},terrain.field,mounted.physics);sim.step(1/60);nGround+=Number(body.grounded)}
  assert.ok(body.x-spawn.x>.7,JSON.stringify(body));assert.ok(nGround>=40&&body.y>5)
  const foot=mounted.sampleFoot(body.x,body.z,body.y)
  assert.ok(foot!==null&&Math.abs(body.y-foot)<.14)
  assert.throws(()=>sim.fire({x:0,y:10,z:0},{x:0,y:-1,z:0},10,0),/apenas para autoria/)
  sim.endVoxelPlay();mounted.endPlay()
  console.log(JSON.stringify({spawn,final:{x:body.x,y:body.y,z:body.z},grounded:nGround,foot,terrainDatum:0}))
 }finally{mounted.dispose();sim.dispose()}
})
test('accepted native author excavation records one canonical snapshot; denied budget, stale and undo do not fake edits',()=>{
 const edits=history(validate(doc()),{load:validate,validate}),scene=new T.Scene()
 let sim,mounted
 function mount(){const d=edits.document,terrain=makeWorld(d);sim=simulate(d,terrain,new Map());mounted=mountStudioVoxelPreview({scene,document:terrain.voxel,spec:studioSpec,field:terrain.field,rigidPort:sim.voxelPort,quality:0})}
 function release(){mounted?.dispose();sim?.dispose()}
 function restore(){release();mount()}
 mount()
 try{
  const before=mounted.navigationInput(),req={revision:0,mode:'dig',center:[4,6,4],radius:1,material:1,workBudget:0}
  const commit=r=>commitVoxelAuthorEdit({document:()=>edits.document,edit:fn=>edits.edit(fn),nativeEdit:r=>mounted.editAuthor(r),restore,canEdit:()=>true},r)
  const denied=commit(req);assert.equal(denied.status,'denied');assert.equal(edits.canUndo,false);assert.deepEqual(mounted.navigationInput(),before)
  const done=commit({...req,workBudget:1e9});assert.equal(done.status,'committed');assert.ok(done.effort.spentJ>0);assert.equal(edits.canUndo,true)
  const saved=edits.document,after=mounted.navigationInput();assert.equal(saved.voxelTerrain.snapshot.revision,1);assert.notDeepEqual(after,before)
  assert.throws(()=>commit({...req,workBudget:1e9}),/desatualizada/)
  const reopened=validate(JSON.parse(JSON.stringify(saved)));assert.deepEqual(reopened,saved)
  restore();assert.deepEqual(mounted.navigationInput(),after)
  edits.undo();restore();assert.deepEqual(mounted.navigationInput(),before);assert.equal(edits.document.voxelTerrain.snapshot,undefined)
  edits.redo();restore();assert.deepEqual(mounted.navigationInput(),after);assert.deepEqual(edits.document,saved)
  const fill=commit({...req,revision:1,mode:'fill',workBudget:1e9});assert.equal(fill.status,'committed');assert.ok(fill.effort.spentJ>0)
  const filled=mounted.navigationInput(),savedFill=edits.document
  assert.equal(savedFill.voxelTerrain.snapshot.revision,2);assert.notDeepEqual(filled,after)
  restore();assert.deepEqual(mounted.navigationInput(),filled)
  edits.undo();restore();assert.deepEqual(mounted.navigationInput(),after);assert.deepEqual(edits.document,saved)
  edits.redo();restore();assert.deepEqual(mounted.navigationInput(),filled);assert.deepEqual(edits.document,savedFill)
  console.log(JSON.stringify({edit:done.status,revision:done.revision,spentJ:done.effort.spentJ,dirty:done.dirty,oldTriangles:before.indices.length/3,newTriangles:after.indices.length/3,fill:{revision:fill.revision,spentJ:fill.effort.spentJ,triangles:filled.indices.length/3}}))
 }finally{release();assert.equal(scene.children.length,0)}
})

test('absent interaction host never throws in native tick; clears stale hint, legacy branches retain exact values',()=>{
 const hint={value:'previous',dataset:{checkpoints:'old',target:'2',committed:'true',cancelled:'false',lastTarget:'2',x:'1',z:'2'}}
 const operations={switches:['a','b']},seen=[],update=o=>seen.push(o)
 writeStudioInteractionHint(hint,undefined,update,{});assert.equal(hint.value,'Sem interações neste modo');assert.deepEqual(hint.dataset,{});assert.deepEqual(seen,[])
 const legacy={target:3,committed:1,cancelled:0,lastTarget:3,position:{x:1,z:2}}
 writeStudioInteractionHint(hint,legacy,update,{});assert.equal(hint.value,'E · Empurrar objeto #3')
 assert.deepEqual(hint.dataset,{target:'3',committed:'1',cancelled:'0',lastTarget:'3',x:'1',z:'2'})
 writeStudioInteractionHint(hint,{...legacy,operations,targetAction:'push'},update,{push:'Empurrar'})
 assert.equal(hint.value,'E · Empurrar · #3');assert.equal(hint.dataset.checkpoints,'a,b');assert.deepEqual(seen,[operations])
 writeStudioInteractionHint(hint,undefined,update,{});assert.deepEqual(hint.dataset,{})
})

test('clean publication and absent voxel interaction compose without hiding accepted facts',()=>{
 const hint={value:'',dataset:{}},operations={switches:['one']},seen=[]
 const update=o=>seen.push(o),labels={push:'Empurrar'}
 const legacy={target:3,committed:1,cancelled:0,lastTarget:3,position:{x:1,z:2}}
 writeStudioInteractionHint(hint,legacy,update,labels,false)
 assert.equal(hint.value,'E · Empurrar objeto')
 assert.equal(hint.dataset.target,'3')
 writeStudioInteractionHint(hint,{...legacy,operations,targetAction:'push',active:{actionId:'push',entityId:3,committed:true}},update,labels,false)
 assert.equal(hint.value,'Ação aceita · Empurrar')
 assert.equal(hint.dataset.checkpoints,'one')
 assert.equal(hint.dataset.committed,'1')
 assert.deepEqual(seen,[operations])
 writeStudioInteractionHint(hint,undefined,update,labels,false)
 assert.equal(hint.value,'Sem interações neste modo')
 assert.deepEqual(hint.dataset,{})
 assert.deepEqual(seen,[operations])
})
