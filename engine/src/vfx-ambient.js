import * as T from 'three'
import {registerAtmosphereUniforms} from './atmosphere-visibility.js'
const validColor=c=>c?.isColor===true||(Number.isInteger(c)&&c>=0&&c<=0xffffff)||(typeof c==='string'&&/^#[0-9a-f]{6}$/i.test(c))
const glsl=n=>Number.isInteger(n)?n+'.':String(n)
const inRange=(v,min,max)=>Number.isFinite(v)&&v>=min&&v<=max

// A bounded static vertex field and its native texture are provided by the
// host. Drift is a declarative, validated choice; no script/shader input.
// Positions remain the host's deterministic placement. Texture is borrowed.
export function createVfxMotes(parent,{positions,texture,color,size=.079,
  extent=56,height=16,mode='sine',speed=4.7,amplitude=.31,frequency=8,verticalSpeed=.48}={}){
  if(!parent?.isObject3D||!(positions instanceof Float32Array)||positions.length%3||positions.length>8192*3||
    !positions.every(Number.isFinite)||texture?.isTexture!==true||!validColor(color)||!inRange(size,.001,10)||
    !inRange(extent,.1,10000)||!inRange(height,.1,1000)||!['sine','linear'].includes(mode)||
    !inRange(speed,-100,100)||!inRange(amplitude,0,10)||!inRange(frequency,0,100)||!inRange(verticalSpeed,-100,100))
    throw RangeError('VFX ambient field')
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.BufferAttribute(positions,3))
  const clock={value:0},material=new T.PointsMaterial({color,size,map:texture,transparent:true,
    blending:T.AdditiveBlending,depthWrite:false})
  const e=glsl(extent),w=glsl(2*extent),h=glsl(height)
  const drift=mode==='linear'?`mod(time*${glsl(speed)}+${e},${w})-${e}`:
    `${glsl(amplitude)}*sin(position.z*${glsl(frequency)}+time)`
  material.onBeforeCompile=shader=>{
    shader.uniforms.time=clock
    shader.vertexShader='uniform float time;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      vec3 transformed=position;
      transformed.x+=${drift};
      transformed.x=mod(transformed.x+${e},${w})-${e};
      transformed.y+=mod(position.y+time*${glsl(verticalSpeed)},${h})-mod(position.y,${h});
    `)
  }
  material.customProgramCacheKey=()=>JSON.stringify([extent,height,mode,speed,amplitude,frequency,verticalSpeed])
  const particles=new T.Points(geometry,material)
  particles.frustumCulled=false;particles.userData.excludeReflection=true;parent.add(particles)
  let closed=false
  return {mesh:particles,update(t,opacity=1){
    if(closed)return
    if(!Number.isFinite(t)||!inRange(opacity,0,1))throw RangeError('VFX mote sample')
    clock.value=t;material.opacity=opacity;particles.visible=opacity>.01
  },dispose(){if(closed)return;closed=true;particles.removeFromParent();geometry.dispose();material.dispose()}}
}

// Existing native instanced flame sheet implementation, extracted from the
// host. No weather, physical heat, lighting or gameplay ownership.
export function createVfxFlames(scene,fires,color,{name='VFX flames',dimensions,sourceGain=false}={}){
  if(typeof sourceGain!=='boolean')throw RangeError('VFX flame source gain opt-in')
  // Optional local billboard dimensions in meters. The default retains the
  // original fixed brazier shader and transforms byte-for-byte.
  const adjustable=dimensions!==undefined
  if(adjustable&&(!dimensions||Object.getPrototypeOf(dimensions)!==Object.prototype||
      Object.keys(dimensions).some(k=>!['width','height','baseOffset'].includes(k))||
      !inRange(dimensions.width,.01,10)||!inRange(dimensions.height,.01,10)||
      !inRange(dimensions.baseOffset??0,-10,10)))throw RangeError('VFX flame dimensions')
  const width=dimensions?.width??1.15,height=dimensions?.height??1.36,
    baseOffset=adjustable?(dimensions.baseOffset??0):.26
  if(!scene?.isObject3D||!Array.isArray(fires)||fires.length>2048||
      fires.some(p=>!p||![p.x,p.y,p.z].every(Number.isFinite))||!validColor(color)||typeof name!=='string'||name.length>96)throw RangeError('VFX flame field')
  if(sourceGain&&new Set(fires).size!==fires.length)throw RangeError('Duplicate VFX flame source')
  const time = { value: 0 },transitionDensity={value:0},flameSize={value:new T.Vector2(width,height)},flameOpacity={value:1}
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    uniforms: { time, transitionDensity, flame: { value: new T.Color(color) } },
    vertexShader: `
      varying vec2 st;
      varying float seed,distanceToEye;
      void main(){
        vec4 local=instanceMatrix[3];
        seed=local.x*.74+local.z;
        vec4 p=modelMatrix*local;
        st=uv;
        vec4 eye=viewMatrix*p;
        distanceToEye=length(eye.xyz);
        eye.xy+=vec2(position.x*1.15,(position.y+.5)*1.36);
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader: `
      uniform vec3 flame;
      uniform float time,transitionDensity;
      varying vec2 st;
      varying float seed,distanceToEye;
      float hash(vec2 p){return fract(sin(dot(p,vec2(17.13,85.7)))*43758.3);}
      float noise(vec2 p){
        vec2 i=floor(p),u=fract(p);u=u*u*(3.-2.*u);
        return mix(mix(hash(i),hash(i+vec2(1,0)),u.x),
          mix(hash(i+vec2(0,1)),hash(i+1.),u.x),u.y);
      }
      void main(){
        float y=st.y;
        float t=time*2.4+seed;
        vec2 p=vec2(st.x*5.,y*3.-t);
        float flow=noise(p)*.66+noise(p*2.6)*.24+noise(p*5.)*.1;
        float x=abs(st.x-.5+.19*y*sin(6.*y-t*1.4)+.16*(flow-.5));
        float heat=(.31-x)*2.8-y*1.18+(flow-.5)*1.16;
        float alpha=smoothstep(-.16,.09,heat)*smoothstep(0.,.12,y)*(1.-smoothstep(.76,1.,y));
        vec3 rgb=mix(flame,vec3(1.,.89,.58),smoothstep(.12,.66,heat));
        float mist=transitionDensity*distanceToEye;
        gl_FragColor=vec4(rgb*(.74+max(0.,heat)*2.),alpha*exp(-mist*mist));
        #include <colorspace_fragment>
      }`,
  })
  if(adjustable){
    mat.uniforms.flameSize=flameSize
    mat.uniforms.flameOpacity=flameOpacity
    // The noise, flow, color and fog math stays exactly the torch path.
    mat.vertexShader='uniform vec2 flameSize;\n'+mat.vertexShader.replace(
      'vec2(position.x*1.15,(position.y+.5)*1.36)',
      'vec2(position.x*flameSize.x,(position.y+.5)*flameSize.y)')
    mat.fragmentShader='uniform float flameOpacity;\n'+mat.fragmentShader.replace(
      'alpha*exp(-mist*mist)','alpha*flameOpacity*exp(-mist*mist)')
  }
  const mesh = new T.InstancedMesh(new T.PlaneGeometry(), mat, fires.length)
  const matrix = new T.Matrix4()
  // The host may sort source objects for its light budget each frame.
  // Instance locations and this identity→slot map never follow that sort.
  const instanceSlot=sourceGain?new WeakMap():null
  const gains=sourceGain?new T.InstancedBufferAttribute(new Float32Array(fires.length).fill(1),1).setUsage(T.DynamicDrawUsage):null
  fires.forEach((f,i)=>{
    const {x,y,z}=f
    mesh.setMatrixAt(i,matrix.makeTranslation(x,y-baseOffset,z))
    instanceSlot?.set(f,i)
  })
  if(gains){
    mesh.geometry.setAttribute('flameSourceGain',gains)
    mat.vertexShader='attribute float flameSourceGain;\nvarying float sourceEmissionGain;\n'+mat.vertexShader.replace('st=uv;','st=uv;sourceEmissionGain=flameSourceGain;')
    // Compose with either fixed alpha or the independent presentation opacity.
    mat.fragmentShader='varying float sourceEmissionGain;\n'+mat.fragmentShader.replace('exp(-mist*mist)','sourceEmissionGain*exp(-mist*mist)')
  }
  mesh.frustumCulled = false
  mesh.name = name
  scene.add(mesh)
  const detach=registerAtmosphereUniforms(scene,{density:transitionDensity})
  let closed=false,materialReleased=false,geometryReleased=false,meshReleased=false
  mat.addEventListener('dispose',()=>{detach();materialReleased=true})
  mesh.geometry.addEventListener('dispose',()=>{geometryReleased=true})
  mesh.addEventListener('dispose',()=>{meshReleased=true})
  const update=(t,density=0,presentation) => {
    if(closed||materialReleased||geometryReleased||meshReleased)return
    if(!Number.isFinite(t)||!Number.isFinite(density)||density<0)throw RangeError('VFX flame sample')
    if(presentation!==undefined&&(!adjustable||!presentation||Object.getPrototypeOf(presentation)!==Object.prototype||
      Object.keys(presentation).some(k=>!['widthScale','heightScale','opacity'].includes(k))))throw RangeError('VFX flame presentation')
    if(adjustable){
      const {widthScale=1,heightScale=1,opacity=1}=presentation??{}
      if(!inRange(widthScale,0,2)||!inRange(heightScale,0,2)||!inRange(opacity,0,1))throw RangeError('VFX flame presentation')
      flameSize.value.set(width*widthScale,height*heightScale)
      flameOpacity.value=opacity
      mesh.visible=widthScale>0&&heightScale>0&&opacity>0
    }
    time.value = t
    transitionDensity.value=density
  }
  update.mesh=mesh
  if(gains){
    update.instanceSlot=f=>instanceSlot.get(f)
    update.setSourceGain=(f,gain)=>{
      const i=instanceSlot.get(f)
      if(i===undefined||!inRange(gain,.8,1))throw RangeError('VFX flame source gain')
      if(closed||materialReleased||geometryReleased||meshReleased)return
      const value=Math.fround(gain)
      if(gains.getX(i)!==value){gains.setX(i,value);gains.needsUpdate=true}
    }
  }
  update.dispose=()=>{
    if(closed)return
    closed=true;mesh.removeFromParent()
    if(!geometryReleased)mesh.geometry.dispose()
    if(!materialReleased)mat.dispose()
    if(!meshReleased)mesh.dispose()
  }
  return update
}
