// Opt-in extension of the catalogue Lambert and depth materials. Keep the
// native wind, solar depth, light partition, cutout AO and alpha test hooks.
import * as T from 'three'

export function canopyAttributes(geometry,{lobes,colors}){
  const normal=geometry.getAttribute('normal'),n=new T.Vector3(),delta=new T.Vector3()
  if(lobes.length!==normal.count*4||colors.length!==normal.count*3)throw TypeError('Invalid canopy profile')
  for(let i=0;i<normal.count;i++){
    delta.fromArray(lobes,i*4).normalize()
    n.fromBufferAttribute(normal,i).addScaledVector(delta,.65).normalize()
    normal.setXYZ(i,n.x,n.y,n.z)
  }
  // Compact vertex data. XYZ uses 1/4096 model units. W is an exact
  // integer, not normalised. RGB decodes to [0,2] linear intensity.
  const compact=Int16Array.from(lobes,(v,i)=>i%4===3?v:Math.round(v*4096))
  geometry.setAttribute('lobe',new T.BufferAttribute(compact,4))
  geometry.setAttribute('color',new T.BufferAttribute(Uint8Array.from(colors,v=>Math.min(255,Math.round(v*127.5))),3,true))
  return geometry
}

// Roles: permanent, middle, close, four sprays then four single-blade groups.
// This is vertex work on submitted clusters only. Each fan contracts around
// its own anchor before its draw range is dropped. No screen-door noise.
const transition=`
  #include <begin_vertex>
  float role=lobe.w;
  vLeafMaxMip=role>6.5?2.0:7.0;
  vColor.rgb*=2.;
  if(role>.5){
    vec2 eye=cameraPosition.xz-instanceMatrix[3].xz;
    float radius=length(eye);
    float limit=role<1.5?leafRanges.y:(role>2.5?leafRanges.z:leafRanges.x);
    float weight=1.-smoothstep(.58*limit,.95*limit,radius);
    if(role>2.5){
      float sector=mod(role-3.,4.);
      vec2 axis=mod(sector,2.)<.5?instanceMatrix[0].xz:instanceMatrix[2].xz;
      float facing=dot(eye,normalize(axis))*(sector<1.5?1.:-1.)/max(.001,radius);
      weight*=smoothstep(.19,.76,facing)*smoothstep(.13,.86,radius);
    }
    transformed-=(lobe.xyz/4096.)*(1.-weight);
  }else{
    // Large support sprays yield space gradually to smaller close leaves.
    float radius=length(cameraPosition.xz-instanceMatrix[3].xz);
    transformed-=(lobe.xyz/4096.)*.19*(1.-smoothstep(.35*leafRanges.x,.95*leafRanges.y,radius));
  }
`
// Measured bilinear alpha quantiles of the 768px broadleaf atlas. A fixed
// .31 threshold covers ~40% instead of ~26% at 24px. Cap the footprint
// before the terminal mip or the neighbouring single-leaf UV islands.
// One sample, no alternate texture and no changes to the shared sampler.
const coverage=`
  vec2 pixelUV=vMapUv*vec2(textureSize(map,0));
  vec2 gx=dFdx(pixelUV),gy=dFdy(pixelUV);
  float level=.5*log2(max(.0001,max(dot(gx,gx),dot(gy,gy))));
  float mip=clamp(level-.25,0.,vLeafMaxMip);
  vec4 foliage=texture2D(map,vMapUv,min(-.25,vLeafMaxMip-level));
  float increase=.115*min(mip*.5,1.)+.045*clamp((mip-2.)*.5,0.,1.)-.037*max(mip-5.,0.);
  diffuseColor.rgb*=foliage.rgb;
  diffuseColor.a*=max(0.,foliage.a-increase);
`

export function attachCanopyMaterial(material,ranges){
  const depth=material.isMeshDepthMaterial
  const prior=material.onBeforeCompile,key=material.customProgramCacheKey()
  material.customProgramCacheKey=()=>key+'-oak-cohorts-v1'
  if(!depth)material.vertexColors=true
  material.onBeforeCompile=function(shader,renderer){
    prior.call(this,shader,renderer)
    if(!shader.fragmentShader.includes('#include <map_fragment>')||!shader.vertexShader.includes('#include <begin_vertex>'))
      throw Error('Missing canopy material hook')
    if(!depth)shader.uniforms.leafRanges={value:ranges}
    const decl='varying float vLeafMaxMip;\n'
    shader.vertexShader=decl+(depth?'':'attribute vec4 lobe; uniform vec3 leafRanges;\n')+
      shader.vertexShader.replace('#include <begin_vertex>',depth?'#include <begin_vertex>\nvLeafMaxMip=7.;':transition)
    shader.fragmentShader=decl+shader.fragmentShader.replace('#include <map_fragment>',coverage)
  }
  return material
}
