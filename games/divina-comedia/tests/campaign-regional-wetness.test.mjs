import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
import {prepareCampaignLink} from '../src/campaign-bridge-state.js'
import {soilSteps,regionalTerrainMoistureBinding,continuationFor} from '../src/paisagem.js'
import {extent} from '../src/relevo.js'
import {finishSteps} from '@travessia/engine'
import {dispose} from '@travessia/engine/graphics'
const data=()=>({...fresh('Solo regional'),origin:'fire',seeds:{0:1024,1:1025}})
function renderSoil(g){
 const scene=new T.Scene(),placeholder=new T.Texture(),a={tex:{tiles:Array(7).fill(placeholder)},mesh(scene,geo,material){const m=new T.Mesh(geo,material);scene.add(m);return m}}
 const draw=finishSteps(soilSteps(scene,a,g,{intersectsBox:()=>false},0))
 const native=scene.children[0],cam=new T.PerspectiveCamera(64,1.6,.05,280);cam.position.set(0,8,12);cam.lookAt(0,0,0);cam.updateMatrixWorld()
 const shader=m=>{const s={uniforms:{},vertexShader:'#include <begin_vertex>',fragmentShader:'#include <map_fragment>\n#include <color_fragment>\n#include <roughnessmap_fragment>\n#include <normal_fragment_maps>'};m.onBeforeCompile(s);return s}
 const lit=shader(native.material[0]),outside=shader(native.material[1]),continuations=scene.children.filter(o=>o.name==='Visual river bank continuation')
 assert.equal(continuations.length,2)
 const grid=lit.uniforms.terrainMoistureGrid?.value,tr=lit.uniforms.terrainMoistureTransform?.value
 if(grid){
  assert.equal(outside.uniforms.terrainMoistureGrid.value,grid)
  for(const mesh of continuations){
   assert.equal(shader(mesh.material).uniforms.terrainMoistureGrid.value,grid)
   const p=mesh.geometry.attributes.position,uv=mesh.geometry.attributes.uv
   // Existing continuation extrapolates float32 edge UV over 60m;
   // measured maximum positional roundoff <0.16mm, not a seam.
   for(const i of [0,1,p.count-1]){assert.ok(Math.abs(uv.getX(i)*5-p.getX(i))<.00025);assert.ok(Math.abs(uv.getY(i)*5-p.getZ(i))<.00025)}
  }
 }
 const view=()=>draw(cam)
 const cell=(x,z)=>{const px=Math.floor((x/5*tr.x+tr.z)*grid.image.width),pz=Math.floor((z/5*tr.y+tr.w)*grid.image.height);return grid.image.data[pz*grid.image.width+px]/255}
 return {view,grid,tr,lit,cell,dispose(){dispose(scene,new Set([placeholder]));placeholder.dispose()}}
}
const run=(g,n)=>{for(let i=0;i<n;i++)g.tick(1/60)}
test('actual normal soil, both point-light variants and continuation share one region-projected physical texture; save/reopen exact',()=>{
 const g=new Game(data());let view,copy,copyView
 try{
  g.mode='play';g.time=205;g.climate.update(205,g.p.x,g.p.z,205);run(g,120)
  view=renderSoil(g);view.view()
  const {grid,lit}=view
  assert.ok(grid?.isDataTexture);assert.equal(lit.uniforms.terrainMoistureEnabled.value,1)
  const source=g.materialRegion.coordinator.moisture
  const points=[[-5,45],[5,5]]
  for(const [x,z]of points)assert.ok(Math.abs(view.cell(x,z)-source.moistureAt(x,z))<.0021)
  assert.ok(view.cell(...points[0])>view.cell(...points[1])+.15)
  const before=grid.image.data.slice(),v=grid.version,physical=source.checkpoint()
  // Contradictory scalar presentation clock must not paint all regional soil.
  g.environment.update(30,1);for(let i=0;i<15;i++)view.view()
  assert.deepEqual(grid.image.data,before);assert.equal(grid.version,v);assert.deepEqual(source.checkpoint(),physical)
  g.save();copy=new Game(structuredClone(g.data));copyView=renderSoil(copy);copyView.view()
  assert.deepEqual(copyView.grid.image.data,before)
  console.log('actual normal regional soil texture',grid.image.width,grid.image.height,grid.image.data.byteLength,'wet/dry',points.map(p=>view.cell(...p)))
 }finally{copyView?.dispose();copy?.disposeMotion();view?.dispose();g.disposeMotion()}
})
test('actual prepared source and destination scene bindings rebind on bridge activation without switching local coordinate frame',()=>{
 const g=new Game(data());let next,sourceView,destView
 try{
  g.mode='play';g.time=205;g.climate.update(205,g.p.x,g.p.z,205);run(g,120)
  sourceView=renderSoil(g);sourceView.view()
  const originalRegion=g.materialRegion
  next=prepareCampaignLink(g).next;destView=renderSoil(next);destView.view()
  const sourceTransform=sourceView.tr.clone(),destTransform=destView.tr.clone()
  assert.notEqual(originalRegion.coordinator,next.materialRegion.coordinator)
  const sourceIdentity=sourceView.grid,destIdentity=destView.grid
  // Same actual activation and owner rebind used by the bridge session.
  next.climate.update(0,0,0,g.climate.fieldTime)
  g.materialState.activate([originalRegion,next.materialRegion],[{minX:-30,maxX:30,minZ:-188,maxZ:-72}])
  const t=g.climate.fieldTime+.25
  g.climate.update(t,0,0,t);next.climate.update(.25,0,0,t);g.materialState.step()
  sourceView.view();destView.view()
  assert.equal(next.materialRegion.coordinator,originalRegion.coordinator)
  const store=g.materialState.moisture
  assert.ok(Math.abs(sourceView.cell(5,5)-store.moistureAt(5,5))<.0021)
  assert.ok(Math.abs(destView.cell(5,5)-store.moistureAt(5,-255))<.0021)
  // A halo beyond the source terrain still reads the real active corridor.
  const haloZ=-75
  assert.ok(store.moistureAt(5,haloZ)!==undefined)
  assert.ok(Math.abs(sourceView.cell(5,haloZ)-store.moistureAt(5,haloZ))<.0021)
  g.materialRegion=next.materialRegion;g.materialState.activate([next.materialRegion])
  next.climate.update(.5,0,0,t+.25);g.materialState.step()
  sourceView.view();destView.view()
  assert.equal(sourceView.grid,sourceIdentity);assert.equal(destView.grid,destIdentity)
  assert.deepEqual(sourceView.tr,sourceTransform);assert.deepEqual(destView.tr,destTransform)
  assert.ok(Math.abs(sourceView.cell(5,5)-.12)<.0021)
  assert.ok(Math.abs(destView.cell(5,5)-store.moistureAt(5,-255))<.0021)
 }finally{destView?.dispose();next?.disposeMotion();sourceView?.dispose();g.disposeMotion()}
})
test('all eight normal authored regions opt in; free play and invalid optional state retain original terrain shader',()=>{
 for(let i=0;i<8;i++){
  const g=new Game({...data(),chapter:i,seeds:{0:41,[i]:41+i}})
  try{assert.ok(regionalTerrainMoistureBinding(g,{extent,continuation:continuationFor(g)}),i)}finally{g.disposeMotion()}
 }
 for(const d of [{...data(),free:true},{...data(),regionalMaterialState:{version:999}}]){
  const g=new Game(d);let view
  try{
   assert.equal(regionalTerrainMoistureBinding(g,{extent,continuation:continuationFor(g)}),null)
   view=renderSoil(g);g.environment.update(2,1);view.view()
   assert.equal(view.grid,undefined);assert.equal(view.lit.uniforms.terrainWetness.value,g.environment.wet)
  }finally{view?.dispose();g.disposeMotion()}
 }
})
