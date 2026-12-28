import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {createHash} from 'node:crypto'
import {deriveVoxelOpticalMixStudy,createVoxelMaterialTransitionStudy} from '../engine/src/pbr-material-transition.js'
import {bakeSelvaVoxelProof} from '../games/divina-comedia/src/selva-voxel-source.js'
import {createVoxelScene,createVoxelField} from '../engine/src/voxel-world.js'
import {characterWorld,prepareCharacters} from '../engine/src/character-controller.js'
import {surfacePool} from '../engine/src/pbr-surfaces.js'
await prepareCharacters()
const hash=a=>createHash('sha256').update(Buffer.from(a.buffer,a.byteOffset,a.byteLength)).digest('hex')
test('two triangles share an exact area-weighted edge; unrelated discontinuous normals fail closed',()=>{
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute([0,0,0, 1,0,0, 0,0,1, 1,0,0, 0,0,0, 0,0,-2],3));g.setAttribute('normal',new T.Float32BufferAttribute(Array.from({length:6},()=>[0,1,0]).flat(),3));g.setAttribute('uv',new T.Float32BufferAttribute(new Array(12).fill(0),2));g.setIndex([0,1,2,3,4,5]);g.addGroup(0,3,0);g.addGroup(3,3,1)
 const a=new T.MeshBasicMaterial(),b=new T.MeshBasicMaterial(),m=new T.Mesh(g,[a,b]),receipt=deriveVoxelOpticalMixStudy([m]);assert.equal(receipt.stats.mixedPositions,2);assert.equal(receipt.arrays[0][0],receipt.arrays[0][4]);assert.equal(receipt.arrays[0][1],receipt.arrays[0][3]);assert.ok(Math.abs(receipt.arrays[0][0]-2/3)<1e-7);assert.equal(receipt.arrays[0][2],0);assert.equal(receipt.arrays[0][5],1)
 g.attributes.normal.setXYZ(4,1,0,0);assert.throws(()=>deriveVoxelOpticalMixStudy([m]),/Discontinuous/);assert.ok(!g.hasAttribute('voxelOpticalMix'));g.dispose();a.dispose();b.dispose()
})
test('actual fine SDF volume: continuous optical area weights, unchanged native categorical material groups and full PBR maps',()=>{
 const proof=bakeSelvaVoxelProof({fine:true,natural:true}),scene=new T.Scene(),kcc=characterWorld({height:()=>0,step:1,resolution:24},{extent:6,splitSupport:true,streamedTerrain:true,terrainOcclusion:true}),native=new Map(),pool=surfacePool()
 const physics={addTerrain(id,v,i){kcc.addTerrain(id,v,i);native.set(id,{v,i})},removeTerrain(id){native.delete(id);return kcc.removeTerrain(id)}}
 const w=createVoxelScene({recipe:proof.recipe,scene,physics,pool,admitEdit:()=>true}),group=scene.getObjectByName('VoxelWorld')
 const edit=w.edit({revision:0,mode:'dig',center:w.lattice(0,3,3),radius:2,material:1,workBudget:1e6});assert.equal(edit.status,'committed');assert.equal(edit.changed,109)
 const meshes=[...group.children],sources=meshes.map(m=>m.material),snapshot=w.snapshot(),shape=()=>meshes.map(m=>[hash(m.geometry.attributes.position.array),hash(m.geometry.attributes.normal.array),hash(m.geometry.attributes.uv.array),hash(m.geometry.index.array),m.geometry.groups]),geometry=shape(),poolBefore=pool.stats
 const walk=()=>{const p={x:0,y:3.6,z:0,r:.36,vx:0,vy:0,vz:0,grounded:false};for(let i=0;i<65;i++)kcc.step(p,1/60,{dx:0,dz:-.03});return p},route=walk();assert.ok(route.grounded)
 const data=deriveVoxelOpticalMixStudy(meshes);assert.ok(data.stats.mixedPositions>0&&data.stats.pureA>0&&data.stats.pureB>0&&data.stats.mixedTriangles/data.stats.triangles<.2,JSON.stringify(data.stats));assert.equal(data.stats.pureA+data.stats.pureB+data.stats.mixedTriangles,data.stats.triangles)
 // Check exact equal weights for every shared position, across triangle
 // and chunk duplicates, pure group vertices untouched. No physical map.
 const seen=new Map();let shared=0
 meshes.forEach((m,i)=>{const p=m.geometry.attributes.position,weights=data.arrays[i];for(let j=0;j<p.count;j++){const k=`${p.getX(j)},${p.getY(j)},${p.getZ(j)}`,v=weights[j];assert.ok(v>=0&&v<=1);if(seen.has(k)){assert.equal(seen.get(k),v);shared++}else seen.set(k,v)}})
 assert.ok(shared>0);assert.equal(seen.size,data.stats.positions)
 const mapRefs=new Set(sources.flatMap(a=>a.flatMap(m=>[m.map,m.normalMap,m.roughnessMap])));assert.equal(mapRefs.size,6);let mapsDisposed=0,cloneDisposed=0;for(const t of mapRefs)t.addEventListener('dispose',()=>mapsDisposed++)
 const lease=createVoxelMaterialTransitionStudy(meshes)
 try{
  assert.ok(meshes.every((m,i)=>m.material===sources[i]&&!m.geometry.hasAttribute('voxelOpticalMix')))
  assert.equal(lease.stats.declaredMixedTaps,6);assert.equal(lease.stats.extraTextures,0);lease.setEnabled(true)
  const mat=meshes[0].material[0];mat.addEventListener('dispose',()=>cloneDisposed++);assert.ok(meshes.every(m=>m.material[0]===mat&&m.material[1]===mat));assert.notEqual(mat,sources[0][0]);assert.equal(mat.map,sources[0][0].map);assert.equal(mat.normalMap,sources[0][0].normalMap)
  const shader={uniforms:T.UniformsUtils.clone(T.ShaderLib.standard.uniforms),vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader};mat.onBeforeCompile(shader)
  assert.equal(shader.uniforms.voxelColorMapB.value,sources[0][1].map);assert.equal(shader.uniforms.voxelNormalMapB.value,sources[0][1].normalMap);assert.equal(shader.uniforms.voxelOrmMapB.value,sources[0][1].roughnessMap);assert.deepEqual(shader.uniforms.voxelNormalScaleB.value,sources[0][1].normalScale)
  assert.match(shader.fragmentShader,/getTangentFrame\(-vViewPosition,normal,vVoxelNormalUvB\)/);assert.match(shader.fragmentShader,/normalize\(mix\(voxelNormalA,voxelNormalB,voxelMixWeight\)\)/);assert.match(shader.fragmentShader,/roughness\*voxelOrm.g/);assert.match(shader.fragmentShader,/metalness\*voxelOrm.b/)
  const attrs=meshes.map(m=>m.geometry.getAttribute('voxelOpticalMix'));assert.equal(attrs.reduce((n,a)=>n+a.array.byteLength,0),data.stats.extraAttributeBytes)
  assert.deepEqual(shape(),geometry);assert.deepEqual(w.snapshot(),snapshot);assert.deepEqual(walk(),route);assert.deepEqual(pool.stats,poolBefore);for(const m of meshes)assert.ok([...native.values()].some(r=>r.v===m.geometry.attributes.position.array&&r.i===m.geometry.index.array))
  // Reopen deterministic physical recipe: same native field/arrays, optical
  // weight is not part of sparse save. Real material work ledger untouched.
  const reopened=createVoxelField(proof.recipe,JSON.parse(JSON.stringify(snapshot)));assert.deepEqual(reopened.snapshot(),snapshot)
  lease.setEnabled(false);assert.ok(meshes.every((m,i)=>m.material===sources[i]));lease.setEnabled(true);assert.ok(meshes.every((m,i)=>m.geometry.getAttribute('voxelOpticalMix')===attrs[i]));lease.dispose();assert.ok(meshes.every((m,i)=>m.material===sources[i]));assert.equal(cloneDisposed,1);assert.equal(mapsDisposed,0);assert.deepEqual(pool.stats,poolBefore)
  console.log('Actual SDF optical categorical transition CPU',JSON.stringify({stats:data.stats,shared,edit,pool:poolBefore,route,declaredTaps:6,baselineDeclaredTaps:4,physics:'identical',shader:'static-patch only'}))
 }finally{lease.dispose();w.dispose();kcc.dispose();pool.dispose()}
 assert.equal(mapsDisposed,6)
})
