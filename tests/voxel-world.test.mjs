import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {createVoxelField,createVoxelScene,voxelRecipe,voxelBudget} from '../engine/src/voxel-world.js'
import {prepareCharacters,characterWorld} from '../engine/src/character-controller.js'
import {rigidWorld,createTerrainPortGroup} from '../engine/src/rigid-bodies.js'
import {surfacePool} from '../engine/src/pbr-surfaces.js'
import {materialCatalogue} from '../engine/src/material-catalogue.js'
import {createNavigationMesh} from '../engine/src/navigation.js'
const recipe={version:1,seed:14527,chunks:[2,2,2],cellSize:1,ground:6.5,relief:0,cave:{y:2.5,z:8,radius:1.5},materials:['dry-loam','fractured-scree']}
const patch=(revision,mode='fill',center=[8,9,8],radius=2,material=1)=>({revision,mode,center,radius,material})
const total=field=>field.keys.reduce((n,k)=>n+field.mesh(k).triangles,0)
function boundary(mesh,axis,value){
  const seen=new Set()
  for(let i=0;i<mesh.vertices.length;i+=3)if(mesh.vertices[i+axis]===value){
    seen.add([...mesh.vertices.subarray(i,i+3),...mesh.normals.subarray(i,i+3)].join(','))
  }
  return [...seen].sort()
}
test('bounded signed voxel recipe, genuine overhang/cave and deterministic global seam',()=>{
  const r=voxelRecipe(recipe);assert.equal(Object.isFrozen(r.materials),true)
  const a=createVoxelField(recipe),b=createVoxelField(recipe)
  assert.deepEqual(a.dims,[16,16,16]);assert.deepEqual(a.position(8,3,8),[0,3,0]);assert.deepEqual(a.lattice(0,3,0),[8,3,8])
  assert.ok(a.sample(8,2,8)[0]<0&&a.sample(8,4,8)[0]<0&&a.sample(8,5,8)[0]>0&&a.sample(8,6,8)[0]>0&&a.sample(8,7,8)[0]<0)
  for(const k of a.keys){
    const m=a.mesh(k),n=b.mesh(k);assert.deepEqual(m,n);assert.ok(m.triangles<=voxelBudget.maxTrianglesPerChunk)
    assert.equal(m.vertices.length,m.normals.length);assert.equal(m.vertices.length/3,m.uv.length/2)
    for(let i=0;i<m.normals.length;i+=3)assert.ok(Math.abs(Math.hypot(...m.normals.subarray(i,i+3))-1)<1e-5)
  }
  const left=boundary(a.mesh('0,0,0'),0,0),right=boundary(a.mesh('1,0,0'),0,0)
  assert.ok(left.length>0);assert.deepEqual(left,right)
  assert.notDeepEqual(createVoxelField({...recipe,relief:1}).mesh('0,0,0'),createVoxelField({...recipe,seed:14528,relief:1}).mesh('0,0,0'))
  assert.throws(()=>voxelRecipe({...recipe,chunks:[3,3,3]}));assert.throws(()=>voxelRecipe({...recipe,materials:['not-real','dry-loam']}))
  console.log('Voxel base triangles',total(a),'shared seam unique vertices/normals',left.length)
})
test('sparse canonical edit proposals, local affected chunk keys, stale and malformed edits denied, exact reopen',()=>{
  const f=createVoxelField(recipe),before=f.snapshot(),p=f.prepare(patch(0,'fill',[3,10,3],1))
  assert.deepEqual(f.snapshot(),before);assert.ok(p.changed>0&&p.keys.length<=2);assert.equal(p.keys.length,2)
  const original=f.mesh('0,1,0'),future=p.mesh('0,1,0');assert.notDeepEqual(original,future)
  const save=p.commit();assert.equal(save.revision,1);assert.ok(save.deltas.length<=33)
  assert.throws(()=>p.commit());assert.throws(()=>f.prepare(patch(0)))
  const reopened=createVoxelField(recipe,JSON.parse(JSON.stringify(save)))
  for(const k of f.keys)assert.deepEqual(f.mesh(k),reopened.mesh(k))
  const after=reopened.prepare(patch(1,'dig',[3,10,3],1)).commit();assert.equal(after.revision,2)
  assert.ok(reopened.sample(3,10,3)[0]<0);assert.throws(()=>createVoxelField({...recipe,seed:14528},save))
  const seam=reopened.prepare(patch(2));assert.equal(seam.keys.length,8);assert.equal(seam.changed,33);assert.throws(()=>createVoxelField(recipe,{...save,deltas:[...save.deltas,save.deltas[0]]}))
  assert.throws(()=>f.prepare(patch(1,'fill',[0,9,8])));assert.throws(()=>f.prepare(patch(1,'fill',[8,9,8],4)))
  assert.throws(()=>createVoxelField(recipe,{...save,revision:0}))
  console.log('Voxel edit',p.changed,'remesh keys',p.keys,'canonical delta',save.deltas.length)
})
test('native mesh registration staging rollback, occupied edit admission and exactly matched PBR material lifetime',()=>{
  const scene=new T.Scene(),pool=surfacePool(),native=new Map();let rejectAfter=0,allowed=true,created=0,removed=0
  const physics={addTerrain(id,v,i){if(rejectAfter&&!--rejectAfter)throw Error('injected stage error');assert.ok(!native.has(id));native.set(id,{v,i});created++},
    removeTerrain(id){assert.ok(native.has(id));native.delete(id);removed++;return true}}
  const world=createVoxelScene({recipe,scene,physics,pool,admitEdit:()=>allowed})
  const initial=world.snapshot(),initialNative=[...native],initialStats=world.stats
  assert.equal(pool.stats.materials,2);assert.equal(pool.stats.textures,6)
  const materials=scene.children[0].children[0].material
  assert.ok(materials.every(m=>m.isMeshStandardMaterial&&m.map&&m.normalMap&&m.roughnessMap))
  for(const mesh of scene.children[0].children){
    assert.ok([...native.values()].some(r=>r.v===mesh.geometry.attributes.position.array&&r.i===mesh.geometry.index.array))
  }
  allowed=false;assert.equal(world.edit(patch(0)).status,'denied')
  assert.deepEqual(world.snapshot(),initial);assert.deepEqual([...native],initialNative)
  allowed=true;rejectAfter=2;assert.throws(()=>world.edit(patch(0)),/injected stage error/)
  assert.deepEqual(world.snapshot(),initial);assert.deepEqual([...native],initialNative)
  rejectAfter=0;const accepted=world.edit(patch(0));assert.equal(accepted.revision,1)
  assert.equal(world.stats.remeshes,accepted.dirty.length);assert.equal(world.stats.chunks,initialStats.chunks)
  assert.equal(native.size,scene.children[0].children.length)
  const saved=world.snapshot();world.dispose();world.dispose();assert.equal(native.size,0);assert.equal(created,removed)
  assert.deepEqual(pool.stats.materials,0);assert.equal(scene.children.length,0)
  const reopen=createVoxelScene({recipe,snapshot:saved,scene,physics,pool,admitEdit:()=>true})
  assert.deepEqual(reopen.snapshot(),saved);reopen.dispose();pool.dispose()
  assert.equal(native.size,0);assert.equal(created,removed)
  console.log('Voxel material/scene',initialStats,'successful local rebuild',accepted)
})
await prepareCharacters()
const datum={step:1,resolution:16,height:()=>0}
function actor(x,y,z){return {x,y,z,r:.36,vx:0,vy:0,vz:0,grounded:false}}
function move(native,body,n=140,dx=.05){for(let i=0;i<n;i++)native.step(body,1/60,{dx,dz:0});return body}
test('actual Rapier KCC and dynamics use same volumetric mesh, walk under overhang, fill wall blocks and dig reopens, Recast consumes native triangles',async()=>{
  const characters=characterWorld(datum,{extent:8,streamedTerrain:true}),rigid=rigidWorld(datum,{extent:8,streamedTerrain:true}),ports=createTerrainPortGroup([characters,rigid])
  const scene=new T.Scene(),world=createVoxelScene({recipe,scene,physics:ports,admitEdit:()=>true})
  try{
    assert.equal(characters.terrainCount,rigid.terrainCount);assert.equal(ports.terrainCount,world.stats.render)
    const under=move(characters,actor(-4,1.05,0),110);assert.ok(under.x>1&&under.y<1.3&&under.grounded,JSON.stringify(under))
    const top=move(characters,actor(-4,6.6,0));assert.ok(top.x>2.5&&top.grounded,JSON.stringify(top))
    rigid.add({id:1,shape:'ball',x:-3,y:9,z:3,r:.3,height:.6,dynamic:true,restitution:0})
    for(let i=0;i<180;i++)rigid.step()
    const ball=rigid.pose(1);assert.ok(rigid.supported(1)&&ball.y>6.35&&ball.y<6.7,JSON.stringify(ball))
    const receipt=world.edit(patch(0));assert.equal(receipt.status,'committed')
    const blocked=move(characters,actor(-4,6.6,0));assert.ok(blocked.x<-.5,JSON.stringify(blocked))
    const changedNav=world.navigationInput();assert.equal(changedNav.revision,1)
    assert.equal(world.edit(patch(1,'dig')).status,'committed')
    const pass=move(characters,actor(-4,6.6,0));assert.ok(pass.x>2.5&&pass.grounded,JSON.stringify(pass))
    const nav=world.navigationInput();assert.equal(nav.revision,2)
    const pathMesh=await createNavigationMesh({...nav,cellSize:.2,cellHeight:.1,snapDistance:.8})
    assert.ok(pathMesh,'actual Recast navmesh')
    try{const path=pathMesh.path({x:-4,y:6.5,z:2.5},{x:3,y:6.5,z:2.5});assert.ok(path?.length>=2,JSON.stringify(path));console.log('Voxel native Recast path',path)}
    finally{pathMesh.dispose()}
    const saved=world.snapshot(),triangles=world.navigationInput(),stats=world.stats
    world.dispose();assert.equal(ports.terrainCount,0)
    const reopened=createVoxelScene({recipe,snapshot:JSON.parse(JSON.stringify(saved)),scene,physics:ports,admitEdit:()=>true})
    try{
      assert.deepEqual(reopened.snapshot(),saved);assert.deepEqual(reopened.navigationInput(),triangles)
      const replay=move(characters,actor(-4,6.6,0));assert.deepEqual(replay,pass)
      console.log('Voxel native actual',JSON.stringify({under,top,ball,blocked,pass,replay,receipt,stats,triangles:triangles.indices.length/3}))
    }finally{reopened.dispose()}
  }finally{world.dispose();ports.dispose();characters.dispose();rigid.dispose()}
})
