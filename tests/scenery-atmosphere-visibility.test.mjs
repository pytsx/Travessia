import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {skyline} from '../games/divina-comedia/src/luminares.js'
import {gameSpec} from '../games/divina-comedia/game.js'
import {atmosphereVisibilityProfile,withAtmosphereVisibility} from '../engine/src/atmosphere-visibility.js'
import {selectScenery,allScenery,staticScenery} from '../engine/src/scenery.js'

const profile=atmosphereVisibilityProfile(gameSpec.visuals.atmosphereProfiles.bridge)
const camera=new T.PerspectiveCamera(50,1.6,.05,170)
const eye=(x,y,z,tx,ty,tz)=>{camera.position.set(x,y,z);camera.lookAt(tx,ty,tz);camera.updateMatrixWorld(true)}
const viewport={width:1200,height:750}
const visibleSnapshot=meshes=>meshes.filter(o=>o.visible).map(o=>({
 count:o.count,matrix:[...o.instanceMatrix.array.slice(0,o.count*16)],colors:[...o.instanceColor.array.slice(0,o.count*3)]
}))
const dirtySnapshot=meshes=>meshes.map(o=>[o.count,o.instanceMatrix.version,o.instanceColor.version,JSON.stringify(o.instanceMatrix.updateRanges),JSON.stringify(o.instanceColor.updateRanges)])
const clearRanges=meshes=>meshes.forEach(o=>{o.instanceMatrix.clearUpdateRanges();o.instanceColor.clearUpdateRanges()})
const fullSnapshot=meshes=>meshes.map(o=>({
 count:o.count,matrix:o.instanceMatrix.array.slice(0,o.count*16),colors:o.instanceColor.array.slice(0,o.count*3),box:o.geometry.boundingBox
}))
const brute=(meshes,all)=>{const frustum=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));return meshes.map((o,k)=>{const mat=new T.Matrix4(),box=new T.Box3(),matrix=[],colors=[];for(let i=0;i<all[k].count;i++){box.copy(all[k].box).applyMatrix4(mat.fromArray(all[k].matrix,i*16).premultiply(o.matrixWorld));if(!frustum.intersectsBox(box))continue;matrix.push(...all[k].matrix.slice(i*16,i*16+16));colors.push(...all[k].colors.slice(i*3,i*3+3))}return{count:matrix.length/16,matrix,colors}})}
test('Portal atmosférico não compacta a Cidadela realmente oculta; ao voltar restaura seleção exata',()=>{
 const scene=new T.Scene();scene.fog=new T.FogExp2(0x788892,.02)
 skyline(scene,{i:0,seed:234890},0x788892,0xf7b478)
 const meshes=scene.children.filter(o=>o.name==='Cidadela')
 assert.equal(meshes.length,2)
 scene.updateMatrixWorld(true);const all=fullSnapshot(meshes)
 eye(-42,5,6,-48,23,-74);selectScenery(scene,camera,viewport)
 assert.deepEqual(visibleSnapshot(meshes),brute(meshes,all));clearRanges(meshes)
 const initial=dirtySnapshot(meshes)
 let calls=0,old=T.Frustum.prototype.intersectsBox
 T.Frustum.prototype.intersectsBox=function(...args){calls++;return old.apply(this,args)}
 try{
   withAtmosphereVisibility(scene,profile,1,()=>{
     assert.ok(meshes.every(o=>!o.visible))
     eye(39,10,7,38,22,-74);selectScenery(scene,camera,viewport)
     eye(0,8,5,0,30,-74);selectScenery(scene,camera,viewport)
     assert.deepEqual(visibleSnapshot(meshes),[])
   })
 }finally{T.Frustum.prototype.intersectsBox=old}
 const hidden=dirtySnapshot(meshes)
 console.log('Cidadela oculta',JSON.stringify({total:all.reduce((s,a)=>s+a.count,0),calls,initial,hidden}))
 assert.equal(calls,0);assert.deepEqual(hidden,initial)
 assert.ok(meshes.every(o=>o.visible))
 selectScenery(scene,camera,viewport)
 assert.deepEqual(visibleSnapshot(meshes),brute(meshes,all))
 // Full cubemap restore still works even when a temporarily hidden root is
 // omitted from frustum selection; preserving allScenery's existing contract.
 withAtmosphereVisibility(scene,profile,1,()=>{allScenery(scene);assert.deepEqual(fullSnapshot(meshes),all)})
 assert.deepEqual(visibleSnapshot(meshes),all.map(o=>({count:o.count,matrix:[...o.matrix],colors:[...o.colors]})))
 selectScenery(scene,camera,viewport)
 assert.deepEqual(visibleSnapshot(meshes),brute(meshes,all))
})

test('Lote oculto na sombra conserva seleção explícita e ranges pendentes',()=>{
 const scene=new T.Scene(),root=new T.Group(),mesh=new T.InstancedMesh(new T.BoxGeometry(1,1,1),new T.MeshBasicMaterial(),4);mesh.castShadow=true
 scene.add(root);root.add(mesh);const matrix=new T.Matrix4(),color=new T.Color()
 for(let i=0;i<4;i++){mesh.setMatrixAt(i,matrix.makeTranslation(i*15,0,-10));mesh.setColorAt(i,color.setRGB(i/4,0,1))}
 staticScenery(scene,root,{immutableColors:true})
 const all=fullSnapshot([mesh]);eye(30,0,0,30,0,-10);selectScenery(scene,camera,viewport)
 assert.deepEqual(visibleSnapshot([mesh]),brute([mesh],all));assert.ok(mesh.instanceMatrix.updateRanges.length>0);assert.ok(mesh.instanceColor.updateRanges.length>0);const before=dirtySnapshot([mesh])
 root.visible=false;eye(0,0,0,0,0,-10);selectScenery(scene,camera,viewport)
 assert.deepEqual(dirtySnapshot([mesh]),before)
 // Shadow scheduler is allowed to explicitly compact these same buffers.
 const frustum=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
 mesh.userData.shadowCull(frustum)
 root.visible=true
 assert.deepEqual(visibleSnapshot([mesh]),brute([mesh],all))
 const pending=dirtySnapshot([mesh]);selectScenery(scene,camera,viewport)
 assert.deepEqual(dirtySnapshot([mesh]),pending)
 allScenery(scene);assert.deepEqual(fullSnapshot([mesh]),all)
})