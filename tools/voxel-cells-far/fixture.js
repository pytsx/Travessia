// Explicit diagnostic-only host of real shared voxel, Display, terrain ports
// and native Worker. The optional gate delays delivery of one *actual* worker
// response, never manufactures a result or changes native game authority.
import * as T from '@travessia/engine/three'
import {Display} from '@travessia/engine/graphics'
import {createVoxelField,createVoxelScene} from '@travessia/engine/voxel-world'
import {createBrowserVoxelFarFactory} from '@travessia/engine/voxel-far-worker'
import {prepareCharacters,characterWorld} from '@travessia/engine/character-controller'
import {rigidWorld,createTerrainPortGroup} from '@travessia/engine/rigid-bodies'
import {createVoxelEditAdmission} from '@travessia/engine/voxel-edit-admission'
import {recipe,src,dst,position} from '../../tests/helpers/voxel-cells-far-fixture.mjs'
import workerSource from 'voxel-far-worker-local'
async function boot(){
const $=id=>document.getElementById(id),canvas=$('world'),storageKey='travessia.test.cell-far-custody.v1'
const all=createVoxelField(recipe).keys,baseFactory=createBrowserVoxelFarFactory(workerSource)
if(!baseFactory)throw Error('Native browser Worker required')
await prepareCharacters()
const scene=new T.Scene(),display=new Display(canvas,{fov:39,quality:0,near:.1,far:90,motion:false}),camera=display.cam
scene.background=new T.Color(0x182a28)
const sun=new T.DirectionalLight(0xffe6bd,3);sun.position.set(5,10,4)
scene.add(sun,new T.HemisphereLight(0xe0f4ff,0x635e50,1.4))
camera.position.set(5.4,11.2,7.8);camera.lookAt(0,2.7,0);camera.updateMatrixWorld()
const highlight=new T.LineSegments(new T.EdgesGeometry(new T.BoxGeometry(.51,.51,.51)),new T.LineBasicMaterial({color:0xd7f997,depthTest:false}));highlight.renderOrder=9;scene.add(highlight)
const datum={height:()=>0,step:.5,resolution:24},options={streamedTerrain:true,terrainOcclusion:true},kcc=characterWorld(datum,options),rigid=rigidWorld(datum,options),ports=createTerrainPortGroup([kcc,rigid]),active=new Map()
const physics={addTerrain(id,v,i,profile){if(active.has(id))throw Error('Duplicate native registration');ports.addTerrain(id,v,i,profile);active.set(id,{v,i})},removeTerrain(id){if(!active.delete(id))throw Error('Missing native registration');return ports.removeTerrain(id)}}
let world=null,frame=0,wanted=[],settled=true,selected=src,held=null,holdFirst=false,last=null,gateReceipt=null,actualResponses=0,actualSends=0
const near=()=>scene.getObjectByName('VoxelWorld').children,far=()=>scene.getObjectByName('VoxelFarVisual').children,meshKey=m=>m.name.split(' ').at(-1)
function mount(snapshot=null,hold=false){
 world?.dispose();held=null;holdFirst=hold;gateReceipt=null;last=null;selected=src;wanted=[];settled=true
 // Wrap only the callback: the native Blob Worker, validation, timeout,
 // transfer buffers and all computation remain the production port.
 const factory=({onMessage,onError})=>{const p=baseFactory({onMessage(result){actualResponses++;if(holdFirst){holdFirst=false;gateReceipt={ticket:structuredClone(result.ticket),actualTypedArrays:result.reduced?.vertices instanceof Float32Array&&result.reduced?.indices instanceof Uint32Array};if(result.error||!gateReceipt.actualTypedArrays){onMessage(result);return}held={result,onMessage};return}onMessage(result)},onError});return {send(m){actualSends++;p.send(m)},dispose(){held=null;p.dispose()}}}
 world=createVoxelScene({recipe,snapshot,scene,physics,homogeneousTerrainMaterials:true,admitEdit:createVoxelEditAdmission({actors:()=>[],rigidWorld:rigid}),farVisual:true,farWorkerFactory:factory})
 refresh()
}
function choose(p){selected=Array.from(p);highlight.position.set(...world.position(...selected));refresh()}
function edit(mode){const cargo=world.cells.carried()[0];last=world.edit({revision:world.revision,mode,center:selected,workBudget:1e6,...(mode==='fill'?{ticket:cargo.ticket}:{})});refresh()}
function pins(keys){wanted=keys;settled=false;refresh()}
function refresh(){
 if(!world)return
 const s=world.stats,c=world.cells.carried()[0],occupied=world.cells.read(selected).occupied
 highlight.position.set(...world.position(...selected));highlight.visible=true
 $('edit').disabled=!settled||!occupied;$('return').disabled=!settled||occupied||!c
 $('near').disabled=!settled;$('far').disabled=!settled;$('release').disabled=!held
 $('status').textContent='Revisão '+world.revision+' · célula ['+selected+'] · '+(occupied?'ocupada':'livre')+' · mãos: '+(c?c.massKg+' kg / ticket '+c.ticket:'vazias')+'\nRegiões nativas '+s.residency.attached+'/8 · cobertura distante '+s.farVisual.coveredAbsent+' · descartadas '+s.farVisual.workerStale+' · '+(last?.status??'pronto')
}
const clickRay=new T.Raycaster()
canvas.addEventListener('pointerdown',e=>{const r=canvas.getBoundingClientRect();clickRay.setFromCamera(new T.Vector2((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1),camera);const hit=clickRay.intersectObjects(near().filter(m=>m.visible),false)[0];if(!hit)return;const normal=hit.face.normal.clone().transformDirection(hit.object.matrixWorld),point=hit.point.clone().addScaledVector(normal,-.08),p=world.lattice(point.x,point.y,point.z);try{if(world.cells.read(p).occupied)choose(p)}catch{}})
$('near').onclick=()=>pins(all);$('far').onclick=()=>pins([]);$('source').onclick=()=>choose(src);$('dest').onclick=()=>choose(dst)
$('edit').onclick=()=>edit('dig');$('return').onclick=()=>edit('fill')
$('save').onclick=()=>{const s=JSON.stringify(world.snapshot());localStorage.setItem(storageKey,s);if(localStorage.getItem(storageKey)!==s)throw Error('Save readback');last={status:'salvo'};refresh()}
$('open').onclick=()=>{const s=localStorage.getItem(storageKey);if(!s)throw Error('No confirmed save');mount(JSON.parse(s),false);last={status:'reaberto'};refresh()}
$('release').onclick=()=>{if(!held)return;const h=held;held=null;h.onMessage(h.result);refresh()}
function sight(p,top,bottom){const [x,y,z]=world.position(...p),a=new T.Vector3(x,y+top,z),b=new T.Vector3(x,y+bottom,z);scene.updateMatrixWorld();const ray=new T.Raycaster(a,new T.Vector3(0,-1,0),0,top-bottom),meshes=[...near(),...far()].filter(m=>m.visible);return {visualClear:ray.intersectObjects(meshes,false).length===0,kccClear:kcc.clearSegment(a,b),rigidClear:rigid.clearSegment(a,b)}}
function projected(p){const [x,y,z]=world.position(...p),v=new T.Vector3(x,y+.2,z).project(camera),r=canvas.getBoundingClientRect();return {x:r.left+(v.x+1)*r.width/2,y:r.top+(1-v.y)*r.height/2}}
function state(){
 const s=world.stats,ready=settled&&!s.residency.backlog,nearRows=near(),visibleFar=far().filter(m=>m.visible),same=nearRows.every(n=>[...active.values()].some(a=>a.v===n.geometry.attributes.position.array&&a.i===n.geometry.index.array))
 return {snapshot:world.snapshot(),cargo:world.cells.carried(),selected:[...selected],source:world.cells.read(src),dest:world.cells.read(dst),stats:s,last,held:!!held,gateReceipt,settled,actualResponses,actualSends,native:{ports:ports.terrainCount,kcc:kcc.terrainCount,rigid:rigid.terrainCount,near:nearRows.length,same,navIndices:ready?world.navigationInput().indices.length:null,duplicate:visibleFar.some(f=>nearRows.some(n=>meshKey(f)===meshKey(n)))},sourceRay:ready?sight(src,.5,-.05):null,destRay:ready?sight(dst,.45,-.1):null,sourceScreen:projected(src),worker:typeof Worker,draws:display.gl.info.render.calls,storage:localStorage.getItem(storageKey)}
}
// Read-only fixture receipt; no method to change state or inject input.
window.cellFarReceipt=state
mount(null,true);choose(src)
window.addEventListener('resize',()=>display.resize());display.resize()
function render(){
 if(!settled){world.updateResidency(position,wanted);if(world.stats.residency.attached===wanted.length&&!world.stats.residency.backlog){kcc.sync([]);settled=true}}
 world.presentFar(frame++,position);display.render(scene);refresh();requestAnimationFrame(render)
}
requestAnimationFrame(render)
}
boot().catch(error=>{document.getElementById('status').textContent=String(error);throw error})
