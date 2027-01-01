// An optical projection, never a source of moisture, growth or elapsed time.
// All inputs are from the host's committed state. No changes to recipe hashes,
// collision, PBR bytes, or regional saves.
import * as T from 'three'
import {spatialMossShader,spatialMossNormalHook,spatialMossAtlas,mossFormationOpportunity} from './spatial-material.js'

const clamp=x=>Math.min(1,Math.max(0,x))
function unit(x){
 if(!Number.isFinite(x)||x<0||x>1)throw RangeError('Invalid material relation input')
 return x
}
function depth(x,scale){
 if(!Number.isFinite(x)||x<0)throw RangeError('Invalid material history')
 return clamp(x/scale)
}

// Bare mineral, porous fibres and loose ground use the same transfer.
// x = capacity of accessible pores, y = diffuse loss at saturation,
// z = propensity to retain colonists, w = optically active depth in metres.
export function materialAffinity({morphology:m,relief}){
 if(m?.version!==2||!['stone','soil','bark'].includes(m.substrate)||!Number.isFinite(m.depthMm)||m.depthMm<=0||
    !Number.isFinite(relief)||relief<0)throw RangeError('Structural material required')
 const fibre=m.substrate==='bark',soil=m.substrate==='soil'
 const pores=unit(m.porosity)*(1-.65*unit(m.compaction))
 return new T.Vector4(clamp(.06+.64*pores+(fibre?.34:soil?.16:0)),
   (fibre?.49:soil?.41:.22)+.16*pores,.55+.28*pores+.17*unit(m.fissility),.001*m.depthMm*relief)
}

// Genesis stores erosion and sediment as metres, Ambiente publishes a
// normalized live sediment/cover index that already includes this history.
// Zero is authoritative. Never add the two or feed rain to moss formation.
export function materialSiteAt(field,x,z,state={}){
 if(!Number.isFinite(x)||!Number.isFinite(z))throw RangeError('Invalid material position')
 const live=field?.ecology,history=field?.genesis?.sampleAt(x,z)
 const sample=k=>live?.sample(k,x,z)??history?.[k]
 const exposure=unit(state.exposure??sample('exposure')??1)
 let moss=state.moss??sample('moss')
 if(moss==null&&field?.climatology?.sampleAt){
   const c=field.climatology.sampleAt(x,z)
   moss=mossFormationOpportunity({...c,shade:unit(state.shade??sample('canopy')??0)})
 }
 return {
  moisture:unit(state.moisture??sample('moisture')??0),rain:unit(state.rain??0),
  sediment:unit(state.sediment??live?.sample('sediment',x,z)??(history?depth(history.sediment,.12):field?.terrainDeposit?.weightAt(x,z)??0)),
  wear:unit(state.wear??(history?depth(history.wear,.16):0))*exposure,
  moss:unit(moss??0)
 }
}

// CPU counterpart of the fragment transfer for probes and tests. alpha = .5
// on packed terrain, which carries actual cavity visibility but no ORM height.
export function materialResponseAt(profile,site,visibility,height=.5){
 const cavity=clamp(1.4*(1-unit(visibility))+1.6*(.5-unit(height)))
 const silt=unit(site.sediment)*cavity*cavity
 const wear=unit(site.wear)*(1-cavity)*clamp(.45+3*(height-.5))
 const wet=clamp(unit(site.moisture)*(.72+.62*cavity+.28*profile.x)+unit(site.rain)*.86)
 const film=wet*wet*(1-.64*profile.x)*(1-.5*silt)
 return {cavity,silt,wear,wet,film,diffuse:1-wet*profile.y,
  opportunity:clamp(unit(site.moss)*(profile.z+.38*cavity)*(1-.68*silt)*(1-wear)),
  heightM:profile.w*(.21*silt-.09*wear)}
}

const transfer=`
float surfaceCavity(float visibility,float height){
 return clamp(1.4*(1.-visibility)+1.6*(.5-height),0.,1.);
}
// Geometry of fines and abrasion under the living layer. Silt reveals
// pigment through a thin deposit. Abrasion polishes only exposed shoulders.
vec3 surfaceBed(vec4 profile, vec4 site, float cavity,float height,inout vec3 color,inout float rough){
 float silt=site.z*cavity*cavity;
 float wear=site.w*(1.-cavity)*clamp(.45+3.*(height-.5),0.,1.);
 color=mix(color*(1.+.24*wear),vec3(.183,.105,.054)+color*.24,silt);
 rough=mix(rough*(1.-.19*wear),.94,silt);
 return vec3(silt,wear,profile.w*(.21*silt-.09*wear));
}
void surfaceWater(vec4 profile,vec2 water,float cavity,float silt,inout vec3 color,inout float rough){
 float wet=clamp(water.x*(.72+.62*cavity+.28*profile.x)+water.y*.86,0.,1.);
 float film=wet*wet*(1.-.64*profile.x)*(1.-.5*silt);
 color*=1.-wet*profile.y;
 rough=mix(rough,min(rough,.23),film);
}
`

