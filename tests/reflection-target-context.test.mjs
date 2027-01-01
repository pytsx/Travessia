import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {atmosphereDome,waterSurface} from '@travessia/engine/graphics'
import {renderWorld} from '../engine/src/reflection.js'

function fixture(kind,face,mip) {
  const scene=new T.Scene(),eye=new T.PerspectiveCamera(60,16/9,.1,500)
  eye.position.set(0,4,4);eye.lookAt(0,0,-4)
  const sky=atmosphereDome(scene,{clouds:new T.Data3DTexture(),starDir:[0,1,0]}).uniforms
  const geometry=new T.PlaneGeometry(10,10)
  geometry.rotateX(-Math.PI/2).translate(0,0,-5)
  geometry.setAttribute('depth',new T.Float32BufferAttribute([1,1,1,1],1))
  const water=waterSurface(scene,{geometry,plane:new T.Plane(new T.Vector3(0,1,0),0),sky,ripples:new T.Texture()})
  const old=kind==='canvas'?null:kind==='cube'?new T.WebGLCubeRenderTarget(256):kind==='array'?new T.WebGLArrayRenderTarget(256,256,8):new T.WebGLRenderTarget(256,256)
  const canvasViewport=new T.Vector4(0,0,1280,720),canvasScissor=new T.Vector4(8,9,1200,700)
  if(old){old.viewport.set(4,6,120,118);old.scissor.set(9,11,100,90);old.scissorTest=true}
  const bindings=[],clears=[],draws=[]
  let target=old,activeFace=face,activeMip=mip,viewport=(old?.viewport??canvasViewport).clone(),
    scissor=(old?.scissor??canvasScissor).clone(),scissorTest=old?.scissorTest??true,fail=false
  const clearColor=new T.Color(0x987654);let alpha=.63
  const ctx=()=>({target,face:activeFace,mip:activeMip,viewport:viewport.toArray(),scissor:scissor.toArray(),scissorTest})
  const expected=ctx()
  const gl={
    domElement:{width:1280,height:720},xr:{enabled:true},shadowMap:{autoUpdate:true},
    getRenderTarget(){return target},getActiveCubeFace(){return activeFace},getActiveMipmapLevel(){return activeMip},
    setRenderTarget(t,f=0,m=0){
      target=t;activeFace=f;activeMip=m
      viewport.copy(t?.viewport??canvasViewport);scissor.copy(t?.scissor??canvasScissor);scissorTest=t?.scissorTest??true
      bindings.push(ctx())
    },
    getClearColor(c){return c.copy(clearColor)},setClearColor(c,a){clearColor.set(c);alpha=a},getClearAlpha(){return alpha},
    clear(){clears.push(ctx())},state:{buffers:{depth:{setMask(){}}}},
    render(s,c){
      assert.equal(s,scene)
      draws.push({...ctx(),realEye:c===eye})
      if(c!==eye){
        assert.equal(gl.xr.enabled,false);assert.equal(gl.shadowMap.autoUpdate,false)
        assert.equal(water.mesh.visible,false)
        if(fail)throw Error('reflected draw failed')
      }else{
        assert.equal(water.mesh.visible,true)
        assert.deepEqual(ctx(),expected,'main pass must render into the original attachment and its viewport/scissor')
      }
    }
  }
  function draw(){renderWorld(scene,gl,eye,1)}
  function verifyRestored(){
    assert.deepEqual(ctx(),expected,'attachment identity is insufficient: face/layer, mip and viewport/scissor must match')
    assert.equal(gl.xr.enabled,true);assert.equal(gl.shadowMap.autoUpdate,true)
    assert.equal(scene.matrixWorldAutoUpdate,true);assert.equal(water.mesh.visible,true)
    assert.equal(clearColor.getHex(),0x987654);assert.equal(alpha,.63)
  }
  return {water,draw,verifyRestored,bindings,clears,draws,fail:()=>{fail=true},retry:()=>{fail=false}}
}

for(const [kind,face,mip] of [['canvas',0,0],['2d',0,0],['2d',0,2],['cube',4,0],['cube',3,2],['array',5,0]]){
  test('native reflection restores '+kind+' '+face+'/'+mip+' without extra target binds',()=>{
    const f=fixture(kind,face,mip)
    f.draw();f.verifyRestored()
    assert.equal(f.bindings.length,2,'one bind for reflection and one restoration')
    assert.equal(f.clears.length,2)
    assert.equal(f.draws.length,2);assert.equal(f.draws[0].realEye,false);assert.equal(f.draws[1].realEye,true)
    assert.equal(f.water.mesh.userData.captures,1)
    assert.equal(f.water.mesh.material.uniforms.mirrorActive.value,1)
  })
  test('failed reflected draw restores '+kind+' '+face+'/'+mip+' and can retry',()=>{
    const f=fixture(kind,face,mip);f.fail()
    assert.throws(f.draw,/reflected draw failed/)
    f.verifyRestored()
    assert.equal(f.bindings.length,2)
    assert.equal(f.draws.length,1)
    assert.equal(f.water.mesh.material.uniforms.mirrorActive.value,0)
    f.retry();f.draw();f.verifyRestored()
    assert.equal(f.water.mesh.userData.captures,1)
    assert.equal(f.bindings.length,4)
  })
}
