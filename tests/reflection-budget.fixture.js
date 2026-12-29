import * as T from '@travessia/engine/three'
import { Display, configureReflections, invalidateReflections, atmosphereDome, daylight, volume,
  waterSurface, waveTexture, passFilter, dispose } from '@travessia/engine/graphics'
import { monitor } from '../engine/src/diagnostics.js'
import { reflectionsFor } from '../engine/src/reflection-budget.js'

// Diagnostic controls use the production display, including shadow and HDR.
export function controls() {
  const canvas = document.querySelector('canvas')
  const d = new Display(canvas,{quality:1,fov:50,postprocessing:true})
  const scene = new T.Scene(), eye=d.cam, r=d.gl, gl=r.getContext()
  d.adapt=()=>1
  if (!d.post) throw Error('HDR unavailable')
  eye.position.set(0,2,5)
  eye.lookAt(0,0,-2)
  const clouds=volume(), ripples=waveTexture()
  const sky=atmosphereDome(scene,{clouds,pole:0x305fbb,horizon:0x5e99bd,glow:0xe4fafb,
    cloudLight:0xe2f3ff,cloudDark:0x809abb,starDir:[.38,.81,.22]})
  const rig=daylight(scene,{sky:sky.uniforms,quality:1,span:22})
  const budget=n=>configureReflections(scene,{version:1,maxCaptures:n,reuse:2,specular:true})
  budget(2)
  const marker=new T.Mesh(new T.BoxGeometry(2,1.6,2),new T.MeshBasicMaterial({color:0xff0020}))
  marker.position.set(0,5.5,-6)
  marker.castShadow=true
  scene.add(marker)
  const batch=new T.InstancedMesh(new T.BoxGeometry(.5,1,.5),new T.MeshPhongMaterial({color:0x608872}),160)
  for(let i=0;i<160;i++)batch.setMatrixAt(i,new T.Matrix4().makeTranslation(i<8?i-4:40+i,1,-7))
  batch.frustumCulled=false
  batch.castShadow=true
  batch.userData.staticShadow=true
  scene.add(batch)
  const cull=passFilter(batch)
  const add=(clip=.025,x=0,z=-5,size=18)=>{
    const geometry=new T.PlaneGeometry(size,size)
    geometry.rotateX(-Math.PI/2).translate(x,0,z)
    geometry.setAttribute('depth',new T.Float32BufferAttribute([2,2,2,2],1))
    return waterSurface(scene,{geometry,sky:sky.uniforms,ripples,reflectionClip:clip,roughness:.27,deep:0x113342,
      shallow:0x529390,bedOptics:{version:1,clarity:.9,absorption:.68,rainTurbidity:2,caustics:.26,causticScale:.1}})
  }
  const original=r.render, pixel=new Uint8Array(4)
  let calls, mirror
  r.render=function(root,camera) {
    const target=r.getRenderTarget()
    const name=target?.texture.name ?? 'screen'
    if(name==='Water reflection')mirror=target
    const start=performance.now()
    const result=original.call(r,root,camera)
    calls.push({name,ms:performance.now()-start,calls:r.info.render.calls,triangles:r.info.render.triangles})
    return result
  }
  const memory=()=>({...r.info.memory, programs:r.info.programs.length})
  function draw() {
    calls=[]
    const now=performance.now()
    monitor.begin(now,true,now)
    d.render(scene)
    const events=monitor.active.events
    monitor.end()
    gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel)
    if (gl.getError() || gl.isContextLost() || r.getRenderTarget()!==null || !scene.matrixWorldAutoUpdate ||
      batch.count!==160 || !r.shadowMap.autoUpdate) throw Error('Restore failed')
    return {calls,ms:performance.now()-now,memory:memory(),events}
  }
  function rgba(target) {
    const data=new Uint8Array(target.width*target.height*4)
    r.readRenderTargetPixels(target,0,0,target.width,target.height,data)
    return data
  }
  const red=bytes=>{
    let count=0
    for(let i=0;i<bytes.length;i+=4)if(bytes[i]>200&&bytes[i+1]<30&&bytes[i+2]<70)count++
    return count
  }
  const dry=draw()
  const far=add(.025,0,-240,.02)
  const distant=draw()
  far.dispose()
  const a=add(), b=add(.025,2)
  const shared=draw()
  const vp=a.mesh.material.uniforms.mirrorVP.value.clone()
  const frustum=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(eye.projectionMatrix,eye.matrixWorldInverse))
  const outside=!frustum.intersectsBox(new T.Box3().setFromObject(marker))
  const reflectedRed=red(rgba(mirror))
  const copy=canvas.toDataURL()
  const retained=draw()
  const unchanged=vp.equals(a.mesh.material.uniforms.mirrorVP.value)
  b.dispose()
  const survivor=draw()
  const c=add(.05,2)
  budget(2)
  const distinct=draw()
  budget(1)
  const capped=draw()
  budget(2)
  c.dispose()
  const controls=[]
  // Vary one input at a time. No disabling light, shadows, HDR or optical features.
  for(const variable of ['visibility','shadowInvalidation','hdrHistory','planarInvalidation']){
    batch.userData.mirrorCull=cull
    for(const condition of [false,true,true,false]){
      if(variable==='visibility')batch.userData.mirrorCull=condition?cull:null
      if(variable==='shadowInvalidation'&&condition)rig.invalidate()
      if(variable==='hdrHistory'&&condition)d.post.reset()
      if(variable!=='planarInvalidation'||condition)invalidateReflections(scene)
      const row=draw()
      controls.push({variable,condition,...row})
    }
  }
  // Recheck world content in the same unchanged pose, over repeated captures.
  batch.userData.mirrorCull=null
  invalidateReflections(scene);draw()
  const without=rgba(mirror)
  batch.userData.mirrorCull=cull
  invalidateReflections(scene);draw()
  const withCull=rgba(mirror)
  const changed=withCull.reduce((s,x,i)=>s+Number(x!==without[i]),0)
  const resize=()=>{
    const before=memory()
    for(let i=0;i<4;i++) {
      const extra=add(.025,1)
      invalidateReflections(scene)
      draw()
      extra.dispose()
    }
    const after=memory()
    return {before,after}
  }
  const lifetime=resize()
  invalidateReflections(scene)
  const invalidated=a.mesh.material.uniforms.mirrorActive.value
  const returned=draw()
  a.dispose()
  const absent=draw()
  const removed=reflectionsFor(scene)===undefined
  const report=monitor.report()
  r.render=original
  dispose(scene);clouds.dispose();ripples.dispose();d.dispose()
  return {dry,distant,shared,retained,survivor,distinct,capped,unchanged,outside,reflectedRed,
    copy,controls,changed,lifetime,invalidated,returned,absent,removed,drawSubmissions:report.drawSubmissions}
}
