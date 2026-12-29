import { daylight, dispose, Display, atmosphereDome, waterSurface } from '@travessia/engine/graphics'
import * as T from '@travessia/engine/three'

export function probe(incremental = false) {
  const report = []
  for (const quality of [0, 1, 2]) {
    const display = new Display(document.createElement('canvas'), { quality })
    // Compare shadow-composition paths at the same fixed pixel grid. The
    // real-time adaptive controller is tested independently, and a timing
    // threshold between these sequential A/B draws would change dimensions.
    display.adapt = () => 1
    const gl = display.gl
    const ctx = gl.getContext()
    // Fixed geometry, light direction, material and projection for both paths.
    const regions = []
    function world(depthComposition, index) {
      const scene = new T.Scene()
      if (!incremental) scene.background = new T.Color(0x293149)
      scene.fog = new T.FogExp2(0x293149, 0.02)
      const sky = {
        starDir: { value: new T.Vector3(0.5, 1, 0.7).normalize() },
        rain: { value: 0 },
      }
      const rig = daylight(scene, {
        sky,
        quality,
        depthComposition,
        incrementalShadows: incremental && index === 1,
        span: 18,
        range: 22,
        color: 0xfff8ef,
        fill: 0x8899bb,
        ground: 0x394051,
      })
      const floor = new T.Mesh(
        new T.PlaneGeometry(60, 60).rotateX(-Math.PI / 2),
        new T.MeshPhongMaterial({ color: 0x8e9d80 }),
      )
      floor.receiveShadow = true
      scene.add(floor)
      const make = (x, y, z, staticShadow, alpha = false) => {
        const mat = new T.MeshPhongMaterial({ color: 0xdab597, side: T.DoubleSide })
        if (alpha) {
          const pixels = new Uint8Array(4 * 4 * 4).fill(255)
          for (let n = 0; n < 16; n++) pixels[n * 4 + 3] = (n + (n >> 2)) % 2 ? 255 : 0
          const map = new T.DataTexture(pixels, 4, 4)
          map.needsUpdate = true
          mat.map = map
          mat.alphaTest = 0.5
        }
        const mesh = new T.Mesh(
          alpha ? new T.PlaneGeometry(3, 3) : new T.BoxGeometry(1.7, 3, 1.6),
          mat,
        )
        mesh.castShadow = mesh.receiveShadow = true
        mesh.userData.staticShadow = staticShadow
        mesh.position.set(x, y, z)
        scene.add(mesh)
        return mesh
      }
      const trunk = make(-1, 1.5, 0, true)
      const foliage = make(-0.4, 3, -0.5, true, true)
      const actor = make(1, 1.5, 0.7, false)
      return { scene, rig, actor, trunk, foliage, sky }
    }
    const worlds = [incremental ? 'draw' : 'blit', 'draw'].map(world)
    display.cam.position.set(3, 5, 9)
    display.cam.lookAt(0, 0.65, 0)
    let copies = 0,
      seeds = 0,
      stateQueries = 0,
      composing = false
    const oldCopy = gl.copyTextureToTexture.bind(gl)
    const oldRender = gl.render.bind(gl)
    const getParameter = ctx.getParameter.bind(ctx)
    ctx.getParameter = (p) => {
      if (
        composing &&
        [
          ctx.UNPACK_ROW_LENGTH,
          ctx.UNPACK_IMAGE_HEIGHT,
          ctx.UNPACK_SKIP_PIXELS,
          ctx.UNPACK_SKIP_ROWS,
          ctx.UNPACK_SKIP_IMAGES,
        ].includes(p)
      )
        stateQueries++
      return getParameter(p)
    }
    gl.copyTextureToTexture = (...args) => {
      if (!args[0].isDepthTexture) return oldCopy(...args)
      copies++
      composing = true
      try {
        return oldCopy(...args)
      } finally {
        composing = false
      }
    }
    gl.render = (mesh, cam) => {
      if (mesh.material?.name !== 'Travessia · composição de profundidade')
        return oldRender(mesh, cam)
      const target = gl.getRenderTarget()
      if (target.scissorTest) regions.push(target.scissor.toArray())
      seeds++
      composing = true
      try {
        return oldRender(mesh, cam)
      } finally {
        composing = false
      }
    }
    const channels = []
    const snapshots = []
    for (let frame = 0; frame < 6; frame++) {
      if (frame === 4) {
        display.cam.position.x += 8
        display.cam.lookAt(0, 0.65, 0)
      }
      const results = worlds.map(({ scene, rig, actor, trunk, foliage, sky }) => {
        if (frame === 3) {
          // Move the sun and explicitly invalidate the cached static layer.
          sky.starDir.value.set(-0.6, 1, 0.4).normalize()
          rig.invalidate()
        }
        if (frame === 5) {
          scene.remove(trunk, foliage)
          rig.invalidate()
        }
        actor.position.x = incremental && frame === 1 ? 5 : 1 - frame * 0.55
        actor.position.z = 0.7 - frame * 0.4
        rig.update(frame * 0.1)
        const prev = [copies, seeds, stateQueries]
        display.present(scene)
        const image = new Uint8Array(ctx.drawingBufferWidth * ctx.drawingBufferHeight * 4)
        ctx.readPixels(
          0,
          0,
          ctx.drawingBufferWidth,
          ctx.drawingBufferHeight,
          ctx.RGBA,
          ctx.UNSIGNED_BYTE,
          image,
        )
        const fog = new Uint8Array(rig.fog.width * rig.fog.height * 4)
        gl.readRenderTargetPixels(rig.fog, 0, 0, rig.fog.width, rig.fog.height, fog)
        if (ctx.getError() !== 0)
          throw Error('Erro WebGL na qualidade ' + quality + ' quadro ' + frame)
        channels.push([copies - prev[0], seeds - prev[1], stateQueries - prev[2]])
        return { image, fog }
      })
      function diff(a, b) {
        if (a.length !== b.length) throw Error('Comparação A/B com tamanhos diferentes: ' + a.length + ' / ' + b.length)
        let max = 0,
          n = 0,
          sum = 0
        for (let k = 0; k < a.length; k++) {
          const d = Math.abs(a[k] - b[k])
          max = Math.max(max, d)
          sum += d
          n += Number(d > 1)
        }
        return { max, mean: sum / a.length, largerThanOne: n, len: a.length }
      }
      const image = diff(results[0].image, results[1].image),
        fog = diff(results[0].fog, results[1].fog)
      snapshots.push({ image, fog })
    }
    // Keep the fixture nontrivial: fog data must contain lit volume.
    const { rig } = worlds[1]
    const fog = new Uint8Array(rig.fog.width * rig.fog.height * 4)
    gl.readRenderTargetPixels(rig.fog, 0, 0, rig.fog.width, rig.fog.height, fog)
    report.push({ quality, regions, channels, snapshots, lit: fog.some((n) => n > 0) })
    for (const w of worlds) {
      w.scene.add(w.trunk, w.foliage)
      dispose(w.scene)
    }
    ctx.getParameter = getParameter
    gl.copyTextureToTexture = oldCopy
    gl.render = oldRender
    display.dispose()
  }
  return report
}