// Use the existing signal atlas, including the same leaf field and mip chain.
// No divergent implicit derivatives. A missing substrate cannot carry moss.
// The millimetre normal perturbation fades only beyond its projected size.
// Low-frequency colour and roughness are retained even at the horizon.
const colonize=`
void attachColony(vec2 uv,float layer,float weight,float opportunity,vec2 profile,
                  inout vec3 color,inout float rough,out float h){
 vec2 dx=dFdx(uv),dy=dFdy(uv);
 h=0.;
 if(weight>0. && profile.x*opportunity>0.){
   spatialMoss(textureGrad(spatialMossSignals,vec3(uv,layer),dx,dy),opportunity,profile,color,rough,h);
 }
}
float resolvedRelief(vec3 position,float size){
 float footprint=max(length(dFdx(position)),length(dFdy(position)));
 float span=max(.00001,size);
 return 1.-smoothstep(span,3.*span,footprint);
}
`

// Packed terrain retains its three immutable physical IDs. Reuse visibility
// from colour.a and roughness from normal.a, never sample a fourth PBR set.
export const terrainRelationsShader=transfer+colonize+`
uniform vec4 relationProfiles[3];
void terrainLayer(int id,vec2 uv,float layer,float weight,vec2 site,vec2 coat, float visibility,
                  float sediment,inout vec3 color,inout float rough,out float h){
 vec4 profile=relationProfiles[id];
 float cavity=surfaceCavity(visibility,.5);
 vec3 bed=surfaceBed(profile,vec4(0.,0.,sediment,0.),cavity,.5,color,rough);
 float silt=bed.x;
 float opportunity=clamp(site.x*(profile.z+.38*cavity)*(1.-.68*silt),0.,1.);
 attachColony(uv,layer,weight,opportunity,coat,color,rough,h);
 h+=bed.z;
 surfaceWater(profile,vec2(site.y,0.),cavity,silt,color,rough);
}
`

// Site uniforms are shared by every draw using this receiver. A separate
// clone/program key is needed because the source is an immutable pool lease.
export function materialInputs(){
 const water={value:new T.Vector4(0,0,0,0)},moss={value:0}
 return {water,moss,update(site){
  water.value.set(unit(site.moisture??0),unit(site.rain??0),unit(site.sediment??0),unit(site.wear??0))
  moss.value=unit(site.moss??0)
 }}
}
export function applyMaterialRelations(material,recipe,inputs,atlas=null){
 installMaterialRelations(material,recipe,inputs,atlas)
}
function installMaterialRelations(material,recipe,inputs,atlas=null){
 if(!material.roughnessMap||material.metalness!==0||material.aoMap!==material.roughnessMap)
  throw RangeError('Unpacked structural material required')
 const prior=material.onBeforeCompile,key=material.customProgramCacheKey(),profile=materialAffinity(recipe)
 // A colonist uses the slot otherwise bound a second time for occlusion.
 // Structural ORM already sampled R with the exact same transform.
 if(atlas)material.aoMap=null
 material.customProgramCacheKey=()=>key+'|relations-v1'+(atlas?'|colonists':'')
 material.onBeforeCompile=function(shader,renderer){
  prior.call(this,shader,renderer)
  Object.assign(shader.uniforms,{surfaceSite:inputs.water,surfaceProfile:{value:profile}})
  if(atlas){
    const chunk=T.ShaderChunk.aomap_fragment
    const read='texture2D( aoMap, vAoMapUv ).r'
    if(!chunk.includes(read)||!chunk.includes('#ifdef USE_AOMAP'))throw Error('Structural AO shader contract changed')
    const ao=chunk.replace('#ifdef USE_AOMAP','#if 1')
      .replace(read,'mix(texelRoughness.r,1.,.6*bed.x)').replace('aoMapIntensity','relationAO')
    shader.fragmentShader='uniform float relationAO;\n'+shader.fragmentShader.replace('#include <aomap_fragment>',ao)
    shader.uniforms.relationAO={value:material.aoMapIntensity}
    const {coverage,thicknessM}=atlas.layers[0]
    Object.assign(shader.uniforms,{spatialMossSignals:{value:atlas.texture},surfaceMoss:inputs.moss,
      surfaceCoat:{value:new T.Vector2(coverage,thicknessM)}})
  }
  const hook='#include <lights_physical_fragment>'
  if(!shader.fragmentShader.includes(hook))throw Error('Structural PBR shader contract changed')
  shader.fragmentShader=transfer+(atlas?spatialMossShader+colonize+'uniform float surfaceMoss;uniform vec2 surfaceCoat;\n':'')+
   'uniform vec4 surfaceSite,surfaceProfile;\n'+shader.fragmentShader.replace(hook,`
    float cavity=surfaceCavity(texelRoughness.r,texelRoughness.a);
    vec3 bed=surfaceBed(surfaceProfile,surfaceSite,cavity,texelRoughness.a,diffuseColor.rgb,roughnessFactor);
    float spatialCoatHeight=bed.z;
    ${atlas?`
      float opportunity=clamp(surfaceMoss*(surfaceProfile.z+.38*cavity)*(1.-.68*bed.x)*(1.-bed.y),0.,1.);
      float livingHeight;
      attachColony(vRoughnessMapUv,0.,1.,opportunity,surfaceCoat,diffuseColor.rgb,roughnessFactor,livingHeight);
      spatialCoatHeight+=livingHeight;
    `:''}
    surfaceWater(surfaceProfile,surfaceSite.xy,cavity,bed.x,diffuseColor.rgb,roughnessFactor);
    if(surfaceSite.z+surfaceSite.w${atlas?'+surfaceMoss':''}>0.){
     ${spatialMossNormalHook}
    }
    ${hook}`)
 }
 material.needsUpdate=true
 // Atlas readiness changes only this hook's private variant. Later fog and
 // daylight wrappers must remain the same functions and owners.
 return next=>{
  if(!next||atlas)throw Error('Invalid material atlas activation')
  atlas=next
  material.aoMap=null
  material.needsUpdate=true
 }
}

