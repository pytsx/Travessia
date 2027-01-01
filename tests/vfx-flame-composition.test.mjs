import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {Scene} from 'three'
import {createVfxFlames} from '../engine/src/vfx-ambient.js'
const dimensions={width:.5,height:.6,baseOffset:.06}
const shaderHash=m=>createHash('sha256').update(m.vertexShader+'\0'+m.fragmentShader).digest('hex')
const legacy=[
 [{},'067b5fd31890afcbca0c320df54ab5048c3f0369bb22312879f2bdb2825dc4f4'],
 [{sourceGain:true},'aae923f1d104b0fdb12aed83641269d7a432a0cf2a0486dca13bb8a4cbfdf94f'],
 [{dimensions},'9d1155a12871008b4d02f18c9658fde84cd518314738575eb053fd49d75dba6c'],
]
test('the three existing flame shader paths remain byte-identical',()=>{
 const scene=new Scene()
 for(const [options,want] of legacy){
  const f=createVfxFlames(scene,[{x:1,y:2,z:3}],0xff6f1c,options)
  try{assert.equal(shaderHash(f.mesh.material),want)}finally{f.dispose()}
 }
 assert.equal(scene.children.length,0)
})
test('bounded dimensions and source weather gain both participate once in the same native flame alpha',()=>{
 const scene=new Scene(),one={x:1,y:2,z:3},two={x:7,y:8,z:9},fires=[one,two]
 const f=createVfxFlames(scene,fires,0xff6f1c,{dimensions,sourceGain:true})
 try{
  const {mesh}=f,m=mesh.material,gain=mesh.geometry.getAttribute('flameSourceGain')
  const state=()=>m.fragmentShader.match(/gl_FragColor=vec4\([^;]+;/)?.[0]
  assert.equal(scene.children.length,1);assert.ok(mesh.isInstancedMesh);assert.equal(mesh.count,2)
  assert.equal(f.instanceSlot(one),0);assert.equal(f.instanceSlot(two),1)
  const matrices=mesh.instanceMatrix.array.slice(),shader=shaderHash(m)
  fires.reverse()
  f.setSourceGain(one,.8);f.setSourceGain(two,.93)
  f(1,.2,{widthScale:.5,heightScale:.75,opacity:.4})
  assert.deepEqual(Array.from(gain.array),[Math.fround(.8),Math.fround(.93)])
  assert.deepEqual(mesh.instanceMatrix.array,matrices)
  assert.equal(m.uniforms.flameOpacity.value,.4)
  assert.deepEqual(m.uniforms.flameSize.value.toArray(),[.25,.6*.75])
  assert.equal(m.uniforms.transitionDensity.value,.2)
  assert.equal(m.uniforms.time.value,1)
  assert.match(m.vertexShader,/sourceEmissionGain=flameSourceGain;/)
  assert.equal(state(),'gl_FragColor=vec4(rgb*(.74+max(0.,heat)*2.),alpha*flameOpacity*sourceEmissionGain*exp(-mist*mist));')
  assert.equal((state().match(/sourceEmissionGain/g)??[]).length,1)
  assert.equal((state().match(/flameOpacity/g)??[]).length,1)
  assert.equal(shaderHash(m),shader,'runtime authority does not trigger shader changes')
  f(2,.1,{opacity:0});assert.equal(mesh.visible,false)
  f(3,0,{opacity:1});assert.equal(mesh.visible,true)
  assert.deepEqual(Array.from(gain.array),[Math.fround(.8),Math.fround(.93)])
  assert.equal(scene.children.length,1)
 }finally{f.dispose()}
 assert.equal(scene.children.length,0)
})
