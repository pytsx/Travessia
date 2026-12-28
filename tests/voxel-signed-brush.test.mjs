import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {createVoxelField,createVoxelScene,voxelRecipe} from '../engine/src/voxel-world.js'
import {prototypePhysicalMaterials} from '../engine/src/physical-materials.js'
import {prepareCharacters,characterWorld} from '../engine/src/character-controller.js'
import {rigidWorld,createTerrainPortGroup} from '../engine/src/rigid-bodies.js'
import {createVoxelEditAdmission} from '../engine/src/voxel-edit-admission.js'
const materials=['river-sand','dry-loam','fractured-scree']
const legacy={version:1,seed:14527,chunks:[2,2,2],cellSize:.5,ground:6.5,relief:0,cave:null,materials,mechanics:{version:1,profiles:prototypePhysicalMaterials}}
const recipe={...legacy,brush:{version:1,mode:'signed-sphere'}}
const request=(revision,mode,material=0,workBudget=1e9)=>({revision,mode,center:[8,9,8],radius:2,material,workBudget})
const copy=o=>JSON.parse(JSON.stringify(o))
function meshVolume(f){let v=0;for(const k of f.keys){const mesh=f.mesh(k),p=mesh.vertices
 for(let i=0;i<mesh.indices.length;i+=3){const [a,b,c]=[0,1,2].map(j=>mesh.indices[i+j]*3)
 v+=(p[a]*(p[b+1]*p[c+2]-p[b+2]*p[c+1])+p[a+1]*(p[b+2]*p[c]-p[b]*p[c+2])+p[a+2]*(p[b]*p[c+1]-p[b+1]*p[c]))/6}}return v}