// A low sun moves the native BoxGeometry receiver/caster through the shadow
// texel grid, reproducing the regular stripes of an otherwise unoccluded
// plane. Disabling receive is only an oracle; the actual render keeps both
// cast and receive enabled, and the projected ground shadow is mandatory.
export function receiverPlaneProbe() {
  const results=[]
  for (const quality of [0,1,2]) {
    const display=new Display(document.createElement('canvas'),{quality,fov:58})
    display.adapt=()=>1
    const gl=display.gl,ctx=gl.getContext(),cam=display.cam
    const scene=new T.Scene()
    scene.background=new T.Color(0xb6c8d2)
    scene.fog=new T.FogExp2(0xa1bdce,.016)
    const dir=new T.Vector3(-.1330957325590431,.3884199415980395,-.9118198697898328)
    const rig=daylight(scene,{sky:{starDir:{value:dir},rain:{value:0}},quality,
      span:48,range:34,color:0xffebc8,intensity:2.7,fill:0xbad8fa,ground:0x50514a,ambient:1.15})
    const floor=new T.Mesh(new T.PlaneGeometry(60,60).rotateX(-Math.PI/2),
      new T.MeshStandardMaterial({color:0x89908a,roughness:.92}))
    floor.castShadow=floor.receiveShadow=floor.userData.staticShadow=true
    scene.add(floor)
    const cube=new T.Mesh(new T.BoxGeometry(1,1,1),new T.MeshStandardMaterial({color:0x8aa6b9,roughness:.76}))
    cube.scale.setScalar(1.08);cube.position.set(0,.54,0);cube.castShadow=cube.receiveShadow=true;scene.add(cube)
    function render(t) {
      rig.update(t);display.present(scene)
      const width=ctx.drawingBufferWidth,height=ctx.drawingBufferHeight,rgba=new Uint8Array(width*height*4)
      ctx.readPixels(0,0,width,height,ctx.RGBA,ctx.UNSIGNED_BYTE,rgba)
      if (ctx.getError()!==0)throw Error('Receiver-plane GL error '+quality)
      return {width,height,rgba}
    }
    const faceCorners={
      top:[[-.5,.5,-.5],[.5,.5,-.5],[.5,.5,.5],[-.5,.5,.5]],
      back:[[.5,-.5,-.5],[-.5,-.5,-.5],[-.5,.5,-.5],[.5,.5,-.5]],
      left:[[-.5,.5,-.5],[-.5,-.5,-.5],[-.5,-.5,.5],[-.5,.5,.5]],
    }
    function polygon(face,width,height,inset=1) {
      const points=faceCorners[face].map(p=>new T.Vector3(...p).applyMatrix4(cube.matrixWorld).project(cam))
        .map(p=>[(p.x*.5+.5)*width,(p.y*.5+.5)*height])
      const center=points.reduce((v,p)=>[v[0]+p[0]/4,v[1]+p[1]/4],[0,0])
      return points.map(p=>p.map((v,i)=>center[i]+(v-center[i])*inset))
    }
    function contains(poly,x,y) {
      let pos=false,neg=false
      for(let i=0;i<poly.length;i++) {
        const a=poly[i],b=poly[(i+1)%poly.length],d=(b[0]-a[0])*(y-a[1])-(b[1]-a[1])*(x-a[0])
        pos||=d>0;neg||=d<0
      }
      return !(pos&&neg)
    }
    function metric(actual,oracle,poly) {
      let count=0,marked=0,mean=0
      for(let y=0;y<actual.height;y++)for(let x=0;x<actual.width;x++) {
        if(!contains(poly,x+.5,y+.5))continue
        const n=(y*actual.width+x)*4,d=(oracle.rgba[n]+oracle.rgba[n+1]+oracle.rgba[n+2]-
          actual.rgba[n]-actual.rgba[n+1]-actual.rgba[n+2])/3
        count++;marked+=Number(d>5);mean+=d
      }
      return {count,marked,ratio:marked/Math.max(1,count),mean:mean/Math.max(1,count)}
    }
    for(const {position,face} of [{position:[-2.8,2.4,3.7],face:'left'},{position:[-2.8,2.4,-3.7],face:'back'}]) {
      cam.position.fromArray(position);cam.lookAt(0,.45,0);cam.updateMatrixWorld(true)
      cube.position.set(0,.54,0);cube.castShadow=cube.receiveShadow=true;rig.invalidate()
      render(0)
      const priorCapture=rig.captures
      cube.position.set(dir.x*.12,.54,dir.z*.12)
      const stale=render(1/120),staleCapture=rig.captures,fresh=render(.1),freshCapture=rig.captures
      cube.receiveShadow=false
      const oracle=render(.1)
      const faces=['top',face].map(name=>({
        name,stale:metric(stale,oracle,polygon(name,fresh.width,fresh.height,.65)),
        fresh:metric(fresh,oracle,polygon(name,fresh.width,fresh.height,.65))
      }))
      cube.castShadow=false
      const castOff=render(.2)
      let shadowPixels=0
      for(let y=0;y<fresh.height*.42;y++)for(let x=0;x<fresh.width;x++) {
        const n=(y*fresh.width+x)*4
        const difference=(castOff.rgba[n]+castOff.rgba[n+1]+castOff.rgba[n+2]-
          oracle.rgba[n]-oracle.rgba[n+1]-oracle.rgba[n+2])/3
        shadowPixels+=Number(difference>10)
      }
      results.push({quality,face,faces,shadowPixels,priorCapture,staleCapture,freshCapture})
    }
    dispose(scene);display.dispose()
  }
  return results
}

