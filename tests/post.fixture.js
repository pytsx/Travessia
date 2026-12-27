import { Display, attachCutoutAOConfidence } from '@travessia/engine/graphics'
import * as T from '@travessia/engine/three'

// A matte wall with a 16 cm relief, later turned into a bright emitter.
// Read linear values before tone mapping so display settings do not affect assertions.
export function probe() {
  const canvas = document.createElement('canvas'),
    d = new Display(canvas, { postprocessing: true })
  const scene = new T.Scene(),
    p = d.post,
    gl = d.gl,
    c = gl.getContext()
  const wall = new T.Mesh(new T.PlaneGeometry(20, 20), new T.MeshBasicMaterial())
  const box = new T.Mesh(new T.BoxGeometry(1.2, 1.2, 0.16), new T.MeshBasicMaterial())
  scene.add(wall, box)
  wall.position.z = -3
  box.position.z = -2.92
  wall.material.color.setScalar(0.12)
  box.material.color.setScalar(0.12)
  function sample(t, channel = 0) {
    const data = new Float32Array(t.width * t.height * 4)
    gl.setRenderTarget(t)
    c.readPixels(0, 0, t.width, t.height, c.RGBA, c.FLOAT, data)
    gl.setRenderTarget(null)
    let min = Infinity,
      max = -Infinity
    for (let i = channel; i < data.length; i += 4) {
      min = Math.min(min, data[i])
      max = Math.max(max, data[i])
    }
    return [min, max]
  }
  d.present(scene)
  const ao = sample(p.ao),
    base = sample(p.near),
    normal = sample(p.meters[1 - p.index])[0]
  box.material.color.setRGB(4.5, 2.2, 0.8)
  d.present(scene)
  const bright = sample(p.bright),
    hdr = sample(p.world),
    halo = sample(p.near),
    far = sample(p.far)
  wall.material.color.setScalar(0.009)
  box.material.color.setScalar(0.009)
  p.previous.time -= 0.1
  d.present(scene)
  const adapt = sample(p.meters[1 - p.index])[0]
  d.cam.position.z += 2.5
  d.present(scene)
  const dark = sample(p.meters[1 - p.index])[0]
  // A 0.35-pixel line against a distant wall is missed on the last
  // sample. Its partial coverage must survive in the accumulated image.
  d.cam.position.z = 0
  wall.position.z = -150
  wall.scale.setScalar(40)
  wall.material.color.setScalar(1)
  const pixel = 200 / (canvas.height * d.cam.projectionMatrix.elements[5])
  box.position.set(0, 0.5 * pixel, -100)
  box.scale.set(80, (0.35 * pixel) / 1.2, 1)
  for (let i = 0; i < 8; i++) d.present(scene)
  const single = sample(p.world)[0]
  const accumulated = sample(p.history[1 - p.index])[0]
  gl.setSize(233, 129, false)
  d.present(scene)
  const size = [p.world.width, p.world.depthTexture.image.width, p.samples]
  d.adapt = () => 0.75
  for (let i = 0; i < 8; i++) d.present(scene)
  const rebuilt = p.history[1 - p.index]
  const reconstructed = [p.world.width, rebuilt.width, rebuilt.height, ...sample(rebuilt)]
  d.cam.rotation.y = 1.2
  d.present(scene)
  const afterCut = p.u.historyWeight.value,
    error = c.getError()
  d.dispose()
  return {
    ao,
    base,
    normal,
    bright,
    hdr,
    halo,
    far,
    adapt,
    dark,
    single,
    accumulated,
    size,
    reconstructed,
    afterCut,
    error,
  }
}

