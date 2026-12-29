import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import { atmosphereDome, configureReflections, invalidateReflections, waterSurface } from '@travessia/engine/graphics'
import { renderWorld } from '../engine/src/reflection.js'
import { reflectionsFor } from '../engine/src/reflection-budget.js'

function garden(maxCaptures = 1) {
  const scene = new T.Scene(), eye = new T.PerspectiveCamera(60, 16/9, .1, 500)
  eye.position.set(0, 4, 4)
  eye.lookAt(0,0,-4)
  const sky = atmosphereDome(scene, {clouds:new T.Data3DTexture(),starDir:[0,1,0]}).uniforms
  configureReflections(scene,{version:1,maxCaptures,reuse:2,specular:true})
  const domElement = new EventTarget()
  domElement.width = 1280
  let current = null
  const draws = [], gl = {
    domElement, xr:{enabled:true}, shadowMap:{autoUpdate:true},
    getRenderTarget(){return current}, setRenderTarget(t){current=t},
    getClearColor(){}, setClearColor(){}, getClearAlpha(){return 1}, clear(){},
    state:{buffers:{depth:{setMask(){}}}},
    render(s,cam){
      if (!current) return
      assert.equal(s,scene)
      assert.notEqual(cam,eye)
      assert.equal(s.matrixWorldAutoUpdate,false)
      assert.equal(gl.shadowMap.autoUpdate,false)
      s.traverseVisible(o=>assert.ok(!o.material?.userData.water))
      draws.push(current)
    },
  }
  function add({level=0, size=10, x=0, z=-5, clip=.025, roughness=.31}={}) {
    const geometry=new T.PlaneGeometry(size,size)
    geometry.rotateX(-Math.PI/2).translate(x,level,z)
    geometry.setAttribute('depth',new T.Float32BufferAttribute([1,1,1,1],1))
    const plane=new T.Plane(new T.Vector3(0,1,0),-level)
    const surface=waterSurface(scene,{geometry,plane,sky,ripples:new T.Texture(),roughness,reflectionClip:clip})
    return {...surface,plane,u:surface.mesh.material.uniforms,stats:surface.mesh.userData.reflectionStats}
  }
  function draw(cam=eye,quality=1) {
    const before=draws.length
    renderWorld(scene,gl,cam,quality)
    assert.equal(current,null)
    assert.equal(gl.shadowMap.autoUpdate,true)
    assert.equal(gl.xr.enabled,true)
    assert.equal(scene.matrixWorldAutoUpdate,true)
    return draws.length-before
  }
  return {scene,eye,gl,sky,draws,draw,add}
}

test('one capture per coplanar group survives either owner, no repeated resize or double dispose',()=>{
  const {scene,draw,add,draws}=garden()
  assert.equal(draw(),0)
  assert.equal(reflectionsFor(scene),undefined)
  const a=add(), b=add({x:1}), c=add({clip:.05})
  assert.equal(draw(),1)
  assert.equal(a.u.mirrorMap.value,b.u.mirrorMap.value)
  assert.notEqual(a.u.mirrorMap.value,c.u.mirrorMap.value)
  assert.ok(a.u.mirrorVP.value.equals(b.u.mirrorVP.value))
  assert.equal(a.mesh.userData.captures+b.mesh.userData.captures,1)
  const release=[0,0]
  draws[0].addEventListener('dispose',()=>release[0]++)
  assert.equal(draw(),1)
  draws[1].addEventListener('dispose',()=>release[1]++)
  assert.equal(c.u.mirrorActive.value,1)
  a.dispose()
  for(let i=0;i<24;i++)assert.ok(draw()<=1)
  assert.ok(b.mesh.userData.captures>0)
  assert.deepEqual(release,[0,0])
  b.dispose(); b.mesh.material.dispose()
  assert.deepEqual(release,[1,0])
  c.dispose()
  assert.deepEqual(release,[1,1])
  assert.equal(draw(),0)
  assert.equal(reflectionsFor(scene),undefined)
})

test('coverage outranks insertion, distinct elevations cannot borrow and waiting is bounded',()=>{
  const {draw,add}=garden()
  const small=add({size:.7,z:-12}), large=add({size:16,level:.4}), other=add({size:4,level:-.5})
  assert.equal(draw(),1)
  assert.ok(large.stats.coverage>small.stats.coverage)
  assert.equal(large.mesh.userData.captures,1)
  assert.equal(small.u.mirrorActive.value,0)
  assert.equal(other.u.mirrorActive.value,0)
  assert.notEqual(small.u.mirrorMap.value,large.u.mirrorMap.value)
  for(let i=0;i<20;i++)assert.ok(draw()<=1)
  assert.ok([small,large,other].every(s=>s.mesh.userData.captures>=3))
})

