import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {configureSceneAtmosphere,updateSceneAtmosphere,renderSceneAtmosphere,sceneAtmosphereDensity} from '../engine/src/atmosphere-runtime.js'
import {layerFogUniforms,usesAngularAirlight} from '../engine/src/layered-fog.js'
const optics={height:16,dryHeight:8,frequency:.05,variation:.1,optics:'column-v1'}
const baseline={color:0x8899bb,density:.025,layer:optics,hdrFogComposition:'display'}
function snapshot(scene){
 const native={color:scene.fog.color.toArray(),density:scene.fog.density,near:scene.fog.near,far:scene.fog.far,optics:usesAngularAirlight(scene)}
 return {native,scoped:renderSceneAtmosphere(scene,()=>({
  density:sceneAtmosphereDensity(scene),color:scene.fog.color.toArray(),
  layer:Object.fromEntries(Object.entries(layerFogUniforms).map(([key,u])=>[key,u.value.toArray()]))
 }))}
}
const initial=()=>{const scene=new T.Scene();configureSceneAtmosphere(scene,baseline);updateSceneAtmosphere(scene,{fogAmount:.3,heightOrigin:2,time:8,worldOffset:[7,0,-3]});return scene}
test('invalid replacement of scene fog/layer must not replace its current native fog or optical state',()=>{
 const scene=initial(),fog=scene.fog,expected=snapshot(scene),empty=new T.Scene()
 const bad={color:0xff0000,near:1,far:50,layer:{...optics,height:0}}
 assert.throws(()=>configureSceneAtmosphere(scene,bad),/layer policy/)
 assert.equal(scene.fog,fog)
 assert.deepEqual(snapshot(scene),expected)
 assert.throws(()=>configureSceneAtmosphere(empty,bad),/layer policy/)
 assert.equal(empty.fog,null)
 const next={color:0x334455,near:2,far:50,layer:{...optics,optics:'legacy-v1'}}
 const control=new T.Scene();configureSceneAtmosphere(control,next)
 configureSceneAtmosphere(scene,next)
 assert.deepEqual(snapshot(scene),snapshot(control))
})
test('invalid field offset cannot commit color, density, time or fog amount; valid retry matches clean native scene',()=>{
 const scene=initial(),control=initial(),fog=scene.fog,expected=snapshot(scene)
 const good={color:0x446611,density:.04,fogAmount:.7,heightOrigin:4,time:90,worldOffset:[10,2,3]}
 assert.throws(()=>updateSceneAtmosphere(scene,{...good,worldOffset:[10,NaN,3]}),/world offset/)
 assert.equal(scene.fog,fog)
 assert.deepEqual(snapshot(scene),expected)
 updateSceneAtmosphere(scene,good)
 updateSceneAtmosphere(control,good)
 assert.equal(scene.fog,fog)
 assert.deepEqual(snapshot(scene),snapshot(control))
})
test('invalid density or linear near/far must reject before changing fog color',()=>{
 const exp=initial(),before=snapshot(exp)
 assert.throws(()=>updateSceneAtmosphere(exp,{color:0xff2200,density:NaN}),/density/)
 assert.deepEqual(snapshot(exp),before)
 const linear=new T.Scene();configureSceneAtmosphere(linear,{color:0x88aacc,near:2,far:50,layer:{...optics,optics:'legacy-v1'}})
 const old=snapshot(linear)
 assert.throws(()=>updateSceneAtmosphere(linear,{color:0x000001,near:100,far:50}),/range/)
 assert.deepEqual(snapshot(linear),old)
 updateSceneAtmosphere(linear,{color:0xaabbcc,near:3,far:80})
 assert.equal(linear.fog.near,3);assert.equal(linear.fog.far,80);assert.equal(linear.fog.color.getHex(),0xaabbcc)
})
test('valid native-only and layered observations retain original optional field semantics and render scope',()=>{
 const scene=initial(),before=snapshot(scene)
 updateSceneAtmosphere(scene,{heightOrigin:NaN,time:Infinity})
 assert.deepEqual(snapshot(scene),before,'legacy invalid optional clock ignored')
 const plain=new T.Scene();configureSceneAtmosphere(plain,{color:0x555555,density:.03})
 updateSceneAtmosphere(plain,{color:0x777777,density:.05,worldOffset:[NaN]})
 assert.equal(plain.fog.density,.05);assert.equal(plain.fog.color.getHex(),0x777777)
 const fog=scene.fog
 updateSceneAtmosphere(scene,{color:new T.Color(0x223344),density:.06,worldOffset:new Float32Array([1,2,3])})
 assert.equal(scene.fog,fog);assert.equal(scene.fog.density,.06);assert.equal(scene.fog.color.getHex(),0x223344)
 const after=snapshot(scene)
 assert.notDeepEqual(after,before)
 assert.deepEqual(after.scoped.layer.layerFogOffset,[1,2,3])
})
