import * as T from 'three'
import {surfaceRecipe,surfacePool,surfaceBytes} from './pbr-surfaces.js'
import {materialCatalogue} from './material-catalogue.js'
import {terrainMoistureProjection} from './terrain-moisture-projection.js'
import {spatialMossAtlasSteps,spatialTerrainArrays,uncoatSpatialMossRecipe,spatialMossShader,spatialMossNormalHook} from './spatial-material.js'
import {materialAffinity,terrainRelationsShader} from './material-relations.js'
import {geologyCoverMetadata} from './geology-surface.js'
import {finishSteps} from './preparation.js'
import {packNormalRoughnessSteps} from './pbr-texture.js'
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
// When native atmospheric exact rays require sampler headroom, derive a
// packed view of a borrowed RGBA8 mineral map. Never alter a shared lease,
// its Source, mip policy or its owner. Non-compatible custom external maps
// keep the preexisting terrain path (explicit unsupported exact capability).
function borrowedPackedNormal(normal,orm){
 const a=normal.image,b=orm.image
 if(!normal.isDataTexture||!orm.isDataTexture||normal.type!==T.UnsignedByteType||orm.type!==T.UnsignedByteType||
    normal.format!==T.RGBAFormat||orm.format!==T.RGBAFormat||normal.colorSpace!==T.NoColorSpace||orm.colorSpace!==T.NoColorSpace||
    normal.premultiplyAlpha||orm.premultiplyAlpha||normal.mipmaps.length||orm.mipmaps.length||
    a.width!==b.width||a.height!==b.height||a.data.length!==b.data.length||
    ![a.data,b.data].every(v=>v instanceof Uint8Array||v instanceof Uint8ClampedArray))throw Error('Incompatible borrowed mineral map')
 for(const k of ['wrapS','wrapT','magFilter','minFilter','flipY','anisotropy','generateMipmaps','unpackAlignment'])if(normal[k]!==orm[k])throw Error('Incompatible borrowed mineral sampling')
 const bytes=new Uint8Array(a.data)
 finishSteps(packNormalRoughnessSteps([null,bytes,b.data]))
 const t=new T.DataTexture(bytes,a.width,a.height,normal.format,normal.type)
 for(const k of ['wrapS','wrapT','magFilter','minFilter','flipY','anisotropy','generateMipmaps','unpackAlignment','colorSpace','channel','matrixAutoUpdate','rotation','mapping'])t[k]=normal[k]
 for(const k of ['offset','repeat','center','matrix'])t[k].copy(normal[k])
 t.needsUpdate=true
 return t
}
// V2 AO samples the same authored R as the borrowed ORM map. If the
// exact fog receiver requires packed roughness, pack this visibility into
// borrowed colour alpha as the existing owned-pool contract does. The
// terrain explicitly ignores map alpha as a cutout, so RGB stays exact.
function borrowedPackedVisibility(color,orm){
 const a=color.image,b=orm.image
 if(!color.isDataTexture||!orm.isDataTexture||color.type!==T.UnsignedByteType||orm.type!==T.UnsignedByteType||
    color.format!==T.RGBAFormat||orm.format!==T.RGBAFormat||color.colorSpace!==T.SRGBColorSpace||orm.colorSpace!==T.NoColorSpace||
    color.premultiplyAlpha||orm.premultiplyAlpha||color.mipmaps.length||orm.mipmaps.length||
    a.width!==b.width||a.height!==b.height||a.data.length!==b.data.length||
    ![a.data,b.data].every(v=>v instanceof Uint8Array||v instanceof Uint8ClampedArray))throw Error('Incompatible borrowed visibility map')
 for(const k of ['wrapS','wrapT','magFilter','minFilter','flipY','anisotropy','generateMipmaps','unpackAlignment'])if(color[k]!==orm[k])throw Error('Incompatible borrowed visibility sampling')
 const bytes=new Uint8Array(a.data)
 for(let i=3;i<bytes.length;i+=4)bytes[i]=b.data[i-3]
 const t=new T.DataTexture(bytes,a.width,a.height,color.format,color.type)
 for(const k of ['wrapS','wrapT','magFilter','minFilter','flipY','anisotropy','generateMipmaps','unpackAlignment','colorSpace','channel','matrixAutoUpdate','rotation','mapping'])t[k]=color[k]
 for(const k of ['offset','repeat','center','matrix'])t[k].copy(color[k])
 t.needsUpdate=true;return t
}
// Use the existing PBR surface pool and standard Three lighting pipeline.
// Wetness only changes diffuse/roughness uniforms; all maps stay immutable.
function* acquireTerrainLayer(cache,recipe,quality,label,mark,cooperative){
  // External compatible pools may implement only the synchronous contract.
  if(!cooperative||typeof cache.acquireSteps!=='function'){
    let lease
    try{lease=cache.acquire(recipe,quality);mark?.(label);return lease}
    catch(error){lease?.release();throw error}
  }
  const iterator=cache.acquireSteps(recipe,quality);let done=false
  try{
    while(!done){
      let result
      try{result=iterator.next();done=result.done;mark?.(label)}
      catch(error){if(result?.done)result.value?.release();throw error}
      if(done)return result.value
      yield result.value
    }
  }finally{if(!done)iterator.return?.()}
}
// Only the packed, scene-owned structural candidate uses the two arrays.
// The legacy shader, shared external-pool contract and deposition path
// are generated first, unmodified, then the structural path replaces its
// already-known lookups. Both arrays preserve their own transfer function.
function attachSpatialTerrain(shader,arrays,profiles,activeDeposit,living,cover){
 Object.assign(shader.uniforms,{terrainMaterialColors:{value:arrays.color},
   spatialMossSignals:{value:arrays.linear},soilCoatProfile:{value:profiles[0]},
   trailCoatProfile:{value:profiles[1]},rockCoatProfile:{value:profiles[2]}})
 for(const name of ['terrainTrailColor','terrainRockColor','terrainTrailNormal','terrainRockNormal','terrainTrailRoughness','terrainRockRoughness'])delete shader.uniforms[name]
 let body=shader.fragmentShader
 function replace(from,to){
  if(!body.includes(from))throw Error('Spatial terrain shader contract changed: '+from.slice(0,60))
  body=body.replace(from,to)
 }
 replace('uniform sampler2D terrainTrailColor,terrainRockColor,terrainTrailNormal,terrainRockNormal,terrainTrailRoughness,terrainRockRoughness;\n','')
 replace("float terrainSurfaceWetness=terrainWetness;\n        if(terrainMoistureEnabled>.5){\n          vec2 wetUV=vMapUv*terrainMoistureTransform.xy+terrainMoistureTransform.zw;\n          terrainSurfaceWetness=all(greaterThanEqual(wetUV,vec2(0.)))&&all(lessThanEqual(wetUV,vec2(1.)))?texture2D(terrainMoistureGrid,wetUV).r:terrainMoistureFallback;\n        }",`vec2 wetUV=vMapUv*terrainMoistureTransform.xy+terrainMoistureTransform.zw;
         vec2 terrainClimate=all(greaterThanEqual(wetUV,vec2(0.)))&&all(lessThanEqual(wetUV,vec2(1.)))?texture2D(terrainMoistureGrid,wetUV).rg:vec2(terrainMoistureFallback,0.);
         float terrainSurfaceWetness=terrainMoistureEnabled>.5?terrainClimate.r:terrainWetness;
         float terrainFormation=terrainClimate.g;`)
 replace('vec4 tsBase=texture2D(map,tsUV),ttBase=texture2D(terrainTrailColor,ttUV),trBase=texture2D(terrainRockColor,trUV);',
   'vec4 tsBase=texture(terrainMaterialColors,vec3(tsUV,0.)),ttBase=texture(terrainMaterialColors,vec3(ttUV,1.)),trBase=texture(terrainMaterialColors,vec3(trUV,2.));')
 replace('float broad=texture2D(map,vMapUv*.293).g;','float broad=texture(terrainMaterialColors,vec3(vMapUv*.293,0.)).g;')
 const responsive=!!shader.uniforms.relationProfiles
 const fines=shader.uniforms.terrainMoistureGrid.value.format===T.RGBAFormat?'terrainClimate.a':'0.'
 // Let material weights be defined by original bare mineral/terrain
 // variables; colony formation cannot shift the material IDs.
 replace('vec3 terrainColor=soilColor*terrainBlend.x+trailColor*terrainBlend.y+rockColor*terrainBlend.z;',`
    vec4 soilN=texture(spatialMossSignals,vec3(tsUV,0.)),trailN=texture(spatialMossSignals,vec3(ttUV,1.)),rockN=texture(spatialMossSignals,vec3(trUV,2.));
    float hS,hT,hR,rS=soilN.a,rT=trailN.a,rR=rockN.a;
    ${responsive?`
    vec2 relationSite=vec2(terrainFormation,terrainSurfaceWetness);
    terrainLayer(0,tsUV,3.,terrainBlend.x,relationSite,soilCoatProfile,tsBase.a,${fines},soilColor,rS,hS);
    terrainLayer(1,ttUV,4.,terrainBlend.y,relationSite,trailCoatProfile,ttBase.a,${fines},trailColor,rT,hT);
    terrainLayer(2,trUV,5.,terrainBlend.z,relationSite,rockCoatProfile,trBase.a,${fines},rockColor,rR,hR);
    `:`
    spatialMoss(texture(spatialMossSignals,vec3(tsUV,3.)),terrainFormation,soilCoatProfile,soilColor,rS,hS);
    spatialMoss(texture(spatialMossSignals,vec3(ttUV,4.)),terrainFormation,trailCoatProfile,trailColor,rT,hT);
    spatialMoss(texture(spatialMossSignals,vec3(trUV,5.)),terrainFormation,rockCoatProfile,rockColor,rR,hR);`}
    soilN.a=rS;trailN.a=rT;rockN.a=rR;
    float spatialCoatHeight=dot(vec3(hS,hT,hR),terrainBlend)${responsive?'*resolvedRelief(vViewPosition,max(max(soilCoatProfile.y,trailCoatProfile.y),rockCoatProfile.y))':''};
    vec3 terrainColor=soilColor*terrainBlend.x+trailColor*terrainBlend.y+rockColor*terrainBlend.z;
 `)
 if(responsive){
   // Apply water before mixing. Only the independently authored deposit
   // keeps its existing response and already owns its fraction of the pixel.
   body=(cover?terrainRelationsShader.replace('relationProfiles[3]','relationProfiles[4]'):terrainRelationsShader)+body
   replace('*(1.-.28*terrainSurfaceWetness);',';')
   replace('mix(dryRoughness,max(.58,dryRoughness*.79),terrainSurfaceWetness)','dryRoughness')
   if(activeDeposit){
     replace('terrainDepositDx,terrainDepositDy).rgb,terrainDepositBlend);','terrainDepositDx,terrainDepositDy).rgb*(1.-.28*terrainSurfaceWetness),terrainDepositBlend);')
     const depositRough=body.includes('depositSample.a,terrainDepositBlend);')?'depositSample.a':'textureGrad(terrainDepositRoughness,terrainDepositUV,terrainDepositDx,terrainDepositDy).g'
     replace(depositRough+',terrainDepositBlend);',`mix(${depositRough},max(.58,${depositRough}*.79),terrainSurfaceWetness),terrainDepositBlend);`)
   }
 }
 replace('vec4 soilN=texture2D(normalMap,tsUV),trailN=texture2D(terrainTrailNormal,ttUV),rockN=texture2D(terrainRockNormal,trUV);','')
 replace('normal = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;',
   'normal = normalize((soilN.xyz*2.-1.)*terrainBlend.x+(trailN.xyz*2.-1.)*terrainBlend.y+(rockN.xyz*2.-1.)*terrainBlend.z);')
 if(activeDeposit)replace('float terrainDepositBlend=clamp(vTerrainDepositWeight,0.,1.);',
   'float terrainDepositBlend=clamp(vTerrainDepositWeight,0.,1.);spatialCoatHeight*=1.-terrainDepositBlend;')
 if(cover){
   // The native scalar is only a conservative optical possibility. Soil
   // fills the authored mineral cavities; the physical deposit stays separate.
   replace('float hS,hT,hR,rS=soilN.a,rT=trailN.a,rR=rockN.a;',`float hS,hT,hR,rS=soilN.a,rT=trailN.a,rR=rockN.a;
    float possibility=clamp(vGeologyCoverWeight,0.,1.);
    vec2 speciesUV=vMapUv*geologyCoverFrequency;
    vec2 speciesDx=dFdx(speciesUV),speciesDy=dFdy(speciesUV);
    vec4 speciesBase=vec4(0.,0.,0.,1.),speciesN=vec4(.5,.5,1.,1.);
    float speciesWeight=0.;
    if(possibility>0.){
      speciesBase=textureGrad(terrainMaterialColors,vec3(speciesUV,3.),speciesDx,speciesDy);
      speciesN=textureGrad(spatialMossSignals,vec3(speciesUV,3.),speciesDx,speciesDy);
      float cavity=surfaceCavity(speciesBase.a,.5);
      terrainBlend*=1.-possibility;
      terrainBlend.x+=possibility*cavity;
      speciesWeight=possibility*(1.-cavity);
    }
    vec3 speciesColor=speciesBase.rgb;
    float hSpecies=0.,rSpecies=speciesN.a;`)
   // Derivatives in terrainLayer/attachColony must execute uniformly; the
   // existing weighted coat lookup itself performs an explicit-gradient branch.
   replace('terrainLayer(0,tsUV,3.,','terrainLayer(0,tsUV,4.,')
   replace('terrainLayer(1,ttUV,4.,','terrainLayer(1,ttUV,5.,')
   replace('terrainLayer(2,trUV,5.,','terrainLayer(2,trUV,6.,')
   replace('soilN.a=rS;trailN.a=rT;rockN.a=rR;',`terrainLayer(3,speciesUV,7.,speciesWeight,relationSite,geologyCoverProfile,speciesBase.a,0.,speciesColor,rSpecies,hSpecies);
    soilN.a=rS;trailN.a=rT;rockN.a=rR;speciesN.a=rSpecies;`)
   replace('vec3 terrainColor=soilColor*terrainBlend.x+trailColor*terrainBlend.y+rockColor*terrainBlend.z;',`spatialCoatHeight+=hSpecies*speciesWeight*resolvedRelief(vViewPosition,geologyCoverProfile.y);
    vec3 terrainColor=soilColor*terrainBlend.x+trailColor*terrainBlend.y+rockColor*terrainBlend.z+speciesColor*speciesWeight;`)
   replace('rockN.a*terrainBlend.z;','rockN.a*terrainBlend.z+speciesN.a*speciesWeight;')
   replace('normal = normalize((soilN.xyz*2.-1.)*terrainBlend.x+(trailN.xyz*2.-1.)*terrainBlend.y+(rockN.xyz*2.-1.)*terrainBlend.z);','normal = normalize((soilN.xyz*2.-1.)*terrainBlend.x+(trailN.xyz*2.-1.)*terrainBlend.y+(rockN.xyz*2.-1.)*terrainBlend.z+(speciesN.xyz*2.-1.)*speciesWeight);')
   replace('vec3 mapN = normalize((soilN.xyz*2.-1.)*terrainBlend.x+(trailN.xyz*2.-1.)*terrainBlend.y+(rockN.xyz*2.-1.)*terrainBlend.z);','vec3 mapN = normalize((soilN.xyz*2.-1.)*terrainBlend.x+(trailN.xyz*2.-1.)*terrainBlend.y+(rockN.xyz*2.-1.)*terrainBlend.z+(speciesN.xyz*2.-1.)*speciesWeight);')
   replace('float visibility=dot(vec3(tsBase.a,ttBase.a,trBase.a),terrainBlend);','float visibility=dot(vec3(tsBase.a,ttBase.a,trBase.a),terrainBlend)+speciesBase.a*speciesWeight;')
   body='varying float vGeologyCoverWeight; uniform float geologyCoverFrequency; uniform vec2 geologyCoverProfile;\n'+body
   shader.vertexShader='attribute float geologyCoverWeight; varying float vGeologyCoverWeight;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvGeologyCoverWeight=geologyCoverWeight;')
   Object.assign(shader.uniforms,{geologyCoverProfile:{value:profiles[3]},geologyCoverFrequency:{value:5/cover.recipe.detail.meters}})
 }
 if(living){
   // RGBA packs hydrology, coating opportunity, live ground cover and
   // deposited fines. Substrate identity still comes from geometry.
   replace('vec2 terrainClimate=','vec4 terrainClimate=')
   replace('texture2D(terrainMoistureGrid,wetUV).rg:vec2(terrainMoistureFallback,0.)',
     'texture2D(terrainMoistureGrid,wetUV):vec4(terrainMoistureFallback,0.,0.,0.)')
   replace('float hS,hT,hR,rS=soilN.a,rT=trailN.a,rR=rockN.a;',`
    float litter=smoothstep(.11,.9,terrainClimate.b+(broad-.18)*.52);
    float alluvium=${responsive?'0.':'terrainClimate.a*(1.-litter*.65)'};
    soilColor=mix(soilColor,soilColor*vec3(.41,1.07,.28),litter);
    trailColor=mix(trailColor,trailColor*vec3(1.34,1.21,1.10),alluvium);
    float hS,hT,hR,rS=mix(soilN.a,.94,litter),rT=mix(trailN.a,.85,alluvium),rR=rockN.a;`)
 }
 replace('#include <clearcoat_normal_fragment_begin>',spatialMossNormalHook+'#include <clearcoat_normal_fragment_begin>')
 shader.fragmentShader=spatialMossShader+'uniform highp sampler2DArray terrainMaterialColors; uniform vec2 soilCoatProfile,trailCoatProfile,rockCoatProfile;\n'+body
}
export function proceduralTerrainMaterial(options){return finishSteps(proceduralTerrainMaterialSteps(options,{cooperative:false}))}
export function* proceduralTerrainMaterialSteps({recipe,quality=1,color=0xffffff,bumpScale=.19,pool,bakeCache,regionalWetness,depositMaterial,preparationMark,workerFactory,onTextureUpload,cooperativeFallback=false,geologyCover}={},{cooperative=true}={}){
  const r=proceduralTerrainRecipe(recipe)
  if(!Number.isFinite(bumpScale)||bumpScale<0||bumpScale>.3)throw RangeError('Invalid terrain relief')
  const authoredDeposit=depositMaterial===undefined?null:materialCatalogue[depositMaterial]?.recipe
  if(depositMaterial!==undefined&&(!authoredDeposit||!['soil','stone'].includes(authoredDeposit.preset)||authoredDeposit.metalness!==0||authoredDeposit.opacity!==1))throw RangeError('Invalid terrain deposit material')
  const ownedPool=!pool,spatial=regionalWetness?.formationAt!==undefined
  let cover=null
  if(geologyCover!==undefined){
    const {field,token}=geologyCover??{}
    if(!field||field.geologyCover!==token||!token||!ownedPool||!spatial||regionalWetness?.relations!==true||regionalWetness.living||regionalWetness.uvMeters!==undefined&&regionalWetness.uvMeters!==5)
      throw new RangeError('Unsupported native geology cover material authority')
    const metadata=geologyCoverMetadata(token,field.resolution,field.heights,field)
    const bare=materialCatalogue[metadata.familyKey]?.recipe,coat=r.layers.rock.morphology?.coat
    if(!['split-shale','porous-tuff'].includes(metadata.familyKey)||!bare||bare.morphology?.substrate!=='stone'||bare.morphology.coat||bare.scale!==1||bare.detail.direction!==0||coat?.kind!=='moss')
      throw new RangeError('Unsupported geology cover mineral recipe')
    cover={field,token,metadata,recipe:surfaceRecipe({...bare,morphology:{...bare.morphology,coat}})}
  }
  const count=(authoredDeposit?4:3)+(cover?1:0)
  if(spatial&&(!ownedPool||![0,1,2].includes(quality)||keys.some(key=>r.layers[key].morphology?.coat?.kind!=='moss')))throw RangeError('Spatial terrain requires its three owned packed moss layers')
  // One finite material assembly is the request owner. Preserve the
  // original worker contract for borrowed pools and synchronous callers.
  const budgetBytes=ownedPool?surfaceBytes(quality)*count:0
  const workerBatch=ownedPool&&cooperative&&typeof workerFactory?.beginBatch==='function'?workerFactory.beginBatch():null
  let cache
  try{cache=pool??surfacePool({budgetBytes,packNormalRoughness:true,workerFactory:workerBatch??workerFactory,bakeCache,cooperativeFallback})}
  catch(error){workerBatch?.close();throw error}
  const leases=[]
  let material,regional,spatialArrays,profiles,closed=false,delivered=false
  const derivedNormals=[],derivedColors=[]
  try{
    // Each resumed CPU block belongs to its original layer. No time between
    // yields enters the existing bridge diagnostic. The same leases and
    // shader assembly are used by synchronous callers draining this iterator.
    preparationMark?.('terrain-material')
    for(const key of keys)leases.push(yield* acquireTerrainLayer(cache,spatial?uncoatSpatialMossRecipe(r.layers[key]):r.layers[key],quality,'pbr-'+key,preparationMark,cooperative))
    if(authoredDeposit)leases.push(yield* acquireTerrainLayer(cache,surfaceRecipe({...authoredDeposit,scale:1,detail:{...authoredDeposit.detail,meters:1,direction:0}}),quality,'pbr-deposit',preparationMark,cooperative))
    if(cover)leases.push(yield* acquireTerrainLayer(cache,uncoatSpatialMossRecipe(cover.recipe),quality,'pbr-geology-cover',preparationMark,cooperative))
    // All maps are now in main-thread leases. Do not retain an idle worker
    // through spatial atlas/shader assembly or the material's lifetime.
    workerBatch?.close()
    const [soil,trail,rock]=leases.map(layerMaps),deposit=authoredDeposit?layerMaps(leases[3]):null,coverMaps=cover?layerMaps(leases[authoredDeposit?4:3]):null
    const rawLayers=[soil,trail,rock,...(deposit?[deposit]:[]),...(coverMaps?[coverMaps]:[])]
    let packed=ownedPool
    if(spatial){
      const signal=yield* spatialMossAtlasSteps([...keys.map(key=>r.layers[key]),...(cover?[cover.recipe]:[])],[128,256,512][quality])
      try{
        spatialArrays=spatialTerrainArrays([soil.color,trail.color,rock.color,...(coverMaps?[coverMaps.color]:[])],[soil.normal,trail.normal,rock.normal,...(coverMaps?[coverMaps.normal]:[])],signal.texture,cover?{geologyCover:true}:undefined)
        profiles=signal.layers.map(({coverage,thicknessM})=>new T.Vector2(coverage,thicknessM))
      }finally{signal.dispose()}
      preparationMark?.('pbr-spatial-array')
      if(onTextureUpload)for(const map of [spatialArrays.color,spatialArrays.linear])map.onUpdate=()=>onTextureUpload(map.image.data.byteLength)
    }
    // Observe actual renderer uploads without initiating one or timing GPU
    // work from the CPU. Borrowed shared maps retain their own callbacks.
    if(ownedPool&&onTextureUpload)for(const lease of leases)for(const map of Object.values(layerMaps(lease)))map.onUpdate=()=>onTextureUpload(map.image.data.byteLength)
    regional=regionalWetness===undefined?null:terrainMoistureProjection(regionalWetness)
    const wetness={value:0},frequencies={value:new T.Vector3(...r.frequencies)}
    material=new T.MeshStandardMaterial({color,vertexColors:true,map:soil.color,normalMap:soil.normal,
      roughnessMap:soil.roughness,roughness:1,metalness:0})
    material.name='Procedural terrain · mineral layers'
    if(spatialArrays)material.userData.spatialTerrain={textureBytes:spatialArrays.bytes,copyBytes:spatialArrays.cpuBytes,layers:cover?[4,8]:[3,6]}
    // Native screen-space radiance needs one fragment sampler. The
    // engine-owned normal/roughness packing leaves headroom; borrowed
    // deposit surfaces derive packed immutable views on fog binding.
    // Unpacked borrowed terrain without deposits uses at most 13 material
    // fragment samplers; only the extra deposit can exhaust this budget.
    if(!ownedPool&&deposit)material.userData.prepareAtmosphereExact=()=>{
      if(packed)return true
      const pending=[],visibility=[]
      try{for(const layer of rawLayers)pending.push(borrowedPackedNormal(layer.normal,layer.roughness))
       if(structured)for(const layer of rawLayers.slice(0,3))visibility.push(borrowedPackedVisibility(layer.color,layer.roughness))
      }catch(error){for(const texture of [...pending,...visibility])texture.dispose();material.userData.atmosphereExactUnsupported=String(error?.message??error);return false}
      derivedNormals.push(...pending);derivedColors.push(...visibility);packed=true
      material.normalMap=derivedNormals[0];if(derivedColors.length)material.map=derivedColors[0]
      material.needsUpdate=true;return true
    }
    material.normalScale.setScalar(bumpScale*5)
    const structured=keys.some(key=>r.layers[key].morphology)
    const wetExpression=regional?'terrainSurfaceWetness':'terrainWetness'
    material.customProgramCacheKey=()=> 'procedural-terrain-mineral-v1'+(structured?':structural-ao':'')+(packed?':packed-linear':'')+(regional?':regional-moisture-v1':'')+(deposit?':surface-deposit-v1':'')+(spatialArrays?':spatial-coating-array-v1':'')+(regionalWetness?.living?':vegetated-v1':'')+(cover?':geology-cover-v1':'')
    material.onBeforeCompile=(shader,renderer)=>{
      if(relations)shader.uniforms.relationProfiles={value:[...keys.map(k=>materialAffinity(r.layers[k])),...(cover?[materialAffinity(cover.recipe)]:[])]}
      // 3 base PBR maps + 6 layered maps + Three dfgLUT + 2 solar maps
      // + optional regional grid + 3 deposit maps = 15 / 16. On a
      // capability-deficient renderer retain the old surface explicitly.
      let activeDeposit=deposit
      const required=regional?16:15
      if(deposit&&renderer?.capabilities?.maxTextures<required){
        if(cover)throw new RangeError('Geology cover requires existing terrain deposit sampler budget')
        activeDeposit=null
        if(!material.userData.terrainDepositUnavailable){
          material.userData.terrainDepositUnavailable={required,available:renderer.capabilities.maxTextures}
          console.warn('Terrain deposit unsupported: fragment sampler budget; using original terrain presentation',material.userData.terrainDepositUnavailable)
        }
      }
      if(activeDeposit){
        Object.assign(shader.uniforms,{terrainDepositColor:{value:deposit.color},terrainDepositNormal:{value:derivedNormals[3]??deposit.normal},terrainDepositRoughness:{value:deposit.roughness},terrainDepositFrequency:{value:5/authoredDeposit.detail.meters},terrainDepositNormalScale:{value:authoredDeposit.normal}})
        shader.vertexShader='attribute float terrainDepositWeight; varying float vTerrainDepositWeight;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvTerrainDepositWeight=terrainDepositWeight;')
        shader.fragmentShader='uniform sampler2D terrainDepositColor,terrainDepositNormal,terrainDepositRoughness; uniform float terrainDepositFrequency,terrainDepositNormalScale; varying float vTerrainDepositWeight;\n'+shader.fragmentShader
      }
      Object.assign(shader.uniforms,{terrainTrailColor:{value:derivedColors[1]??trail.color},terrainRockColor:{value:derivedColors[2]??rock.color},
        terrainTrailNormal:{value:derivedNormals[1]??trail.normal},terrainRockNormal:{value:derivedNormals[2]??rock.normal},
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
        vec4 tsBase=texture2D(map,tsUV),ttBase=texture2D(terrainTrailColor,ttUV),trBase=texture2D(terrainRockColor,trUV);
        vec3 soilColor=tsBase.rgb,trailColor=ttBase.rgb,rockColor=trBase.rgb;
        float edge=smoothstep(.18,.87,vColor.r+rockColor.g*.44-.09);
        float rockWeight=edge*smoothstep(.74,1.,vColor.r);
        vec3 terrainBlend=vec3(1.-edge,edge-rockWeight,rockWeight);
        // Break tile repetition with the same generated soil sampled at a
        // broad world scale, not a fourth texture or independent noise.
        float broad=texture2D(map,vMapUv*.293).g;
        vec3 terrainColor=soilColor*terrainBlend.x+trailColor*terrainBlend.y+rockColor*terrainBlend.z;
        ${activeDeposit?`float terrainDepositBlend=clamp(vTerrainDepositWeight,0.,1.);
        vec2 terrainDepositUV=vMapUv*terrainDepositFrequency,terrainDepositDx=dFdx(terrainDepositUV),terrainDepositDy=dFdy(terrainDepositUV);
        if(terrainDepositBlend>0.)terrainColor=mix(terrainColor,textureGrad(terrainDepositColor,terrainDepositUV,terrainDepositDx,terrainDepositDy).rgb,terrainDepositBlend);`:''}
        diffuseColor.rgb*=terrainColor*${activeDeposit?'mix(.84+.72*broad,1.,terrainDepositBlend)':'(.84+.72*broad)'}*(1.-.28*${wetExpression});
      `).replace('#include <color_fragment>',`
        diffuseColor.rgb*=vColor.b*mix(vec3(.33,.46,.45),vec3(1.),vColor.g);
      `).replace('#include <roughnessmap_fragment>',`
        vec4 soilN=texture2D(normalMap,tsUV),trailN=texture2D(terrainTrailNormal,ttUV),rockN=texture2D(terrainRockNormal,trUV);
        ${packed?'float dryRoughness=soilN.a*terrainBlend.x+trailN.a*terrainBlend.y+rockN.a*terrainBlend.z;':`
        float dryRoughness=texture2D(roughnessMap,tsUV).g*terrainBlend.x+
          texture2D(terrainTrailRoughness,ttUV).g*terrainBlend.y+texture2D(terrainRockRoughness,trUV).g*terrainBlend.z;`}
        ${activeDeposit?`vec4 depositSample=vec4(0.);
        if(terrainDepositBlend>0.){
          depositSample=textureGrad(terrainDepositNormal,terrainDepositUV,terrainDepositDx,terrainDepositDy);
          dryRoughness=mix(dryRoughness,${packed?'depositSample.a':'textureGrad(terrainDepositRoughness,terrainDepositUV,terrainDepositDx,terrainDepositDy).g'},terrainDepositBlend);
        }`:''}
        float roughnessFactor=roughness*mix(dryRoughness,max(.58,dryRoughness*.79),${wetExpression});
      `).replace('#include <normal_fragment_maps>',T.ShaderChunk.normal_fragment_maps.replace(
        'vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;',
        'vec3 mapN = normalize((soilN.xyz*2.-1.)*terrainBlend.x+(trailN.xyz*2.-1.)*terrainBlend.y+(rockN.xyz*2.-1.)*terrainBlend.z);').replace('mapN.xy *= normalScale;',activeDeposit?`mapN.xy *= normalScale;\n        if(terrainDepositBlend>0.){vec3 depositN=depositSample.xyz*2.-1.; depositN.xy*=terrainDepositNormalScale; mapN=normalize(mix(mapN,depositN,terrainDepositBlend));}`:'mapN.xy *= normalScale;'))
      if(structured){
        // Owned pools carry AO in colour alpha. A borrowed, unpacked
        // pool already samples the ORM textures for G, reuse their R.
        const ao=packed?'vec3(tsBase.a,ttBase.a,trBase.a)':
          'vec3(texture2D(roughnessMap,tsUV).r,texture2D(terrainTrailRoughness,ttUV).r,texture2D(terrainRockRoughness,trUV).r)'
        shader.fragmentShader=shader.fragmentShader.replace('#include <aomap_fragment>',`#include <aomap_fragment>
          float visibility=dot(${ao},terrainBlend);
          ${activeDeposit?'visibility=mix(visibility,1.,terrainDepositBlend);':''}
          reflectedLight.indirectDiffuse*=visibility;
        `)
      }
      if(spatialArrays)attachSpatialTerrain(shader,spatialArrays,profiles,activeDeposit,regionalWetness.living,cover)
    }
    let relations=!!spatialArrays&&regionalWetness?.relations===true
    if(spatialArrays){
      const priorKey=material.customProgramCacheKey
      material.customProgramCacheKey=()=>priorKey()+(relations?':relations-v1':'')
    }
    const maps=Object.freeze([...rawLayers.flatMap(m=>Object.values(m)),...(regional?[regional.texture]:[]),...(spatialArrays?[spatialArrays.color,spatialArrays.linear]:[])])
    const release=()=>{if(closed)return;closed=true;material.dispose();for(const t of [...derivedNormals,...derivedColors])t.dispose();regional?.dispose();spatialArrays?.dispose();for(const lease of leases)lease.release();if(ownedPool)cache.dispose()}
    if(cover)geologyCoverMetadata(cover.token,cover.field.resolution,cover.field.heights,cover.field)
    const validateGeologyCoverGeometry=cover?geometry=>{
      if(closed)throw new Error('Terrain surface released')
      const {field,token,metadata}=cover
      geologyCoverMetadata(token,field.resolution,field.heights,field)
      const attr=geometry?.attributes?.geologyCoverWeight
      if(geometry?.userData?.geologyCover!==metadata||!(attr?.array instanceof Uint8Array)||attr.itemSize!==1||!attr.normalized||attr.count!==geometry.attributes.position?.count)
        throw new RangeError('Foreign geology cover geometry')
      return true
    }:null
    delivered=true
    return {recipe:r,material,maps,...(cover?{validateGeologyCoverGeometry}:{}),get ownedResources(){return [material,...maps,...derivedNormals,...derivedColors]},get bytes(){return surfaceBytes(quality)*count+(regional?.bytes??0)+(spatialArrays?.bytes??0)+[...derivedNormals,...derivedColors].reduce((s,t)=>s+Math.ceil(t.image.data.byteLength*4/3),0)},
      ...(spatialArrays?{setMaterialResponse(enabled){
        if(typeof enabled!=='boolean'||closed)throw Error('Invalid terrain response switch')
        if(cover&&!enabled)throw new RangeError('Geology cover requires native material relations')
        if(relations!==enabled){relations=enabled;material.needsUpdate=true}
      }}:{}),
      ...(regional?{setRegionalMoisture:source=>regional.update(source),regionalMoisture:regional}:{}),
      setWetness(value){if(closed)throw Error('Terrain surface released');if(!Number.isFinite(value)||value<0||value>1)throw RangeError('Invalid wetness');wetness.value=value},
      get wetness(){return wetness.value},release}
  }finally{try{if(!delivered){material?.dispose();for(const t of [...derivedNormals,...derivedColors])t.dispose();regional?.dispose();spatialArrays?.dispose();for(const lease of leases)lease.release();if(ownedPool)cache.dispose()}}finally{workerBatch?.close()}}
}