test('exposure changes, lens, camera identity, region, context and rewinds invalidate reuse',()=>{
  const {draw,eye,gl,sky,add,scene}=garden()
  const a=add()
  assert.equal(draw(),1)
  const vp=a.u.mirrorVP.value.clone()
  eye.position.x+=.045
  assert.equal(draw(),0)
  assert.ok(a.u.mirrorVP.value.equals(vp))
  sky.rain.value=.8
  assert.equal(draw(),1)
  assert.ok(!a.u.mirrorVP.value.equals(vp))
  sky.glow.value.setRGB(3,3,3)
  assert.equal(draw(),1)
  sky.starDir.value.set(1,0,0)
  assert.equal(draw(),1)
  eye.fov+=1
  eye.updateProjectionMatrix()
  assert.equal(draw(),1)
  assert.equal(draw(eye.clone()),1)
  assert.equal(draw(),1)
  assert.equal(draw(),0)
  invalidateReflections(scene)
  assert.equal(a.u.mirrorActive.value,0)
  assert.equal(draw(),1)
  gl.domElement.dispatchEvent(new Event('webglcontextrestored'))
  assert.equal(a.u.mirrorActive.value,0)
  assert.equal(draw(),1)
  a.update(8)
  assert.equal(draw(),1)
  a.update(1)
  assert.equal(draw(),1)
  eye.position.x+=5
  assert.equal(draw(),1)
})

test('a mutated plane splits and rejoins the shared lifetime without closing the surviving target',()=>{
  const {add,draw,draws}=garden(2)
  const a=add(), b=add()
  assert.equal(draw(),1)
  const map=a.u.mirrorMap.value
  b.plane.constant=.4
  assert.equal(draw(),1)
  assert.notEqual(b.u.mirrorMap.value,map)
  let closed=0
  draws.at(-1).addEventListener('dispose',()=>closed++)
  b.plane.constant=0
  assert.equal(draw(),0)
  assert.equal(closed,1)
  assert.equal(b.u.mirrorMap.value,map)
  assert.ok(b.u.mirrorVP.value.equals(a.u.mirrorVP.value))
})

test('invisible ancestors, a detached mesh, below-plane eye and distant subpixel water cause no capture',()=>{
  const {scene,draw,eye,add}=garden()
  const a=add(), parent=new T.Group()
  parent.add(a.mesh)
  assert.equal(draw(),0)
  scene.add(parent)
  parent.visible=false
  assert.equal(draw(),0)
  parent.visible=true
  assert.equal(draw(),1)
  eye.position.y=-.5
  assert.equal(draw(),0)
  a.dispose()
  eye.position.y=4
  eye.lookAt(0,0,-300)
  const far=add({size:.01,z:-300})
  assert.equal(draw(),0)
  assert.equal(far.stats.state,'distant')
  assert.equal(far.u.mirrorActive.value,0)
  assert.equal(far.u.mirrorMap.value.image.width,1)
})

test('old content fades before exhaustion under contention and never reprojects with a new eye',()=>{
  const {draw,eye,add}=garden()
  const first=add({size:18})
  assert.equal(draw(),1)
  const matrix=first.u.mirrorVP.value.clone()
  for(let i=1;i<=14;i++)add({size:22,level:i*.1})
  const weights=[]
  for(let i=0;i<8;i++){
    eye.position.x+=.01
    assert.equal(draw(),1)
    assert.ok(matrix.equals(first.u.mirrorVP.value))
    weights.push(first.u.mirrorActive.value)
  }
  assert.ok(weights.some(w=>w>0 && w<1))
  assert.equal(weights.at(-1),0)
  assert.deepEqual(weights,weights.slice().sort((a,b)=>b-a))
  assert.equal(draw(eye.clone()),1)
  assert.ok(first.u.mirrorActive.value===0||first.stats.state==='capture')
})

test('rough water extends steady cadence, smooth water retains native cadence and rapid turns refresh',()=>{
  for(const [roughness,expected] of [[.31,4],[.18,8]]){
    const {add,draw,eye}=garden()
    const a=add({roughness})
    for(let i=0;i<16;i++)draw()
    assert.equal(a.mesh.userData.captures,expected)
    eye.rotateY(.21)
    assert.equal(draw(),1)
  }
})

