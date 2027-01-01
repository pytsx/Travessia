import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import * as T from 'three'
import {Game} from '../games/divina-comedia/src/jogo.js'
import {fresh} from '../games/divina-comedia/src/memoria.js'
import {soilSteps} from '../games/divina-comedia/src/paisagem.js'
import {authoredRegionLighting} from '../games/divina-comedia/src/regional-lighting.js'
import {campaignWaterBedOptics} from '../games/divina-comedia/src/water-presentation.js'
import {waterBedLight} from '../engine/src/water-bed-light.js'
import {sceneLighting} from '../engine/src/pipeline.js'
import {atmosphereDome,dispose} from '../engine/src/graphics.js'
import {pointLightVolumes} from '../engine/src/lighting.js'
import {finishSteps} from '../engine/src/index.js'

const pointLoop='#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )'
const compile=material=>{
 const lib=material.isMeshPhongMaterial?T.ShaderLib.phong:T.ShaderLib.standard
 const shader={uniforms:T.UniformsUtils.clone(lib.uniforms),vertexShader:lib.vertexShader,fragmentShader:lib.fragmentShader}
 material.onBeforeCompile(shader,{capabilities:{maxTextures:16}})
 return shader
}
const camera=(x,z)=>{const c=new T.PerspectiveCamera(100,1.6,.1,400);c.position.set(x,70,z);c.lookAt(0,0,0);c.updateMatrixWorld();return c}
const signature=geometry=>createHash('sha256').update(JSON.stringify({groups:geometry.groups,range:geometry.drawRange})).update(Buffer.from(geometry.index.array.buffer,geometry.index.array.byteOffset,geometry.drawRange.count*geometry.index.array.BYTES_PER_ELEMENT)).digest('hex')
function verifyOutside(mesh,volumes){
 const geo=mesh.geometry,p=geo.attributes.position,box=new T.Box3(),v=new T.Vector3()
 const group=geo.groups.find(g=>g.materialIndex===1)
 assert.ok(group&&group.count>0,'outside points selected')
 for(let i=group.start;i<group.start+group.count;i+=3){
  box.makeEmpty()
  for(let j=0;j<3;j++)box.expandByPoint(v.fromBufferAttribute(p,geo.index.getX(i+j)))
  assert.equal(volumes.intersectsBox(box),false,'outside triangle cannot meet point light')
 }
}
for(let chapter=0;chapter<8;chapter++)test('native campaign terrain point-loop composition chapter '+chapter,()=>{
 const before=globalThis.location
 globalThis.location={search:'?matter=2&relations=1&proceduralTerrain=1'}
 const g=new Game({...fresh('Terrain point-light composition'),origin:'fire',chapter,seeds:{0:234890,[chapter]:234890+chapter}})
 const scene=new T.Scene(),tile=new T.Texture()
 const sky=atmosphereDome(scene,{clouds:new T.Data3DTexture(),pole:0x071321,horizon:0x426679,glow:0xa5dfff,cloudDark:0x061120,cloudLight:0x50879b,starDir:[-.35,.55,-1]})
 const lighting=sceneLighting(scene,authoredRegionLighting(chapter,{campaign:true}),{sky,quality:0})
 lighting.applyWeather(g.climate.state)
 const light=new T.PointLight(0xff6611,10,14,2);light.position.set(0,5,0);scene.add(light)
 const volumes=pointLightVolumes(scene);volumes.update()
 const a={tex:{tiles:Array(7).fill(tile)},mesh(scene,geo,material){const m=new T.Mesh(geo,material);scene.add(m);return m}}
 try{
  const bed=waterBedLight(campaignWaterBedOptics(chapter),sky.uniforms)
  const view=finishSteps(soilSteps(scene,a,g,volumes,0,bed))
  const mesh=scene.children.find(o=>o.isMesh&&Array.isArray(o.material))
  const [inside,outside]=mesh.material
  lighting.rig.bindMaterial(inside);lighting.rig.bindMaterial(outside)
  const A=compile(inside),B=compile(outside)
  assert.equal(A.vertexShader,B.vertexShader)
  assert.match(A.fragmentShader,/getPointLightInfo\( pointLight, geometryPosition, directLight \);/)
  assert.ok(A.fragmentShader.includes(pointLoop),'point-lit branch retains loop')
  assert.ok(B.fragmentShader===A.fragmentShader.replace(pointLoop,'#if 0'),'only the point-light branch is removed')
  assert.equal(B.uniforms.solarDepth.value,A.uniforms.solarDepth.value)
  assert.equal(B.uniforms.terrainWetness,A.uniforms.terrainWetness)
  assert.equal(B.uniforms.bedLightOptics,A.uniforms.bedLightOptics)
  assert.equal(!!B.uniforms.bedLightOptics,!!bed)
  assert.equal(B.uniforms.layerFogShape,A.uniforms.layerFogShape)
  assert.equal(inside.map,outside.map);assert.equal(inside.normalMap,outside.normalMap)
  assert.equal(inside.map.colorSpace,T.SRGBColorSpace);assert.equal(inside.normalMap.colorSpace,T.NoColorSpace)
  const main=camera(0,25),mirror=camera(45,-45);view(main)
  assert.ok(mesh.geometry.groups.some(g=>g.materialIndex===0))
  verifyOutside(mesh,volumes)
  const original=signature(mesh.geometry)
  const reflected=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(mirror.projectionMatrix,mirror.matrixWorldInverse))
  const restore=mesh.userData.mirrorSectors(reflected)
  try{verifyOutside(mesh,volumes)}finally{restore()}
  assert.equal(signature(mesh.geometry),original,'restore exact main classification')
 }finally{lighting.rig.dispose();dispose(scene,new Set([tile]));tile.dispose();g.disposeForestVisit();g.disposeMotion();globalThis.location=before}
})
