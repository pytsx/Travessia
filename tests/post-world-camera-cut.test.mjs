import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {Display,createCameraOptics,createOpticalTargetResolver,atmosphereDome,waterSurface} from '@travessia/engine/graphics'

function fixture(attached,withMirror=false){
 const scene=new T.Scene(),cam=new T.PerspectiveCamera(70,16/9,.05,360)
 const rig=new T.Group()
 if(attached){rig.add(cam);if(attached==='scene')scene.add(rig)}
 let water,sky,clouds,ripples
 if(withMirror){
  cam.position.y=4;cam.position.z=4;cam.lookAt(0,0,-4)
  clouds=new T.Data3DTexture();ripples=new T.Texture()
  sky=atmosphereDome(scene,{clouds,starDir:[0,1,0]})
  const geo=new T.PlaneGeometry(50,50).rotateX(-Math.PI/2).translate(0,0,-5)
  geo.setAttribute('depth',new T.Float32BufferAttribute([1,1,1,1],1))
  water=waterSurface(scene,{geometry:geo,plane:new T.Plane(new T.Vector3(0,1,0),0),sky:sky.uniforms,ripples})
 }
 const output=new T.WebGLRenderTarget(320,180),views=[],finishes=[],reflected=[]
 let target=output
 const gl={
  extensions:{has:e=>e==='EXT_color_buffer_float'},domElement:{width:320,height:180},
  clear(){},xr:{enabled:true},shadowMap:{autoUpdate:true},getClearColor(){},getClearAlpha(){return 1},setClearColor(){},state:{buffers:{depth:{setMask(){}}}},getContext:()=>({depthRange(){}}),setRenderTarget:t=>{target=t},getRenderTarget:()=>target,
  render(root,camera){
   // Match native WebGLRenderer's transform ownership: scene auto-updates,
   // but a parented camera outside the scene is not updated by this render.
   if(root.matrixWorldAutoUpdate)root.updateMatrixWorld()
   if(camera.parent===null&&camera.matrixWorldAutoUpdate)camera.updateMatrixWorld()
   if(root.isScene){const value={matrix:camera.matrixWorld.clone(),inverse:camera.matrixWorldInverse.clone()};if(camera===cam)views.push(value);else reflected.push(value);return}
   const u=root.material.uniforms
   if(root.material.name==='Travessia · temporal')finishes.push({reset:u.reset.value,weight:u.historyWeight.value,reprojection:u.reprojection.value.clone()})
  }
 }
 const display=Object.assign(Object.create(Display.prototype),{gl,cam,quality:1,optics:createCameraOptics(),opticalTargetResolver:createOpticalTargetResolver(),
  opticalPrefs:{depthOfField:false,motionBlur:false,reducedMotion:false,paused:false},opticalTime:performance.now()})
 display.setPostprocessing(true)
 function frame(){
  display.present(scene)
  assert.equal(gl.getRenderTarget(),output)
  const h=finishes.at(-1),v=views.at(-1)
  return {...h,world:new T.Vector3().setFromMatrixPosition(v.matrix),inverse:v.inverse,samples:display.post.samples}
 }
 function close(){display.post.dispose();output.dispose();water?.dispose();sky?.dispose();clouds?.dispose();ripples?.dispose()}
 return {scene,cam,rig,frame,close,reflected}
}
const eps=1e-10
const pos=(r,x,y,z)=>assert.ok(r.world.distanceTo(new T.Vector3(x,y,z))<eps,`rendered eye expected ${x},${y},${z}, received ${r.world.toArray()}`)
const cut=r=>{assert.equal(r.reset,true);assert.equal(r.weight,0);assert.equal(r.samples,1)}
const continuous=(r,n)=>{assert.equal(r.reset,false);assert.equal(r.samples,n);assert.equal(r.weight,Math.min(.84,(n-1)/n))}
test('root camera retains the exact original distance and angle cut criteria',()=>{
 const f=fixture()
 try{
  cut(f.frame());f.cam.position.x+=.1;continuous(f.frame(),2)
  f.cam.position.x+=2;continuous(f.frame(),3)
  f.cam.position.x+=2.0001;cut(f.frame())
  f.cam.rotateY(1);cut(f.frame());continuous(f.frame(),2)
 }finally{f.close()}
})
for(const attached of ['scene','external']){
 test('HDR reads current world pose of moving rig '+attached+' and resets history on world jump',()=>{
  const f=fixture(attached)
  try{
   cut(f.frame())
   f.rig.position.x=.1
   let r=f.frame();pos(r,.1,0,0);continuous(r,2)
   f.rig.position.x=5
   r=f.frame();pos(r,5,0,0);cut(r)
   assert.deepEqual(f.cam.position.toArray(),[0,0,0])
   assert.deepEqual(f.cam.quaternion.toArray(),[0,0,0,1])
   continuous(f.frame(),2)
   f.rig.rotateY(1)
   r=f.frame();cut(r);assert.notEqual(r.inverse.elements[2],0)
   continuous(f.frame(),2)
  }finally{f.close()}
 })
 test('compensated rig/child motion '+attached+' keeps identical world eye and history',()=>{
  const f=fixture(attached)
  try{
   cut(f.frame())
   f.rig.position.x=5;f.cam.position.x=-5
   const r=f.frame();pos(r,0,0,0);continuous(r,2)
   assert.ok(Math.max(...r.reprojection.elements.map((v,i)=>Math.abs(v-new T.Matrix4().elements[i])))<eps,'reprojection identity within floating-point epsilon')
   f.rig.position.x=8;f.cam.position.x=-8
   continuous(f.frame(),3)
   f.rig.rotateY(1);f.cam.rotateY(-1);f.cam.position.set(-8*Math.cos(1),0,-8*Math.sin(1))
   const rotated=f.frame();pos(rotated,0,0,0);continuous(rotated,4)
   assert.ok(Math.max(...rotated.reprojection.elements.map((v,i)=>Math.abs(v-new T.Matrix4().elements[i])))<eps)
  }finally{f.close()}
 })
}

test('actual planar and HDR world cameras receive the same parented world X displacement on a cut',()=>{
 const f=fixture('external',true)
 try{
  let r=f.frame();pos(r,0,4,4);cut(r);assert.equal(f.reflected.length,1)
  assert.ok(Math.abs(new T.Vector3().setFromMatrixPosition(f.reflected[0].matrix).x)<eps)
  f.rig.position.x=5
  r=f.frame();pos(r,5,4,4);cut(r)
  assert.equal(f.reflected.length,2,'translated eye invalidates the planar capture')
  const mirror=new T.Vector3().setFromMatrixPosition(f.reflected[1].matrix)
  assert.ok(Math.abs(mirror.x-5)<eps)
  assert.ok(Math.abs(mirror.y+4)<eps)
 }finally{f.close()}
})