test('deferred water shares world-space local specular probes, no extra camera or partial GI bake',()=>{
  const {add,draw,scene}=garden()
  const a=add(),b=add({level:.3}),c=add({level:.4})
  const light=new T.PointLight(0xff7700,20,32)
  light.position.set(1,4,1)
  scene.add(light)
  assert.equal(draw(),1)
  assert.equal(a.u.localProbeColor,b.u.localProbeColor)
  assert.equal(c.u.localProbeCenter,a.u.localProbeCenter)
  const active=()=>a.u.localProbeColor.value.filter(v=>v.lengthSq()>0).length
  assert.equal(active(),1)
  draw()
  assert.equal(active(),1)
  invalidateReflections(scene)
  assert.equal(active(),0)
  assert.equal(draw(),1)
  assert.ok(a.mesh.material.fragmentShader.includes('heavens(r,world)'))
})

test('failed reflected draw suppresses cleared data, restores compaction and retries cleanly',()=>{
  const {draw,gl,scene,add}=garden()
  const a=add(),b=add()
  const batch=new T.Group()
  batch.count=1
  let active=0
  batch.userData.mirrorCull=()=>{active++;return ()=>active--}
  scene.add(batch)
  draw()
  const render=gl.render
  gl.render=()=>{throw Error('lost')}
  invalidateReflections(scene)
  assert.throws(()=>draw(),/lost/)
  assert.equal(a.u.mirrorActive.value,0)
  assert.equal(b.u.mirrorActive.value,0)
  assert.equal(active,0)
  assert.ok(a.mesh.visible && b.mesh.visible)
  gl.render=render
  assert.equal(draw(),1)
})

test('bad policy/clip is rejected before attachment and attempts respect the scene budget',()=>{
  const {scene,add,draw}=garden(2)
  for(const patch of [{maxCaptures:0},{reuse:4},{reuse:NaN},{version:2},{extra:1},{specular:'yes'}])
    assert.throws(()=>configureReflections(scene,{version:1,...patch}),RangeError)
  assert.throws(()=>add({clip:-.5}),RangeError)
  assert.equal(reflectionsFor(scene),undefined)
  add();add({level:1});add({level:2})
  assert.equal(draw(),2)
})

test('subpixel lens easing does not force a full pass, a new lens or off-axis clip does',()=>{
  const {eye,draw,add}=garden()
  const a=add()
  assert.equal(draw(),1)
  const vp=a.u.mirrorVP.value.clone()
  eye.fov+=.03
  eye.updateProjectionMatrix()
  assert.equal(draw(),0)
  assert.ok(a.u.mirrorVP.value.equals(vp))
  eye.setViewOffset(1280,720,1,0,1280,720)
  assert.equal(draw(),1)
  eye.fov+=2
  eye.updateProjectionMatrix()
  assert.equal(draw(),1)
})

test('runtime budget changes preserve targets and enable or retire the optional probe uniforms',()=>{
  const {draw,scene,add}=garden()
  const a=add(),b=add()
  draw()
  const map=a.u.mirrorMap.value
  configureReflections(scene,{version:1})
  assert.equal(a.u.localProbeColor,undefined)
  assert.equal(draw(),1)
  assert.equal(b.u.mirrorMap.value,map)
  configureReflections(scene,{version:1,specular:true})
  assert.equal(a.u.localProbeColor,b.u.localProbeColor)
  assert.equal(draw(),1)
  assert.deepEqual(reflectionsFor(scene).resources(),{count:1,colorBytes:512*288*4,depthNominalBytes:512*288*4})
})

test('explicit warm-up invalidation refreshes one shared image without breaking its ownership',()=>{
  const {add,draw}=garden()
  const a=add(),b=add()
  assert.equal(draw(),1)
  b.u.mirrorActive.value=0
  assert.equal(draw(),1)
  assert.equal(a.u.mirrorMap.value,b.u.mirrorMap.value)
  assert.equal(draw(),0)
})

test('the same short stride restores native cadence near the bank but not for a distant reflection',()=>{
  for(const height of [1,4]){
    const {add,draw,eye}=garden()
    eye.position.set(0,height,4)
    eye.lookAt(0,height-2,-4)
    const a=add({size:36})
    assert.equal(draw(),1)
    const vp=a.u.mirrorVP.value.clone()
    eye.position.x+=.063
    assert.equal(draw(),0)
    assert.ok(a.u.mirrorVP.value.equals(vp))
    eye.position.x+=.063
    assert.equal(draw(),height===1?1:0)
    assert.equal(a.stats.reason,height===1?'parallax':'cached')
    assert.equal(a.u.mirrorActive.value,1)
  }
})