// Actual sequential scene consumers share one material, but not light data.
// Separate materials provide a native visual oracle. The mirror and color
// passes must be identical through A->B->A, even after the former rig releases.
export function streamingMaterialProbe(){
  const display=new Display(document.createElement('canvas'),{quality:1,fov:58})
  display.adapt=()=>1
  const gl=display.gl,ctx=gl.getContext(),camera=display.cam
  camera.position.set(4,5,8);camera.lookAt(0,.6,0)
  const clouds=new T.Data3DTexture(new Uint8Array(8).fill(128),2,2,2)
  clouds.format=T.RedFormat;clouds.needsUpdate=true
  const ripples=new T.DataTexture(new Uint8Array(16).fill(128),2,2)
  ripples.needsUpdate=true
  const pixels=new Uint8Array([177,142,114,255,110,190,146,255,83,117,191,255,224,163,78,255])
  const colorMap=new T.DataTexture(pixels,2,2);colorMap.needsUpdate=true
  const material=()=>new T.MeshStandardMaterial({color:0x91a3b0,roughness:.75,map:colorMap})
  const shared=material()
  const base={compile:shared.onBeforeCompile,render:shared.onBeforeRender,key:shared.customProgramCacheKey}
  // The very same material is used by the native-only preparation path
  // before it returns to its cached daylight shader. This is an actual
  // WebGL compile/render, not fabricated uniforms or a second renderer.
  const plain=new T.Scene(),plainMesh=new T.Mesh(new T.BoxGeometry(1.7,2.6,1.5),shared)
  plainMesh.position.y=1.3;plain.add(plainMesh)
  function primeNative(){
    const prior={compile:shared.onBeforeCompile,render:shared.onBeforeRender,key:shared.customProgramCacheKey}
    shared.onBeforeCompile=base.compile;shared.onBeforeRender=base.render;shared.customProgramCacheKey=base.key;shared.needsUpdate=true
    try{gl.render(plain,camera)}finally{
      shared.onBeforeCompile=prior.compile;shared.onBeforeRender=prior.render;shared.customProgramCacheKey=prior.key;shared.needsUpdate=true
    }
    if(ctx.getError()!==0)throw Error('Native-only preparation draw failed')
  }
  function world(variant,mat){
    const scene=new T.Scene(),cold=variant===1
    scene.background=new T.Color(cold?0x355183:0x986d47)
    scene.fog=new T.FogExp2(cold?0x607aaf:0xb89173,.022)
    const sky=atmosphereDome(scene,{clouds,pole:cold?0x355183:0x986d47,horizon:cold?0x607aaf:0xb89173,
      glow:0xffdcb0,cloudDark:0x343b50,cloudLight:0xeeeeee,starDir:cold?[-.6,1,.5]:[.6,1,.5]})
    const rig=daylight(scene,{sky:sky.uniforms,quality:1,span:18,range:22,
      color:cold?0x8ba8ff:0xffd39b,fill:cold?0xa0b8ff:0xf9bb84,ground:0x414249})
    const floor=new T.Mesh(new T.PlaneGeometry(20,20).rotateX(-Math.PI/2),new T.MeshStandardMaterial({color:0x756b55,roughness:.95}))
    floor.position.y=-.25;floor.receiveShadow=true;scene.add(floor)
    const box=new T.Mesh(new T.BoxGeometry(1.7,2.6,1.5),mat)
    box.position.set(0,1.3,0);box.castShadow=box.receiveShadow=true;scene.add(box)
    const waterGeo=new T.PlaneGeometry(20,20).rotateX(-Math.PI/2)
    waterGeo.setAttribute('depth',new T.BufferAttribute(new Float32Array(4).fill(1),1))
    const water=waterSurface(scene,{geometry:waterGeo,sky:sky.uniforms,ripples,deep:0x1d3948,shallow:0x557684})
    return {scene,rig,box,water}
  }
  const reference=[world(0,material()),world(1,material())],stream=[world(0,shared),world(1,shared)]
  let mirrorTarget=null
  const oldBind=gl.setRenderTarget
  gl.setRenderTarget=function(target,...args){if(target?.texture?.name==='Water reflection')mirrorTarget=target;return oldBind.call(this,target,...args)}
  function capture(w){
    mirrorTarget=null;w.rig.invalidate();w.rig.update(1);w.water.update(1)
    w.water.mesh.material.uniforms.mirrorActive.value=0
    display.present(w.scene)
    const color=new Uint8Array(ctx.drawingBufferWidth*ctx.drawingBufferHeight*4)
    ctx.readPixels(0,0,ctx.drawingBufferWidth,ctx.drawingBufferHeight,ctx.RGBA,ctx.UNSIGNED_BYTE,color)
    if(!mirrorTarget)throw Error('native water reflection did not draw')
    const reflection=new Uint8Array(mirrorTarget.width*mirrorTarget.height*4)
    gl.readRenderTargetPixels(mirrorTarget,0,0,mirrorTarget.width,mirrorTarget.height,reflection)
    const fog=new Uint8Array(w.rig.fog.width*w.rig.fog.height*4)
    gl.readRenderTargetPixels(w.rig.fog,0,0,w.rig.fog.width,w.rig.fog.height,fog)
    return {color,reflection,fog,programs:gl.info.programs.length,error:ctx.getError()}
  }
  function diff(a,b){
    if(a.length!==b.length)throw Error('different image shape')
    let max=0,sum=0,changed=0
    for(let k=0;k<a.length;k++){const d=Math.abs(a[k]-b[k]);max=Math.max(max,d);sum+=d;changed+=Number(d!==0)}
    return {max,mean:sum/a.length,changed,channels:a.length}
  }
  const compare=(a,b)=>({color:diff(a.color,b.color),reflection:diff(a.reflection,b.reflection),fog:diff(a.fog,b.fog),programs:a.programs,error:a.error})
  try{
    const oracle=reference.map(capture)
    // Warm both native-only and daylight variants before counting cache size.
    capture(stream[0]);primeNative();const initial=gl.info.programs.length
    if(gl.properties.get(shared).uniforms?.solarDepth)throw Error('Native-only variant did not replace the daylight uniform table')
    const a=capture(stream[0]),b=capture(stream[1])
    primeNative()
    const again=capture(stream[0]),back=capture(stream[1])
    stream[0].rig.dispose()
    const afterRelease=capture(stream[1])
    return {initial,variation:compare(oracle[0],oracle[1]),samples:[compare(a,oracle[0]),compare(b,oracle[1]),compare(again,oracle[0]),compare(back,oracle[1]),compare(afterRelease,oracle[1])]}
  }finally{
    gl.setRenderTarget=oldBind
    for(const w of [...reference,...stream])dispose(w.scene)
    plainMesh.geometry.dispose();colorMap.dispose();clouds.dispose();ripples.dispose();display.dispose()
  }
}
