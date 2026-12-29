import * as T from 'three'
import {surfaceRecipe,surfacePool,surfaceBytes} from './pbr-surfaces.js'
import {terrainMoistureProjection} from './terrain-moisture-projection.js'
export {terrainMoistureProjection} from './terrain-moisture-projection.js'

// One deterministic material recipe for three visual layers. The host still
// owns the real height field, walkability and the existing vertex mask.
const layerDefaults={
  soil:{preset:'soil',color:'#35402a',accent:'#8d8a59',roughness:.91,relief:.42,
    detail:{macro:1.18,meso:1.12,micro:1.15,contrast:1.1,gravel:.16,deposits:.10}},
  trail:{preset:'soil',color:'#594734',accent:'#b6a18a',roughness:.89,relief:.54,
    detail:{macro:.9,meso:1.2,micro:1.2,contrast:1.12,gravel:.72,deposits:.08}},
  rock:{preset:'stone',color:'#42453d',accent:'#a0a18b',roughness:.80,relief:.56,
    detail:{macro:1.1,meso:1.28,micro:1.1,contrast:1.1,gravel:.42,chips:.28}},
}
const keys=['soil','trail','rock']
export function proceduralTerrainRecipe(input={}){
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!['version','seed','layers','frequencies'].includes(k)))
    throw new RangeError('Invalid procedural terrain recipe')
  const {version=1,seed=1,layers={},frequencies=[2.8,3.3,1.8]}=input
  if(version!==1||!Number.isInteger(seed)||seed<0||seed>0xffffffff||
    !layers||typeof layers!=='object'||Array.isArray(layers)||Object.keys(layers).some(k=>!keys.includes(k))||
    !Array.isArray(frequencies)||frequencies.length!==3||frequencies.some(v=>!Number.isFinite(v)||v<.25||v>8))
    throw new RangeError('Invalid procedural terrain recipe')
  const recipes={}
  keys.forEach((key,i)=>{
    const base=layerDefaults[key],override=layers[key]??{}
    if(!override||Array.isArray(override)||typeof override!=='object')throw new RangeError('Invalid terrain layer')
    // Terrain UV layout owns repeat/direction. PBR maps are sampled in a
    // common raw coordinate frame so the three normal fields share tangents.
    if((override.scale!==undefined&&override.scale!==1)||(override.detail?.meters!==undefined&&override.detail.meters!==1)||
      (override.detail?.direction!==undefined&&override.detail.direction!==0))throw new RangeError('Use terrain frequencies for layer tiling')
    const recipe=surfaceRecipe({version:1,seed:(seed+Math.imul(i+1,0x9e3779b1))>>>0,
      normal:1,metalness:0,variation:.9,dirt:.08,wear:.07,...base,...override,scale:1,
      detail:{version:1,meters:1,direction:0,...base.detail,...override.detail}})
    if(!['soil','stone'].includes(recipe.preset)||recipe.metalness!==0||recipe.opacity!==1)
      throw new RangeError('Terrain layers must be opaque mineral surfaces')
    recipes[key]=recipe
  })
  return Object.freeze({version,seed,layers:Object.freeze(recipes),frequencies:Object.freeze([...frequencies])})
}
function layerMaps(lease){
  const m=lease.material
  return {color:m.map,normal:m.normalMap,roughness:m.roughnessMap}
}
// Use the existing PBR surface pool and standard Three lighting pipeline.
// Wetness only changes diffuse/roughness uniforms; all maps stay immutable.
export function proceduralTerrainMaterial({recipe,quality=1,color=0xffffff,bumpScale=.19,pool,regionalWetness}={}){
  const r=proceduralTerrainRecipe(recipe)
  if(!Number.isFinite(bumpScale)||bumpScale<0||bumpScale>.3)throw RangeError('Invalid terrain relief')
  const ownedPool=!pool,cache=pool??surfacePool({budgetBytes:surfaceBytes(quality)*3}),leases=[]
  let material,regional,closed=false
  try{
    for(const key of keys)leases.push(cache.acquire(r.layers[key],quality))
    const [soil,trail,rock]=leases.map(layerMaps)
    regional=regionalWetness===undefined?null:terrainMoistureProjection(regionalWetness)
    const wetness={value:0},frequencies={value:new T.Vector3(...r.frequencies)}
    material=new T.MeshStandardMaterial({color,vertexColors:true,map:soil.color,normalMap:soil.normal,
      roughnessMap:soil.roughness,roughness:1,metalness:0})
    material.name='Procedural terrain · mineral layers'
    material.normalScale.setScalar(bumpScale*5)
    const wetExpression=regional?'terrainSurfaceWetness':'terrainWetness'
    material.customProgramCacheKey=()=> regional?'procedural-terrain-mineral-v1:regional-moisture-v1':'procedural-terrain-mineral-v1'
    material.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,{terrainTrailColor:{value:trail.color},terrainRockColor:{value:rock.color},
        terrainTrailNormal:{value:trail.normal},terrainRockNormal:{value:rock.normal},
        terrainTrailRoughness:{value:trail.roughness},terrainRockRoughness:{value:rock.roughness},
        terrainWetness:wetness,terrainFrequencies:frequencies})
      if(regional)Object.assign(shader.uniforms,{terrainMoistureGrid:{value:regional.texture},terrainMoistureTransform:regional.transform,terrainMoistureEnabled:regional.enabled,terrainMoistureFallback:regional.fallback})
      shader.fragmentShader='uniform sampler2D terrainTrailColor,terrainRockColor,terrainTrailNormal,terrainRockNormal,terrainTrailRoughness,terrainRockRoughness;\nuniform float terrainWetness; uniform vec3 terrainFrequencies;\n'+(regional?'uniform sampler2D terrainMoistureGrid; uniform vec4 terrainMoistureTransform; uniform float terrainMoistureEnabled,terrainMoistureFallback;\n':'')+shader.fragmentShader
      shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`${regional?`
        float terrainSurfaceWetness=terrainWetness;
        if(terrainMoistureEnabled>.5){
          vec2 wetUV=vMapUv*terrainMoistureTransform.xy+terrainMoistureTransform.zw;
          terrainSurfaceWetness=all(greaterThanEqual(wetUV,vec2(0.)))&&all(lessThanEqual(wetUV,vec2(1.)))?texture2D(terrainMoistureGrid,wetUV).r:terrainMoistureFallback;
        }`:''}
        vec2 tsUV=vMapUv*terrainFrequencies.x,ttUV=vMapUv*terrainFrequencies.y,trUV=vMapUv*terrainFrequencies.z;
        vec3 soilColor=texture2D(map,tsUV).rgb,trailColor=texture2D(terrainTrailColor,ttUV).rgb,rockColor=texture2D(terrainRockColor,trUV).rgb;
        float edge=smoothstep(.18,.87,vColor.r+rockColor.g*.44-.09);
        float rockWeight=edge*smoothstep(.74,1.,vColor.r);
        vec3 terrainBlend=vec3(1.-edge,edge-rockWeight,rockWeight);
        // Break tile repetition with the same generated soil sampled at a
        // broad world scale, not a fourth texture or independent noise.
        float broad=texture2D(map,vMapUv*.293).g;
        vec3 terrainColor=soilColor*terrainBlend.x+trailColor*terrainBlend.y+rockColor*terrainBlend.z;
        diffuseColor.rgb*=terrainColor*(.84+.72*broad)*(1.-.28*${wetExpression});
      `).replace('#include <color_fragment>',`
        diffuseColor.rgb*=vColor.b*mix(vec3(.33,.46,.45),vec3(1.),vColor.g);
      `).replace('#include <roughnessmap_fragment>',`
        float dryRoughness=texture2D(roughnessMap,tsUV).g*terrainBlend.x+
          texture2D(terrainTrailRoughness,ttUV).g*terrainBlend.y+texture2D(terrainRockRoughness,trUV).g*terrainBlend.z;
        float roughnessFactor=roughness*mix(dryRoughness,max(.58,dryRoughness*.79),${wetExpression});
      `).replace('#include <normal_fragment_maps>',T.ShaderChunk.normal_fragment_maps.replace(
        'vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;',
        'vec3 mapN = normalize((texture2D(normalMap,tsUV).xyz*2.-1.)*terrainBlend.x+(texture2D(terrainTrailNormal,ttUV).xyz*2.-1.)*terrainBlend.y+(texture2D(terrainRockNormal,trUV).xyz*2.-1.)*terrainBlend.z);'))
    }
    const maps=Object.freeze([...[soil,trail,rock].flatMap(m=>Object.values(m)),...(regional?[regional.texture]:[])])
    const release=()=>{if(closed)return;closed=true;material.dispose();regional?.dispose();for(const lease of leases)lease.release();if(ownedPool)cache.dispose()}
    return {recipe:r,material,maps,bytes:surfaceBytes(quality)*3+(regional?.bytes??0),
      ...(regional?{setRegionalMoisture:source=>regional.update(source),regionalMoisture:regional}:{}),
      setWetness(value){if(closed)throw Error('Terrain surface released');if(!Number.isFinite(value)||value<0||value>1)throw RangeError('Invalid wetness');wetness.value=value},
      get wetness(){return wetness.value},release}
  }catch(error){material?.dispose();regional?.dispose();for(const lease of leases)lease.release();if(ownedPool)cache.dispose();throw error}
}
