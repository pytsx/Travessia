import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {daylight,atmosphereDome,Display,dispose} from '@travessia/engine/graphics'
function fixture(quality,parentKind){
 const scene=new T.Scene(),tex=new T.Data3DTexture(),sky=atmosphereDome(scene,{clouds:tex,starDir:[-.3,.5,-1]}).uniforms
 const rig=daylight(scene,{sky,quality,span:46,incrementalShadows:true})
 const caster=new T.Mesh(new T.BoxGeometry(2,3,2),new T.MeshPhongMaterial())
 caster.position.set(20,0,4);caster.castShadow=caster.receiveShadow=caster.userData.staticShadow=true;scene.add(caster)
 const camera=new T.PerspectiveCamera(65,16/9,.045,300),parent=parentKind==='root'?null:new T.Group()
 if(parent){parent.add(camera);if(parentKind==='inside')scene.add(parent)}
 let target=null;const draws=[]
 const gl={domElement:{width:1280,height:720},shadowMap:{autoUpdate:true},xr:{enabled:false},state:{buffers:{depth:{setMask(){}}}},getRenderTarget:()=>target,setRenderTarget:t=>target=t,clear(){},getClearAlpha(){return 1},getClearColor(){},setClearColor(){},render(s,c){draws.push(target===rig.fog?'fog':target===rig.map?'depth':target===null?'world':'static')}}
 function pose(x,y,z,yaw=0){
  if(parent){parent.position.set(x,y,z);parent.rotation.set(0,yaw,0);camera.position.set(0,0,0);camera.rotation.set(0,0,0)}
  else {camera.position.set(x,y,z);camera.rotation.set(0,yaw,0);camera.updateMatrixWorld(true)}
 }
 function draw(t){
  draws.length=0;rig.update(t);Display.prototype.present.call({gl,cam:camera,quality},scene);
  assert.equal(gl.getRenderTarget(),null)
  return {eye:rig.uniforms.eye.value.toArray(),shadow:rig.uniforms.solarVP.value.elements.slice(),rays:rig.uniforms.viewToWorld.value.elements.slice(),captures:rig.captures,draws:draws.slice()}
 }
 return {scene,rig,camera,parent,pose,draw,close(){dispose(scene);tex.dispose()}}
}
const equal=(got,want)=>{
 assert.deepEqual(got.eye,want.eye,'volumetric fog must use the rendered world eye')
 for(const key of ['shadow','rays'])for(let i=0;i<16;i++)assert.ok(Math.abs(got[key][i]-want[key][i])<1e-10,key+' differs from detached equivalent')
 assert.equal(got.captures,want.captures)
 assert.deepEqual(got.draws,want.draws,'same depth/fog/world pass cadence')
}
for(const parentKind of ['inside','external'])for(const quality of [0,1,2])test('world eye controls daylight depth and fog under '+parentKind+' rig Q'+quality,()=>{
 const a=fixture(quality,parentKind),b=fixture(quality,'root')
 try{
  a.pose(20,3,7);b.pose(20,3,7);let r=a.draw(0),s=b.draw(0);equal(r,s);assert.deepEqual(r.eye,[20,3,7]);assert.ok(r.draws.includes('fog'))
  // Same fixed local eye but tiny world movement: depth cache remains valid,
  // actual fog samples move and must refresh.
  a.pose(20.25,3,7);b.pose(20.25,3,7);r=a.draw(.001);s=b.draw(.001);equal(r,s);assert.equal(r.captures,1);assert.ok(r.draws.includes('fog'))
  // Compensation leaves the actual eye unchanged: no redundant fog capture.
  a.parent.position.x+=2;a.camera.position.x-=2;r=a.draw(.002);s=b.draw(.002);equal(r,s);assert.equal(r.captures,1);assert.ok(!r.draws.includes('fog'))
  a.pose(45,3,7);b.pose(45,3,7);r=a.draw(.003);s=b.draw(.003);equal(r,s);assert.equal(r.captures,2)
  a.pose(45,3,7,Math.PI/2);b.pose(45,3,7,Math.PI/2);r=a.draw(.004);s=b.draw(.004);equal(r,s);assert.ok(r.draws.includes('fog'))
 }finally{a.close();b.close()}
})
test('detached eye still uses original shadow and fog thresholds without an extra world update',()=>{
 const f=fixture(1,'root');try {
  f.pose(20,3,7);let updates=0;const native=f.camera.updateWorldMatrix.bind(f.camera);f.camera.updateWorldMatrix=(...a)=>{updates++;return native(...a)}
  const a=f.draw(0),before=updates;assert.deepEqual(a.eye,[20,3,7]);const b=f.draw(.001);assert.equal(updates-before,before);assert.equal(b.captures,a.captures);assert.ok(!b.draws.includes('fog'))
 }finally{f.close()}
})
