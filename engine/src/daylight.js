import { shadowFootprint } from './shadow-footprint.js'
import {bindLayeredAtmosphere,layeredAtmosphereVariant} from './layered-fog.js'
import { monitor } from './diagnostics.js'
import * as T from 'three'

const skies = new WeakMap()
export function daylightFor(scene) {
  return skies.get(scene)
}

// The light camera translates on whole texels along its two transverse axes.
// Keep depth continuous so slowly moving receivers do not change their bias.
export function aimLight(light, focus, direction, size) {
  light.position.copy(direction).multiplyScalar(light.far * 0.5)
  light.lookAt(0, 0, 0)
  const step = (light.right - light.left) / size
  const p = (light.userData.snap ??= new T.Vector3())
  const q = (light.userData.inverse ??= new T.Quaternion())
  p.copy(focus).applyQuaternion(q.copy(light.quaternion).invert())
  p.x = Math.round(p.x / step) * step
  p.y = Math.round(p.y / step) * step
  light.position.add(p.applyQuaternion(light.quaternion))
  light.updateMatrixWorld()
}

const shadow = `
uniform highp sampler2DShadow solarDepth;
uniform float solarBias;
// Reconstruct the local surface plane in light texture space. Hardware PCF
// compares every neighbouring texel against one depth, which aliases slopes
// back into the receiver itself. Compare each texel at its own plane depth
// when the slope exceeds the usual bias. Never increase the global bias.
#ifdef RECEIVER_PLANE
vec2 solarSlope(vec3 p,vec2 size){
  vec3 dx=dFdx(p),dy=dFdy(p);
  float det=dx.x*dy.y-dx.y*dy.x;
  if(abs(det)<1e-12)return vec2(0.);
  vec2 slope=vec2(dx.z*dy.y-dy.z*dx.y,dx.x*dy.z-dx.z*dy.x)/det/size;
  // Edge-on or degenerate geometry has no stable projected receiver plane.
  // Bound the correction to a finite local texel neighbourhood.
  float limit=4./min(size.x,size.y);
  return clamp(slope,vec2(-limit),vec2(limit));
}
float solarCompare(vec3 p,vec2 offset,vec2 slope,vec2 size){
  vec2 uv=p.xy+offset/size;
  if(abs(slope.x)+abs(slope.y)<solarBias/(1.+max(abs(offset.x),abs(offset.y))))
    return texture(solarDepth,vec3(uv,p.z));
  vec2 texel=uv*size-.5;
  vec2 cell=floor(texel),blend=fract(texel),origin=cell+.5-p.xy*size;
  vec2 a=(cell+.5)/size,b=a+1./size;
  // The four lookups are at texel centres, hence each comparison contributes
  // exactly its own bit; mix using the original hardware PCF weights.
  float z=p.z+dot(slope,origin);
  float lo=mix(texture(solarDepth,vec3(a,z)),
               texture(solarDepth,vec3(b.x,a.y,z+slope.x)),blend.x);
  float hi=mix(texture(solarDepth,vec3(a.x,b.y,z+slope.y)),
               texture(solarDepth,vec3(b,z+slope.x+slope.y)),blend.x);
  return mix(lo,hi,blend.y);
}
#endif
float sunlight(vec3 p){
  #ifdef RECEIVER_PLANE
    vec2 size=vec2(textureSize(solarDepth,0));
    vec2 slope=solarSlope(p,size);
  #endif
  vec2 edge = abs(p.xy-.5);
  float fade = smoothstep(.41,.5,max(edge.x,edge.y));
  if(fade>=1.||p.z<=0.||p.z>=1.)return 1.;
  p.z-=solarBias;
  #ifdef RECEIVER_PLANE
    float v=solarCompare(p,vec2(0.),slope,size);
    #ifdef SOFT_SUN
      v=.2*(v+solarCompare(p,vec2(.68),slope,size)+solarCompare(p,vec2(-.68),slope,size)
        +solarCompare(p,vec2(.68,-.68),slope,size)+solarCompare(p,vec2(-.68,.68),slope,size));
    #endif
  #else
    float v=texture(solarDepth,p);
    #ifdef SOFT_SUN
      vec2 stepUV=vec2(.68)/vec2(textureSize(solarDepth,0));
      v=.2*(v+texture(solarDepth,p+vec3(stepUV,0.))+texture(solarDepth,p-vec3(stepUV,0.))
         +texture(solarDepth,p+vec3(stepUV.x,-stepUV.y,0.))+texture(solarDepth,p+vec3(-stepUV.x,stepUV.y,0.)));
    #endif
  #endif
  return mix(v,1.,fade);
}`

// Four cumulative in-scattering integrals at increasing view depths. The
// first segment starts at zero, so a nearby actor never gets the entire shaft.
const aerial = `
uniform sampler2D solarMist;
uniform vec2 solarPixel;
uniform vec3 solarTint;
uniform float solarRange;
vec4 solarPathSample(vec2 projected){
  if(solarPixel.x==0.)return vec4(0.);
  return textureLod(solarMist,projected,0.);
}
vec3 solarPathRadiance(vec4 s,float depth){
  vec4 weights=clamp((depth/solarRange-vec4(0.,.125,.3125,.5625))*vec4(8.,5.333333,4.,2.285714),0.,1.);
  return solarTint*dot(s-vec4(0.,s.rgb),weights);
}
vec3 airlight(float depth){
  return solarPathRadiance(solarPathSample(gl_FragCoord.xy*solarPixel),depth);
}`

