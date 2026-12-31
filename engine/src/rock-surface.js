// Geological coordinates and slopes are local, in metres. No UV pole,
// extra depth pass, tangent attribute or visual displacement of the hull.
import * as T from 'three'
import {rockTypes} from './rock-formation.js'
import {surfacePool,surfaceBytes} from './pbr-surfaces.js'
import {materialAffinity,materialInputs,terrainRelationsShader} from './material-relations.js'
import {spatialMossAtlasSteps,spatialMossShader,spatialMossNormalHook} from './spatial-material.js'

export function rockGeometry(model){
 const geometry=new T.BufferGeometry()
 geometry.setAttribute('position',new T.BufferAttribute(model.vertices,3))
 geometry.setAttribute('normal',new T.BufferAttribute(model.normals,3))
 geometry.setAttribute('bedding',new T.BufferAttribute(model.layer,4))
 geometry.setIndex(new T.BufferAttribute(model.indices,1))
 geometry.computeBoundingSphere()
 return geometry
}

const varying=`
varying vec3 vStone,vStoneN,vStoneX,vStoneY;
varying vec4 vBedding;
`
const charts=`
uniform sampler2D stoneMap,stoneNormal,stoneOrm;
uniform vec4 mineral,stoneSite,stoneAspect;
uniform vec3 stoneCoat,stoneOffset;
uniform float habitat;
vec4 charts(sampler2D tex,vec3 p,vec3 w,vec3 dx,vec3 dy){
 return textureGrad(tex,p.zy,dx.zy,dy.zy)*w.x+
        textureGrad(tex,p.xz,dx.xz,dy.xz)*w.y+
        textureGrad(tex,p.xy,dx.xy,dy.xy)*w.z;
}
vec3 slopes(vec3 p,vec3 w,vec3 dx,vec3 dy){
 vec2 a=textureGrad(stoneNormal,p.zy,dx.zy,dy.zy).xy*2.-1.;
 vec2 b=textureGrad(stoneNormal,p.xz,dx.xz,dy.xz).xy*2.-1.;
 vec2 c=textureGrad(stoneNormal,p.xy,dx.xy,dy.xy).xy*2.-1.;
 return vec3(0.,a.y,a.x)*w.x+vec3(b.x,0.,b.y)*w.y+vec3(c,0.)*w.z;
}
// Additional millimetre vesicles, evaluated only while resolved. The
// jittered centre stays within the cell even at the largest radius.
float vesicle(vec3 p,inout vec3 grad,float strength){
 vec3 h=fract(floor(p)*vec3(.1031,.1030,.0973));
 h+=dot(h,h.yxz+33.33);
 h=fract((h.xxy+h.yxx)*h.zyx);
 vec3 q=fract(p)-.28-.44*h;
 vec3 axis=vec3(1.,1.23,1.08);
 float r=length(q*axis),size=.12+.15*h.x;
 float t=clamp((r-.33*size)/(.67*size),0.,1.);
 float weight=strength*smoothstep(.18,.68,h.z);
 // The concave rim slopes inward. Differentiate the rounded profile
 // analytically to avoid a screen-space staircase on the smallest pores.
 grad-=weight*6.*t*(1.-t)*q*axis*axis/max(.001,r);
 return weight*(1.-t*t*(3.-2.*t));
}
`
const read=`
 vec3 rockN=normalize(vStoneN);
 // A QEF point can straddle an undercut. Reject a grazing chart
 // there even if the interpolated Hermite normal faces the viewer.
 vec3 area=cross(dFdx(vStone),dFdy(vStone));
 vec3 face=abs(area)/max(length(area),1.e-10);
 vec3 w=pow(abs(rockN),vec3(5.))*smoothstep(vec3(.03),vec3(.38),face);
 w+=.006*pow(face,vec3(5.));
 w/=max(.001,w.x+w.y+w.z);
 vec3 p=vStone;
 p.y=mix(p.y,vBedding.x,.76*stoneAspect.x);
 p=p*stoneAspect.y+stoneOffset;
 p+=.059*sin(p.yzx*2.73+p.zxy*1.14)+.015*sin(p.zxy*8.33);
 vec3 dx=dFdx(p),dy=dFdy(p);
 float closeDetail=resolvedRelief(vStone,.006);
 float meso=resolvedRelief(vStone,.026);
 mat3 basis=mat3(vStoneX,vStoneY,cross(vStoneX,vStoneY));
 // Two bounded height corrections. Fade at silhouette and subpixel size.
 if(meso>0.){
   vec3 eye=normalize(vViewPosition)*basis;
   float facing=clamp(dot(eye,rockN),0.,1.);
   vec3 slope=(eye-facing*rockN)*meso*mineral.w*stoneAspect.y*smoothstep(.09,.45,facing)/max(.38,facing);
   float first=charts(stoneOrm,p,w,dx,dy).a-.5;
   float second=charts(stoneOrm,p+first*slope,w,dx,dy).a-.5;
   p+=slope*mix(first,second,.68);
 }
 vec4 orm=charts(stoneOrm,p,w,dx,dy);
 vec3 pigment=charts(stoneMap,p,w,dx,dy).rgb;
 vec3 grad=slopes(p,w,dx,dy);
 float hole=0.;
 if(closeDetail>0.){
   grad+=.36*closeDetail*slopes(p*3.71+.34,w,dx*3.71,dy*3.71);
   if(stoneAspect.z>.48){
    vec3 voidPoint=vStone*29.+stoneOffset+.052*grad;
    hole=vesicle(voidPoint,grad,closeDetail*stoneAspect.z);
   }
 }
 float crack=vBedding.z;
 float cavity=max(surfaceCavity(orm.r,orm.a),clamp(crack*.72+hole,0.,1.));
 float stoneAO=orm.r*(1.-.52*crack)*(1.-.77*hole);
 pigment*=mix(vec3(.61,.58,.54),vec3(1.44,1.43,1.39),vBedding.y);
 float stoneRough=clamp(orm.g+.12*hole,0.,1.);
 vec3 bed=surfaceBed(mineral,stoneSite,cavity,orm.a,pigment,stoneRough);
 float opportunity=clamp(habitat*(mineral.z+.38*cavity)*(.88+.32*crack+.18*rockN.y)*(1.-.68*bed.x)*(1.-bed.y),0.,1.);
 float coat=0.;
 if(opportunity>0.){
   vec4 signal=textureGrad(spatialMossSignals,vec3(p.zy,stoneCoat.z),dx.zy,dy.zy)*w.x+
     textureGrad(spatialMossSignals,vec3(p.xz,stoneCoat.z),dx.xz,dy.xz)*w.y+
     textureGrad(spatialMossSignals,vec3(p.xy,stoneCoat.z),dx.xy,dy.xy)*w.z;
   spatialMoss(signal,opportunity,stoneCoat.xy,pigment,stoneRough,coat);
 }
 float spatialCoatHeight=meso*(coat+bed.z);
 grad*=stoneAspect.w*(1.-.72*clamp(coat*115.,0.,1.));
 surfaceWater(mineral,stoneSite.xy,cavity,bed.x,pigment,stoneRough);
 diffuseColor.rgb*=pigment;
`

