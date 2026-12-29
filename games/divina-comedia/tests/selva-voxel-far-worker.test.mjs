import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {registerHooks} from 'node:module'
import {readFileSync} from 'node:fs'
import {decodeVegetationPack} from '@travessia/engine/vegetation-catalogue'
import {registeredOpticalObjects} from '@travessia/engine/graphics'
import {createBrowserVoxelFarFactory} from '@travessia/engine/voxel-far-worker'
import {createVoxelField} from '@travessia/engine/voxel-world'
import {reduceVoxelFarMesh} from '../../../engine/src/voxel-far-lod.js'
import {fakeEnv} from '../../../tests/helpers/voxel-far-fake-browser.mjs'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
import {prepareVoxelGame,makeVoxelPreview} from '../src/voxel-preview.js'
import {ordinaryVoxelEntry,ordinaryFarVoxelEntry,voxelVisitMode,voxelMenuEntries} from '../src/voxel-suite.js'
import {dizimoVisitProfile} from '../src/dizimo-preview.js'
import {spawnSync} from 'node:child_process'
const hooks=registerHooks({load(url,context,next){if(/\.(gz|webp)$/.test(url)){const data=readFileSync(new URL(url)).toString('base64'),source=url.endsWith('.gz')?`export default Uint8Array.from(Buffer.from('${data}','base64'))`:`export default 'data:image/webp;base64,${data}'`;return {format:'module',source,shortCircuit:true}}return next(url,context)}})
const {mountSelvaVoxelArt}=await import('../src/selva-voxel-art.js'),{Art}=await import('../src/arte.js');hooks.deregister()
const timings=[],tickWithQueue=[];const dt=1/60,turn=()=>new Promise(setImmediate),pose=g=>({x:g.p.x,y:g.p.y,z:g.p.z,support:g.p.support,vy:g.p.vy,grounded:g.p.grounded,time:g.time}),meshKey=m=>m.name.split(' ').at(-1)
const geometry=m=>({vertices:m.geometry.attributes.position.array,normals:m.geometry.attributes.normal.array,uv:m.geometry.attributes.uv.array,indices:m.geometry.index.array,groups:m.geometry.groups.map(({start,count,materialIndex})=>({start,count,materialIndex})),triangles:m.geometry.index.count/3})
async function setup(factory){const game=new Game(fresh('Far worker Selva proof',true)),scene=new T.Scene(),sky=new T.Texture();prepareVoxelGame(game,'selva-natural-streamed-far');game.voxelFarWorkerFactory=factory;await game.prepareMotion();const plants=await decodeVegetationPack(readFileSync(new URL('../../../engine/assets/vegetation.gz',import.meta.url)),{texture:async()=>new T.Texture()}),art=new Art({sky,plants,tiles:[sky,sky],armor:[sky,sky,sky,sky],light:sky}),draw=makeVoxelPreview(scene,art,game,0,{mountSelvaArt:mountSelvaVoxelArt}),camera=new T.PerspectiveCamera(73,1.5,.1,100),world=game.voxelPreview.voxel,flame=scene.getObjectByName('Braseiros')
 let nativeSteps=0;const step=game.character.step;game.character.step=(...args)=>{nativeSteps++;return step(...args)}
 const near=()=>scene.getObjectByName('VoxelWorld').children,far=()=>scene.getObjectByName('VoxelFarVisual').children
 function invariant(){const n=near(),f=far(),s=world.stats.farVisual;assert.equal(game.character.terrainCount,n.length);for(const m of f)if(m.visible)assert.ok(!n.some(k=>meshKey(k)===meshKey(m)));assert.ok(world.stats.residency.attached<=12&&s.cached<=72&&s.cacheTriangles<=40000&&s.geometryBytes<=4194304&&s.workerInFlight+s.workerPrepared<=1);assert.equal(s.visibleMeshes,f.filter(m=>m.visible).length);assert.equal(s.duplicateVisible,0);assert.equal(s.staleVisible,0)
  const props=game.voxelPreview.selvaProps(),visual=game.voxelPreview.selvaVisualProps?.(),persistent=s.workerStatus==='ready',torches=(persistent?visual:props).filter(o=>o.kind==='torch');if(persistent){assert.equal(visual.length,10);assert.equal(torches.length,2);for(const p of props)assert.ok(Math.abs(visual.find(o=>o.id===p.id).y-p.y)<=.004)};assert.deepEqual(game.obstacles.map(o=>o.id),props.filter(o=>o.solid).map(o=>o.id));assert.equal(flame.count,torches.length);assert.deepEqual(registeredOpticalObjects(scene).map(o=>o.id).sort(),torches.map(o=>o.id).sort());const lights=scene.children.filter(o=>o.isPointLight&&o.visible&&o.intensity>0);assert.equal(lights.length,torches.length,'both finite authored torch lights are retained independent of native window');for(const l of lights)assert.ok(torches.some(o=>Math.abs(l.position.x-o.x)<1e-8&&Math.abs(l.position.y-o.y-2.2)<1e-8&&Math.abs(l.position.z-o.z)<1e-8),'native authored torch anchor');for(const t of props.filter(o=>o.kind==='torch')){const o=game.obstacles.find(o=>o.id===t.id),from={x:o.x-o.r-.8,y:o.y+.7,z:o.z},to={x:o.x+o.r+.8,y:o.y+.7,z:o.z};assert.equal(game.character.clearSegment(from,to),false);assert.equal(game.character.clearSegment(from,to,o),true)}}
 async function tick(input={}){const before=pose(game),steps=nativeSteps,t0=performance.now();game.tick(dt,input);timings.push(performance.now()-t0);if(nativeSteps===steps)assert.deepEqual(pose(game),before);await turn();tickWithQueue.push(performance.now()-t0);invariant()}
 function present(){const before=pose(game),steps=nativeSteps,requests=world.stats.farVisual.workerRequests;camera.position.set(game.p.x,game.eye(game.p),game.p.z);draw(game.time,dt,camera);assert.deepEqual(pose(game),before);assert.equal(nativeSteps,steps);assert.ok(world.stats.farVisual.workerRequests-requests<=1);invariant()}
 function dispose(){game.disposeMotion();assert.equal(scene.getObjectByName('VoxelFarVisual'),undefined);scene.traverse(o=>{o.geometry?.dispose();if(o.material)for(const m of [].concat(o.material))m.dispose()});sky.dispose();for(const a of Object.values(plants))a.tex.dispose()}
 function fixedVisual(){camera.position.set(0,5,3);camera.lookAt(0,3,-5);draw(game.time,dt,camera);const instances=scene.children.filter(m=>m.isInstancedMesh&&!m.userData.staticShadow&&m!==flame&&m.count>0);return instances.map(m=>({id:m.id,count:m.count,matrices:Array.from(m.instanceMatrix.array.subarray(0,m.count*16))}))}
 return {game,scene,world,tick,present,invariant,far,near,dispose,fixedVisual}}