// Integrate from the camera through a participating medium in light space.
// One filtered shadow lookup per sample. The same result serves all materials.
// An optional conical light. At the closest point of the view ray and the
// beam axis, approximate the local cross section by a Gaussian cylinder.
// Its integrated brightness is clipped to the same depth slices as sunlight.
const beamVolume = `
uniform vec3 beamOrigin,beamAxis;
uniform float beamLength,beamSpread,beamPower;
vec4 integrateBeam(vec3 v){
  vec3 offset=eye-beamOrigin;
  float cosine=dot(v,beamAxis);
  float side=max(.001,1.-cosine*cosine);
  float t=(cosine*dot(offset,beamAxis)-dot(offset,v))/side;
  vec3 delta=offset+t*v;
  float axial=dot(delta,beamAxis);
  float radius=.48+max(0.,axial)*beamSpread;
  vec3 miss=delta-beamAxis*axial;
  float density=exp(-1.8*dot(miss,miss)/(radius*radius));
  float width=radius*inversesqrt(side);
  vec4 depths=solarRange*length(ray)*vec4(.125,.3125,.5625,1.);
  vec4 visibility=smoothstep(vec4(t-width),vec4(t+width),depths);
  float endFade=smoothstep(-.5,1.,axial)*(1.-smoothstep(beamLength*.8,beamLength,axial));
  return visibility*(step(0.,t)*endFade*density*beamPower*min(width,4.)/(radius*radius));
}`
function medium(uniforms, quality, beam) {
  const material = new T.ShaderMaterial({
    uniforms,
    depthTest: false,
    depthWrite: false,
    vertexShader: `uniform mat4 viewToWorld;
    varying vec3 ray;
    void main(){
      ray=(viewToWorld*vec4(position.xy,1.,1.)).xyz;
      gl_Position=vec4(position.xy,0.,1.);
    }`,
    fragmentShader: `
    uniform highp sampler2DShadow solarDepth;
    uniform mat4 solarVP;
    uniform vec3 eye,solarDir;
    uniform float solarRange;
    varying vec3 ray;
    ${beam ? beamVolume : ''}
    void main(){
      vec3 origin=(solarVP*vec4(eye,1.)).xyz;
      vec3 delta=mat3(solarVP)*ray*solarRange;
      float mu=max(dot(normalize(ray),solarDir),0.);
      float phase=.16+.84*pow(mu,7.);
      float sum=0.;
      float start=0.;
      vec4 energy;
      const int steps=${[2, 4, 7][quality]};
      float jitter=.22+.56*fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
      for(int k=0;k<4;k++){
        float end=k==0?.125:k==1?.3125:k==2?.5625:1.;
        float ds=(end-start)/float(steps);
        for(int j=0;j<steps;j++){
          float d=start+(float(j)+jitter)*ds;
          vec3 p=origin+delta*d;
          vec2 e=abs(p.xy-.5);
          float fade=smoothstep(.41,.5,max(e.x,e.y));
          float v=mix(texture(solarDepth,p),.72,fade);
          sum+=v*ds*(1.52-1.04*d);
        }
        energy[k]=sum;
        start=end;
      }
      gl_FragColor=energy*phase${beam ? '+integrateBeam(normalize(ray))' : ''};
    }`,
  })
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), material)
  quad.frustumCulled = false
  return quad
}

// Material hooks follow the active daylight rig, not the scene that first
// rendered an actor. A resident actor can cross between streaming stages.
const materialDaylight = new WeakMap()
// Per-material holders are stable across region visits. Three caches the
// compiled program AND its material uniform wrappers; retarget the wrapper's
// source on ownership changes, not the shader cache key.
const daylightUniformBindings = new WeakMap()
function uniformBinding(mat, uniforms) {
  let binding = daylightUniformBindings.get(mat)
  if (!binding) {
    binding = { source: null, exposed: {} }
    daylightUniformBindings.set(mat, binding)
  }
  binding.source = uniforms
  for (const name of Object.keys(uniforms)) if (!Object.hasOwn(binding.exposed, name)) {
    binding.exposed[name] = {get value(){return binding.source?.[name]?.value}}
  }
  return binding
}

