import * as T from 'three'
import { atmosphere } from './sky.js'
import { waves } from './waves.js'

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
  },
) {
  if (!geometry.getAttribute('depth') || !sky?.clouds || !ripples?.isTexture)
    throw new TypeError('Expected depth, sky and ripple texture')
  if (lights.length > 8) throw new RangeError('At most eight water lights')
  const params = {
    ...sky,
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
    sources: { value: lights.map((l) => l.position) },
    tints: { value: lights.map((l) => l.color) },
  }
  const material = new T.ShaderMaterial({
    defines: { SOURCE_COUNT: lights.length },
    uniforms: params,
    vertexShader: `attribute float depth;
  uniform vec4 spectrum[4];
  uniform float clock,ice;
  varying vec3 world;
  varying float d;
  varying vec2 gradient;
  void main(){
    world=position; d=depth; gradient=vec2(0.);
    float scale=(1.-ice)*smoothstep(.01,.38,d);
    for(int i=0;i<4;i++){
      vec4 w=spectrum[i];
      float phase=dot(w.xy,world.xz)-clock*w.z;
      world.y+=w.w*sin(phase)*scale;
      gradient+=w.xy*(w.w*cos(phase)*scale);
    }
    gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
  }`,
    fragmentShader:
      atmosphere +
      `
  uniform sampler2D ripples;
  uniform float clock,density,ice,roughness;
  uniform vec2 current,motion;
  uniform vec3 wake,deep,shallow,fogTint;
  #if SOURCE_COUNT > 0
  uniform vec3 sources[SOURCE_COUNT],tints[SOURCE_COUNT];
  #endif
  varying vec3 world;
  varying float d;
  varying vec2 gradient;
  void main(){
    vec2 st=world.xz-clock*current;
    vec2 q=texture2D(ripples,st*vec2(.17,.46)).rg;
    vec2 w=texture2D(ripples,st.yx*vec2(.86,.32)+vec2(clock*.047,-clock*.12)).gr;
    vec2 slope=(q-w)*roughness-gradient;
    vec2 delta=world.xz-wake.xy;
    float len=length(delta);
    float aft=max(0.,-dot(delta,motion));
    float trail=(1.-smoothstep(.2,.95,abs(abs(dot(delta,vec2(motion.y,-motion.x)))-.27*aft-.65)))*smoothstep(0.,2.,aft)*(1.-smoothstep(2.,13.,aft));
    float wakeMask=wake.z*max(trail,1.-smoothstep(.1,2.6,len));
    slope+=wakeMask*.18*delta/(.1+len)*sin(len*17.-clock*9.);
    vec3 normal=normalize(vec3(slope.x,1.,slope.y+.022*sin(st.y*4.+st.x*2.)));
    vec3 dir=normalize(world-cameraPosition);
    vec3 r=reflect(dir,normal);
    vec3 refl=heavens(r);
    float fresnel=pow(1.-clamp(-dot(normal,dir),0.,1.),3.);
    vec3 bed=mix(shallow,deep,smoothstep(.01,.68,d+q.x*.35));
    vec3 c=mix(bed,refl,.22+fresnel*.58);
    float froth=1.-smoothstep(.012,.16,d+.36*w.x-.24*q.y);
    c+=vec3(.61,.73,.74)*(froth*.29+wakeMask*(.15+.45*q.x)+.04*smoothstep(.13,.37,w.y+q.y)*max(0.,1.-d));
    c+=glow*pow(max(0.,dot(r,starDir)),180.)*1.65;
    #if SOURCE_COUNT > 0
    for(int i=0;i<SOURCE_COUNT;i++){
     vec3 v=sources[i]-world;
     float cone=max(dot(normalize(v),r),0.);
     c+=tints[i]*(pow(cone,60.)+.018)/(1.+dot(v,v)*.002);
    }
    #endif
    c=mix(c,shallow*(.62+q.x+w.y),ice*.46);
    float dist=length(world-cameraPosition);
    gl_FragColor=vec4(mix(c,fogTint,1.-exp(-density*density*dist*dist)),1.);
    #include <colorspace_fragment>
  }`,
  })
  const mesh = new T.Mesh(geometry, material)
  mesh.name = 'Water'
  scene.add(mesh)
  return {
    mesh,
    update(t, wake) {
      params.clock.value = frozen ? 0 : t
      params.wake.value.set(wake?.x ?? 0, wake?.z ?? 0, frozen ? 0 : (wake?.strength ?? 0))
      params.motion.value.set(wake?.dx ?? 0, wake?.dz ?? 0)
    },
    dispose() {
      mesh.removeFromParent()
      material.dispose()
      geometry.dispose()
    },
  }
}
