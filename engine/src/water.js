import * as T from 'three'
import { sectors } from './sectors.js'
import { localSpecularGLSL } from './specular-environment.js'
import { mirror } from './reflection.js'
import { atmosphere } from './sky.js'
import { waves } from './waves.js'
import {registerAtmosphereUniforms} from './atmosphere-visibility.js'
import {layerFogGLSL,layerFogUniforms,syncAngularAtmosphereVariant} from './layered-fog.js'
import {fogSkyUniforms,copyFogSkyUniforms,fogSkySamplingGLSL,fogSkyTransferGLSL} from './fog-sky-radiance.js'

// Optional optical presentation for actual shallow geometry. No refraction
// buffer or new render pass: transmit the already rendered opaque bed, keep
// the mirror's contribution and project a small animated light pattern at
// the estimated refracted bed position. Omitted profile = exact old surface.
export function defineWaterBedOptics(profile) {
  if(profile===undefined)return undefined
  const keys=['version','clarity','absorption','rainTurbidity','caustics','causticScale',...(profile?.version===2?['bodyExtinction']:[])]
  if(!profile||typeof profile!=='object'||Array.isArray(profile)||Object.keys(profile).length!==keys.length||keys.some(k=>!Object.hasOwn(profile,k))||![1,2].includes(profile.version))
    throw new RangeError('Invalid water bed optics')
  for(const [k,lo,hi] of [['clarity',0,1],['absorption',.05,4],['rainTurbidity',0,4],['caustics',0,.45],['causticScale',.025,.3]])
    if(!Number.isFinite(profile[k])||profile[k]<lo||profile[k]>hi)throw new RangeError('Invalid water bed optics '+k)
  if(profile.version===2&&(!Number.isFinite(profile.bodyExtinction)||profile.bodyExtinction<.2||profile.bodyExtinction>5))throw RangeError('Invalid water body extinction')
  return Object.freeze({...profile})
}
// CPU reference for the optical budget; sampled metres and normalized sky
// inputs match the shader. Reflected energy never passes through the water.
export function sampleWaterBedOptics(profile,{depth=0,refractedY=1,fresnel=0,rain=0,distance=0,waterLight=1,overcast=0,night=0,source=1,sunHeight=1,shadow=1,waterOffset=0}={}) {
  const p=defineWaterBedOptics(profile),clamp=x=>Math.max(0,Math.min(1,x))
  const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t)}
  const physical=p.version===2
  if(physical)depth=Math.max(0,depth+waterOffset)
  const reflection=physical ? .020373+.959627*clamp(fresnel):.135+.79*clamp(fresnel),travel=Math.max(0,depth)/Math.max(.3,refractedY)
  const transmission=p.clarity*(1-reflection)*Math.exp(-travel*(p.absorption+p.rainTurbidity*clamp(rain)))*(1-.45*clamp(rain))*(1-.7*smooth(24,70,distance))
  const light=clamp(source)*clamp(waterLight)*(1-.9*clamp(overcast))*(1-.92*clamp(rain))*(1-.88*clamp(night))*smooth(.035,.24,sunHeight)*clamp(shadow)
  const caustics=(physical?0:p.caustics)*transmission*smooth(.025,.13,depth)*(1-smooth(.7,1.7,travel))*(1-smooth(16,28,distance))*light
  return {reflection,transmission,alpha:1-transmission,caustics,travel}
}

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
    bedOptics,
    current = [0.96, 0],
    lights = [],
    plane = new T.Plane(new T.Vector3(0, 1, 0), 0),
    reflectionClip = .025,
    follow = false,
    grid,
    shore = [],
  },
) {
  if (!geometry.getAttribute('depth') || !sky?.clouds || !ripples?.isTexture)
    throw new TypeError('Expected depth, sky and ripple texture')
  if (!Number.isFinite(reflectionClip) || reflectionClip < 0 || reflectionClip > .25 ||
      (plane && (!plane.isPlane || !Number.isFinite(plane.constant) ||
       !(Math.abs(plane.normal.lengthSq()-1) < 1e-5)))) throw RangeError('Water reflection plane or clip')
  const opticalProfile=defineWaterBedOptics(bedOptics), optical=!frozen&&opticalProfile&&opticalProfile.clarity>0, physicalDepth=optical&&opticalProfile.version===2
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
  const radiance=fogSkyUniforms()
  const params = {
    ...radiance,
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
    ...(physicalDepth?{bodyExtinction:{value:opticalProfile.bodyExtinction}}:{}),
    ...(optical?{waterBedOptics:{value:new T.Vector4(opticalProfile.clarity,opticalProfile.absorption,opticalProfile.rainTurbidity,opticalProfile.caustics)},causticScale:{value:opticalProfile.causticScale}}:{}),
    sources: { value: lights.map((l) => l.position) },
    tints: { value: lights.map((l) => l.color) },
  }
  const material = new T.ShaderMaterial({
    defines: { SOURCE_COUNT: lights.length, SHORE_COUNT: shore.length,...(optical?{WATER_BED_OPTICS:1}:{}),...(physicalDepth?{WATER_DEPTH_OPTICS:1}:{}),...(sky.spatialSkyField?{SPATIAL_SKY:1}:{}),...(sky.spatialSkyCumulus?.value?{SPATIAL_SKY_CUMULUS:1,SPATIAL_SKY_CUMULUS_REFLECT:1}:{}),...(sky.spatialSkyComposition?.value?{SPATIAL_SKY_COMPOSITION:1}:{}) },
    // Opaque scene (including native terrain) is resolved first. Keep depth
    // writes on so water still occludes later transparent world effects.
    transparent: !!optical,
    depthWrite: true,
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
  #ifdef WATER_DEPTH_OPTICS
  varying float opticalDepth;
  #endif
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
    #ifdef WATER_DEPTH_OPTICS
    opticalDepth=max(0.,d+world.y-position.y);
    #endif
    gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
  }`,
    fragmentShader:
      atmosphere +
      `
  ${localSpecularGLSL}
  uniform sampler2D ripples,mirrorMap;
  uniform mat4 mirrorVP;
  uniform float mirrorActive;
  varying float disturbance,crest,shoreFoam;
  uniform float clock,density,ice,roughness,waterLight,rain;
  uniform vec2 current,motion;
  uniform vec3 wake,deep,shallow,fogTint,presentationTint;
  uniform float presentationMist;
  #ifdef WATER_BED_OPTICS
  uniform vec4 waterBedOptics;
  uniform float causticScale;
  #ifdef WATER_DEPTH_OPTICS
  uniform float bodyExtinction;
  #endif
  #endif
  ${layerFogGLSL}
  #ifdef ANGULAR_ATMOSPHERE
  ${fogSkySamplingGLSL}
  ${fogSkyTransferGLSL}
  #endif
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
  #ifdef WATER_DEPTH_OPTICS
  varying float opticalDepth;
  #endif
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
    #ifdef WATER_DEPTH_OPTICS
    float reflection=.020373+.959627*fresnel*f;
    #endif
    float occlusion=0.;
    if(mirrorActive>0.){
      vec4 coord=mirrorVP*vec4(world,1.);
      vec2 uv=.5+.5*coord.xy/max(.001,coord.w);
      uv+=vec2(slope.x,-slope.y)*vec2(.051,.126)*mix(1.,.45,smoothstep(0.,80.,dist));
      vec2 edge=min(uv,1.-uv);
      float fade=mirrorActive*smoothstep(.0,.046,min(edge.x,edge.y))*step(.001,coord.w);
      vec4 reflected=texture2D(mirrorMap,uv);
      occlusion=reflected.a*fade;
      refl=reflected.rgb*fade;
    }
    // Only transparent/edge texels can contain sky. Do not integrate clouds
    // a second time behind opaque reflected geometry.
    if(occlusion<1.){
      vec3 reflectedSky=heavens(r,world);
      #ifdef ANGULAR_ATMOSPHERE
      if(fogSkyEnabled>.5)reflectedSky=mix(reflectedSky,fogSkySample(),infiniteFogFactor(world,r));
      #endif
      refl+=mix(reflectedSky,presentationTint,presentationMist)*(1.-occlusion);
    }
    #ifdef LOCAL_SPECULAR
    if(mirrorActive<1.)refl+=localSpecular(world,r,roughness)*(1.-mirrorActive)*(1.-presentationMist);
    #endif
    vec3 bed=mix(shallow,deep,smoothstep(.01,.91,d+.19*q.x));
    float scatter=smoothstep(.12,.64,crest)*max(0.,dot(-dir,starDir));
    vec3 c=mix((bed*(.68+.39*q.y)+shallow*scatter*.27)*waterLight,refl,.135+.79*fresnel);
    #ifdef WATER_BED_OPTICS
    // Beer-Lambert extinction through the local depth and entering ray.
    // Keep reflected energy *absolute*: remove only the transmitted
    // portion of the water-body tint, then composite the actual opaque bed.
    vec3 transmittedRay=refract(dir,normal,1./1.333);
    #ifdef WATER_DEPTH_OPTICS
    float travel=opticalDepth/max(.3,-transmittedRay.y);
    float transmission=waterBedOptics.x*(1.-reflection)*exp(-travel*(waterBedOptics.y+waterBedOptics.z*rain))*(1.-.45*rain)*(1.-.7*smoothstep(24.,70.,dist));
    vec3 volumeTint=mix(shallow,deep,1.-exp(-travel*bodyExtinction));
    c=volumeTint*(.92+.16*q.y)*waterLight*max(0.,1.-reflection-transmission)+refl*reflection;
    #else
    float travel=max(0.,d)/max(.3,-transmittedRay.y);
    float transmission=waterBedOptics.x*(1.-(.135+.79*fresnel))*exp(-travel*(waterBedOptics.y+waterBedOptics.z*rain))*(1.-.45*rain)*(1.-.7*smoothstep(24.,70.,dist));
    c-=(bed*(.68+.39*q.y)+shallow*scatter*.27)*waterLight*transmission;
    // Approximate the bottom intersection (not screen-space refraction).
    // Two already-resident ripple samples form curved intersecting ridges.
    // Project them in world metres, advect with time/current, and antialias
    // thin light lines at distance. No new texture, geometry or capture.
    vec2 floorXZ=world.xz+travel*transmittedRay.xz;
    vec2 sampleXZ=floorXZ*causticScale;
    vec2 cdx=dFdx(sampleXZ),cdy=dFdy(sampleXZ);
    float aa=min(.1,3.5*max(length(cdx),length(cdy)));
    float causticGate=waterBedOptics.w*transmission*smoothstep(.025,.13,d)*(1.-smoothstep(.7,1.7,travel))*(1.-smoothstep(16.,28.,dist));
    causticGate*=clamp(max(glow.r,max(glow.g,glow.b)),0.,1.)*clamp(waterLight,0.,1.)*(1.-.9*overcast)*(1.-.92*rain)*(1.-.88*night)*smoothstep(.035,.24,starDir.y);
    float causticRidge=0.;
    if(causticGate>.001){
      vec2 at=sampleXZ-clock*current*causticScale*.36;
      vec3 a=textureGrad(ripples,at+vec2(clock*.014,-clock*.009),cdx,cdy).rgb;
      vec3 b=textureGrad(ripples,at.yx*.79+vec2(-clock*.012,clock*.016)+(a.xy-.5)*.043,cdx.yx*.79,cdy.yx*.79).rgb;
      float line1=1.-smoothstep(.012,.07+aa,abs((a.x-a.y)*.67+(b.y-b.z)*.33));
      float line2=1.-smoothstep(.008,.055+aa,abs(b.x-.5+(a.z-.5)*.36));
      causticRidge=max(line1,.64*line2)*(.55+.45*a.z)*(1.-smoothstep(.045,.1,aa));
    }
    #endif
    #endif
    float causticShadow=1.;

    float breaking=smoothstep(.49,.73,crest+dot(gradient,gradient)*.43);
    float shoreline=(1.-smoothstep(.016,.22,d+(q.x-w.z)*.42))*.71;
    float energy=max(max(shoreline,shoreFoam*.84),max(wakeMask,disturbance*.94));
    float pattern=(.39*q.z+.36*w.z+.25*grain.z);
    vec2 cell=world.xz*.92+detail*.21-clock*.028;
    vec2 dx=dFdx(cell),dy=dFdy(cell);
    float bubbles=energy>.05?textureGrad(ripples,cell,dx,dy).z:.5;
    float foam=smoothstep(.66,.89,pattern+(bubbles-.5)*.6+.25*max(energy,breaking))*smoothstep(.05,.58,energy+breaking);
    // local illumination
    float sunGloss=285.,sunGlint=1.8;
    #ifdef WATER_DEPTH_OPTICS
    // Surface highlight uses the same dielectric reflection energy. The
    // legacy additive 1.8 lobe otherwise paints a broad white patch even
    // looking down into clear water, independently of Fresnel.
    sunGloss=440.;sunGlint*=min(1.,reflection/.135);
    #endif
    c+=glow*pow(max(0.,dot(r,starDir)),sunGloss)*sunGlint*(1.-occlusion);
    #if SOURCE_COUNT > 0
    #pragma unroll_loop_start
    for(int i=0;i<${lights.length};i++){
      if(any(notEqual(tints[i],vec3(0.)))) c+=glint(sources[i]-world,r,tints[i]);
    }
    #pragma unroll_loop_end
    #endif
    c+=drops*vec3(.115,.17,.21)*waterLight;
    #ifdef WATER_BED_OPTICS
    #ifndef WATER_DEPTH_OPTICS
    c+=mix(vec3(.95,1.,.89),clamp(glow,vec3(0.),vec3(1.)),.35)*causticRidge*causticGate*causticShadow;
    #endif
    // Foam masks both submerged bed and its light pattern, so its bright
    // crests remain surface-local and are not made transparent.
    transmission*=1.-clamp(foam+energy*.066,0.,.89)*(1.-ice);
    #endif
    c=mix(c,vec3(.64,.8,.86)*(.52+grain.r*.57)*min(1.,waterLight),clamp(foam+energy*.066,0.,.89)*(1.-ice));
    c=mix(c,shallow*(.62+q.x+w.y)*waterLight,ice*.46);
    float waterMist=layerFogShape.x>0.?layeredFogFactor(world,cameraPosition,dist):1.-exp(-density*density*dist*dist);
    // ATMOSPHERE_WATER_SOLAR_SAMPLE
    vec3 waterAirlight=fogTint;
    #ifdef ANGULAR_ATMOSPHERE
    if(fogSkyEnabled>.5&&waterMist>0.){
      vec3 sky=fogSkySample();
      // ATMOSPHERE_WATER_SOLAR_BOUNDARY
      // ANGULAR_AIRLIGHT_C3
      waterAirlight=fogSkyTransfer(fogTint,sky,waterMist);
    }
    #endif
    #ifdef WATER_BED_OPTICS
    // Straight alpha output for Three's normal blend. Reflection, glints
    // and foam were calculated in premultiplied-energy units above.
    float waterAlpha=1.-transmission;
    gl_FragColor=vec4(mix(c/max(.08,waterAlpha),waterAirlight,waterMist),waterAlpha);
    #else
    gl_FragColor=vec4(mix(c,waterAirlight,waterMist),1.);
    #endif
    #include <colorspace_fragment>
  }`,
  })
  syncAngularAtmosphereVariant(material,scene)
  const beforeRadiance=material.onBeforeRender
  material.onBeforeRender=function(renderer,renderScene,...args){
    beforeRadiance.call(this,renderer,renderScene,...args)
    syncAngularAtmosphereVariant(this,renderScene)
    copyFogSkyUniforms(radiance,renderScene)
  }
  material.userData.water = true
  const mesh = new T.Mesh(geometry, material)
  // Defer expensive shading until nearer opaque geometry has populated depth.
  mesh.renderOrder = optical ? -1 : 90
  mesh.name = 'Water'
  scene.add(mesh)
  const unregisterAtmosphere=registerAtmosphereUniforms(scene,{mist:params.presentationMist,tint:params.presentationTint,density:params.density})
  geometry.computeBoundingBox()
  geometry.boundingBox.expandByScalar(Math.max(1.5, grid?.padding ?? 0))
  if (follow) mesh.frustumCulled = false
  const bounds = grid && plane ? new T.Box3() : null
  if (plane) mirror(scene, mesh, params, plane, reflectionClip, bounds)
  const visible = grid && sectors(mesh, grid.columns, grid.rows, 6, 6, false, grid.padding ?? 1.5, null, bounds)
  const pulses = []
  let last = -Infinity,
    next = 0
  // Keep world-space rings at earlier positions, including after the body leaves.
  // The shader consumes Float32 values. Admit a complete pending emission
  // before updating the clock, follow offset, live pulse history or uniforms.
  const gpuFinite=n=>Number.isFinite(n)&&Number.isFinite(Math.fround(n))
  function append(target,pulse) {
    if(target.length>=16)target.shift()
    target.push(pulse)
  }
  function contact(target,t,body) {
    if(!body||typeof body!=='object')throw TypeError('Invalid water contact')
    const strength=body.strength??0
    if(!gpuFinite(strength))throw RangeError('Invalid water contact strength')
    if(!(strength>0))return
    const {x,z}=body
    if(!gpuFinite(x)||!gpuFinite(z))throw RangeError('Invalid water contact position')
    append(target,{x,z,t,power:Math.min(1.5,strength)})
  }
  return {
    mesh,
    cull(camera) {
      if (visible) visible(camera, follow ? params.offsetXZ.value : null)
    },
    update(t, wake, contacts = []) {
      if(!gpuFinite(t))throw RangeError('Invalid water clock')
      if(wake!=null&&typeof wake!=='object')throw TypeError('Invalid water wake')
      const wx=wake?.x,wz=wake?.z,x=wx??0,z=wz??0,strength=wake?.strength??0,dx=wake?.dx??0,dz=wake?.dz??0
      if(!gpuFinite(x)||!gpuFinite(z)||!gpuFinite(strength)||!gpuFinite(dx)||!gpuFinite(dz)||
        (wake&&(follow||!frozen&&strength>0)&&(!gpuFinite(wx)||!gpuFinite(wz))))throw RangeError('Invalid water wake')
      // Only consume contacts at the original emission cadence; frozen
      // surfaces and intervening frames still ignore unused contacts.
      const pending=!frozen&&(t<last||t>=next)?[]:null
      if(pending){
        if(!contacts||typeof contacts[Symbol.iterator]!=='function')throw TypeError('Invalid water contacts')
        for(const body of contacts)contact(pending,t,body)
        if(wake)contact(pending,t,{x,z,strength})
      }
      if (follow && wake) params.offsetXZ.value.set(Math.round(x), Math.round(z))
      if (t < last || frozen) {
        pulses.length = 0
        next = t
      }
      last = t
      while (pulses.length && t - pulses[0].t > 1.5) pulses.shift()
      if (pending) {
        next = t + 0.19
        // A full pending buffer has already superseded every older ring;
        // applying its last sixteen has the exact previous FIFO result.
        for(const pulse of pending)append(pulses,pulse)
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
      params.wake.value.set(x,z,frozen?0:strength)
      params.motion.value.set(dx,dz)
    },
    dispose() {
      unregisterAtmosphere()
      mesh.removeFromParent()
      material.dispose()
      geometry.dispose()
    },
  }
}
