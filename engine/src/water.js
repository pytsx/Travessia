import * as T from 'three'
import { sectors } from './sectors.js'
import { mirror } from './reflection.js'
import { atmosphere } from './sky.js'
import { waves } from './waves.js'
import {registerAtmosphereUniforms} from './atmosphere-visibility.js'
import {layerFogGLSL,layerFogUniforms} from './layered-fog.js'

// Horizontal geometry in world space. Depth is the distance to the bed at rest.
// The atmosphere and incident lights are supplied by the application.
export function waterSurface(
  scene,
  {
    geometry,
    sky,
    ripples,
    deep,
    shallow,
    field = waves([]),
    frozen = false,
    roughness = 0.18,
    current = [0.96, 0],
    lights = [],
    plane = new T.Plane(new T.Vector3(0, 1, 0), 0),
    follow = false,
    grid,
    shore = [],
  },
) {
  if (!geometry.getAttribute('depth') || !sky?.clouds || !ripples?.isTexture)
    throw new TypeError('Expected depth, sky and ripple texture')
  if (lights.length > 8) throw new RangeError('At most eight water lights')
  if (
    grid &&
    (!Number.isInteger(grid.columns) ||
      grid.columns < 1 ||
      !Number.isInteger(grid.rows) ||
      grid.rows < 1 ||
      geometry.index?.count !== grid.columns * grid.rows * 6 ||
      !Number.isFinite(grid.padding ?? 1.5) ||
      (grid.padding ?? 1.5) < 0)
  )
    throw new RangeError('Expected an indexed water grid with nonnegative padding')
  const params = {
    swell: { value: 1 },
    rain: { value: 0 },
    waterLight: { value: 1 },
    ...sky,
    mirrorMap: { value: null },
    mirrorVP: { value: new T.Matrix4() },
    mirrorActive: { value: 0 },
    sharpness: { value: field.sharpness ?? 0 },
    offsetXZ: { value: new T.Vector2() },
    impulses: { value: Array.from({ length: 16 }, () => new T.Vector4()) },
    count: { value: 0 },
    pulseBounds: { value: new T.Vector4() },
    banks: { value: shore.map(({ x, z, r }) => new T.Vector3(x, z, r)) },

    spectrum: { value: field.coefficients() },
    current: { value: new T.Vector2(...current) },
    clock: { value: 0 },
    roughness: { value: roughness },
    wake: { value: new T.Vector3() },
    motion: { value: new T.Vector2() },
    ice: { value: frozen ? 1 : 0 },
    ripples: { value: ripples },
    deep: { value: new T.Color(deep) },
    shallow: { value: new T.Color(shallow) },
    fogTint: { value: scene.fog?.color ?? sky.horizon.value },
    density: { value: scene.fog?.density ?? 0 },
    presentationMist:{value:0},presentationTint:{value:new T.Color()},
    ...layerFogUniforms,
    sources: { value: lights.map((l) => l.position) },
    tints: { value: lights.map((l) => l.color) },
  }
  const material = new T.ShaderMaterial({
    defines: { SOURCE_COUNT: lights.length, SHORE_COUNT: shore.length },
    uniforms: params,
    vertexShader: `attribute float depth;
  uniform vec4 spectrum[4];
  uniform float clock,ice,sharpness,swell;
  uniform vec2 offsetXZ;
  uniform vec4 impulses[16],pulseBounds;
  uniform int count;
  varying float disturbance,crest,shoreFoam;
  #if SHORE_COUNT > 0
  uniform vec3 banks[SHORE_COUNT];
  #endif
  varying vec3 world;
  varying float d;
  varying vec2 gradient;
  void main(){
    world=position;world.xz+=offsetXZ;d=depth;gradient=vec2(0.);disturbance=0.;crest=0.;shoreFoam=0.;
    float scale=(1.-ice)*smoothstep(.01,.38,d);
    for(int i=0;i<4;i++){
      vec4 w=spectrum[i];w.w*=swell;
      float phase=dot(w.xy,world.xz)-clock*w.z;
      float s=sin(phase);
      world.y+=w.w*(s+sharpness*(s*s-.5))*scale;
      gradient+=w.xy*(w.w*cos(phase)*scale*(1.+2.*sharpness*s));
      crest+=w.w*max(0.,s)*max(0.,s);
    }
    #if SHORE_COUNT > 0
    for(int i=0;i<SHORE_COUNT;i++){
      vec3 bank=banks[i];
      float edge=length(world.xz-bank.xy)-bank.z;
      shoreFoam=max(shoreFoam,1.-smoothstep(.0,1.4,abs(edge+.15)));
    }
    #endif
    // The analytic ring is zero outside the union of its supports.
    if (scale>0. && all(greaterThanEqual(world.xz,pulseBounds.xy)) && all(lessThanEqual(world.xz,pulseBounds.zw)))
    for(int i=0;i<16;++i){
      if(i>=count)break;
      vec4 a=impulses[i];
      vec2 delta=world.xz-a.xy;
      float d2=dot(delta,delta);
      if(d2>10.)continue;
      float radius=sqrt(d2+.001);
      float ring=radius-.25-a.z*1.6;
      if(abs(ring)>.511)continue;
      float envelope=a.w*(1.-smoothstep(.02,.51,abs(ring)))*(1.-smoothstep(0.,1.5,a.z))*scale;
      world.y+=sin(ring*9.)*.055*envelope;
      gradient+=delta/radius*cos(ring*9.)*.24*envelope;
      disturbance=max(disturbance,envelope);
    }
    gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
  }`,
    fragmentShader:
      atmosphere +
      `
  uniform sampler2D ripples,mirrorMap;
  uniform mat4 mirrorVP;
  uniform float mirrorActive;
  varying float disturbance,crest,shoreFoam;
  uniform float clock,density,ice,roughness,waterLight,rain;
  uniform vec2 current,motion;
  uniform vec3 wake,deep,shallow,fogTint,presentationTint;
  uniform float presentationMist;
  ${layerFogGLSL}
  #if SOURCE_COUNT > 0
  uniform vec3 sources[SOURCE_COUNT],tints[SOURCE_COUNT];
  vec3 glint(vec3 v,vec3 r,vec3 tint){
      float dist2=dot(v,v);
      float cone=max(dot(v,r)*inversesqrt(max(.00001,dist2)),0.);
      // 119 = 7 * 17. Reuse powers and the squared distance of the source.
      float c2=cone*cone, c7=c2*c2*c2*cone, c14=c7*c7, c28=c14*c14, c56=c28*c28;
      return tint*(c56*c56*c7+.007)*.68/(1.+dist2*.002);
    }
  #endif
  varying vec3 world;
  varying float d;
  varying vec2 gradient;
  void main(){
    vec2 st=world.xz-clock*current;
    vec3 ray=world-cameraPosition;
    float dist=length(ray);
    vec3 q=texture2D(ripples,st*vec2(.074,.137)+clock*.009).rgb;
    vec3 w=texture2D(ripples,st.yx*vec2(.217,.121)+vec2(clock*.017,-clock*.021)).grb;
    vec3 grain=texture2D(ripples,(st+q.xy*.12)*.52-vec2(.04,.012)*clock).rgb;
    vec2 detail=(q.xy-w.xy)*.83+(grain.xy-.5)*.38;
    vec2 slope=detail*roughness*(1.+rain*.42*(1.-ice))*mix(1.,.32,smoothstep(3.,65.,dist))-gradient;
    // One seeded impact per cell, limited to the near field. Both radius
    // and gradient change with age, disturbing the actual reflected image.
    float drops=0.;
    if(rain>0. && ice<.5 && dist<17.){
      vec2 grid=mat2(1.82,1.19,-1.19,1.82)*world.xz;
      vec3 seed=fract(vec3(floor(grid).xyx)*vec3(.1031,.1030,.0973));
      seed+=dot(seed,seed.yzx+33.33);
      seed=fract((seed.xxy+seed.yzz)*seed.zyx);
      float age=fract(clock*(1.87+seed.x)+seed.z);
      vec2 delta=fract(grid)-.5-(seed.xy-.5)*.48;
      float radius=age*(.13+.1*seed.y);
      // Outside this square the circular kernel is identically zero.
      if(max(abs(delta.x),abs(delta.y))<radius+.037){
      float ring=abs(length(delta)-radius);
      drops=(1.-smoothstep(.004,.037,ring))*(1.-age)*rain*(1.-smoothstep(5.,17.,dist));
      slope+=delta*drops*.67;
      }
    }
    float wakeMask=0.;
    if(wake.z>0. && distance(world.xz,wake.xy)<27.){
      vec2 delta=world.xz-wake.xy;
      float aft=-dot(delta,motion);
      float across=abs(dot(delta,vec2(motion.y,-motion.x)));
      float band=across-.265*aft-1.;
      float width=.42+max(0.,aft)*.071;
      float ribbon=(1.-smoothstep(.03,width,abs(band)))*smoothstep(-2.7,1.,aft)*(1.-smoothstep(3.,24.,aft));
      float wash=(1.-smoothstep(.3,1.8+.035*max(0.,aft),across))*smoothstep(1.5,3.4,aft)*(1.-smoothstep(3.,18.,aft));
      float bow=1.-smoothstep(.1,.42,abs(length(vec2(across,(aft+1.2)*.58))-1.05));
      wakeMask=wake.z*max(bow,ribbon+wash*.76)*min(1.,length(motion));
      slope+=wakeMask*detail*.52;
    }
    vec3 normal=normalize(vec3(slope.x,1.,slope.y));
    vec3 dir=ray/max(dist,.000001);
    vec3 r=reflect(dir,normal);
    vec3 refl=vec3(0.);
    float f=1.-clamp(-dot(normal,dir),0.,1.);
    float fresnel=(f*f)*(f*f);
    float occlusion=0.;
    if(mirrorActive>.5){
      vec4 coord=mirrorVP*vec4(world,1.);
      vec2 uv=.5+.5*coord.xy/max(.001,coord.w);
      uv+=vec2(slope.x,-slope.y)*vec2(.051,.126)*mix(1.,.45,smoothstep(0.,80.,dist));
      vec2 edge=min(uv,1.-uv);
      float fade=smoothstep(.0,.046,min(edge.x,edge.y))*step(.001,coord.w);
      vec4 reflected=texture2D(mirrorMap,uv);
      occlusion=reflected.a*fade;
      refl=reflected.rgb*fade;
    }
    // Only transparent/edge texels can contain sky. Do not integrate clouds
    // a second time behind opaque reflected geometry.
    if(occlusion<1.)refl+=mix(heavens(r),presentationTint,presentationMist)*(1.-occlusion);
    vec3 bed=mix(shallow,deep,smoothstep(.01,.91,d+.19*q.x));
    float scatter=smoothstep(.12,.64,crest)*max(0.,dot(-dir,starDir));
    vec3 c=mix((bed*(.68+.39*q.y)+shallow*scatter*.27)*waterLight,refl,.135+.79*fresnel);
    float breaking=smoothstep(.49,.73,crest+dot(gradient,gradient)*.43);
    float shoreline=(1.-smoothstep(.016,.22,d+(q.x-w.z)*.42))*.71;
    float energy=max(max(shoreline,shoreFoam*.84),max(wakeMask,disturbance*.94));
    float pattern=(.39*q.z+.36*w.z+.25*grain.z);
    vec2 cell=world.xz*.92+detail*.21-clock*.028;
    vec2 dx=dFdx(cell),dy=dFdy(cell);
    float bubbles=energy>.05?textureGrad(ripples,cell,dx,dy).z:.5;
    float foam=smoothstep(.66,.89,pattern+(bubbles-.5)*.6+.25*max(energy,breaking))*smoothstep(.05,.58,energy+breaking);
    // local illumination
    c+=glow*pow(max(0.,dot(r,starDir)),285.)*1.8*(1.-occlusion);
    #if SOURCE_COUNT > 0
    #pragma unroll_loop_start
    for(int i=0;i<${lights.length};i++){
      if(any(notEqual(tints[i],vec3(0.)))) c+=glint(sources[i]-world,r,tints[i]);
    }
    #pragma unroll_loop_end
    #endif
    c+=drops*vec3(.115,.17,.21)*waterLight;
    c=mix(c,vec3(.64,.8,.86)*(.52+grain.r*.57)*min(1.,waterLight),clamp(foam+energy*.066,0.,.89)*(1.-ice));
    c=mix(c,shallow*(.62+q.x+w.y)*waterLight,ice*.46);
    float waterMist=layerFogShape.x>0.?layeredFogFactor(world,cameraPosition,dist):1.-exp(-density*density*dist*dist);
    gl_FragColor=vec4(mix(c,fogTint,waterMist),1.);
    #include <colorspace_fragment>
  }`,
  })
  material.userData.water = true
  const mesh = new T.Mesh(geometry, material)
  // Defer expensive shading until nearer opaque geometry has populated depth.
  mesh.renderOrder = 90
  mesh.name = 'Water'
  scene.add(mesh)
  const unregisterAtmosphere=registerAtmosphereUniforms(scene,{mist:params.presentationMist,tint:params.presentationTint,density:params.density})
  geometry.computeBoundingBox()
  geometry.boundingBox.expandByScalar(Math.max(1.5, grid?.padding ?? 0))
  if (follow) mesh.frustumCulled = false
  if (plane) mirror(scene, mesh, params, plane)
  const visible = grid && sectors(mesh, grid.columns, grid.rows, 6, 6, false, grid.padding ?? 1.5)
  const pulses = []
  let last = -Infinity,
    next = 0
  // Keep world-space rings at earlier positions, including after the body leaves.
  function contact(t, body) {
    if (!(body.strength > 0)) return
    if (pulses.length >= 16) pulses.shift()
    pulses.push({ x: body.x, z: body.z, t, power: Math.min(1.5, body.strength) })
  }
  return {
    mesh,
    cull(camera) {
      if (visible) visible(camera, follow ? params.offsetXZ.value : null)
    },
    update(t, wake, contacts = []) {
      if (follow && wake) params.offsetXZ.value.set(Math.round(wake.x), Math.round(wake.z))
      if (t < last || frozen) {
        pulses.length = 0
        next = t
      }
      last = t
      while (pulses.length && t - pulses[0].t > 1.5) pulses.shift()
      if (!frozen && t >= next) {
        next = t + 0.19
        for (const c of contacts) contact(t, c)
        if (wake) contact(t, wake)
      }
      params.count.value = pulses.length
      const bounds = params.pulseBounds.value.set(1e30, 1e30, -1e30, -1e30)
      for (let i = 0; i < pulses.length; i++) {
        const a = pulses[i],
          age = t - a.t
        // ring = radius - .25 - 1.6 * age. Pad the .51 kernel for float rounding.
        const radius = 0.77 + age * 1.6
        bounds.x = Math.min(bounds.x, a.x - radius)
        bounds.y = Math.min(bounds.y, a.z - radius)
        bounds.z = Math.max(bounds.z, a.x + radius)
        bounds.w = Math.max(bounds.w, a.z + radius)
        params.impulses.value[i].set(a.x, a.z, age, a.power)
      }
      params.density.value = scene.fog?.density ?? 0
      params.clock.value = frozen ? 0 : t
      params.wake.value.set(wake?.x ?? 0, wake?.z ?? 0, frozen ? 0 : (wake?.strength ?? 0))
      params.motion.value.set(wake?.dx ?? 0, wake?.dz ?? 0)
    },
    dispose() {
      unregisterAtmosphere()
      mesh.removeFromParent()
      material.dispose()
      geometry.dispose()
    },
  }
}