function hook(mat, uniforms, high, beam, fogOnly=false) {
  const prior = mat.onBeforeCompile,
    beforeRender = mat.onBeforeRender,
    oldKey = mat.customProgramCacheKey,
    // Snapshot Three's default source-derived key. Explicit prior keys
    // can follow a changing receiver variant without replacing our hook.
    key = oldKey === T.Material.prototype.customProgramCacheKey ? oldKey.call(mat) : null
  const interpolate = mat.userData.vertexDaylight && !high
  const linked = uniformBinding(mat, uniforms)
  // Only choices which actually change generated GLSL belong in this key.
  // The base shader key and Three's native material/lights/target parameters
  // remain untouched; all rig-specific values are uniforms.
  const variant = [high,!!beam,!!interpolate,!!mat.userData.water,!!mat.userData.sky,!!mat.userData.transitionMist,!!fogOnly].map(Number).join('')
  mat.customProgramCacheKey = () => (key ?? oldKey.call(mat)) + '-daylight-v2-' + variant + '-'+layeredAtmosphereVariant(mat)
  // Three r186 caches shader programs by key but keeps a single uniform
  // table per material. Prewarming a native-only variant can replace it.
  // Returning to an already compiled daylight program then skips
  // onBeforeCompile; native map samplers can alias the stale solarDepth
  // sampler (incompatible 2D/shadow types -> INVALID_OPERATION).
  // Material's render callback runs before setProgram. Reattach the stable
  // wrappers only when the actual table has lost them, and invalidate only
  // its uniform-list view. Do not invalidate the shader or change its key.
  mat.onBeforeRender = function (renderer, ...args) {
    beforeRender.call(this, renderer, ...args)
    const properties = renderer.properties?.get(this)
    const table = properties?.uniforms
    if (table && table.solarDepth !== linked.exposed.solarDepth) {
      Object.assign(table, linked.exposed)
      properties.uniformsList = null
    }
  }
  mat.onBeforeCompile = function (shader, renderer) {
    prior.call(this, shader, renderer)
    Object.assign(shader.uniforms, linked.exposed)
    const water = mat.userData.water,
      sky = mat.userData.sky
    const boundary=typeof __TEST__!=='undefined'&&__TEST__?'fogSkySolarBoundaryEnabled>.5':'true'
    const sharedFog=shader.fragmentShader.includes('// ATMOSPHERE_SOLAR_BOUNDARY')
    const sharedWater=shader.fragmentShader.includes('// ATMOSPHERE_WATER_SOLAR_BOUNDARY')
    const angular=shader.fragmentShader.includes('// ANGULAR_AIRLIGHT_C3')
    if (sky) {
      shader.fragmentShader =
        aerial +
        shader.fragmentShader.replace(
          '#include <colorspace_fragment>',
          (mat.userData.transitionMist?'gl_FragColor.rgb+=(1.-transitionMist)*airlight(solarRange);':'gl_FragColor.rgb+=airlight(solarRange);')+'\n#include <colorspace_fragment>',
        )
      return
    }
    // Unlit fog-capable materials (including baked architectural tint)
    // still inhabit the same optical atmosphere. Bind only solar-path
    // radiance here: never introduce directional lighting/shadow terms or
    // turn an explicitly fog-disabled material into a fog receiver.
    if(fogOnly){
      if(!sharedFog)return
      shader.fragmentShader=aerial+'vec4 solarFogPath;\n'+shader.fragmentShader
        .replace('// ATMOSPHERE_SOLAR_BOUNDARY',angular?`if(${boundary})sky+=solarPathRadiance(solarFogPath,amount>0.?vFogDepth:0.);`:`if(${boundary})sky+=solarPathRadiance(solarFogPath,solarRange);`)
        .replace('#include <colorspace_fragment>',`
          #ifdef USE_FOG
          if(fogSkyEnabled>.5&&${boundary}){
            solarFogPath=solarPathSample(gl_FragCoord.xy*solarPixel);
            gl_FragColor.rgb+=solarPathRadiance(solarFogPath,vFogDepth);
          }
          #endif
          #include <colorspace_fragment>`)
      return
    }
    const pos = water ? 'world' : '(transpose(mat3(viewMatrix))*mvPosition.xyz+cameraPosition)'
    const at = water
      ? 'gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);'
      : '#include <worldpos_vertex>'
    shader.vertexShader =
      'uniform mat4 solarVP; varying vec3 sunP;\n' +
      shader.vertexShader.replace(at, at + '\nsunP=(solarVP*vec4(' + pos + ',1.)).xyz;')
    shader.fragmentShader =
      (high ? '#define SOFT_SUN\n' : '') +
      '#define RECEIVER_PLANE\n' +
      shadow +
      aerial +
      '\nvarying vec3 sunP;\n' +
      shader.fragmentShader
    if (water) {
      if (beam) {
        shader.fragmentShader =
          'uniform vec3 beamOrigin,beamAxis; uniform float beamLength,beamSpread,beamPower;\n' +
          shader.fragmentShader.replace(
            '// local illumination',
            `
          vec3 lobe=world-beamOrigin;
          float along=dot(lobe,beamAxis);
          vec3 radial=lobe-along*beamAxis;
          float coneRadius=.48+max(0.,along)*beamSpread;
          float illumination=1.-smoothstep(.18,1.,dot(radial,radial)/(coneRadius*coneRadius));
          c+=solarTint*illumination*beamPower*.52*step(0.,along)*(1.-smoothstep(.7*beamLength,beamLength,along))*(.7+grain.g);
        `,
          )
      }
      if(sharedWater)shader.fragmentShader=shader.fragmentShader
        .replace('// ATMOSPHERE_WATER_SOLAR_SAMPLE','#ifdef ANGULAR_ATMOSPHERE\nvec4 waterSolarPath=solarPathSample(gl_FragCoord.xy*solarPixel);\n#endif')
         .replace('// ATMOSPHERE_WATER_SOLAR_BOUNDARY',angular?`if(${boundary})sky+=solarPathRadiance(waterSolarPath,1./gl_FragCoord.w);`:`if(${boundary})sky+=solarPathRadiance(waterSolarPath,solarRange);`)
      shader.fragmentShader = shader.fragmentShader
        .replace('c+=glow*pow', 'float lit=sunlight(sunP); c*=.62+.38*lit; '+(shader.fragmentShader.includes('float causticShadow=1.;')?'causticShadow=lit; ':'')+'c+=lit*glow*pow')
        .replace(
          '#include <colorspace_fragment>',
          (sharedWater?`#ifdef ANGULAR_ATMOSPHERE
 gl_FragColor.rgb+=solarPathRadiance(waterSolarPath,1./gl_FragCoord.w)*(fogSkyEnabled>.5&&${boundary}?1.-waterMist:1.);
 #else
 gl_FragColor.rgb+=airlight(1./gl_FragCoord.w);
 #endif`:'gl_FragColor.rgb+=airlight(1./gl_FragCoord.w);')+'\n#include <colorspace_fragment>',
        )
      return
    }
    if (interpolate) {
      // Fine instanced meshes have many overlapping cutouts. Interpolate
      // the volume and filtered sunlight over each leaf, before alpha testing.
      const vertexAir = aerial
        .replace('vec3 airlight(float depth)', 'vec3 airlight(float depth,vec2 projected)')
        .replace('gl_FragCoord.xy*solarPixel', 'projected')
      shader.vertexShader =
        shadow +
        vertexAir +
        (sharedFog?'\nvarying vec4 canopy;varying vec3 canopySolarBoundary;\n':'\nvarying vec4 canopy;\n') +
        shader.vertexShader.replace(
          '#include <fog_vertex>',
          `
        #include <fog_vertex>
        ${sharedFog?'vec4 canopySolarPath=solarPathSample(gl_Position.xy/gl_Position.w*.5+.5); canopy=vec4(solarPathRadiance(canopySolarPath,-mvPosition.z),sunlight(sunP)); canopySolarBoundary=solarPathRadiance(canopySolarPath,solarRange);':'canopy=vec4(airlight(-mvPosition.z,gl_Position.xy/gl_Position.w*.5+.5),sunlight(sunP));'}
      `,
        )
      shader.fragmentShader = (sharedFog?'varying vec4 canopy;varying vec3 canopySolarBoundary;\n':'varying vec4 canopy;\n') + shader.fragmentShader
    }
    if(sharedFog){
      if(!interpolate)shader.fragmentShader='vec4 solarFogPath;\n'+shader.fragmentShader
      // Same solar texture and optical range as the real dome. The outer
      // fog transfer will multiply this by the exact transition mist weight.
      const boundarySample=interpolate
        ? `vec3 boundaryAir=canopySolarBoundary;
           #ifdef FOG_SKY_EXACT_BOUNDARY
           float boundaryWeight=fogSkyExactWeight(amount);
           if(boundaryWeight>0.)boundaryAir=mix(boundaryAir,airlight(solarRange),boundaryWeight);
           #endif
           sky+=boundaryAir;`
        : 'sky+=solarPathRadiance(solarFogPath,solarRange);'
      shader.fragmentShader=shader.fragmentShader.replace('// ATMOSPHERE_SOLAR_BOUNDARY',angular?`if(${boundary})sky+=${interpolate?'canopy.rgb':'solarPathRadiance(solarFogPath,vFogDepth)'};`:`if(${boundary}){ ${boundarySample} }`)
    }
    // r186 clamps outside a single grid. Fade to the original hemisphere at
    // its faces and replace only that fill, preserving direct and baked lights.
    shader.fragmentShader = 'uniform float probeWeight; uniform vec2 solarShadeFloor;\nfloat travessiaSolarVisibility=1.;\n' + shader.fragmentShader
    const getLight = 'getDirectionalLightInfo( directionalLight, directLight );'
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <lights_fragment_begin>', T.ShaderChunk.lights_fragment_begin)
      .replace('irradiance += getHemisphereLightIrradiance( hemisphereLights[ i ], geometryNormal );', `
        irradiance += getHemisphereLightIrradiance( hemisphereLights[ i ], geometryNormal )*(solarShadeFloor.y<1.?mix(solarShadeFloor.y,1.,travessiaSolarVisibility):1.);`)
      .replace('#if ( NUM_HEMI_LIGHTS > 0 )', `
        #ifdef USE_LIGHT_PROBES_GRID
          vec3 beforeHemisphere = irradiance;
        #endif
        #if ( NUM_HEMI_LIGHTS > 0 )`)
      .replace('irradiance += getLightProbeGridIrradiance( probeWorldPos, probeWorldNormal );', `
        vec3 giFaceDistance = min(probeWorldPos-probesMin, probesMax-probeWorldPos)/(probesMax-probesMin);
        float giBlend = probeWeight*smoothstep(0.,.18,min(giFaceDistance.x,min(giFaceDistance.y,giFaceDistance.z)));
        irradiance = mix(irradiance, beforeHemisphere +
          getLightProbeGridIrradiance(probeWorldPos, probeWorldNormal), giBlend);`)
      .replace(
        'getPointLightInfo( pointLight, geometryPosition, directLight );',
        `
        {
        vec3 toLight=pointLight.position-geometryPosition;
        if(pointLight.distance<=0.||dot(toLight,toLight)<pointLight.distance*pointLight.distance){
        getPointLightInfo( pointLight, geometryPosition, directLight );`,
      )
      .replace(/(getPointLightInfo\( pointLight,[\s\S]*?RE_Direct\( directLight,[^;]+;)/, '$1\n}}')
      .replace(
        getLight,
        getLight +
          `
        #if UNROLLED_LOOP_INDEX == 0
        if(receiveShadow){
          travessiaSolarVisibility=${interpolate ? 'canopy.a' : 'sunlight(sunP)'};
          // One native sample drives both direct shade and optional sky
          // fill attenuation. Preserve the exact historical direct formula.
          directLight.color*=solarShadeFloor.x==.12?.12+.88*travessiaSolarVisibility:mix(solarShadeFloor.x,1.,travessiaSolarVisibility);
        }
        #endif
      `,
      )
      .replace(
        '#include <colorspace_fragment>',
        `#ifdef USE_FOG
        ${sharedFog&&!interpolate?'solarFogPath=solarPathSample(gl_FragCoord.xy*solarPixel);':''}
        gl_FragColor.rgb+=${interpolate ? 'canopy.rgb' : sharedFog?'solarPathRadiance(solarFogPath,vFogDepth)':'airlight(vFogDepth)'};
        #endif
        #include <colorspace_fragment>`,
      )
  }
  mat.needsUpdate = true
  return () => {
    mat.onBeforeCompile = prior
    mat.onBeforeRender = beforeRender
    mat.customProgramCacheKey = oldKey
    if(linked.source===uniforms)linked.source=null
    mat.needsUpdate = true
  }
}

// Initialize the dynamic depth attachment from the persistent static layer.
// A single texel fetch per shadow texel, before depth-testing dynamic casters.
// Keep the existing hardware comparison/PCF on the combined map. Combining
// two already-filtered shadow factors would change partially covered edges.
function depthSeed() {
  const geometry = new T.BufferGeometry()
  geometry.setAttribute(
    'position',
    new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3),
  )
  const material = new T.ShaderMaterial({
    name: 'Travessia · composição de profundidade',
    uniforms: { cachedDepth: { value: null } },
    vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: `
      uniform highp sampler2D cachedDepth;
      void main(){
        gl_FragDepth=texelFetch(cachedDepth,ivec2(gl_FragCoord.xy),0).r;
        gl_FragColor=vec4(0.);
      }`,
    colorWrite: false,
    depthWrite: true,
    depthTest: true,
    depthFunc: T.AlwaysDepth,
    blending: T.NoBlending,
  })
  const mesh = new T.Mesh(geometry, material)
  mesh.frustumCulled = false
  return mesh
}

// One existing directional shadow sample is an inexpensive proxy for
// shaded sky, not a full hemisphere visibility estimate. Only the primary
// directional residual and hemisphere contribution may be calibrated.
export function defineShadowShade(profile){
  if(profile===undefined)return Object.freeze({version:1,directResidual:.12,hemisphereFloor:1})
  if(!profile||Object.getPrototypeOf(profile)!==Object.prototype||Object.keys(profile).length!==3||profile.version!==1||!Object.hasOwn(profile,'directResidual')||!Object.hasOwn(profile,'hemisphereFloor')||
    !Number.isFinite(profile.directResidual)||profile.directResidual<0||profile.directResidual>.12||!Number.isFinite(profile.hemisphereFloor)||profile.hemisphereFloor<0||profile.hemisphereFloor>1)throw RangeError('Invalid shadow shade profile')
  return Object.freeze({...profile})
}
export function daylight(
  scene,
  {
    sky,
    quality = 1,
    span = 48,
    range = 34,
    strength = 0.22,
    color,
    intensity = 3,
    fill,
    ground,
    ambient = 1.1,
    beam,
    shadowShade,
    // Relative bound for solar-orbit invalidations only. Hosts with slower
    // authored clocks can trade saved captures for smaller visible steps.
    incrementalShadows = false,
    shadowOrbitTolerance = 1,
    depthComposition = new URLSearchParams(globalThis.location?.search).get('shadowBlit') === '1'
      ? 'blit'
      : 'draw',
  },
) {
  if (
    ![0, 1, 2].includes(quality) ||
    !['draw', 'blit'].includes(depthComposition) ||
    !(Number.isFinite(shadowOrbitTolerance) && shadowOrbitTolerance >= 0.25 && shadowOrbitTolerance <= 1) ||
    !(span > 0 && range > 0 && Number.isFinite(span + range)) ||
    !sky?.starDir?.value?.isVector3 ||
    !(Math.abs(sky.starDir.value.lengthSq() - 1) <= 0.001) ||
    skies.has(scene)
  )
    throw new RangeError('Expected one normalized daylight rig per scene and a valid budget')
  if (
    beam &&
    (!beam.position?.isVector3 ||
      !beam.direction?.isVector3 ||
      !(
        beam.length > 0 &&
        beam.spread > 0 &&
        beam.power >= 0 &&
        Number.isFinite(beam.length + beam.spread + beam.power)
      ))
  )
    throw new RangeError('Invalid volumetric beam')
  const shade=defineShadowShade(shadowShade)
  const dir = sky.starDir.value
  const sun = new T.DirectionalLight(color, intensity)
  sun.position.copy(dir)
  const hemisphere = new T.HemisphereLight(fill, ground, ambient)
  scene.add(sun, hemisphere)
  // This is the key directional source even if fill lights came first.
  scene.children.splice(scene.children.indexOf(sun), 1)
  scene.children.unshift(sun)
  const size = [384, 768, 1536][quality],
    half = span / 2
  // Use the same camera, frustum and texture transform as WebGLShadowMap.
  // Keep the full combined depth attachment for hardware PCF and volumetry.
  const shadow = sun.shadow
  shadow.autoUpdate = false
  shadow.needsUpdate = true
  shadow.mapSize.set(size, size)
  const camera = shadow.camera
  Object.assign(camera, {
    left: -half,
    right: half,
    top: half,
    bottom: -half,
    near: 0.1,
    far: span * 4,
  })
  camera.updateProjectionMatrix()
  // The snapped shadow origin moves independently of the visible sun.
  const caster = new T.Object3D()
  caster.target = new T.Object3D()
  const depth = new T.DepthTexture(size, size)
  depth.compareFunction = T.LessEqualCompare
  depth.minFilter = depth.magFilter = T.LinearFilter
  const map = new T.WebGLRenderTarget(size, size, { depthTexture: depth })
  map.texture.name = 'Daylight depth pass'
  const fog = new T.WebGLRenderTarget(1, 1, { depthBuffer: false })
  fog.texture.name = 'Scattered light'
  const vp = shadow.matrix
  const pixel = new T.Vector2()
  const uniforms = {
    probeWeight: { value: 0 },
    solarShadeFloor: { value: new T.Vector2(shade.directResidual,shade.hemisphereFloor) },
    solarVP: { value: vp },
    solarDepth: { value: depth },
    solarBias: { value: 1.1 / (size * 4) },
    solarMist: { value: fog.texture },
    solarRange: { value: range },
    solarPixel: { value: pixel },
    solarTint: { value: sun.color.clone().multiplyScalar(strength) },
    solarDir: sky.starDir,
    eye: { value: new T.Vector3() },
    viewToWorld: { value: new T.Matrix4() },
  }
  if (beam)
    Object.assign(uniforms, {
      beamOrigin: { value: beam.position },
      beamAxis: { value: beam.direction },
      beamLength: { value: beam.length },
      beamSpread: { value: beam.spread },
      beamPower: { value: beam.power },
    })
  const quad = medium(uniforms, quality, beam)
  const patched = new Map(),
    masked = new Map(),
    original = [],
    masks = [],
    objects = []
  const solid = new T.MeshDepthMaterial({ colorWrite: false, side: T.DoubleSide })
  let last = -Infinity,
    time = 0,
    frames = 0
  const focus = new T.Vector3(),
    worldEye = new T.Vector3(),
    axis = new T.Vector3(),
    previous = new T.Vector3()
  function bind(mat) {
    const lit=mat.isMeshPhongMaterial||mat.isMeshLambertMaterial||mat.isMeshStandardMaterial||mat.userData.water||mat.userData.sky
    const fogOnly=!lit&&mat.fog&&!mat.isShaderMaterial&&!mat.isRawShaderMaterial&&mat.blending!==T.AdditiveBlending
    if(!patched.has(mat)&&(lit||fogOnly)) {
      materialDaylight.get(mat)?.()
      bindLayeredAtmosphere(scene,mat)
      const restore = hook(mat, uniforms, quality === 2, beam, fogOnly)
      const release = () => {
        mat.removeEventListener('dispose', release)
        if(materialDaylight.get(mat)===release)materialDaylight.delete(mat)
        restore()
        patched.delete(mat)
        masked.get(mat)?.dispose()
        masked.delete(mat)
      }
      mat.addEventListener('dispose', release)
      patched.set(mat, release)
      materialDaylight.set(mat,release)
    }else bindLayeredAtmosphere(scene,mat)
  }
  const frustum = shadow.getFrustum()
  // Only objects explicitly marked static may persist across frames.
  // The static depth texture remains resident. A GPU-only draw seeds the
  // combined attachment, avoiding the synchronous pixel-store state queries
  // in the generic WebGLRenderer.copyTextureToTexture path.
  // Keep the old blit available for diagnosis and side-by-side comparison.
  const seed = depthComposition === 'draw' ? depthSeed() : null
  const footprint = incrementalShadows && seed ? shadowFootprint(size) : null
  const prior = new T.Vector4()
  // Volume depends on the combined depth and exactly these shader inputs.
  // A host with an animated beam always integrates it, including on pause.
  const fogRay = new T.Matrix4(), fogSun = new T.Vector3(), fogEye = new T.Vector3()
  let fogFrame = -1, fogWidth, fogHeight, fogRange
  let baked, rebake, canvas
  function reset() { shadow.needsUpdate = true }
  // The visible sun tracks continuously. Limit angular error on the
  // cached depth camera so a slow orbit doesn't redraw all scenery each tick.
  const bakedDirection = new T.Vector3()
  const angularTolerance = [0.014, 0.009, 0.0045][quality] * shadowOrbitTolerance
  // A vertical caster projects to xz / y on flat ground. Compare the
  // projected tip of a 3 m caster in texels. Low sun needs more frequent
  // updates, especially near the horizon. Never hold a large rotation.
  const tipTolerance = ((span / size) * 1.8 * shadowOrbitTolerance) / 3
  function orbitChanged() {
    const angle2 = dir.distanceToSquared(bakedDirection)
    if (!baked || dir.y < 0.25 || bakedDirection.y < 0.25) return angle2 > angularTolerance ** 2
    if (angle2 > (angularTolerance * 2.5) ** 2) return true
    const x = dir.x / dir.y - bakedDirection.x / bakedDirection.y
    const z = dir.z / dir.y - bakedDirection.z / bakedDirection.y
    return x * x + z * z > tipTolerance ** 2
  }
  const anchor = new T.Vector3()
  const still = [],
    moving = []
  function collect(o) {
    if (!o.material) return
    const mat = o.material
    if (Array.isArray(mat)) mat.forEach(bind)
    else bind(mat)
    if (!refresh) return
    // These objects cannot contribute to a depth capture. Their children
    // still get visited and keep their own masks.
    if (!(o.isMesh || o.isLine || o.isPoints || o.isSprite)) return
    objects.push(o)
    masks.push(o.layers.mask)
    original.push(mat)
    if (
      !o.isMesh ||
      !o.castShadow ||
      Array.isArray(mat) ||
      mat.transparent ||
      (o.userData.staticShadow && !rebake)
    ) {
      o.layers.mask = 0
    } else {
      o.userData.shadowCull?.(frustum)
      if (o.userData.staticShadow) still.push(o)
      else moving.push(o)
      o.layers.mask = 1
      if (o.customDepthMaterial) o.material = o.customDepthMaterial
      else if (mat.alphaTest > 0) {
        if (!masked.has(mat))
          masked.set(
            mat,
            new T.MeshDepthMaterial({
              colorWrite: false,
              side: T.DoubleSide,
              map: mat.map,
              alphaTest: mat.alphaTest,
            }),
          )
        o.material = masked.get(mat)
      } else o.material = solid
    }
  }
  let refresh, hadMoving = false
  const rig = {
    sun,
    hemisphere,
    strength,
    camera,
    map,
    fog,
    uniforms,
    bindMaterial:bind,
    get captures() {
      return frames
    },
    update(t) {
      time = t
    },
    // Supply the union of old and new world bounds, or omit for global changes.
    invalidate(bounds) {
      if (bounds?.isBox3 && frames && !frustum.intersectsBox(bounds)) return
      reset()
    },
    prepare(gl, eye) {
      if (canvas !== gl.domElement) {
        canvas?.removeEventListener?.('webglcontextrestored', reset)
        canvas = gl.domElement
        canvas.addEventListener?.('webglcontextrestored', reset)
        reset()
      }
      const old = gl.getRenderTarget(),
        face = gl.getActiveCubeFace?.() ?? 0,
        mip = gl.getActiveMipmapLevel?.() ?? 0
      const w = gl.domElement.width,
        h = gl.domElement.height
      const width = Math.min([88, 144, 240][quality], Math.max(1, Math.ceil(w / 4)))
      fog.setSize(width, Math.max(1, Math.round((width * h) / w)))
      pixel.set(0, 0)
      // getWorldDirection already updates the ancestor chain. Use the same
      // rendered world eye for shadow focus, fog origin and the fog cache.
      eye.getWorldDirection(axis)
      worldEye.setFromMatrixPosition(eye.matrixWorld)
      focus.copy(worldEye).addScaledVector(axis, span * 0.225)
      sun.position.copy(dir)
      sun.updateMatrixWorld()
      const cause = shadow.autoUpdate || shadow.needsUpdate ? 'invalidated'
        : focus.distanceToSquared(anchor) > span * span * 0.021 ? 'focus'
        : orbitChanged() ? 'orbit' : null
      rebake = cause !== null
      // When overcast reduces direct contrast, update only the dynamic
      // depth map less often. Keep the static texel grid and camera invalidations.
      const overcast = sky.rain?.value > 0.9 && focus.distanceToSquared(previous) < 0.01
      const hz = overcast ? [12, 20, 40][quality] : [12, 24, 60][quality]
      refresh =
        rebake ||
        time < last ||
        time - last >= 1 / hz - 0.00001 ||
        focus.distanceToSquared(previous) > span * span * 0.0025
      try {
        if (rebake) {
          bakedDirection.copy(dir)
          aimLight(camera, focus, dir, size)
          caster.position.copy(camera.position)
          caster.target.position.copy(camera.userData.snap)
          caster.updateMatrixWorld()
          caster.target.updateMatrixWorld()
          shadow.updateMatrices(caster)
        }
        monitor.mark('luz')
        scene.traverseVisible(collect)
        monitor.mark('sombras: seleção')
        // A cached static map stays valid until a caster enters or leaves.
        // On the last exit seed once to erase its previous silhouette.
        let restoredPixels = 0, retained = false
        if (refresh && footprint && (rebake ? still.length : baked) && (moving.length || hadMoving)) {
          const partial = !!baked && !rebake && !gl.autoClear && !scene.background?.isColor && hadMoving
          const dirty = footprint.update(moving, vp, solid, partial)
          if (partial) prior.copy(footprint.rect)
          else prior.set(0, 0, size, size)
          retained = !dirty && !rebake && time >= last
          if (retained) {
            last = time
            previous.copy(focus)
          }
        }
        if (refresh && !retained && (rebake || moving.length || hadMoving)) {
          if (rebake) {
            if (still.length) {
              if (!baked)
                baked = new T.WebGLRenderTarget(size, size, {
                  depthTexture: new T.DepthTexture(size, size),
                })
              gl.setRenderTarget(baked)
              gl.clear(false, true, false)
              for (const o of moving) o.layers.mask = 0
              gl.render(scene, camera)
              monitor.mark('sombras: estáticas')
              for (const o of moving) o.layers.mask = 1
              for (const o of still) o.layers.mask = 0
            } else if (baked) {
              if (seed) seed.material.uniforms.cachedDepth.value = null
              baked.dispose()
              baked = null
            }
          }
          if (baked && !seed) {
            gl.initRenderTarget(map)
            gl.setRenderTarget(null)
            gl.copyTextureToTexture(baked.depthTexture, depth)
            monitor.mark('sombras: cópia de profundidade')
          }
          if (baked && seed) {
            seed.material.uniforms.cachedDepth.value = baked.depthTexture
            const partial = footprint && !rebake && hadMoving && prior.z * prior.w < size * size
            if (partial) map.scissor.copy(prior)
            map.scissorTest = !!partial
            restoredPixels = partial ? map.scissor.z * map.scissor.w : size * size
            try {
              gl.setRenderTarget(map)
              if (restoredPixels) gl.render(seed, camera)
            } finally {
              map.scissorTest = false
              map.scissor.set(0, 0, size, size)
              if (partial) gl.setRenderTarget(map)
            }
            monitor.mark('sombras: composição GPU')
          } else {
            gl.setRenderTarget(map)
            if (!baked) gl.clear(false, true, false)
          }
          if (moving.length) gl.render(scene, camera)
          hadMoving = moving.length > 0
          monitor.mark('sombras: dinâmicas')
          if (rebake) anchor.copy(focus)
          shadow.needsUpdate = false
          previous.copy(focus)
          last = time
          monitor.event('sombras', rebake ? 'estáticas e dinâmicas' : 'dinâmicas')
          frames++
        }
        if (monitor.detailed && monitor.active) monitor.event('sombras: plano', {
          cause: cause ?? (refresh && !retained ? 'dynamic' : 'retained'), size, hz, restoredPixels,
          staticBatches: still.length, dynamicBatches: moving.length,
          depthLayers: baked ? 2 : 1, captures: frames,
        })
        monitor.mark('sombras')
        uniforms.eye.value.copy(worldEye)
        uniforms.viewToWorld.value
          .extractRotation(eye.matrixWorld)
          .multiply(eye.projectionMatrixInverse)
        if (!incrementalShadows || beam || fogFrame !== frames || fogWidth !== fog.width ||
            fogHeight !== fog.height || fogRange !== uniforms.solarRange.value ||
            !fogRay.equals(uniforms.viewToWorld.value) || !fogSun.equals(uniforms.solarDir.value) ||
            !fogEye.equals(worldEye)) {
          gl.setRenderTarget(fog)
          gl.render(quad, eye)
          if (incrementalShadows && !beam) {
            fogRay.copy(uniforms.viewToWorld.value)
            fogSun.copy(uniforms.solarDir.value)
            fogEye.copy(worldEye)
            fogFrame = frames
            fogWidth = fog.width
            fogHeight = fog.height
            fogRange = uniforms.solarRange.value
          }
        }
        monitor.mark('volumetria')
      } catch (error) {
        shadow.needsUpdate = true
        throw error
      } finally {
        for (let i = 0; i < objects.length; i++) {
          objects[i].layers.mask = masks[i]
          objects[i].material = original[i]
        }
        objects.length = masks.length = original.length = moving.length = still.length = 0
        // Restore the caller's whole attachment, not just the texture
        // target identity, before the mirror and visible world passes.
        gl.setRenderTarget(old, face, mip)
      }
    },
    main(gl) {
      const surface = gl.getRenderTarget() ?? gl.domElement
      pixel.set(1 / surface.width, 1 / surface.height)
    },
    dispose() {
      if (skies.get(scene) !== rig) return
      canvas?.removeEventListener?.('webglcontextrestored', reset)
      rig.indirect?.dispose()
      skies.delete(scene)
      scene.remove(sun, hemisphere)
      for (const restore of patched.values()) restore()
      patched.clear()
      for (const mat of masked.values()) mat.dispose()
      solid.dispose()
      baked?.dispose()
      if (seed) {
        seed.material.uniforms.cachedDepth.value = null
        seed.geometry.dispose()
        seed.material.dispose()
      }
      map.dispose()
      fog.dispose()
      quad.geometry.dispose()
      quad.material.dispose()
      sun.dispose()
    },
  }
  skies.set(scene, rig)
  return rig
}
