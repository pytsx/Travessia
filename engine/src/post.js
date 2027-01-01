import {withFogSkyRadiance} from './fog-sky-radiance.js'
import * as T from 'three'
import {layerFogUniforms} from './layered-fog.js'
import { withCutoutAOTarget } from './cutout-ao.js'
import { opticsMeter, opticsFinish } from './camera-optics-glsl.js'
import { opticalShutter } from './camera-optics.js'
import { monitor } from './diagnostics.js'

// Pixel offsets from an eight-sample sequence based on Halton (2,3). Only the final view
// moves. The culling, shadow and water cameras retain stable projections.
const offsets = [
  [0.0625, -1 / 6],
  [-0.1875, 1 / 6],
  [0.3125, -7 / 18],
  [-0.3125, -1 / 18],
  [0.1875, 5 / 18],
  [-0.0625, -5 / 18],
  [0.4375, 1 / 18],
  [-0.4375, 7 / 18],
]
const vertexShader = `
varying vec2 uvScreen;
void main(){
  uvScreen=position.xy*.5+.5;
  gl_Position=vec4(position.xy,0.,1.);
}`
const common = `
varying vec2 uvScreen;
uniform sampler2D frame;
uniform vec2 pixel;
float luma(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
`
const depth = `
uniform highp sampler2D zBuffer;
uniform vec2 clip;
uniform float divide;
float rawDepth(vec2 uv){return texture2D(zBuffer,uv).x;}
float unpackZ(float z){return (z-divide)/(1.-divide);}
float distanceZ(float z){return clip.x/(1.-unpackZ(z)*clip.y);}
`

// Reconstruct the local tangent plane from the nearest depth on each axis.
// Radial samples behind that plane or outside the world-space radius
// contribute nothing. Store the centre depth for edge-aware reconstruction.
const obscurance =
  depth +
  `
uniform vec2 invFocal;
uniform int taps;
uniform bool reset;
uniform float phase;
vec3 pointAt(vec2 uv){return vec3((uv*2.-1.)*invFocal,-1.)*distanceZ(rawDepth(uv));}
vec3 tangent(vec3 p,vec2 delta){
  vec3 a=pointAt(uvScreen+delta)-p, b=p-pointAt(uvScreen-delta);
  return abs(a.z)<abs(b.z)?a:b;
}
void main(){
  float z=rawDepth(uvScreen), d=distanceZ(z);
  // Derivatives are evaluated before any divergent branch. A 2x2 AO quad
  // covers 4x4 world pixels at medium/high quality.
  vec2 gradient=vec2(dFdx(d),dFdy(d));
  if(z<divide||d>45.){gl_FragColor=vec4(1.,d,0.,1.);return;}
  vec3 p=vec3((uvScreen*2.-1.)*invFocal,-1.)*d;
  vec3 n=cross(tangent(p,vec2(pixel.x,0.)),tangent(p,vec2(0.,pixel.y)));
  n*=inversesqrt(max(dot(n,n),1.e-14));
  float radius=clamp(.16+.055*d,.19,1.1);
  vec2 screenRadius=min(vec2(.092),radius*.5/(d*invFocal));
  float angle=6.283185*fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  // Preserve the full spiral at contacts, in the foreground and on cuts.
  // Rotate a sparse spiral over smooth, distant regions.
  bool sparse=!reset&&d>10.&&dot(gradient,gradient)<.000144*d*d&&abs(n.z)>.6;
  int budget=sparse?(taps+1)/2:taps;
  if(sparse)angle+=phase*2.399963;
  vec2 axis=vec2(cos(angle),sin(angle));
  float occlusion=0.;
  for(int i=0;i<12;i++){
    if(i>=budget)break;
    float r=(float(i)+.65)/float(budget);
    vec2 uv=uvScreen+axis*screenRadius*r;
    vec3 v=pointAt(uv)-p;
    float v2=dot(v,v);
    float h=(dot(n,v)-.004*d)*inversesqrt(v2+.00001);
    occlusion+=max(0.,h-.055)*max(0.,1.-v2/(radius*radius));
    axis=mat2(-.7374,.6755,-.6755,-.7374)*axis;
  }
  float ao=min(.48,occlusion*2.85/float(budget))*(1.-smoothstep(21.,45.,d));
  gl_FragColor=vec4(1.-ao,d,0.,1.);
}`

