import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {configureSceneAtmosphere,atmosphereVisibilityProfile,withAtmosphereVisibility} from '@travessia/engine/graphics'
import {bindLayeredAtmosphere} from '../../../engine/src/layered-fog.js'
import {skyline} from '../src/luminares.js'

test('the distant citadel is instanced world geometry, not a fog-independent horizon overlay',()=>{
  const scene=new T.Scene()
  configureSceneAtmosphere(scene,{color:0x223e49,density:.024,layer:{height:40}})
  const bridgeBackdrop=new T.Group();bridgeBackdrop.position.z=-70;scene.add(bridgeBackdrop)
  for(const parent of [scene,bridgeBackdrop]){
    skyline(parent,{i:0,seed:234890},0x223e49,0xff6f1c)
    const city=parent.children.filter(o=>o.name==='Cidadela')
    assert.equal(city.length,2)
    for(const mesh of city){
      assert.ok(mesh.isInstancedMesh&&mesh.count>0&&mesh.material.fog)
      bindLayeredAtmosphere(scene,mesh.material)
      const shader={vertexShader:T.ShaderLib.basic.vertexShader,fragmentShader:T.ShaderLib.basic.fragmentShader,uniforms:{}}
      mesh.material.onBeforeCompile(shader)
      assert.match(shader.vertexShader,/vColor.xyz=mix\(vColor.xyz,mist,fogAmount\)/)
      assert.match(shader.vertexShader,/layerFogWorld=transpose/)
      assert.match(shader.fragmentShader,/layeredFogFactor\(layerFogWorld,cameraPosition,vFogDepth\)/)
      assert.match(shader.fragmentShader,/#include <fog_fragment>/)
      assert.ok(shader.uniforms.layerFogShape)
    }
  }
  const city=[];scene.traverse(mesh=>{if(mesh.name==='Cidadela')city.push(mesh)})
  const opaque=atmosphereVisibilityProfile({distance:4.5,color:0x989693,horizon:1,layer:{near:.35,height:2.8,far:9.5}})
  withAtmosphereVisibility(scene,opaque,1,()=>assert.ok(city.every(mesh=>!mesh.visible)))
  assert.ok(city.every(mesh=>mesh.visible))
  for(const i of [3,6,7]){const group=new T.Group();skyline(group,{i,seed:234890},0,0);assert.equal(group.children.length,0)}
})
