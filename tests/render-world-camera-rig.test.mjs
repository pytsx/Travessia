import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { atmosphereDome, waterSurface, staticScenery, Display } from '@travessia/engine/graphics'

function fixture({parented=true,inside=false,manual=false}={}){
  const scene=new T.Scene(),eye=new T.PerspectiveCamera(60,16/9,.1,500),rig=new T.Group(),mount=new T.Group(),unrelated=new T.Group()
  eye.position.set(0,4,4);eye.lookAt(0,0,-4)
  if(parented){rig.add(mount,unrelated);mount.add(eye);mount.matrixAutoUpdate=false;mount.updateMatrix();if(inside)scene.add(rig)}
  if(manual)rig.matrixWorldAutoUpdate=false
  // Present the rest of the rig once; changes after this point must be
  // observed by the next native direct render, without a host pre-update.
  if(parented){if(inside)scene.updateMatrixWorld(true);else rig.updateMatrixWorld(true)}
  const cloud=new T.Data3DTexture(),ripple=new T.Texture()
  const dome=atmosphereDome(scene,{clouds:cloud,starDir:[0,1,0]})
  const geometry=new T.PlaneGeometry(10,10).rotateX(-Math.PI/2).translate(0,0,-5)
  geometry.setAttribute('depth',new T.Float32BufferAttribute([1,1,1,1],1))
  const water=waterSurface(scene,{geometry,plane:new T.Plane(new T.Vector3(0,1,0),0),sky:dome.uniforms,ripples:ripple})
  const group=new T.Group(),cubeGeometry=new T.BoxGeometry(),cubeMaterial=new T.MeshBasicMaterial(),batch=new T.InstancedMesh(cubeGeometry,cubeMaterial,2)
  batch.setMatrixAt(0,new T.Matrix4().makeTranslation(0,1,-5))
  batch.setMatrixAt(1,new T.Matrix4().makeTranslation(80,1,-5))
  group.add(batch);scene.add(group);staticScenery(scene,group)
  let current=null,draws=[],unrelatedUpdates=0
  const update=unrelated.updateWorldMatrix.bind(unrelated)
  unrelated.updateWorldMatrix=(...args)=>{unrelatedUpdates++;return update(...args)}
  const events=new EventTarget();events.width=1280;events.height=720
  const gl={domElement:events,xr:{enabled:true},shadowMap:{autoUpdate:true},
    getRenderTarget:()=>current,setRenderTarget:t=>{current=t},
    getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,
    getClearColor:c=>c.set(0),setClearColor(){},getClearAlpha:()=>1,clear(){},
    state:{buffers:{depth:{setMask(){}}}},
    render(s,c){
      assert.equal(s,scene)
      if(c===eye)draws.push({eye:c.matrixWorld.elements.slice(12,15),matrix:c.matrixWorld.clone(),x:Array.from({length:batch.count},(_,i)=>batch.instanceMatrix.array[i*16+12])})
    }}
  // Actual Display direct path, no HDR optics or light rig that could repair
  // stale camera matrices before the reflection and culling consumers.
  const display={gl,quality:1,scale:1,post:null,adapt:()=>undefined}
  return {scene,eye,rig,mount,water,draw(){
    const before=unrelatedUpdates
    Display.prototype.presentScene.call(display,scene,undefined,undefined,eye)
    return {...draws.at(-1),unrelatedUpdates:unrelatedUpdates-before,visible:water.mesh.userData.reflectionStats.visible,captures:water.mesh.userData.captures,active:water.mesh.material.uniforms.mirrorActive.value}
  },dispose(){water.dispose();dome.dispose();cloud.dispose();ripple.dispose();cubeGeometry.dispose();cubeMaterial.dispose();batch.dispose()}}
}
test('native direct Display updates independent eye rig before reflection selection and scenery culling',()=>{
  const f=fixture()
  try{
    const a=f.draw();assert.deepEqual(a.eye,[0,4,4]);assert.deepEqual(a.x,[0]);assert(a.visible);assert.equal(a.captures,1)
    f.rig.position.x=80
    const b=f.draw();assert.deepEqual(b.eye,[80,4,4]);assert.deepEqual(b.x,[80]);assert.equal(b.visible,false);assert.equal(b.captures,1);assert.equal(b.active,0);assert.equal(b.unrelatedUpdates,0)
    // Translation + rotation, including a manually mounted middle matrix.
    f.rig.position.set(10,0,0);f.rig.rotation.y=.35
    f.rig.updateMatrix() // local matrix only, not world
    const expected=f.rig.matrix.clone().multiply(f.mount.matrix).multiply(f.eye.matrix)
    const c=f.draw();assert.deepEqual(c.matrix.toArray(),expected.toArray());assert.equal(c.unrelatedUpdates,0)
  }finally{f.dispose()}
})
test('manual frozen scene and root camera preserve existing matrix contracts',()=>{
  const f=fixture({inside:true}),root=fixture({parented:false})
  try{
    f.rig.position.x=80;f.scene.updateMatrixWorld(true)
    f.scene.matrixWorldAutoUpdate=false
    f.rig.position.x=0 // world previously committed, scene intentionally frozen
    const a=f.draw();assert.deepEqual(a.eye,[80,4,4]);assert.deepEqual(a.x,[80]);assert.equal(a.visible,false);assert.equal(f.scene.matrixWorldAutoUpdate,false)
    let directUpdates=0;const original=root.eye.updateMatrixWorld.bind(root.eye)
    root.eye.updateMatrixWorld=(...args)=>{directUpdates++;return original(...args)}
    const b=root.draw();assert.deepEqual(b.eye,[0,4,4]);assert.deepEqual(b.x,[0]);assert(b.visible);assert.equal(directUpdates,1)
  }finally{f.dispose();root.dispose()}
})
test('external frozen parent and explicitly frozen eye remain authoritative',()=>{
  const f=fixture({manual:true})
  try{
    f.rig.matrixWorld.makeTranslation(80,0,0);f.rig.position.x=0
    const c=f.draw();assert.deepEqual(c.eye,[80,4,4]);assert.deepEqual(c.x,[80]);assert.equal(c.visible,false);assert.equal(f.rig.matrixWorld.elements[12],80)
    f.eye.matrixWorldAutoUpdate=false
    f.eye.matrixWorld.copy(c.matrix);f.rig.matrixWorld.makeTranslation(0,0,0)
    const frozen=f.draw();assert.deepEqual(frozen.matrix.toArray(),c.matrix.toArray());assert.deepEqual(frozen.x,[80]);assert.equal(f.rig.matrixWorld.elements[12],0)
  }finally{f.dispose()}
})
test('scene-mounted rig uses the unchanged native scene traversal',()=>{
  const f=fixture({inside:true})
  let parentUpdates=0;const update=f.rig.updateWorldMatrix.bind(f.rig)
  f.rig.updateWorldMatrix=(...args)=>{parentUpdates++;return update(...args)}
  try{
    f.draw();f.rig.position.x=80
    const b=f.draw();assert.deepEqual(b.eye,[80,4,4]);assert.deepEqual(b.x,[80]);assert.equal(b.visible,false);assert.equal(parentUpdates,0)
  }finally{f.dispose()}
})