// A small log-average meter lives on the GPU. Weight the centre, cap
// specular outliers and adapt more slowly when entering a dark area.
const meter = depth + `
uniform sampler2D lastMeter;
uniform float dt;
uniform bool reset;
` + opticsMeter + `
void main(){
  float sum=0.,weight=0.;
  for(int y=0;y<9;y++)for(int x=0;x<16;x++){
    vec2 uv=(vec2(float(x),float(y))+.5)/vec2(16.,9.);
    vec2 p=uv-.5;
    float w=1.-1.65*dot(p,p);
    sum+=w*log2(clamp(luma(texture2D(frame,uv).rgb),.007,1.5));
    weight+=w;
  }
  float target=clamp(exp2((-2.52-sum/weight)*.36),.86,1.47);
  vec4 meterHistory=texture2D(lastMeter,vec2(.5));
  float old=meterHistory.r;
  float a=1.-exp(-dt*(target>old?1.12:2.4));
  float previous=optics.x>0.?meterHistory.g:0.;
  float gaze=optics.x>0.&&semanticFocus.x>0.?gazeFocus(semanticFocus.zw):-1.;
  float confidence=semanticConfidence(gaze);
  vec2 oldConfidence=optics.x>0.?meterHistory.ba:vec2(0.);
  float rate=confidence>0.?5.5:8.;
  vec2 weights=reset?vec2(confidence,confidence*semanticHostile):mix(oldConfidence,vec2(confidence,confidence*semanticHostile),1.-exp(-dt*rate));
  if(weights.x<.018)weights=vec2(0.);
  float prior=oldConfidence.x<.018&&confidence>0.?0.:previous;
  float focal=weights.x>0.||manualFocus>0.?adaptFocus(prior,gaze,confidence):0.;
  gl_FragColor=vec4(reset?target:mix(old,target,a),focal,weights);
}`

// Prefilter before downsampling so small highlights survive. A soft
// threshold in linear HDR keeps diffuse midtones out of the bloom pyramid.
const highlight = `
vec3 selectLight(vec2 uv){
  vec3 c=min(texture2D(frame,uv).rgb,vec3(8.));
  float peak=max(c.r,max(c.g,c.b));
  return c*smoothstep(.56,1.32,peak)*max(0.,1.-.46/max(.001,peak));
}
void main(){
  vec2 a=pixel*vec2(1.,1.), b=pixel*vec2(-1.,1.);
  gl_FragColor=vec4(.25*(selectLight(uvScreen+a)+selectLight(uvScreen-a)
                        +selectLight(uvScreen+b)+selectLight(uvScreen-b)),1.);
}`
const blur = `
uniform vec2 stepSize;
void main(){
  vec2 a=stepSize, b=vec2(a.x,-a.y);
  vec3 c=texture2D(frame,uvScreen).rgb*4.;
  c+=texture2D(frame,uvScreen+a).rgb+texture2D(frame,uvScreen-a).rgb;
  c+=texture2D(frame,uvScreen+b).rgb+texture2D(frame,uvScreen-b).rgb;
  gl_FragColor=vec4(c*.125,1.);
}`

