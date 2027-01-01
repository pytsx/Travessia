// One near-camera material refinement owner, shared canonical distance
// oracle, no new geometry, collision, draw pass or vertex attribute.
import * as T from 'three'
import {fibreRelief} from './pbr-substrates.js'
import {barkMorphology} from './bark-morphology.js'
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x)),smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t)}
export function createSurfaceDetailSelector(owners,{near=2,far=4,margin=.35,interval=.12,fade=.18}={}){
 if(!Array.isArray(owners)||owners.length>4096||![near,far,margin,interval,fade].every(Number.isFinite)||near<=0||far<=near||margin<0||interval<=0||fade<=0)throw TypeError('Invalid ultra detail selection')
 const cells=new Map(),cellSize=8;for(const o of owners){if(typeof o.id!=='string'||![o.x,o.z,o.radius].every(Number.isFinite)||o.radius<0||o.radius>60||typeof o.nearest!=='function')throw TypeError('Invalid ultra detail owner')
  for(let z=Math.floor((o.z-o.radius-far)/cellSize);z<=Math.floor((o.z+o.radius+far)/cellSize);z++)for(let x=Math.floor((o.x-o.radius-far)/cellSize);x<=Math.floor((o.x+o.radius+far)/cellSize);x++){const k=x+','+z;if(!cells.has(k))cells.set(k,[]);cells.get(k).push(o)}}
 let owner=null,pending=null,weight=0,target=0,lastDistance=Infinity,selectedDistance=Infinity,elapsed=interval,last=null
 const key={value:new T.Vector3(0,0,0)} // xz owner, one visible weight
 function update(position,dt=0,eligible=()=>true){
  if(![position?.x,position?.y,position?.z,dt].every(Number.isFinite)||dt<0)throw TypeError('Invalid detail observer')
  elapsed+=Math.min(dt,.25);const moved=!last||Math.hypot(position.x-last[0],position.y-last[1],position.z-last[2])>.15
  if(moved||elapsed>=interval){last=[position.x,position.y,position.z];elapsed=0
   const candidates=cells.get(Math.floor(position.x/cellSize)+','+Math.floor(position.z/cellSize))??[];let best=null,dist=far,incumbent=Infinity
   // Evaluate promising nearby centers first; the exact nearest result then
   // tightens every challenger BVH. Center is ordering only, never authority.
   const ordered=candidates.filter(o=>eligible(o)&&Math.hypot(o.x-position.x,o.z-position.z)<=o.radius+far)
   // Cache only the sort key after eligibility checks. The declared radius
   // gates the far range; it is not an additional nearest-surface oracle.
   for(let i=0;i<ordered.length;i++){const o=ordered[i];ordered[i]={o,distance:Math.hypot(o.x-position.x,o.z-position.z)}}
   ordered.sort((a,b)=>a.distance-b.distance||a.o.id.localeCompare(b.o.id))
   for(const {o} of ordered){const d=o.nearest(position,o===owner?far:Math.max(.001,dist));if(d==null||!Number.isFinite(d)||d<0||d>far)continue;if(o===owner)incumbent=d;if(d<dist||d===dist&&(!best||o.id<best.id)){best=o;dist=d}}
   if(owner&&incumbent<far&&best!==owner&&dist+margin>=incumbent){best=owner;dist=incumbent}
   lastDistance=dist;selectedDistance=owner===best?dist:incumbent
   if(best!==owner){pending=best;target=0}else{pending=owner;target=owner?1-smooth(near,far,dist):0}
   if(!owner&&pending){owner=pending;selectedDistance=dist;target=1-smooth(near,far,dist)}
  }
  const step=Math.min(dt,.25)/fade
  weight+=clamp(target-weight,-step,step)
  if(weight<=1e-6&&owner!==pending){weight=0;owner=pending;selectedDistance=owner?lastDistance:Infinity;target=owner?1-smooth(near,far,lastDistance):0}
  if(!owner){weight=0;target=0}
  key.value.set(owner?.x??0,owner?.z??0,weight)
  return {id:owner?.id??null,weight,distance:selectedDistance,pending:pending?.id??null}
 }
 return Object.freeze({key,update,get receipt(){return {id:owner?.id??null,weight,distance:selectedDistance,pending:pending?.id??null,site:key.value.toArray()}}})
}
// One small periodic anatomical fissure tile, generated from the same
// bark morphology family. Channels pack actual height slope, correlated
// roughness and a millimetric parallax height, not unrelated random tint.
export function woodMicroRelief(seed=0x34b612,size=512){
 if(!Number.isInteger(seed)||!Number.isInteger(size)||![128,256,512].includes(size))throw TypeError('Invalid wood micro detail')
 const field=barkMorphology({seed,density:1.7,macro:1.12,meso:1.18,micro:1.6}),height=new Float32Array(size*size),bytes=new Uint8Array(size*size*4)
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const u=(x+.5)/size,v=(y+.5)/size,m=field.sample(u,v)
  // The sharpened detail has actual narrow grain-aligned fissures and
  // raised rims from the same morphology. Long fibers warp with the
  // underlying cells and fade inside cracks, rather than speckled grit.
  const fibre=fibreRelief(u+.043*m.large+.009*m.mid,v,seed+87)*(.31+.18*m.rim)*(1-.72*m.crack)
  height[y*size+x]=clamp(.54+.14*m.large+.11*m.mid+.17*m.grain-.46*m.crack+.11*m.rim+fibre)
 }
 const at=(x,y)=>height[((y+size)%size)*size+(x+size)%size],encode=n=>Math.round(clamp(n)*255)
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){const h=at(x,y),dx=(at(x+1,y)-at(x-1,y))*size*.008,dy=(at(x,y+1)-at(x,y-1))*size*.008,n=Math.hypot(dx,dy,1),i=(y*size+x)*4;bytes[i]=encode(.5-dx/n*.5);bytes[i+1]=encode(.5-dy/n*.5);bytes[i+2]=encode(.5+.40*(.5-h));bytes[i+3]=encode(h)}
 return {size,bytes}
}
export function createWoodUltraDetailView(selector,seed=0x34b612,sharedTexture=null){
 if(sharedTexture){
  if(!sharedTexture.isDataArrayTexture||sharedTexture.image.width!==512||sharedTexture.image.height!==512||sharedTexture.image.depth!==2)throw TypeError('Invalid shared bark surface array')
  // The habitat owns the sole array lease. Never duplicate the texture
  // or dispose it when this borrowed ultra presentation is retired.
  return Object.freeze({selector,texture:sharedTexture,shared:true,uniforms:{ultraOwner:selector.key},dispose(){}})
 }
 const micro=woodMicroRelief(seed),texture=new T.DataTexture(micro.bytes,micro.size,micro.size,T.RGBAFormat,T.UnsignedByteType);texture.wrapS=texture.wrapT=T.RepeatWrapping;texture.minFilter=T.LinearMipmapLinearFilter;texture.magFilter=T.LinearFilter;texture.generateMipmaps=true;texture.anisotropy=4;texture.needsUpdate=true
 return Object.freeze({selector,texture,uniforms:{ultraOwner:selector.key,ultraMicro:{value:texture}},dispose(){texture.dispose()}})
}
export function applyWoodUltraDetail(material,view){
 if(!view?.uniforms)throw TypeError('Missing ultra detail view')
 const prior=material.onBeforeCompile,key=material.customProgramCacheKey.call(material);material.customProgramCacheKey=()=>key+'-wood-ultra-v2'
 material.onBeforeCompile=function(shader,renderer){prior.call(this,shader,renderer);Object.assign(shader.uniforms,view.uniforms)
  if(!shader.vertexShader.includes('#include <begin_vertex>')||!['#include <color_fragment>','#include <metalnessmap_fragment>','#include <clearcoat_normal_fragment_begin>'].every(marker=>shader.fragmentShader.includes(marker)))throw Error('Ultra PBR shader contract changed')
  shader.vertexShader='uniform vec3 ultraOwner;varying float vUltraWeight;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
  vUltraWeight=0.;
  #ifdef USE_INSTANCING
  if(all(equal(instanceMatrix[3].xz,ultraOwner.xy)))vUltraWeight=ultraOwner.z;
  #endif
  `)
  const moss=shader.fragmentShader.includes('float mossCover='),graft=shader.fragmentShader.includes('varying vec3 vBarkGraft;')
  if(view.shared&&!shader.fragmentShader.includes('uniform highp sampler2DArray mossHabitat;'))throw Error('Missing shared bark habitat sampler')
  shader.fragmentShader=(view.shared?'':'uniform sampler2D ultraMicro;')+'uniform vec3 ultraOwner;varying float vUltraWeight;\n'+shader.fragmentShader.replace('#include <metalnessmap_fragment>',`
  float ultraMix=vUltraWeight`+(moss?'*(1.-mossCover*.75)':'')+`;
  `+(graft?'float ultraGraft=clamp(vBarkGraft.z,0.,1.);ultraMix*=smoothstep(.03,.45,abs(ultraGraft-.5));vec2 ultraChart=ultraGraft>.5?vBarkGraft.xy:vMapUv;':'vec2 ultraChart=vMapUv;')+`
  vec2 ultraUV=ultraChart*8.+fract(ultraOwner.xy*vec2(.13,.17)),ultraDx=dFdx(ultraUV),ultraDy=dFdy(ultraUV);vec4 ultraLayer=vec4(.5);
  vec3 ultraPX=dFdx(-vViewPosition),ultraPY=dFdy(-vViewPosition),ultraT=vec3(1.,0.,0.),ultraB=vec3(0.,1.,0.);
  if(ultraMix>.001){
   float ud=ultraDx.x*ultraDy.y-ultraDx.y*ultraDy.x;
   if(abs(ud)<1e-10)ultraMix=0.;
   else{
    ultraT=normalize((ultraPX*ultraDy.y-ultraPY*ultraDx.y)*sign(ud));ultraB=normalize((ultraPY*ultraDx.x-ultraPX*ultraDy.x)*sign(ud));
    vec3 ultraFace=normalize(cross(ultraT,ultraB)),viewDir=normalize(vViewPosition);
    vec4 first=textureGrad(ultraMicro,ultraUV,ultraDx,ultraDy);
    vec3 eye=vec3(dot(viewDir,ultraT),dot(viewDir,ultraB),dot(viewDir,ultraFace));
    vec2 offset=clamp(eye.xy/max(.34,abs(eye.z))*(first.a-.5)*.034,vec2(-.035),vec2(.035));
    ultraLayer=textureGrad(ultraMicro,ultraUV+offset,ultraDx,ultraDy);
    diffuseColor.rgb*=mix(1.,.68+.45*ultraLayer.a,ultraMix);
    roughnessFactor=clamp(roughnessFactor+(ultraLayer.b-.5)*.72*ultraMix,.04,1.);
   }
  }
  #include <metalnessmap_fragment>`).replace('#include <clearcoat_normal_fragment_begin>',`if(ultraMix>.001){vec2 ultraSlope=(ultraLayer.rg*2.-1.)*1.25*ultraMix;
  normal=normalize(normal+ultraT*ultraSlope.x+ultraB*ultraSlope.y);}
  #include <clearcoat_normal_fragment_begin>`)
  if(view.shared)shader.fragmentShader=shader.fragmentShader.replace('textureGrad(ultraMicro,ultraUV,ultraDx,ultraDy)','textureGrad(mossHabitat,vec3(ultraUV,1.),ultraDx,ultraDy)').replace('textureGrad(ultraMicro,ultraUV+offset,ultraDx,ultraDy)','textureGrad(mossHabitat,vec3(ultraUV+offset,1.),ultraDx,ultraDy)')
 }
 material.needsUpdate=true
}
