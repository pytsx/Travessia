import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {terrainGrid,finishSteps} from '@travessia/engine'
import {terrainSurfaceSteps,terrainBlendMaterial} from '@travessia/engine/graphics'
import {blank,validate,makeWorld,studioSpec} from '../studio/world.js'
import {environmentDefaults,environmentValues,createOutdoorEnvironment} from '../studio/environment.js'
test('shared terrain follows authoritative height grid, UV, mutable mask port, resource ownership',()=>{
 const field=terrainGrid(32,128,(x,z)=>Math.sin(x*.5)*Math.cos(z*.3)),maskAt=(x,z,y,out)=>{out[0]=Math.max(0,1-y);out[1]=1;out[2]=.9}
 const g=finishSteps(terrainSurfaceSteps({field,extent:32,uvScale:4,maskAt}))
 const p=g.attributes.position,uv=g.attributes.uv,color=g.attributes.color
 assert.equal(p.count,129**2)
 for(let k=0;k<p.count;k++){assert.equal(p.getY(k),field.heights[k]);assert.equal(uv.getX(k),p.getX(k)/4);assert.equal(uv.getY(k),p.getZ(k)/4);assert.equal(color.getY(k),1)}
 const plain=finishSteps(terrainSurfaceSteps({field,extent:32,uvScale:4,maskAt,obstacles:[{x:0,z:0,r:1}]}))
 assert.ok(plain.attributes.color.getZ(64*129+64)<color.getZ(64*129+64))
 assert.deepEqual(plain.index.array,g.index.array)
 assert.throws(()=>finishSteps(terrainSurfaceSteps({field,extent:32,uvScale:0,maskAt})),/Invalid terrain surface/)
 const tile=new T.Texture(),rock=new T.Texture(),trail=new T.Texture(),m=terrainBlendMaterial({tile,rock,trail,bumpScale:.055})
 const shader={uniforms:{},fragmentShader:T.ShaderLib.phong.fragmentShader}
 m.onBeforeCompile(shader)
 assert.equal(m.map,tile);assert.equal(m.bumpMap,tile);assert.equal(shader.uniforms.rockTex.value,rock);assert.equal(shader.uniforms.trailTex.value,trail)
 assert.ok(shader.fragmentShader.includes('textureLod(rockTex'));assert.ok(shader.fragmentShader.includes('dFdx(sampledDiffuseColor.r)'))
 assert.throws(()=>terrainBlendMaterial({tile,rock,trail,bumpScale:-1}),/Invalid terrain texture material/)
 g.dispose();plain.dispose();m.dispose();tile.dispose();rock.dispose();trail.dispose()
})
test('Studio surface options are strictly authored, old #163 documents preserved, same collision grid',()=>{
 const legacy={...blank(),environment:{mode:'outdoor',weather:'clear',hour:10,ground:0x657949,hdr:false}}
 assert.deepEqual(validate(legacy),legacy);assert.equal(environmentValues(legacy).surface,'plain');assert.equal(environmentValues(legacy).surfaceFinish,'legacy')
 const doc={...legacy,environment:{...environmentDefaults,mode:'outdoor',surface:'forest',surfaceScale:3,surfaceBump:.11}}
 assert.deepEqual(validate(JSON.parse(JSON.stringify(doc))),doc)
 for(const bad of [{surface:'private'},{surfaceScale:0},{surfaceScale:13},{surfaceBump:-.1},{surfaceBump:1},{surfaceFinish:'private'}])
   assert.throws(()=>validate({...doc,environment:{...doc.environment,...bad}}),/Ambiente inválido/)
 const mapped={...doc,environment:{...doc.environment,surfaceFinish:'mapped'}}
 assert.deepEqual(validate(JSON.parse(JSON.stringify(mapped))),mapped)
 assert.deepEqual(makeWorld(mapped).field.heights,makeWorld(doc).field.heights)
 assert.deepEqual(makeWorld(doc).field.heights,makeWorld(legacy).field.heights)
 const textures={forest:new T.Texture(),rocky:new T.Texture(),moss:new T.Texture()}
 const scene=new T.Scene(),env=createOutdoorEnvironment(scene,studioSpec,doc,textures)
 assert.equal(env.material.type,'MeshPhongMaterial');assert.equal(env.material.map,textures.forest);assert.equal(env.material.bumpScale,.11)
 let disposed=0;textures.forest.addEventListener('dispose',()=>disposed++)
 env.dispose();assert.equal(disposed,0,'shared texture pack stays available to undo')
 Object.values(textures).forEach(t=>t.dispose())
})