// History is scene-linear. Reproject using the two unjittered pixel grids.
// View depth in alpha rejects disocclusions. The neighbourhood box and
// luminance confidence limit trails on animated actors and specular water.
const temporal =
  depth +
  `
uniform sampler2D past,aoMap;
uniform mat4 reprojection;
uniform float historyWeight,upscale;
uniform vec4 layerFogShape;
uniform vec4 layerFogBase;
uniform vec2 jitter;
// The native grid lands exactly on texel centres. Avoid filtering four
// half floats per tap unless reconstruction actually needs interpolation.
vec4 sceneSample(vec2 uv,ivec2 offset){
  if(upscale==0.){
    ivec2 pos=ivec2(gl_FragCoord.xy)+offset;
    return texelFetch(frame,clamp(pos,ivec2(0),textureSize(frame,0)-1),0);
  }
  return textureLod(frame,uv+vec2(offset)*pixel,0.);
}
vec3 sceneTap(vec2 uv,ivec2 offset){return sceneSample(uv,offset).rgb;}
void main(){
  vec2 uv=uvScreen;
  // At subnative scale resolve onto the output grid, independently of the
  // sample lattice of this frame. The history is already on that grid.
  vec2 source=uv+jitter;
  // Smoothstep interpolation in input texel space keeps fine details crisp
  // when magnifying. Never sharpen outside the source cell.
  if(upscale>0.){
    vec2 cell=source/pixel-.5;
    vec2 t=fract(cell);
    source=(floor(cell)+.5+mix(t,t*t*(3.-2.*t),min(1.,upscale*2.5)))*pixel;
  }
  float z=rawDepth(source);
  bool hand=z<divide;
  float d=hand?-1.:distanceZ(z);
  vec4 surfaceSample=sceneSample(source,ivec2(0));
  vec3 c=surfaceSample.rgb;
  float shade=1.;
  if(!hand){
    vec2 ao=textureLod(aoMap,source,0.).rg;
    shade=mix(ao.r,1.,smoothstep(.035,.17,abs(d-ao.g)/max(d,.01)));
    // Read confidence from the same full-resolution source texel as depth.
    // Negative metadata is distinct from ordinary material alpha. Blended
    // transparent/emissive fragments may raise it toward ordinary confidence.
    // Reuse native-color fetch, or sample the nearest depth texel when scaled.
    float metadata=surfaceSample.a;
    if(upscale>0.){
      ivec2 surface=clamp(ivec2(source*vec2(textureSize(frame,0))),ivec2(0),textureSize(frame,0)-1);
      metadata=texelFetch(frame,surface,0).a;
    }
    shade=mix(1.,shade,clamp(1.+metadata,0.,1.));
    // AO must not darken already scattered distant fog colour and reveal
    // hidden foliage silhouettes. Keep local contact shading in the clear zone.
    if(layerFogShape.x>0.)shade=mix(shade,1.,layerFogShape.x*smoothstep(layerFogShape.y,layerFogBase.y*.70,d));
  }
  // In flat, stable regions the current sample itself bounds the error
  // of reusing history. Save the four neighbour taps there.
  float variation=fwidth(luma(c));
  if(historyWeight>0.){
    vec4 prev=reprojection*vec4(uv*2.-1.,unpackZ(z)*2.-1.,1.);
    vec2 reUV=.5+.5*prev.xy/max(.00001,prev.w);
    if(hand)reUV=uv;
    vec2 edge=min(reUV,1.-reUV);
    if(min(edge.x,edge.y)>0. && (hand||prev.w>0.)){
      vec4 saved=texture2D(past,reUV);
      float difference=hand?abs(saved.a+1.):abs(saved.a-prev.w*d)/max(.01,prev.w*d);
      vec3 drift=abs(saved.rgb-c*shade);
      if(!hand&&difference<.006&&variation<.006&&max(drift.x,max(drift.y,drift.z))<.0015){
        gl_FragColor=vec4(mix(c*shade,saved.rgb,historyWeight),d);
        return;
      }
      vec3 a=sceneTap(source,ivec2(1,0));
      vec3 b=sceneTap(source,ivec2(-1,0));
      vec3 e=sceneTap(source,ivec2(0,1));
      vec3 f=sceneTap(source,ivec2(0,-1));
      vec3 lo=min(c,min(min(a,b),min(e,f))),hi=max(c,max(max(a,b),max(e,f)));
      float contrast=(luma(hi)-luma(lo))/(.05+luma(hi));
      // At native resolution the fetched current sample is still on the
      // jittered lattice. Reconstruct its centre only at a meaningful edge
      // using the already fetched cross and one conditional corner tap.
      // Preserve the authored foreground/viewmodel and emissive coverage.
      float correction=0.;
      if(!hand&&surfaceSample.a<=1.025&&upscale==0.&&contrast>.035){
        vec2 q=jitter/pixel;
        vec3 horizontal=q.x>=0.?a:b,vertical=q.y>=0.?e:f;
        vec3 diagonal=sceneTap(source,ivec2(q.x>=0.?1:-1,q.y>=0.?1:-1));
        vec3 centered=mix(mix(c,horizontal,abs(q.x)),mix(vertical,diagonal,abs(q.x)),abs(q.y));
        correction=smoothstep(.035,.14,contrast);
        c=mix(c,clamp(centered,lo,hi),correction);
      }
      float motion=length((uv-reUV)/pixel);
      float moving=smoothstep(.18,2.5,motion);
      // A distant strand may miss every sample in the current cross.
      // Keep subpixel coverage while stationary, but use the strict
      // bounds again as soon as the view moves.
      float stable=smoothstep(28.,90.,d)*(1.-moving);
      vec3 slack=min(c*.52+.008,vec3(.48))*stable;
      vec3 bounded=clamp(saved.rgb,lo*shade-slack,hi*shade+slack);
      float change=abs(luma(saved.rgb)-luma(c)*shade)/(.085+luma(c)*shade+luma(saved.rgb));
      // Subpixel silhouettes alternate between foreground and background
      // depth, even at rest. Only discard them fully under parallax.
      float reject=smoothstep(.022,.10,difference);
      float w=historyWeight*(1.-moving*reject)*(1.-(.12*(1.-stable)+.55*moving)*smoothstep(.2,.72,change));
      if(hand)w*=.72*(1.-reject);
      else if(saved.a<0.)w=0.;
      // Resolve high-contrast moving edges spatially when history is unsafe.
      vec3 neighbours=(a+b+e+f)*.25;
      // Reject stale samples behind moving silhouettes, even with a fixed
      // camera. But alternating depth at a nearly stationary edge may be
      // the other subpixel surface, if its old depth still exists in the
      // current adjacent samples. Keep the bounded history in that case;
      // actual disocclusion, moving views and emissive/viewmodel pixels
      // retain the existing rejection and distant-coverage policy.
      float edgeCoverage=0.;
      if(!hand&&surfaceSample.a<=1.025&&saved.a>0.&&moving<.30&&reject>.03&&change>.04&&contrast>.025){
        float expected=saved.a/max(prev.w,.001);
        float closest=1.e6;
        closest=min(closest,abs(distanceZ(rawDepth(source+vec2(pixel.x,0.)))-expected));
        closest=min(closest,abs(distanceZ(rawDepth(source-vec2(pixel.x,0.)))-expected));
        closest=min(closest,abs(distanceZ(rawDepth(source+vec2(0.,pixel.y)))-expected));
        closest=min(closest,abs(distanceZ(rawDepth(source-vec2(0.,pixel.y)))-expected));
        edgeCoverage=(1.-smoothstep(.03,.10,closest/max(expected,.2)))*(1.-smoothstep(.02,.30,moving));
      }
      float reactive=reject*smoothstep(.08,.4,change)*(1.-stable)*(1.-edgeCoverage);
      w*=1.-reactive;
      // Bounded detail reconstruction only where interpolation lost contrast.
      if(upscale>0.)c=clamp(c+upscale*(c-neighbours),lo,hi);
      float edgeWeight=smoothstep(.38,.9,contrast)*(1.-w)*.46*(1.-correction*.5);
      c=mix(mix(c,neighbours,edgeWeight)*shade,bounded,w);
      shade=1.;
    }
  }
  gl_FragColor=vec4(c*shade,d);
}`