function visualSupport(f){
 f.scene.updateMatrixWorld(true)
 const ray=new T.Raycaster(),heights=[]
 for(const o of f.game.voxelPreview.selvaVisualProps()){
  ray.set(new T.Vector3(o.x,o.y+2,o.z),new T.Vector3(0,-1,0))
  const hit=ray.intersectObjects([...f.near(),...f.far().filter(m=>m.visible)],false)[0]
  assert.ok(hit,'actual rendered support for finite prop '+o.id)
  const error=Math.abs(hit.point.y-o.y);assert.ok(error<.004,'far geometric support within existing native seam tolerance');heights.push({id:o.id,error})
 }
 return heights
}
function exactFar(f){const field=createVoxelField(f.game.selvaVoxelSource.recipe,f.world.snapshot());for(const m of f.far()){const k=meshKey(m).split(',').map(Number),d=reduceVoxelFarMesh(field.mesh(meshKey(m)),{min:field.position(...k.map(x=>x*8)),max:field.position(...k.map(x=>x*8+8)),cellSize:field.recipe.cellSize});const {stats,...expected}=d;assert.deepEqual(geometry(m),expected)}}
test('reconstructed actual fine Game, native prop leases and production browser-shaped worker: absence coverage, near race, edit/retire/return/reopen and no fallback',async()=>{
 const storage=new Map(),previous=globalThis.localStorage;Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,String(v))}})
 const fake=fakeEnv(),factory=createBrowserVoxelFarFactory('embedded-worker-fixture',fake.env),f=await setup(factory),{game,world,tick,present}=f;let reopened=null,unsupported=null
 const tickets=[];function flush(){if(!fake.jobs.length)return;const before=world.stats.farVisual.visibleMeshes;const message=fake.flush();tickets.push(message);assert.equal(world.stats.farVisual.visibleMeshes,before);assert.ok(world.stats.farVisual.workerPrepared===1||world.stats.farVisual.workerStatus==='failed')}
 async function frame(input={}){await tick(input);present();flush()}
 function cover(){for(let i=0;i<150;i++){present();flush();const s=world.stats.farVisual;if(s.coveredAbsent===72-world.stats.residency.attached&&!s.workerPrepared&&!s.workerInFlight)break}assert.equal(world.stats.farVisual.coveredAbsent,72-world.stats.residency.attached);assert.equal(world.stats.farVisual.workerStatus,'ready')}
 try{assert.deepEqual(voxelMenuEntries({farSelva:true,voxel:true}).map(x=>x.entry),['selva-natural-streamed-far']);assert.equal(game.selvaVoxelSource.objects.length,10)
  present();assert.equal(fake.jobs.length,1);for(let i=0;i<80;i++)await tick();assert.ok(game.p.grounded);assert.ok(game.voxelPreview.selvaProps().length>=2);flush();present();assert.ok(world.stats.farVisual.workerStale>=1);cover();exactFar(f);const supportInitial=visualSupport(f),visualStats=game.voxelPreview.selvaVisualStats
  assert.equal(tickets.filter(m=>Object.hasOwn(m,'recipe')).length,1);assert.equal(tickets.filter(m=>Object.hasOwn(m,'snapshot')).length,1)
  const fixedStart=f.fixedVisual();assert.ok(fixedStart.length>0);const visualStart=game.voxelPreview.selvaVisualProps(),start=pose(game);game.view.look(game.p,Math.PI-game.p.yaw,-.45-game.p.pitch);for(let i=0;i<20;i++)await frame();assert.equal(world.stats.residency.attached,12);game.voxelPreview.selectTool();game.action('primary');await frame();const edit=game.voxelPreview.lastResult;assert.equal(edit?.status,'committed',JSON.stringify(edit));assert.equal(edit.dirty.length,8);assert.deepEqual(edit.dirty,edit.residentDirty);assert.equal(world.stats.farVisual.editBuilds,0);for(const k of edit.dirty)assert.ok(!f.far().some(m=>meshKey(m)===k&&m.userData.voxelFarRevision!==1))
  const saved=world.snapshot();game.view.look(game.p,-game.p.yaw,-.13-game.p.pitch);for(let i=0;i<600&&game.p.z>-8;i++)await frame({z:1});assert.ok(game.p.z<=-8&&game.p.grounded);const away=pose(game);cover();assert.deepEqual(f.fixedVisual(),fixedStart,'same camera retains actual flora instance matrices across native retire');assert.deepEqual(game.voxelPreview.selvaVisualProps(),visualStart);assert.ok(game.voxelPreview.residency().propRetires>0);for(let i=0;i<600&&game.p.z<-.1;i++)await frame({z:-1});assert.ok(game.p.z>=-.1&&game.p.grounded);cover();exactFar(f);const supportReturn=visualSupport(f);assert.deepEqual(world.snapshot(),saved);assert.deepEqual(game.voxelPreview.selvaVisualProps(),visualStart);assert.equal(tickets.filter(m=>Object.hasOwn(m,'snapshot')).length,2);const end=pose(game),stats=world.stats.farVisual,nativeStats=world.stats.residency,propStats=game.voxelPreview.residency(),nativeBytes=world.stats.geometryBytes;assert.ok(stats.workerStale>0&&stats.workerRequests>60&&stats.editBuilds===0);assert.deepEqual([...storage.keys()],['travessia.voxel-selva-streamed-far-crop.v1']);assert.deepEqual(JSON.parse(storage.values().next().value),saved);f.dispose();assert.equal(fake.workers[0].terminated,true)
  reopened=await setup(factory);for(let i=0;i<80;i++)await reopened.tick();assert.deepEqual(reopened.world.snapshot(),saved);assert.deepEqual(reopened.game.voxelPreview.selvaVisualProps(),visualStart);assert.ok(reopened.game.p.grounded);reopened.present();assert.equal(fake.jobs.length,1);fake.timeout();assert.equal(reopened.world.stats.farVisual.workerStatus,'failed');assert.equal(reopened.world.stats.farVisual.workerFailure,'worker-timeout');fake.flush();reopened.present();for(let i=0;i<20;i++){await reopened.tick({z:1});reopened.present()};assert.equal(reopened.world.stats.farVisual.workerRequests,1);assert.equal(reopened.far().length,0);assert.ok(reopened.game.p.grounded&&reopened.game.p.z<0)
  unsupported=await setup(null);for(let i=0;i<80;i++){await unsupported.tick();unsupported.present()};assert.equal(unsupported.world.stats.farVisual.workerStatus,'unavailable');assert.equal(unsupported.world.stats.farVisual.workerRequests,0);assert.equal(unsupported.far().length,0);assert.ok(unsupported.game.p.grounded)
  console.log('Reconstructed actual Game far',JSON.stringify({start,away,end,stats,visualStats,supportInitial,supportReturn,nativeStats,propStats,nativeBytes,tickP95:timings.sort((a,b)=>a-b)[Math.floor(timings.length*.95)],tickQueueP95:tickWithQueue.sort((a,b)=>a-b)[Math.floor(tickWithQueue.length*.95)],tickQueueP99:tickWithQueue[Math.floor(tickWithQueue.length*.99)],edit:edit.changed,tickets:tickets.length,timeoutNativeContinues:true,unsupportedGrounded:true}))
 }finally{unsupported?.dispose();reopened?.dispose();if(game.voxelPreview)f.dispose();if(previous===undefined)delete globalThis.localStorage;else Object.defineProperty(globalThis,'localStorage',{configurable:true,value:previous})}
})

