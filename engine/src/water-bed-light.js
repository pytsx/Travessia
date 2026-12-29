import * as T from 'three'
import {defineWaterBedOptics} from './water.js'
// A receiver on the existing opaque terrain: no new texture, target or draw.
// Signed bed depth is derived from the same physical field and visual water
// bounds, interpolated on the actual receiver triangles (negative outside).
export function waterBedDepthAttribute(geometry,{surface,bank}){
  if(!geometry?.attributes?.position||typeof surface!=='function'||typeof bank!=='function')throw TypeError('Water bed receiver')
  const p=geometry.attributes.position,values=new Float32Array(p.count)
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),z=p.getZ(i),signed=Math.min(surface(x)-p.getY(i),1.9-bank(x,z))
    if(!Number.isFinite(signed))throw RangeError('Water bed depth')
    values[i]=signed
  }
  geometry.setAttribute('waterBedDepth',new T.BufferAttribute(values,1))
  return values.byteLength
}
export function waterBedLight(profile,sky){
  const p=defineWaterBedOptics(profile)
  if(p?.version!==2)return null
  for(const key of ['starDir','rain','overcast','night'])if(!sky?.[key])throw TypeError('Water bed requires existing sky uniforms')
  const clock={value:0},strength={value:p.caustics},optics={value:new T.Vector3(p.absorption,p.rainTurbidity,p.causticScale)}
  const uniforms={bedLightClock:clock,bedLightStrength:strength,bedLightOptics:optics,bedLightSun:sky.starDir,bedLightRain:sky.rain,bedLightCloud:sky.overcast,bedLightNight:sky.night}
  const attached=new WeakSet()
  function attach(material){
    if(attached.has(material))return material
    attached.add(material)
    const compile=material.onBeforeCompile,key=material.customProgramCacheKey()
    material.customProgramCacheKey=()=>key+':water-bed-light-v2'
    material.onBeforeCompile=(shader,renderer)=>{
      compile.call(material,shader,renderer)
      Object.assign(shader.uniforms,uniforms)
      shader.vertexShader='attribute float waterBedDepth; varying float vWaterBedDepth; varying vec2 vWaterBedXZ;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvWaterBedDepth=waterBedDepth; vWaterBedXZ=position.xz;')
      shader.fragmentShader=`varying float vWaterBedDepth; varying vec2 vWaterBedXZ;
        uniform float bedLightClock,bedLightStrength,bedLightRain,bedLightCloud,bedLightNight;
        uniform vec3 bedLightOptics,bedLightSun;
        float bedLightFactor(float distanceToBed,float visibility){
          float depth=vWaterBedDepth;
          if(depth<=.015)return 1.;
          vec3 incoming=refract(-normalize(bedLightSun),vec3(0.,1.,0.),1./1.333);
          float path=depth/max(.35,-incoming.y);
          float attenuation=exp(-path*(bedLightOptics.x+bedLightOptics.y*bedLightRain));
          float wet=smoothstep(.015,.09,depth);
          float gate=bedLightStrength*attenuation*wet*visibility*(1.-smoothstep(.75,1.45,path))*(1.-smoothstep(16.,28.,distanceToBed))
            *(1.-.94*bedLightCloud)*(1.-.95*bedLightRain)*(1.-bedLightNight)*smoothstep(.035,.24,bedLightSun.y);
          float focus=0.;
          // Approximate converging ripple lenses at the actual bed, not a
          // screen-space white overlay. No texture lookups; skip insignificant light.
          if(gate>.003){
            vec2 uv=(vWaterBedXZ-path*incoming.xz)*bedLightOptics.z*31.;
            float a=sin(uv.x*1.83+uv.y*.79+bedLightClock*.8+sin(uv.y*1.07-bedLightClock*.46));
            float b=sin(uv.y*1.71-uv.x*.92-bedLightClock*.64+sin(uv.x*1.13+bedLightClock*.38));
            float ridges=1.-smoothstep(.055,.29,abs(a+b*.63));
            // Concentrate rather than uniformly add light: bright narrow
            // paths and dimmer surrounding bed, bounded by incoming energy.
            focus=(3.2*ridges-.52)*gate*smoothstep(.003,.012,gate);
          }
          return mix(1.,attenuation*(1.+focus),wet);
        }\n`+shader.fragmentShader
      const get='getDirectionalLightInfo( directionalLight, directLight );'
      shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_begin>',T.ShaderChunk.lights_fragment_begin.replace(get,get+`\n#if UNROLLED_LOOP_INDEX == 0
        #ifdef RECEIVER_PLANE
        directLight.color*=bedLightFactor(length(vViewPosition),travessiaSolarVisibility);
        #else
        directLight.color*=bedLightFactor(length(vViewPosition),1.);
        #endif
        #endif\n`))
    }
    return material
  }
  return {attach,update(t){clock.value=t},uniforms}
}