// Filmic shoulder, a gentle toe and split toning. Encode the output only
// once, after all lighting and spatial filters have run in linear space.
const finish = `
uniform sampler2D lightNear,lightFar,exposure;
` + opticsFinish + `
void main(){
  vec2 uv=uvScreen;
  vec3 glow=texture2D(lightNear,uv).rgb*.115+texture2D(lightFar,uv).rgb*.15;
  vec3 c=max(vec3(0.),opticalColor(uv)+glow)*texelFetch(exposure,ivec2(0),0).r;
  float y=luma(c);
  c*=mix(vec3(.94,.995,1.06),vec3(1.045,1.012,.965),smoothstep(.025,.56,y));
  c=mix(vec3(luma(c)),c,1.045);
  c=max(c,vec3(0.));
  c=c*(2.15*c+.19)/(c*(2.15*c+.55)+.30);
  vec2 p=uv*(1.-uv);
  c*=.88+.12*smoothstep(0.,.78,16.*p.x*p.y);
  gl_FragColor=vec4(c,1.);
  #include <colorspace_fragment>
}`

function target(name, depthTexture = null, format = T.RGBAFormat) {
  const t = new T.WebGLRenderTarget(1, 1, {
    type: T.HalfFloatType,
    format,
    depthBuffer: !!depthTexture,
    depthTexture,
    minFilter: T.LinearFilter,
    magFilter: T.LinearFilter,
    generateMipmaps: false,
  })
  t.texture.name = name
  return t
}
const uniform = (value) => ({ value })
const texture = () => uniform(null)