// Atlas ownership follows the existing PBR source, not the weather, camera,
// entity ID, or project. An explicit authored coating always takes precedence.
const residents=new WeakMap()
function borrowSignals(lease){
 const {recipe:r,material:source}=lease
 let entry=residents.get(source)
 if(!entry){
  const coat={kind:'moss',coverage:.88,thicknessMm:Math.min(12,3+.32*r.morphology.depthMm)}
  const recipe={...r,morphology:{...r.morphology,coat}}
  const controller=new AbortController()
  const promise=spatialMossAtlas([recipe],source.map.image.width,{signal:controller.signal}).catch(error=>{
   if(error===controller.signal.reason)return null
   throw error
  })
  entry={refs:0,promise,controller}
  residents.set(source,entry)
 }
 entry.refs++
 return {ready:entry.promise,release(){
   if(--entry.refs===0){
    residents.delete(source)
    entry.controller.abort()
    entry.promise.then(atlas=>atlas?.dispose(),()=>{})
   }
 }}
}

// Caller owns the original lease. The returned view owns only its clone
// and (for a bare material with an actual habitat source) one signal lease.
// Field sampling is cached by the host's revision. The camera never seeds it.
export function responsiveSurface(lease,{field,position,weather}){
 const {material:source,recipe}=lease
 if(!recipe.morphology||!position)throw RangeError('Missing surface or site')
 const inputs=materialInputs(),material=source.clone()
 const getField=typeof field==='function'?field:()=>field
 const initial=getField()
 const habitat=initial?.ecology||initial?.genesis||initial?.climatology?.sampleAt
 const signals=habitat&&!recipe.morphology.coat?borrowSignals(lease):null
 let closed=false,site,x,z,revision,owner,ecology,genesis,climatology,bytes=0
 const update=()=>{
  // The terrain wrapper may outlive a native ecological/history owner.
  // Equal revision numbers identify time only within the same authority.
  const current=getField(),nextEcology=current?.ecology,nextGenesis=current?.genesis,nextClimatology=current?.climatology
  const next=nextEcology?.revision
  if(!site||owner!==current||ecology!==nextEcology||genesis!==nextGenesis||climatology!==nextClimatology||
     position.x!==x||position.z!==z||revision!==next){
   // Publish the cache key only after the new authority has been read.
   // A failed field replacement must not relabel the previous site's
   // retained moisture and colonization as the new world's observation.
   const nextX=position.x,nextZ=position.z
   const observation=materialSiteAt(current,nextX,nextZ)
   owner=current;ecology=nextEcology;genesis=nextGenesis;climatology=nextClimatology
   site=observation;x=nextX;z=nextZ;revision=next
  }
  const sky=weather?.(x,z)
  const retained=owner?.ecology||owner?.genesis?site.moisture:sky?.wet??site.moisture
  inputs.water.value.set(unit(retained),unit(sky?.rain??0),site.sediment,site.wear)
  inputs.moss.value=site.moss
 }
 material.onBeforeRender=update
 const activateAtlas=installMaterialRelations(material,recipe,inputs)
 const ready=signals?signals.ready.then(atlas=>{
   if(closed)return
   activateAtlas(atlas)
   bytes=atlas.bytes
 }):Promise.resolve()
 return {material,ready,inputs,get signalBytes(){return bytes},dispose(){
  if(closed)return
  closed=true
  material.dispose()
  signals?.release()
 }}
}
