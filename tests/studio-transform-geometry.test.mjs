import assert from 'node:assert/strict'
import test from 'node:test'
import { Object3D, PerspectiveCamera, Scene } from '@travessia/engine/three'
import { TransformControls } from 'three/addons/controls/TransformControls.js'
import { transformTestGeometry } from '../studio/transform-test.js'

test('pinned Three picker projection identifies exact axes and camera-space drags',()=>{
  const documentBefore=globalThis.document
  // Minimal isolated event surface; no DOM/browser claim. Dispatch events
  // through the real Three listeners to verify the observer's geometry.
  const canvas=new EventTarget()
  canvas.style={}
  canvas.ownerDocument={elementFromPoint:()=>canvas}
  canvas.getBoundingClientRect=()=>({left:0,top:63,width:1280,height:737,right:1280,bottom:800})
  canvas.setPointerCapture=()=>{};canvas.releasePointerCapture=()=>{}
  globalThis.document={pointerLockElement:null}
  const cam=new PerspectiveCamera(60,1280/737,.01,180)
  cam.position.set(8,9,13);cam.lookAt(0,.6,0);cam.updateMatrixWorld(true)
  const scene=new Scene(), object=new Object3D(), gizmo=new TransformControls(cam,canvas)
  scene.add(object,gizmo.getHelper());gizmo.attach(object);gizmo.setSize(.85);gizmo.setSpace('world')
  const observer=transformTestGeometry(gizmo,cam,canvas)
  const dispatch=(type,p,button)=>canvas.dispatchEvent(Object.assign(new Event(type),{clientX:p.x,clientY:p.y,button,pointerType:'mouse',pointerId:1}))
  try {
    for(const [mode,axis,amount] of [['translate','X',1.5],['rotate','Y',0.7],['scale','X',0.7]]) {
      gizmo.setMode(mode);gizmo.showX=gizmo.showZ=mode!=='rotate';gizmo.showY=true
      gizmo.showXY=gizmo.showYZ=gizmo.showXZ=mode!=='rotate';gizmo.showXYZE=gizmo.showE=false
      gizmo.setTranslationSnap(.25);gizmo.setRotationSnap(5*Math.PI/180);gizmo.setScaleSnap(.1)
      scene.updateMatrixWorld(true)
      const point=observer.handle(axis)
      assert.ok(point,mode)
      dispatch('pointermove',point,-1)
      assert.equal(gizmo.axis,axis)
      scene.updateMatrixWorld(true)
      const plane=observer.planePoint(point.x,point.y)
      assert.ok(plane)
      const before=object.position.clone(),rotation=object.quaternion.clone(),scale=object.scale.clone()
      dispatch('pointerdown',point,0)
      assert.equal(gizmo.dragging,true)
      assert.ok(gizmo.pointStart.distanceTo({x:plane[0],y:plane[1],z:plane[2]})<1e-6)
      const target=observer.dragTarget(amount);assert.ok(target)
      dispatch('pointermove',target,-1)
      if(mode==='translate'){assert.ok(object.position.x!==before.x);assert.equal(object.position.y,before.y);assert.equal(object.position.z,before.z)}
      if(mode==='rotate')assert.ok(object.quaternion.angleTo(rotation)>.1)
      if(mode==='scale')assert.ok(Math.abs(object.scale.x-scale.x)>.1)
      dispatch('pointerup',target,0)
      assert.equal(gizmo.dragging,false)
      scene.updateMatrixWorld(true)
    }
  }finally{gizmo.dispose();globalThis.document=documentBefore}
})