export function postSupported(renderer) {
  // Both RG16F (occlusion + distance) and RGBA16F must be renderable.
  return renderer.extensions.has('EXT_color_buffer_float')
}

function cameraCut(previous, scene, camera, overlay, position, rotation) {
  return (
    previous.scene !== scene ||
    previous.overlay !== overlay ||
    previous.position.distanceToSquared(position) > 4 ||
    Math.abs(previous.rotation.dot(rotation)) < 0.976 ||
    Math.abs(previous.fov - camera.fov) > 6
  )
}

// Reserve the front 1/16th of depth for first-person objects. No extra colour
// buffer or destructive depth clear. Restore all camera and GL state on errors.
function drawView(renderer, scene, camera, dx, dy, overlay, overlayCam, gpu, inverse) {
  const context = renderer.getContext()
  const split = overlay ? 1 / 16 : 0
  function draw(root, eye) {
    inverse.copy(eye.projectionMatrixInverse)
    const p = eye.projectionMatrix.elements
    const x = p[8],
      y = p[9]
    try {
      p[8] -= dx
      p[9] -= dy
      eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert()
      if(root===scene)withFogSkyRadiance(root,renderer,eye,()=>renderer.render(root,eye))
      else renderer.render(root, eye)
    } finally {
      p[8] = x
      p[9] = y
      eye.projectionMatrixInverse.copy(inverse)
    }
  }
  try {
    if (overlay) context.depthRange(split, 1)
    if(gpu)gpu.pass('world',()=>draw(scene,camera));else draw(scene,camera)
    if(monitor.detailed&&monitor.active&&renderer.info?.autoReset){monitor.event('triângulosCena',renderer.info.render.triangles);monitor.event('desenhosCena',renderer.info.render.calls)}
    monitor.mark('HDR: desenho mundo')
    if (overlay) {
      context.depthRange(0, split)
      if(gpu)gpu.pass('hands',()=>draw(overlay,overlayCam));else draw(overlay,overlayCam)
      if(monitor.detailed&&monitor.active&&renderer.info?.autoReset){monitor.event('triângulosMãos',renderer.info.render.triangles);monitor.event('desenhosMãos',renderer.info.render.calls)}
      monitor.mark('HDR: desenho mãos')
    }
  } finally {
    if (overlay) context.depthRange(0, 1)
  }
  return split
}

const hdrStage=Object.freeze({obscurance:'HDR: oclusão',meter:'HDR: exposição/foco',highlight:'HDR: destaques',
  blur:'HDR: bloom',temporal:'HDR: temporal',finish:'HDR: óptica/tonemap'})

function drawMeterBloom(post,pass,exposure){
  pass('meter',exposure,post.world)
  pass('highlight',post.bright,post.world)
  post.u.stepSize.value.set(1.1/post.bright.width,1.1/post.bright.height)
  pass('blur',post.near,post.bright)
  post.u.stepSize.value.set(1.45/post.near.width,1.45/post.near.height)
  pass('blur',post.far,post.near)
}