function receiver(model,lease,atlas,index,inputs){
 const {recipe,material:maps}=lease,m=recipe.morphology,coat=atlas.layers[index],s=model.seed
 const mat=new T.MeshStandardMaterial()
 mat.name='Strata / '+model.type
 mat.customProgramCacheKey=()=>'rock-strata-v1'
 mat.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,{
   stoneMap:{value:maps.map},stoneNormal:{value:maps.normalMap},stoneOrm:{value:maps.roughnessMap},
   spatialMossSignals:{value:atlas.texture},stoneSite:inputs.water,habitat:inputs.moss,
   mineral:{value:materialAffinity(recipe)},stoneCoat:{value:new T.Vector3(coat.coverage,coat.thicknessM,index)},
   stoneOffset:{value:new T.Vector3(s%197/29,s%257/37,s%139/17)},
   stoneAspect:{value:new T.Vector4(m.strata,maps.map.repeat.x,m.porosity,recipe.normal)}
  })
  shader.vertexShader=varying+'attribute vec4 bedding;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
   #include <begin_vertex>
   vStone=position; vStoneN=normal; vBedding=bedding;
   vStoneX=normalize(normalMatrix[0]); vStoneY=normalize(normalMatrix[1]);
  `)
  shader.fragmentShader=varying+shader.fragmentShader
   .replace('void main() {',spatialMossShader+terrainRelationsShader+charts+'\nvoid main() {')
   .replace('#include <map_fragment>',read)
   .replace('#include <roughnessmap_fragment>','float roughnessFactor=stoneRough;')
   .replace('#include <normal_fragment_maps>',`
    normal=normalize(normal+basis*(grad-rockN*dot(grad,rockN)));
    ${spatialMossNormalHook}
    // A tuft is an aggregate of leaves. Preserve the substrate frame
    // through discontinuous occupancy at the outer edge of a colony.
    normal=normalize(mix(materialN,normal,.56));
   `)
   .replace('#include <aomap_fragment>',`
    reflectedLight.indirectDiffuse*=mix(stoneAO,1.,.6*bed.x);
   `)
 }
 return mat
}

// The scene owns receivers and unshared geometries. The palette owns four
// sampler bindings per draw, independent of the number of formations.
export function* rockSurfaceSteps({types,quality=2,workerFactory=null,bakeCache=null}){
 const keys=[...new Set(types)]
 if(!keys.length||keys.some(k=>!Object.hasOwn(rockTypes,k)))throw RangeError('Invalid rock palette')
 const pool=surfacePool({budgetBytes:surfaceBytes(quality)*keys.length,workerFactory,bakeCache,cooperativeFallback:true})
 const leases=[],geometries=new Map()
 let atlas,ready=false,closed=false
 function dispose(){
  if(closed)return
  closed=true
  for(const geometry of geometries.values())geometry.dispose()
  geometries.clear()
  atlas?.dispose()
  for(const lease of leases)lease.release()
  pool.dispose()
 }
 try{
  for(const k of keys)leases.push(yield* pool.acquireSteps(rockTypes[k],quality))
  const recipes=leases.map(({recipe:r})=>({...r,morphology:{...r.morphology,coat:{kind:'moss',coverage:.87,thicknessMm:10}}}))
  atlas=yield* spatialMossAtlasSteps(recipes,quality>=2?512:256)
  const resources=[atlas.texture,...leases.flatMap(({material:m})=>[m,m.map,m.roughnessMap,m.normalMap])]
  ready=true
  return {resources,dispose,get stats(){return {samplers:4,...pool.stats,atlasBytes:closed?0:atlas.bytes,
    cpuMaps:closed?0:resources.reduce((sum,t)=>sum+(t.image?.data?.byteLength??0),0)}},
   create(model,site,{sharedGeometry=false}={}){
    const i=keys.indexOf(model.type)
    if(closed||i<0)throw Error('Rock palette unavailable')
    const inputs=materialInputs()
    inputs.update(site)
    if(sharedGeometry&&!geometries.has(model))geometries.set(model,rockGeometry(model))
    const mesh=new T.Mesh(sharedGeometry?geometries.get(model):rockGeometry(model),receiver(model,leases[i],atlas,i,inputs))
    mesh.receiveShadow=true
    return {mesh,update:inputs.update}
   }}
 }finally{if(!ready)dispose()}
}
