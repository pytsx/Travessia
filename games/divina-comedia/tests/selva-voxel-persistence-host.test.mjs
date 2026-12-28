import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
import {prepareVoxelGame,makeVoxelPreview} from '../src/voxel-preview.js'
import {voxelPersistenceLabel,requestVoxelTerrainDownload} from '../src/voxel-persistence-ui.js'
import {importVoxelSnapshot} from '@travessia/engine/voxel-snapshot-persistence'
import {bakeSelvaVoxelProof} from '../src/selva-voxel-source.js'
const key='travessia.voxel-selva-blend-crop.v1',fault=name=>Object.assign(Error('fixture storage error'),{name})
async function withHost(storage,run){
 const previous=Object.getOwnPropertyDescriptor(globalThis,'localStorage');Object.defineProperty(globalThis,'localStorage',{configurable:true,get:storage})
 const game=new Game(fresh('Persistence fixture',true)),scene=new T.Scene(),sky=new T.Texture()
 try{prepareVoxelGame(game,'selva-natural-blend');await game.prepareMotion();makeVoxelPreview(scene,{tex:{sky}},game,0);for(let i=0;i<70;i++)game.tick(1/60,{});assert.ok(game.p.grounded);await run(game)}
 finally{game.disposeMotion();scene.traverse(o=>{o.geometry?.dispose();for(const m of [].concat(o.material??[]))m.dispose()});sky.dispose();if(previous)Object.defineProperty(globalThis,'localStorage',previous);else delete globalThis.localStorage}
}
function dig(game){game.view.look(game.p,Math.PI-game.p.yaw,-.58-game.p.pitch);game.voxelPreview.selectTool();game.action('primary');game.tick(1/60,{});assert.equal(game.voxelPreview.lastResult?.status,'committed');assert.equal(game.voxelPreview.voxel.revision,1);assert.deepEqual(game.voxelSnapshot,game.voxelPreview.voxel.snapshot());assert.equal(game.character.terrainCount,9);return game.voxelSnapshot}
test('real committed Game edit is independent of quota failure; exact raw saved previous data is protected',async()=>{
 const raw=new Map(),storage={getItem:k=>raw.get(k)??null,setItem(){throw fault('QuotaExceededError')}}
 await withHost(()=>storage,game=>{assert.equal(game.voxelPersistenceStatus.status,'empty');const snapshot=dig(game);assert.equal(game.voxelPersistenceStatus.status,'quota');assert.equal(game.voxelPersistenceStatus.revision,1);assert.match(voxelPersistenceLabel(game.voxelPersistenceStatus),/aplicada; não salva/);assert.equal(raw.size,0);assert.deepEqual(JSON.parse(game.voxelPersistence.export(snapshot)),snapshot)})
})
test('actual Game starts fresh on malformed local save, keeps old bytes; accepted native edits cannot overwrite',async()=>{
 const raw=new Map([[key,'{invalid old data']]);let writes=0;const storage={getItem:k=>raw.get(k)??null,setItem(k,v){writes++;raw.set(k,v)}}
 await withHost(()=>storage,game=>{assert.equal(game.voxelPersistenceStatus.status,'invalid');assert.match(voxelPersistenceLabel(game.voxelPersistenceStatus),/preservada/);dig(game);assert.equal(game.voxelPersistenceStatus.status,'blocked');assert.equal(raw.get(key),'{invalid old data');assert.equal(writes,0)})
})
test('actual Game save conflict protects newly observed external bytes after current native edit; denied edit never writes',async()=>{
 const raw=new Map();let writes=0;const storage={getItem:k=>raw.get(k)??null,setItem(k,v){writes++;raw.set(k,v)}}
 await withHost(()=>storage,game=>{const prior=game.voxelPersistenceStatus;game.view.look(game.p,Math.PI,0);game.action('primary');game.tick(1/60,{});assert.equal(game.voxelPreview.voxel.revision,0);assert.equal(game.voxelPersistenceStatus,prior);assert.equal(writes,0)
  raw.set(key,'another-session-bytes');dig(game);assert.equal(game.voxelPersistenceStatus.status,'conflict');assert.equal(raw.get(key),'another-session-bytes');assert.equal(writes,0)})
})
test('DOM download fixture exports validated live snapshot only after explicit request, no storage mutation or disk claim',async()=>{
 const storage={getItem:()=>null,setItem(){throw fault('SecurityError')}},calls=[],links=[],scheduled=[];let blob
 const document={body:{append(a){links.push(a)}},createElement(tag){assert.equal(tag,'a');return {click(){calls.push(['click',this.download,this.href])},remove(){links.splice(links.indexOf(this),1)}}}},urls={createObjectURL(b){blob=b;return 'blob:fixture'},revokeObjectURL:u=>calls.push(['revoke',u])}
 await withHost(()=>storage,async game=>{const snapshot=dig(game);assert.equal(game.voxelPersistenceStatus.status,'denied');assert.equal(calls.length,0);const receipt=requestVoxelTerrainDownload({persistence:game.voxelPersistence,snapshot,document,urls,schedule:fn=>scheduled.push(fn)});assert.deepEqual(receipt,{status:'download-requested',revision:1});assert.deepEqual(calls,[['click','selva-terreno-edicao-1.json','blob:fixture']]);assert.equal(links.length,0);const text=await blob.text();assert.equal(blob.type,'application/json');assert.deepEqual(importVoxelSnapshot(game.selvaVoxelSource.recipe,text).snapshot,snapshot);assert.deepEqual(game.voxelPreview.voxel.snapshot(),snapshot);scheduled[0]();assert.deepEqual(calls.at(-1),['revoke','blob:fixture'])
  assert.throws(()=>requestVoxelTerrainDownload({persistence:game.voxelPersistence,snapshot:{...snapshot,recipeKey:'foreign'},document,urls,schedule:fn=>scheduled.push(fn)}));assert.equal(calls.length,2)
 })
})
test('status wording distinguishes applied/saved, unavailable, unverified, loaded and empty',()=>{
 assert.match(voxelPersistenceLabel({phase:'write',status:'saved',revision:4}),/aplicada e salva neste navegador/);assert.match(voxelPersistenceLabel({phase:'write',status:'unverified',revision:4}),/não confirmado/);assert.match(voxelPersistenceLabel({phase:'write',status:'unavailable',revision:4}),/aplicada; não salva/);assert.match(voxelPersistenceLabel({phase:'read',status:'loaded',revision:4}),/carregada/);assert.match(voxelPersistenceLabel({phase:'read',status:'empty'}),/Sem cópia local/)
})