export class PostProcess {
  constructor() {
    const geometry = new T.BufferGeometry()
    geometry.setAttribute(
      'position',
      new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3),
    )
    this.savedInverse = new T.Matrix4()
    this.u = {
      ...layerFogUniforms,
      frame: texture(),
      zBuffer: texture(),
      lastMeter: texture(),
      past: texture(),
      aoMap: texture(),
      exposure: texture(),
      lightNear: texture(),
      lightFar: texture(),
      pixel: uniform(new T.Vector2()),
      invFocal: uniform(new T.Vector2()),
      clip: uniform(new T.Vector2()),
      divide: uniform(0),
      taps: uniform(8),
      stepSize: uniform(new T.Vector2()),
      dt: uniform(0),
      reset: uniform(true),
      reprojection: uniform(new T.Matrix4()),
      historyWeight: uniform(0),
      phase: uniform(0),
      jitter: uniform(new T.Vector2()),
      upscale: uniform(0),
      optics: uniform(new T.Vector4()),
      manualFocus: uniform(0),
      fixedFarFocus: uniform(new T.Vector2()),
      semanticFocus: uniform(new T.Vector4()),
      semanticHostile: uniform(0),
      opticalSource: texture(),
    }
    this.passes = {}
    for (const [name, body] of Object.entries({
      obscurance,
      meter,
      highlight,
      blur,
      temporal,
      finish,
    })) {
      this.passes[name] = new T.ShaderMaterial({
        name: 'Travessia · ' + name,
        uniforms: this.u,
        vertexShader,
        fragmentShader: common + body,
        depthTest: false,
        depthWrite: false,
        blending: T.NoBlending,
      })
    }
    this.triangle = new T.Mesh(geometry, this.passes.finish)
    this.triangle.frustumCulled = false
    this.world = target('Linear HDR', new T.DepthTexture(1, 1))
    this.ao = target('Ambient occlusion', null, T.RGFormat)
    this.bright = target('Highlights')
    this.near = target('Bloom · near')
    this.far = target('Bloom · far')
    this.history = [target('History A'), target('History B')]
    this.meters = [target('Exposure A'), target('Exposure B')]
    this.viewProjection = new T.Matrix4()
    this.eyePosition = new T.Vector3()
    this.eyeRotation = new T.Quaternion()
    this.eyeScale = new T.Vector3()
    this.previous = { position: new T.Vector3(), rotation: new T.Quaternion(), vp: new T.Matrix4() }
    this.index = 0
    this.reset()
  }
  reset() {
    this.previous.scene = null
    this.samples = 0
  }
  resize(outW, outH, quality, scale = 1) {
    const w = Math.max(1, Math.round(outW * scale)),
      h = Math.max(1, Math.round(outH * scale))
    if (
      this.history[0].width === outW &&
      this.history[0].height === outH &&
      w === this.world.width &&
      h === this.world.height &&
      quality === this.quality
    )
      return 0
    this.reset()
    this.quality = quality
    let resized=0
    function resizeTarget(t,width,height){
      if(t.width!==width||t.height!==height)resized++
      t.setSize(width,height)
    }
    function size(t, ratio) {
      resizeTarget(t,Math.max(1, Math.ceil(w / ratio)), Math.max(1, Math.ceil(h / ratio)))
    }
    size(this.world, 1)
    for (const t of this.history) resizeTarget(t,outW,outH)
    size(this.ao, quality === 0 ? 3 : 2)
    size(this.bright, 4)
    size(this.near, 8)
    size(this.far, 16)
    this.u.pixel.value.set(1 / w, 1 / h)
    this.u.taps.value = [5, 8, 12][quality]
    return resized
  }
  present(gl, scene, cam, quality, overlay, overlayCam, drawWorld, scale = 1, optical = null, paused = false, semantic = null, gpu) {
    if (!gl.domElement.width || !gl.domElement.height) return
    const resized=this.resize(gl.domElement.width, gl.domElement.height, quality, scale)
    monitor.mark('HDR: redimensionar alvos')
    const row=monitor.active
    if(row){row.hdrResized=resized>0;row.hdrTargetsResized=resized;row.hdrPasses=0}
    const { width: w, height: h } = this.world
    const output = gl.getRenderTarget(),
      outputFace = gl.getActiveCubeFace?.() ?? 0,
      outputMip = gl.getActiveMipmapLevel?.() ?? 0,
      u = this.u,
      prev = this.previous
    const now = performance.now() * 0.001
    // A parented camera may move in world space while its local pose stays
    // fixed, or compensate rig movement without changing the rendered eye.
    // Update only its ancestor chain before deciding temporal continuity.
    let position = cam.position, rotation = cam.quaternion
    if (cam.parent) {
      cam.updateWorldMatrix(true, false)
      cam.matrixWorld.decompose(this.eyePosition, this.eyeRotation, this.eyeScale)
      position = this.eyePosition
      rotation = this.eyeRotation
    }
    const cut = cameraCut(prev, scene, cam, !!overlay, position, rotation)
    if (cut) this.samples = 0
    const [x, y] = offsets[this.samples % offsets.length]
    const index = this.index,
      history = this.history[index],
      exposure = this.meters[index]
    const pass = (name, dest, src) => {
      u.frame.value = src.texture
      monitor.mark('HDR: preparar passe')
      // The final pass writes into the caller's exact attachment. The
      // intermediate HDR targets are exclusively owned 2D surfaces.
      if (name === 'finish') gl.setRenderTarget(dest, outputFace, outputMip)
      else gl.setRenderTarget(dest)
      monitor.mark('HDR: vincular alvos')
      this.triangle.material = this.passes[name]
      gl.render(this.triangle, cam)
      monitor.mark(hdrStage[name])
      if(row)row.hdrPasses++
    }
    monitor.mark('HDR: preparar frame')
    try {
      gl.setRenderTarget(this.world)
      monitor.mark('HDR: vincular mundo')
      drawWorld(scene, gl, cam, quality, () => {
        this.viewProjection.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)
        u.divide.value = withCutoutAOTarget(this.world, scene, () =>
          drawView(gl, scene, cam, (2 * x) / w, (2 * y) / h, overlay, overlayCam,gpu,this.savedInverse))
      },gpu)
      u.zBuffer.value = this.world.depthTexture
      u.clip.value.set(cam.near, 1 - cam.near / cam.far)
      u.invFocal.value.set(
        1 / cam.projectionMatrix.elements[0],
        1 / cam.projectionMatrix.elements[5],
      )
      u.reset.value = cut
      u.phase.value = this.samples % 8
      u.upscale.value = (1 - scale) * 1.6
      // The temporal resolve always knows the actual raster sample phase,
      // including native-scale reconstruction. Native optics retain their
      // existing source metadata coordinates after the temporal pass.
      u.jitter.value.set(x / w, y / h)
      if(gpu)gpu.pass('hdrAO',()=>pass('obscurance',this.ao,this.world));else pass('obscurance', this.ao, this.world)
      u.dt.value = Math.min(0.12, Math.max(0, now - (prev.time ?? now)))
      const aperture=optical?.enabled?optical.aperture:0
      const shutter=optical?.enabled?opticalShutter(optical,now-(prev.time??now),cut,paused):0
      u.optics.value.set(aperture,optical?.maxBlur??0,shutter,optical?.maxMotion??0)
      u.manualFocus.value=optical?.focus?1/optical.focus:0
      u.fixedFarFocus.value.set(optical?.farFocus??0,optical?.farStrength??0)
      u.semanticFocus.value.set(semantic?.distance??0,semantic?.tolerance??0,semantic?.uv?.[0]??.5,semantic?.uv?.[1]??.5)
      u.semanticHostile.value=semantic?.relation==='hostile'?1:0
      u.lastMeter.value = this.meters[1 - index].texture
      if(gpu)gpu.pass('hdrMeterBloom',()=>drawMeterBloom(this,pass,exposure));else drawMeterBloom(this,pass,exposure)
      u.reprojection.value.copy(this.viewProjection).invert().premultiply(prev.vp)
      u.aoMap.value = this.ao.texture
      u.past.value = this.history[1 - index].texture
      u.historyWeight.value = Math.min(0.84, this.samples / (this.samples + 1))
      if(gpu)gpu.pass('hdrTemporal',()=>pass('temporal',history,this.world));else pass('temporal', history, this.world)
      if(scale===1)u.jitter.value.set(0,0)
      u.lightNear.value = this.near.texture
      u.lightFar.value = this.far.texture
      u.exposure.value = exposure.texture
      u.opticalSource.value=this.world.texture
      if(gpu)gpu.pass('hdrFinish',()=>pass('finish',output,history));else pass('finish',output,history)
      prev.position.copy(position)
      prev.rotation.copy(rotation)
      prev.fov = cam.fov
      prev.overlay = !!overlay
      prev.vp.copy(this.viewProjection)
      prev.scene = scene
      prev.time = now
      this.index = 1 - index
      this.samples++
    } catch (err) {
      this.reset()
      throw err
    } finally {
      if (gl.getRenderTarget() !== output || (gl.getActiveCubeFace?.() ?? 0) !== outputFace ||
          (gl.getActiveMipmapLevel?.() ?? 0) !== outputMip) gl.setRenderTarget(output, outputFace, outputMip)
      monitor.mark('pós-processamento')
    }
  }
  dispose() {
    for (const t of [
      this.world,
      this.ao,
      this.bright,
      this.near,
      this.far,
      ...this.history,
      ...this.meters,
    ])
      t.dispose()
    this.triangle.geometry.dispose()
    for (const mat of Object.values(this.passes)) mat.dispose()
    this.reset()
  }
}