// Actual native raster test: confidence must change only the reserved HDR
// alpha lane, never source RGB/coverage, AO map, transparent RGB, or overlay.
export function cutoutProbe() {
  const canvas=document.createElement('canvas'),d=new Display(canvas,{postprocessing:true}),gl=d.gl,ctx=gl.getContext()
  const scene=new T.Scene(),overlay=new T.Scene(),eye=d.cam.clone(),p=d.post
  d.adapt=()=>1
  const texture=new T.DataTexture(new Uint8Array([255,255,255,255,255,255,255,0]),2,1)
  texture.needsUpdate=true
  const cutout=new T.MeshBasicMaterial({color:0x526879,map:texture,alphaTest:.31})
  const wall=new T.Mesh(new T.PlaneGeometry(20,20),new T.MeshBasicMaterial({color:0x5f5f5f}))
  wall.position.z=-3;scene.add(wall)
  const box=new T.Mesh(new T.BoxGeometry(.7,1.1,.16),new T.MeshBasicMaterial({color:0x6f6f6f}))
  box.position.set(.60,0,-2.92);scene.add(box)
  const leaf=new T.Mesh(new T.PlaneGeometry(1.6,1.4),cutout)
  leaf.position.set(-.55,0,-2.5);scene.add(leaf)
  // Native relief on the opaque half provides an actual local AO contact
  // whose shading is reduced on the authored cutout, not on the relief.
  const leafRelief=new T.Mesh(new T.BoxGeometry(.30,.46,.16),new T.MeshBasicMaterial({color:0x536674}))
  leafRelief.position.set(-.96,0,-2.42);scene.add(leafRelief)
  // Real normally blended and additive elements over part of the leaf;
  // neither may be marked or perturb RGB when the metadata is enabled.
  const glass=new T.Mesh(new T.PlaneGeometry(.30,.55),new T.MeshBasicMaterial({color:0xad4433,transparent:true,opacity:.35,depthWrite:false}))
  glass.position.set(-1.10,.25,-2.3);scene.add(glass)
  const glow=new T.Mesh(new T.PlaneGeometry(.22,.35),new T.MeshBasicMaterial({color:0x5666a0,transparent:true,opacity:.20,depthWrite:false,blending:T.AdditiveBlending}))
  glow.position.set(-1.12,-.35,-2.25);scene.add(glow)
  // Reuse the same marked material in the isolated first-person scene.
  // It must not write metadata into the reserved hand depth range.
  const hand=new T.Mesh(new T.PlaneGeometry(.50,.32),cutout)
  hand.position.set(.48,-.25,-1);overlay.add(hand)
  function read(target) {
    const old=gl.getRenderTarget(),out=new Float32Array(target.width*target.height*4)
    try{gl.setRenderTarget(target);ctx.readPixels(0,0,target.width,target.height,ctx.RGBA,ctx.FLOAT,out)}
    finally{gl.setRenderTarget(old)}
    return out
  }
  function capture() {
    d.post.reset();d.present(scene,overlay,eye)
    const current=d.post
    return {world:read(current.world),ao:read(current.ao),history:read(current.history[1-current.index]),w:current.world.width,h:current.world.height}
  }
  const before=capture(),detach=attachCutoutAOConfidence(cutout,.2),after=capture()
  let rgbDelta=0,aoDelta=0,rawMin=1,marked=0,positiveWorld=0,overlayMarked=0,overlayPixels=0,improved=0,ordinaryHistoryDelta=0
  for(let i=0;i<before.ao.length;i+=4){
    aoDelta=Math.max(aoDelta,Math.abs(before.ao[i]-after.ao[i]),Math.abs(before.ao[i+1]-after.ao[i+1]))
    rawMin=Math.min(rawMin,after.ao[i])
  }
  for(let i=0;i<before.world.length;i+=4){
    for(let c=0;c<3;c++)rgbDelta=Math.max(rgbDelta,Math.abs(before.world[i+c]-after.world[i+c]))
    if(after.world[i+3]<0){
      marked++
      if(after.history[i]>before.history[i]+.0005)improved++
    }else if(after.world[i+3]===before.world[i+3]){
      positiveWorld++
      for(let c=0;c<3;c++)ordinaryHistoryDelta=Math.max(ordinaryHistoryDelta,Math.abs(before.history[i+c]-after.history[i+c]))
    }
    if(after.history[i+3]<0){overlayPixels++;if(after.world[i+3]<0)overlayMarked++}
  }
  // A separately rendered ordinary floating target is not the HDR metadata
  // target even after a prior HDR frame (same material, same renderer).
  const other=new T.WebGLRenderTarget(64,32,{type:T.HalfFloatType})
  gl.setRenderTarget(other);gl.clear();gl.render(scene,d.cam)
  let externalMin=0
  for(let i=3,out=read(other);i<out.length;i+=4)externalMin=Math.min(externalMin,out[i])
  gl.setRenderTarget(null);other.dispose()
  gl.setSize(233,129,false);d.adapt=()=>.75
  const resized=capture()
  let resizedMarked=0
  for(let i=3;i<resized.world.length;i+=4)if(resized.world[i]<0)resizedMarked++
  const size=[resized.w,resized.h,d.post.history[0].width,d.post.history[0].height]
  d.setPostprocessing(false);d.present(scene,overlay,eye);d.setPostprocessing(true);d.adapt=()=>1
  const restored=capture()
  let restoredMarked=0
  for(let i=3;i<restored.world.length;i+=4)if(restored.world[i]<0)restoredMarked++
  const error=ctx.getError()
  detach();d.dispose()
  for(const o of [wall,box,leaf,leafRelief,glass,glow,hand]){o.geometry.dispose();if(o.material!==cutout)o.material.dispose()}
  cutout.dispose();texture.dispose()
  return {rgbDelta,aoDelta,rawMin,marked,positiveWorld,overlayMarked,overlayPixels,improved,ordinaryHistoryDelta,externalMin,resizedMarked,restoredMarked,size,error}
}