test('far coverage is an explicit ordinary or dedicated entry; ordinary natural remains independent',()=>{
 const far='selva-natural-streamed-far',stream='selva-natural-streamed'
 assert.equal(ordinaryVoxelEntry.entry,'selva-natural')
 assert.deepEqual(voxelMenuEntries(),[])
 assert.deepEqual(voxelMenuEntries({farSelva:true,naturalSelva:true,voxel:true}).map(x=>x.entry),[far])
 assert.deepEqual(voxelMenuEntries({streamedNaturalSelva:true,voxel:true}).map(x=>x.entry),[stream])
 assert.equal(ordinaryFarVoxelEntry.entry,far)
 assert.equal(voxelVisitMode(false,far),true);assert.equal(voxelVisitMode(false,stream),false)
 for(const entry of [far,stream])assert.equal(voxelVisitMode(true,entry),true)
 assert.equal(voxelVisitMode(false,ordinaryVoxelEntry.entry),true)
 assert.equal(voxelVisitMode(false,'surface'),false)
 // The #350 body opt-in is mutually exclusive with the entire voxel visit,
 // including each new dedicated far/streamed entry and an explicit body query.
 for(const entry of [far,stream,ordinaryVoxelEntry.entry]){
  const voxel=voxelVisitMode(entry!==ordinaryVoxelEntry.entry,entry)
  assert.deepEqual(dizimoVisitProfile({voxel,query:true}),{entry:null,visit:false,curated:false,body:false})
  assert.throws(()=>dizimoVisitProfile({voxel,entry:'ordinary'}),/incompatíveis/)
 }
 const guard=spawnSync(process.execPath,['tools/build.mjs','--dizimo-preview','--voxel-selva-streamed-far-preview','divina-comedia'],{encoding:'utf8'})
 assert.equal(guard.status,1)
 assert.match(guard.stderr,/Use uma única prévia dedicada/)
})