function seam(mesh,axis,value){const seen=new Set();for(let i=0;i<mesh.vertices.length;i+=3)if(mesh.vertices[i+axis]===value)seen.add([...mesh.vertices.subarray(i,i+3),...mesh.normals.subarray(i,i+3)].join(','));return [...seen].sort()}
function allSeams(f){
 for(let z=0;z<2;z++)for(let y=0;y<2;y++)assert.deepEqual(seam(f.mesh(`0,${y},${z}`),0,0),seam(f.mesh(`1,${y},${z}`),0,0))
 for(let x=0;x<2;x++)for(let y=0;y<2;y++)assert.deepEqual(seam(f.mesh(`${x},${y},0`),2,0),seam(f.mesh(`${x},${y},1`),2,0))
 for(let x=0;x<2;x++)for(let z=0;z<2;z++)assert.deepEqual(seam(f.mesh(`${x},0,${z}`),1,4),seam(f.mesh(`${x},1,${z}`),1,4))
}
test('signed sphere optional, exact geometric work, no free repaint, same XYZ seams and reopen',()=>{
 assert.deepEqual(voxelRecipe(copy(recipe)),voxelRecipe(recipe))
 for(const brush of [{version:2,mode:'signed-sphere'},{version:1,mode:'other'},{version:1,mode:'signed-sphere',extra:1}])assert.throws(()=>voxelRecipe({...legacy,brush}))
 const {mechanics,...bare}=legacy;assert.throws(()=>voxelRecipe({...bare,materials:['dry-loam','fractured-scree'],brush:recipe.brush}))
 const f=createVoxelField(recipe),before=f.snapshot(),v0=meshVolume(f);allSeams(f);assert.throws(()=>createVoxelField(legacy,before))
 const fill=f.prepare(request(0,'fill'));assert.ok(fill.changed>0&&fill.effort.volumeM3>0);assert.deepEqual(f.snapshot(),before);fill.commit()
 const v1=meshVolume(f);assert.ok(Math.abs(v1-v0-fill.effort.volumeM3)<1e-4)
 assert.equal(f.sample(8,9,8)[1],0);assert.equal(f.sample(8,6,8)[1],0);allSeams(f)
 const repaint=f.prepare(request(1,'fill',2));assert.equal(repaint.changed,0);assert.equal(repaint.effort.requiredJ,0);repaint.commit();assert.equal(f.revision,1)
 const dig=f.prepare(request(1,'dig'));const old=f.snapshot();assert.equal(dig.effort.spentJ,0);assert.deepEqual(f.snapshot(),old);dig.commit()
 const v2=meshVolume(f);assert.ok(Math.abs(v1-v2-dig.effort.volumeM3)<1e-4);allSeams(f)
 const redig=f.prepare(request(2,'dig'));assert.equal(redig.changed,0);assert.equal(redig.effort.requiredJ,0)
 const saved=f.snapshot(),reopen=createVoxelField(copy(recipe),copy(saved));assert.deepEqual(reopen.snapshot(),saved)
 for(const k of f.keys)assert.deepEqual(reopen.mesh(k),f.mesh(k))
 assert.deepEqual(f.sample(0,7,8),[-256,0])
 console.log('signed exact geometry',JSON.stringify({added:v1-v0,removed:v1-v2,fill:fill.effort,dig:dig.effort,fillBounds:fill.bounds,digBounds:dig.bounds,deltas:saved.deltas.length}))
})
await prepareCharacters()
const datum={step:1,resolution:8,height:()=>0}
function walk(kcc){const p={x:-2.4,y:3.4,z:0,r:.36,vx:0,vy:0,vz:0,grounded:false};for(let i=0;i<160;i++)kcc.step(p,1/60,{dx:.03,dz:0});return p}
function sameNativeRoute(a,b){const e=Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);assert.ok(e<.001&&a.grounded===b.grounded&&Math.abs(a.support-b.support)<.001,JSON.stringify({a,b,e}));return e}
test('signed sphere real native wall, occupied/work deny, injected stage refusal leaves original registrations, reload',()=>{
 const scene=new T.Scene(),kcc=characterWorld(datum,{extent:4,streamedTerrain:true,terrainOcclusion:true}),rigid=rigidWorld(datum,{extent:4,streamedTerrain:true,terrainOcclusion:true}),ports=createTerrainPortGroup([kcc,rigid]),rows=new Map()
 let actors=[],calls=0,failAt=Infinity
 const physics={addTerrain(id,v,i,...rest){if(++calls===failAt)throw Error('injected native staging refusal');ports.addTerrain(id,v,i,...rest);rows.set(id,{v,i})},removeTerrain(id){assert.ok(rows.has(id));rows.delete(id);return ports.removeTerrain(id)}}
 const admitEdit=createVoxelEditAdmission({actors:()=>actors,rigidWorld:rigid});let world
 const mount=snapshot=>createVoxelScene({recipe,snapshot,scene,physics,admitEdit})
 const identity=()=>{for(const mesh of scene.children[0].children)assert.ok([...rows.values()].some(r=>r.v===mesh.geometry.attributes.position.array&&r.i===mesh.geometry.index.array));assert.equal(kcc.terrainCount,rigid.terrainCount);assert.equal(rows.size,kcc.terrainCount)}
 try{
  world=mount(null);identity();const base=walk(kcc),snap=world.snapshot(),mesh=world.navigationInput(),stats=world.stats,original=new Map(rows)
  assert.ok(base.x>1.5&&base.grounded)
  actors=[{x:0,y:3.4,z:0,r:.36,height:1.7}];assert.equal(world.edit(request(0,'fill')).status,'denied');actors=[]
  // Actor intersects the actual signed interpolation halo outside the
  // former nominal radius+1 bound, so admission must also deny.
  actors=[{x:1.8,y:4.5,z:0,r:.1,height:.3}];assert.equal(world.edit(request(0,'fill')).status,'denied');actors=[]
  rigid.add({id:99,shape:'ball',x:0,y:4.5,z:0,r:.2,height:.4,dynamic:true,restitution:0})
  assert.equal(world.edit(request(0,'fill')).status,'denied');assert.ok(rigid.removeDynamic(99))
  failAt=calls+2;assert.throws(()=>world.edit(request(0,'fill')),/staging refusal/);failAt=Infinity
  assert.deepEqual(world.snapshot(),snap);assert.deepEqual(world.navigationInput(),mesh);assert.deepEqual(world.stats,stats);assert.equal(world.failed,null);identity()
  assert.deepEqual([...rows.keys()],[...original.keys()]);for(const [id,row] of rows)assert.equal(row,original.get(id))
  // Rollback preserves actual original native trajectory bitwise as well.
  const rolledBack=walk(kcc);assert.deepEqual(rolledBack,base);const rollbackError=0
  const fill=world.edit(request(0,'fill',2));assert.equal(fill.status,'committed');identity()
  const blocked=walk(kcc);assert.ok(blocked.x<-.5&&blocked.grounded,JSON.stringify(blocked))
  const savedWall=world.snapshot();const denial=world.edit(request(1,'dig',0,0));assert.equal(denial.reason,'insufficient-work');assert.equal(denial.effort.spentJ,0);assert.deepEqual(world.snapshot(),savedWall);assert.deepEqual(walk(kcc),blocked)
  const dig=world.edit(request(1,'dig'));assert.equal(dig.status,'committed');identity()
  const route=walk(kcc);assert.ok(route.x>1.5&&route.grounded,JSON.stringify(route))
  const save=world.snapshot(),after=world.navigationInput();world.dispose();assert.equal(rows.size,0);world=mount(copy(save));identity()
  assert.deepEqual(world.navigationInput(),after)
  // Fresh collider registration on reopen changes Rapier contact ordering.
  // Reproduced independently on legacy flip (0.205mm) and signed (0.079mm);
  // no change to the exact snapshot/mesh or grounded native support gate.
  const reopenError=sameNativeRoute(walk(kcc),route)
  console.log('signed native',JSON.stringify({base,blocked,route,fill,dig,denial,rollbackError,reopenError,stats:world.stats}))
 }finally{world?.dispose();assert.equal(rows.size,0);ports.dispose();kcc.dispose();rigid.dispose()}
})
