import * as T from 'three'
import {coherentTreeProfile,validVegetationClock,validVegetationWindField,validVegetationWindRevision} from './vegetation-pose.js'

// Geometry/placement are supplied by the application. Nothing here chooses a
// species, bioma, density, texture, or modifies collision/gameplay.
export function vegetationVertexArrays([data,indices,metadata],{bendHeight,bendBase=0}={}){
  if(!Number.isFinite(bendHeight)||bendHeight<=0||!Number.isFinite(bendBase)||!data?.length||data.length%5||!indices?.length||indices.length%3)throw new TypeError('Invalid vegetation geometry profile')
  const vertices=[],uv=[],weights=[]
  for(let k=0;k<data.length;k+=5){
    const x=data[k],y=data[k+1],z=data[k+2],u=data[k+3],v=data[k+4]
    if(!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(z)||!Number.isFinite(u)||!Number.isFinite(v))throw new TypeError('Invalid vegetation vertex')
    vertices.push(x,y,z);uv.push(u,v)
    const a=Math.max(0,(y-bendBase)/bendHeight);weights.push(a*a)
  }
  for(const i of indices)if(!Number.isInteger(i)||i<0||i>=weights.length)throw new TypeError('Invalid vegetation index')
  let limbFlex=null
  if(metadata?.limbFlex){limbFlex=Float32Array.from(metadata.limbFlex);if(limbFlex.length!==weights.length*4||!limbFlex.every(Number.isFinite))throw TypeError('Invalid limb flex');for(let i=0;i<limbFlex.length;i+=4)if(limbFlex[i+3]<0||limbFlex[i+3]>1||Math.hypot(limbFlex[i],limbFlex[i+1],limbFlex[i+2])>20.00001)throw TypeError('Invalid limb flex')}
  let rootGround=null,rootGroundSlope=null,rootGroundGradient=null,rootGroundExtra=null;if(metadata?.rootGround){rootGround=Float32Array.from(metadata.rootGround);rootGroundSlope=Float32Array.from(metadata.rootGroundSlope??[]);if(metadata.rootGroundGradient){rootGroundGradient=Float32Array.from(metadata.rootGroundGradient);rootGroundExtra=Float32Array.from(metadata.rootGroundExtra??[]);if(rootGroundExtra.length!==weights.length*4||!rootGroundExtra.every(Number.isFinite))throw TypeError('Invalid sparse root geometry');if(rootGroundGradient.length!==weights.length*8||!rootGroundGradient.every(Number.isFinite))throw TypeError('Invalid buttress terrain gradient')}if(rootGround.length!==weights.length*3||rootGroundSlope.length!==weights.length*2||!rootGroundSlope.every(Number.isFinite))throw TypeError('Invalid root terrain attributes');for(let i=0;i<rootGround.length;i+=3){const a=rootGround[i],b=rootGround[i+1],w=rootGround[i+2];if(!Number.isInteger(a)||!Number.isInteger(b)||a<0||a>21||b<0||b>21||!Number.isFinite(w)||w<0||w>1)throw TypeError('Invalid root terrain site');if(a!==21||b!==21)weights[i/3]=0}}
  let limbGroups=null;if(metadata?.limbGroups){if(metadata.limbGroups.length!==weights.length||!Array.from(metadata.limbGroups).every(i=>Number.isInteger(i)&&i>=0&&i<32))throw TypeError('Invalid limb groups');limbGroups=Uint16Array.from(metadata.limbGroups)}return {positions:Float32Array.from(vertices),uv:Float32Array.from(uv),bend:Float32Array.from(weights),indices,...(limbFlex?{limbFlex}:{}),...(limbGroups?{limbGroups}:{}),...(rootGround?{rootGround,rootGroundSlope,...(rootGroundGradient?{rootGroundGradient,rootGroundExtra}:{})}:{})}
}
// Branch optical chart and supplemental root anchors are mutually
// exclusive at a vertex. Exact integer pair + two original float32
// coefficients use the same vec3 attribute, with disjoint tag domain.
export function vegetationGraftAttribute(count,entries,extra=null){
 if(!entries&&!extra)return null
 const a=new Float32Array(count*3)
 for(const [i,u,v,w] of entries??[]){
  if(!Number.isInteger(i)||i<0||i>=count||![u,v,w].every(Number.isFinite)||u< -1024||w<0||w>1)throw TypeError('Invalid graft optical chart')
  a.set([u,v,w],i*3)
 }
 if(extra){if(extra.length!==count*4)throw TypeError('Invalid packed root graft')
  for(let i=0;i<count;i++){const [x,y,t,b]=extra.subarray(i*4,i*4+4);if(!Number.isInteger(x)||!Number.isInteger(y)||x<0||x>21||y<0||y>21||!Number.isFinite(t)||t<0||t>1||!Number.isFinite(b)||b<0||b>1)throw TypeError('Invalid packed root sites');if(!b)continue
   if(a[i*3+2]!==0)throw Error('Root anchors overlap optical branch graft')
   a.set([-2048-x*32-y,t,b],i*3)
  }
 }
 return a
}
export function vegetationGeometry(source,options){
  const {positions,uv,bend,indices,limbFlex,limbGroups,rootGround,rootGroundSlope,rootGroundGradient,rootGroundExtra}=vegetationVertexArrays(source,options),geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geometry.setAttribute('bend',new T.Float32BufferAttribute(bend,1));if(limbFlex)geometry.setAttribute('limbFlex',new T.Float32BufferAttribute(limbFlex,4));if(limbGroups)geometry.setAttribute('limbGroup',new T.BufferAttribute(limbGroups,1))
  if(rootGround){geometry.setAttribute('rootGround',new T.Float32BufferAttribute(rootGround,3));geometry.setAttribute('rootGroundSlope',new T.Float32BufferAttribute(rootGroundSlope,2))}if(rootGroundGradient){for(const i of indices)if(rootGroundSlope[i*2]!==0||rootGroundSlope[i*2+1]!==0)throw Error('Connected root surface retained legacy slope vertices');const a=new Float32Array(rootGroundGradient.length/2),b=new Float32Array(a.length);for(let i=0;i<rootGroundGradient.length/8;i++){a.set(rootGroundGradient.subarray(i*8,i*8+4),i*4);b.set(rootGroundGradient.subarray(i*8+4,i*8+8),i*4)}geometry.setAttribute('rootGroundGradientA',new T.Float32BufferAttribute(a,4));geometry.setAttribute('rootGroundGradientB',new T.Float32BufferAttribute(b,4))}const graft=vegetationGraftAttribute(bend.length,source[2]?.graftBlendEntries,rootGroundExtra);if(graft)geometry.setAttribute('barkGraft',new T.BufferAttribute(graft,3));geometry.setIndex(indices);geometry.computeVertexNormals()
  return geometry
}
export function inspectVegetationBend(geometry,attribute='bend',maximum=Infinity){
  if(!(maximum>=0))return null
  const bend=geometry?.getAttribute(attribute)
  if(!bend||bend.itemSize!==1||bend.count!==geometry.getAttribute('position')?.count)return null
  let peak=0
  for(let i=0;i<bend.count;i++){
    const weight=bend.getX(i)
    if(!Number.isFinite(weight)||weight<0||weight>maximum)return null
    peak=Math.max(peak,weight)
  }
  return peak
}

export function createVegetationBranchView(table){
 if(!table||!(table.keys instanceof Float32Array)||!(table.values instanceof Float32Array))throw TypeError('Invalid branch pose table')
 const make=(data,w,h)=>{const tex=new T.DataTexture(data,w,h,T.RGBAFormat,T.FloatType);tex.magFilter=tex.minFilter=T.NearestFilter;tex.generateMipmaps=false;tex.needsUpdate=true;return tex};
 const keys=make(table.keys,table.mask+1,1),values=make(table.values,table.maxGroups,table.rows),uniforms={limbOwnerKeys:{value:keys},limbPoseValues:{value:values},limbOwnerMask:{value:table.mask},limbOwnerSalt:{value:table.salt},limbActive:{value:table.active?1:0}};
 let source=table,revision=table.revision,disposed=false
 return Object.freeze({uniforms,textures:Object.freeze([keys,values]),update(next){if(disposed)throw Error('Branch view disposed');if(!next){uniforms.limbActive.value=0;return}if(next.mask!==source.mask||next.rows!==source.rows||next.maxGroups!==source.maxGroups)throw Error('Different branch pose dimensions');if(next!==source){keys.image.data=next.keys;values.image.data=next.values;keys.needsUpdate=values.needsUpdate=true;uniforms.limbOwnerSalt.value=next.salt;source=next;revision=next.revision}else if(revision!==next.revision){revision=next.revision;values.needsUpdate=true}uniforms.limbActive.value=next.active?1:0},dispose(){if(!disposed){disposed=true;keys.dispose();values.dispose()}}})
}

// Static root terrain values share the already resident native vegetation
// owner key texture. Six texels/owner, one texture, no per-frame upload.
export function createVegetationRootView(table,branches){
 if(!branches?.uniforms||!table||!Number.isInteger(table.rows)||table.rows<1||table.rows>2048||!(table.values instanceof Float32Array)||table.values.length!==table.rows*24)throw TypeError('Invalid root terrain view')
 const texture=new T.DataTexture(table.values,6,table.rows,T.RGBAFormat,T.FloatType);texture.magFilter=texture.minFilter=T.NearestFilter;texture.generateMipmaps=false;texture.needsUpdate=true
 const uniforms={rootGroundKeys:branches.uniforms.limbOwnerKeys,rootGroundMask:branches.uniforms.limbOwnerMask,rootGroundSalt:branches.uniforms.limbOwnerSalt,rootGroundValues:{value:texture}}
 return Object.freeze({texture,uniforms,gradient:!!table.gradient,dispose(){texture.dispose()}})
}
const rootGroundGLSL=`
uniform highp sampler2D rootGroundKeys,rootGroundValues;
uniform highp int rootGroundMask;
uniform highp uint rootGroundSalt;
attribute vec3 rootGround;
#ifndef ROOT_GROUND_GRADIENT
attribute vec2 rootGroundSlope;
#endif
uint rootGroundHash(vec2 p){uint x=floatBitsToUint(p.x==0.?0.:p.x),z=floatBitsToUint(p.y==0.?0.:p.y),h=x^(z*0x9e3779b1u)^rootGroundSalt;h^=h>>16u;h*=0x7feb352du;h^=h>>15u;h*=0x846ca68bu;h^=h>>16u;return h&uint(rootGroundMask);}
float rootGroundSite(int slot,int index){return texelFetch(rootGroundValues,ivec2(index/4,slot),0)[index%4];}
int rootGroundOwner(vec2 p){
 int start=int(rootGroundHash(p));for(int probe=0;probe<8;probe++){vec4 k=texelFetch(rootGroundKeys,ivec2((start+probe)&rootGroundMask,0),0);if(k.w<.5)break;if(all(equal(k.xy,p)))return int(k.z);}return -1;
}
vec2 rootGroundPairFor(int row){return row<0?vec2(0.):vec2(rootGroundSite(row,int(rootGround.x)),rootGroundSite(row,int(rootGround.y)));}
vec2 rootGroundPair(vec2 p){return rootGround.x>20.5&&rootGround.y>20.5?vec2(0.):rootGroundPairFor(rootGroundOwner(p));}
#ifdef ROOT_GROUND_GRADIENT
attribute vec4 rootGroundGradientA,rootGroundGradientB;
attribute vec3 barkGraft;
float rootGroundNeighbor(int row,vec4 a){int key=int(a.x)-1;return row<0||key<0?0.:mix(rootGroundSite(row,key/32),rootGroundSite(row,key%32),a.y);}
#endif
float rootGroundYFor(int row,vec2 pair){float value=mix(pair.x,pair.y,rootGround.z);
 #ifdef ROOT_GROUND_GRADIENT
 if(row>=0&&barkGraft.x< -1024.){int key=int(-barkGraft.x)-2048;value=mix(value,mix(rootGroundSite(row,key/32),rootGroundSite(row,key%32),barkGraft.y),barkGraft.z);}
 #endif
 return value;}
float rootGroundY(vec2 p){
 #ifdef ROOT_GROUND_GRADIENT
 int row=(rootGround.x>20.5&&rootGround.y>20.5&&barkGraft.x>= -1024.)?-1:rootGroundOwner(p);return rootGroundYFor(row,rootGroundPairFor(row));
 #else
 vec2 values=rootGroundPair(p);return mix(values.x,values.y,rootGround.z);
 #endif
}
`
// Static shadow and the living visible/mirror paths evaluate the identical
// root offsets. Physical pose evaluates these same packed Float32 values.
export function applyVegetationRootGrounding(material,view,{wind=true}={}){
 if(!view?.uniforms||typeof wind!=='boolean')throw TypeError('Invalid root grounding material')
 const prior=material.onBeforeCompile,key=material.customProgramCacheKey.call(material);material.customProgramCacheKey=()=>key+'-root-ground-v3-'+Number(wind)+'-'+Number(view.gradient)
 material.onBeforeCompile=function(shader,renderer){prior.call(this,shader,renderer);Object.assign(shader.uniforms,view.uniforms);let vertex=shader.vertexShader;if(view.gradient)vertex=vertex.replace('attribute vec3 barkGraft;','')
  const shift='\n#ifdef USE_INSTANCING\nmvPosition.y+=rootGroundY(instanceMatrix[3].xz);\n#endif\n'
  if(wind){const marker='vec2 vertexSite=mvPosition.xz+vegetationOrigin;';if(!vertex.includes(marker)||!vertex.includes('#include <beginnormal_vertex>'))throw Error('Root terrain needs native vegetation pose');vertex=vertex.replace('#include <beginnormal_vertex>',`#include <beginnormal_vertex>
   vec2 groundPair=vec2(0.);float groundY=0.;
   #ifdef USE_INSTANCING
   #ifdef ROOT_GROUND_GRADIENT
   int groundOwner=(rootGround.x>20.5&&rootGround.y>20.5&&rootGroundGradientA.x<.5)?-1:rootGroundOwner(instanceMatrix[3].xz);
   groundPair=rootGroundPairFor(groundOwner);
   groundY=rootGroundYFor(groundOwner,groundPair);float gy=groundY;
   vec2 groundGradient=vec2(0.);
   if(rootGroundGradientA.x>.5)groundGradient=(rootGroundNeighbor(groundOwner,rootGroundGradientA)-gy)*rootGroundGradientA.zw+(rootGroundNeighbor(groundOwner,rootGroundGradientB)-gy)*rootGroundGradientB.zw;
   groundGradient/=max(.001,length(instanceMatrix[1].xyz));
   #else
   groundPair=rootGroundPair(instanceMatrix[3].xz);groundY=mix(groundPair.x,groundPair.y,rootGround.z);
   vec2 groundGradient=rootGroundSlope*(groundPair.y-groundPair.x)/max(.001,length(instanceMatrix[1].xyz));
   #endif
   objectNormal=normalize(objectNormal-vec3(groundGradient.x*objectNormal.y,0.,groundGradient.y*objectNormal.y));
   #endif
   `).replace(marker,'\n mvPosition.y+=groundY;\n'+marker)}
  else{if(!vertex.includes('#include <project_vertex>'))throw Error('Root terrain depth projection');vertex=vertex.replace('#include <project_vertex>',`
   vec4 mvPosition=vec4(transformed,1.);
   #ifdef USE_BATCHING
   mvPosition=batchingMatrix*mvPosition;
   #endif
   #ifdef USE_INSTANCING
   mvPosition=instanceMatrix*mvPosition;
   #endif
   `+shift+`
   vec4 rootGroundWorld=modelMatrix*mvPosition;mvPosition=modelViewMatrix*mvPosition;gl_Position=projectionMatrix*mvPosition;
  `).replace('#include <worldpos_vertex>',`#include <worldpos_vertex>
   #if defined(USE_ENVMAP) || defined(DISTANCE) || defined(USE_SHADOWMAP) || defined(USE_TRANSMISSION) || NUM_SPOT_LIGHT_COORDS > 0
   worldPosition=rootGroundWorld;
   #endif`)}
  shader.vertexShader=(view.gradient?'#define ROOT_GROUND_GRADIENT\n':'')+rootGroundGLSL+vertex
 };material.needsUpdate=true
}
export function createVegetationWindClock({spatial=false,branches=null,grounding=null}={}){
  const clock={time:{value:0},strength:{value:1},origin:{value:new T.Vector2()}}
  // One small texture owned by the scene, not by each tree or material.
  // RG=start XZ, BA=end XZ, with linear hardware spatial interpolation.
  const packed=spatial?new Uint8Array(32*32*4):null
  if(packed)for(let k=0;k<packed.length;k+=4){packed[k]=packed[k+2]=191;packed[k+1]=packed[k+3]=155}
  const texture=packed?new T.DataTexture(packed,32,32,T.RGBAFormat):null
  if(texture){texture.magFilter=texture.minFilter=T.LinearFilter;texture.generateMipmaps=false;texture.needsUpdate=true}
  const field=texture?{texture:{value:texture},bounds:{value:new T.Vector3(-155,1/320,1/64)},blend:{value:0}}:null
  let source=null,revision=-1
  return Object.freeze({...clock,field,...(branches?{branches}:{}),...(grounding?{grounding}:{}),update(time,strength,originX=0,originZ=0){
    if(!validVegetationClock(time,strength,originX,originZ))throw new TypeError('Invalid vegetation wind state')
    clock.time.value=time;clock.strength.value=strength;clock.origin.value.set(originX,originZ)
  },updateField(next){
    if(!field||!next)return
    const {size,windImage,min,cell,blend,revision:nextRevision}=next
    if(size!==32||windImage?.length!==packed.length)throw new RangeError('Expected 32×32 vegetation wind field')
    const scale=1/(cell*size),bias=.5/size
    if(!Number.isFinite(cell)||!validVegetationWindField(size,windImage,min,scale,bias,blend)||!validVegetationWindRevision(nextRevision))
      throw new TypeError('Invalid vegetation pose field')
    // Admit the full field before changing cached identity, uniforms or
    // texture version. A rejected source leaves the last valid frame intact.
    if(source!==next||revision!==nextRevision){
      packed.set(windImage);texture.needsUpdate=true
      field.bounds.value.set(min,scale,bias)
      source=next;revision=nextRevision
    }
    field.blend.value=blend
  }})
}
export function defineVegetationWind({amplitude,flutter=true,space='world',attribute='bend',limbAmplitude=0,limbResponseMax=0,coherentTree=null}){
  if(!Number.isFinite(limbResponseMax)||limbResponseMax<0||limbResponseMax>.65||!Number.isFinite(limbAmplitude)||limbAmplitude<0||limbAmplitude>.1||!Number.isFinite(amplitude)||amplitude<0||amplitude>2||typeof flutter!=='boolean'||!['world','batch'].includes(space)||
     typeof attribute!=='string'||!/^[_a-zA-Z][_a-zA-Z0-9]*$/.test(attribute)||/^(gl_|__|position$|normal$|uv[0-9]*$|color$|skinIndex$|skinWeight$|instanceMatrix$|instanceColor$)/.test(attribute))throw new TypeError('Invalid vegetation wind profile')
  if(coherentTree&&space!=='batch')throw TypeError('Coherent tree wind requires batch space')
  return Object.freeze({amplitude,flutter,space,attribute,...(limbAmplitude?{limbAmplitude}:{}),...(limbResponseMax?{limbResponseMax}:{}),...(coherentTree?{coherentTree:coherentTreeProfile(coherentTree)}:{})})
}
// Conservative authored bend padding. 6.35 is the original worst-case
// allowance including all axes and gust. Consumers may choose static shadows.
export function vegetationWindPadding(peak,profile,limbPeak=1){
  if(!Number.isFinite(peak)||peak<0||!Number.isFinite(profile?.amplitude)||profile.amplitude<0)throw new TypeError('Invalid vegetation bend peak')
  if((profile.limbAmplitude||profile.limbResponseMax)&&(!Number.isFinite(limbPeak)||limbPeak<0||limbPeak>1))throw TypeError('Invalid limb peak');return peak*profile.amplitude*6.35+(profile.limbAmplitude??0)*limbPeak*6.35+(profile.limbResponseMax??0)*limbPeak
}
export function applyVegetationWind(material,profile,clock){
  const {amplitude,flutter,space,attribute,limbAmplitude=0,limbResponseMax=0,coherentTree=null}=defineVegetationWind(profile)
  if(limbResponseMax&&!clock.branches)throw TypeError('Missing branch pose uniforms')
  const prior=material.onBeforeCompile,oldKey=material.customProgramCacheKey
  const key=oldKey.call(material)
  const number=Number.isInteger(amplitude)?amplitude.toFixed(1):String(amplitude),limbNumber=Number.isInteger(limbAmplitude)?limbAmplitude.toFixed(1):String(limbAmplitude)
  material.customProgramCacheKey=()=>key+'-vegetation-'+number+'-'+Number(flutter)+'-'+space+'-'+attribute+'-'+Number(!!clock.field)+(limbAmplitude?'-limb-'+limbNumber:'')+(limbResponseMax?'-limb-response':'')+(coherentTree?'-coherent-tree-v1':'')
  material.onBeforeCompile=function(shader,renderer){
    prior.call(this,shader,renderer)
    shader.uniforms.seasonTime=clock.time;shader.uniforms.gustScale=clock.strength;shader.uniforms.vegetationOrigin=clock.origin
    if(clock.field){shader.uniforms.vegetationWindField=clock.field.texture;shader.uniforms.vegetationWindBounds=clock.field.bounds;shader.uniforms.vegetationWindBlend=clock.field.blend}
    if(limbResponseMax)Object.assign(shader.uniforms,clock.branches.uniforms)
    if(coherentTree)shader.uniforms.coherentTreeGeometry={value:new T.Vector3(coherentTree.radius,coherentTree.radial,coherentTree.maxHeight)}
    const source=`
vec4 mvPosition=vec4(transformed,1.);
#ifdef USE_BATCHING
mvPosition=batchingMatrix*mvPosition;
#endif
#ifdef USE_INSTANCING
mvPosition=instanceMatrix*mvPosition;
#endif
${space==='world'?'mvPosition=modelMatrix*mvPosition;':''}
vec2 vertexSite=mvPosition.xz+vegetationOrigin;
vec2 site=vertexSite;
${coherentTree?`
vec3 treeRoot=vec3(0.);
float treeStiff=.2,treeBound=1.;
#ifdef USE_INSTANCING
treeRoot=instanceMatrix[3].xyz;
float sx=length(instanceMatrix[0].xyz),sz=length(instanceMatrix[2].xyz);
float h=4.5*length(instanceMatrix[1].xyz),r=max(.001,coherentTreeGeometry.x*sqrt(sx*sz));
float gain=min(1.e6,pow(min(100.,h/8.),3.)*pow(min(100.,.5/r),4.));
treeStiff=.2+.2*gain/(1.+gain);
treeBound=max(.001,coherentTreeGeometry.y*max(sx,sz)+coherentTreeGeometry.z*length(instanceMatrix[1].xz));
#endif
site=treeRoot.xz+vegetationOrigin;
`:''}
float t=seasonTime;
float gust=.68+.32*sin(dot(site,vec2(.107,.083))-t*1.17);
float wave=sin(dot(site,vec2(.27,.18))-t*2.18)+.33*sin(site.x*.79-t*3.61);
float flutter=${flutter?'sin(dot(vertexSite,vec2(3.41,2.18))-t*6.1)*.18':'0.'};
float sway=${number}*${attribute}*gustScale*gust*(.7+wave${coherentTree?'':'+flutter'});
${clock.field?`
vec2 sampleSite=site;
#ifdef USE_INSTANCING
sampleSite=instanceMatrix[3].xz+vegetationOrigin;
#endif
vec2 weatherUV=(sampleSite-vegetationWindBounds.x)*vegetationWindBounds.y+vegetationWindBounds.z;
vec4 packedWind=texture2D(vegetationWindField,weatherUV);
vec2 windDirection=mix(packedWind.rg,packedWind.ba,vegetationWindBlend)*4.-2.;
float windMagnitude=max(length(windDirection),.001);
vec2 direction=windDirection/windMagnitude;
float windScale=min(windMagnitude,2.6/max(gustScale,.001));
sway*=windScale;
${coherentTree?'':'mvPosition.xyz+=vec3(sway*direction.x,-abs(sway)*.12,sway*direction.y);'}
`:coherentTree?'vec2 direction=normalize(vec2(1.,.43));float windScale=1.;':'mvPosition.xyz+=vec3(sway,-abs(sway)*.12,sway*.43);'}
${coherentTree?`
float displacement=sway*treeStiff,localY=max(.001,mvPosition.y-treeRoot.y);
float slope=2.*displacement/localY,maxRotation=abs(displacement)/treeBound;
float sectionSin=clamp(slope*inversesqrt(1.+slope*slope),-maxRotation,maxRotation);
float sectionCos=sqrt(max(0.,1.-sectionSin*sectionSin));
float lever=dot(mvPosition.xz-treeRoot.xz,direction);
float offset=displacement+lever*(sectionCos-1.);
float leafFlutter=${number}*${attribute}*gustScale*gust*flutter*windScale;
mvPosition.xz+=(offset+leafFlutter)*direction;mvPosition.y-=lever*sectionSin;
`:''}
${limbAmplitude?`
if(limbFlex.w>0.){float gain=length(limbFlex.xyz);if(gain>.000001){
 mat3 bm=mat3(1.);
#ifdef USE_BATCHING
 bm=mat3(batchingMatrix)*bm;
#endif
#ifdef USE_INSTANCING
 bm=mat3(instanceMatrix)*bm;
#endif
 ${space==='world'?'bm=mat3(modelMatrix)*bm;':''}
 vec3 ax=bm*(limbFlex.xyz/gain);float scale=length(ax);if(scale>.000001){float det=determinant(bm),s2=scale*scale;float adjusted=gain*clamp(s2*s2*scale/max(.000001,det*det),.25,4.);vec3 n=ax/scale;vec3 force=${clock.field?'vec3(direction.x,0.,direction.y)':coherentTree?'vec3(direction.x,0.,direction.y)':'vec3(1.,0.,.43)'};float ws=${clock.field?'min(windMagnitude,2.6/max(gustScale,.001))':'1.'};float localSway=${limbNumber}*limbFlex.w*(adjusted/(1.+adjusted))*gustScale*gust*(.7+wave)*ws;mvPosition.xyz+=(force-n*dot(force,n))*localSway;}}}
`:''}
${limbResponseMax?`
#ifdef USE_INSTANCING
if(limbActive>0&&limbGroup>.5&&limbFlex.w>0.)mvPosition.xyz+=limbResponse(instanceMatrix[3].xz,int(limbGroup))*limbFlex.w;
#endif
`:''}
vec4 vegetationWorldPosition=${space==='world'?'mvPosition':'modelMatrix*mvPosition'};
mvPosition=${space==='world'?'viewMatrix':'modelViewMatrix'}*mvPosition;
gl_Position=projectionMatrix*mvPosition;
`
    if(!shader.vertexShader.includes('#include <project_vertex>'))throw Error('Vegetation material has no projection vertex hook')
    shader.vertexShader=(limbResponseMax?"uniform highp sampler2D limbOwnerKeys,limbPoseValues;uniform highp uint limbOwnerSalt;uniform highp int limbOwnerMask,limbActive;attribute float limbGroup;\nuint limbHash(vec2 p){uint x=floatBitsToUint(p.x==0.?0.:p.x),z=floatBitsToUint(p.y==0.?0.:p.y),h=x^(z*0x9e3779b1u)^limbOwnerSalt;h^=h>>16u;h*=0x7feb352du;h^=h>>15u;h*=0x846ca68bu;h^=h>>16u;return h&uint(limbOwnerMask);}\nvec3 limbResponse(vec2 p,int group){int start=int(limbHash(p));for(int probe=0;probe<8;probe++){vec4 k=texelFetch(limbOwnerKeys,ivec2((start+probe)&limbOwnerMask,0),0);if(k.w<.5)break;if(all(equal(k.xy,p)))return texelFetch(limbPoseValues,ivec2(group,int(k.z)),0).xyz;}return vec3(0.);}\n":'')+((limbAmplitude||limbResponseMax)?'attribute vec4 limbFlex;\n':'')+(coherentTree?'uniform vec3 coherentTreeGeometry;\n':'')+(clock.field?'uniform sampler2D vegetationWindField;uniform vec3 vegetationWindBounds;uniform float vegetationWindBlend;\n':'')+'uniform float seasonTime,gustScale;uniform vec2 vegetationOrigin;attribute float '+attribute+';\n'+shader.vertexShader
      .replace('#include <project_vertex>',source)
      // Native shadow/depth distance, environment and transmission use the
      // same bent position. Existing layered fog relies on mvPosition.
      .replace('#include <worldpos_vertex>',`#include <worldpos_vertex>
#if defined(USE_ENVMAP) || defined(DISTANCE) || defined(USE_SHADOWMAP) || defined(USE_TRANSMISSION) || NUM_SPOT_LIGHT_COORDS > 0
worldPosition=vegetationWorldPosition;
#endif`)
  }
  material.needsUpdate=true
  return ()=>{material.onBeforeCompile=prior;material.customProgramCacheKey=oldKey;material.needsUpdate=true}
}
export function vegetationDescriptor(){
  const obj=new T.Object3D()
  return (x,y,z,sx,sy,sz,angle,r)=>{
    obj.position.set(x,y,z);obj.rotation.y=angle;obj.scale.set(sx,sy,sz);obj.updateMatrix()
    return {x,z,m:obj.matrix.clone(),bounds:new T.Sphere(new T.Vector3(x,y+r*.67,z),r)}
  }
}
export function vegetationCellBounds(items){
  const box=new T.Box3(),scratch=new T.Box3()
  for(const o of items)box.union(o.bounds.getBoundingBox(scratch))
  return box
}
export function vegetationCells(objects,size=8){
  if(!Number.isFinite(size)||size<=0)throw new TypeError('Invalid vegetation cell size')
  const cells=new Map()
  for(const o of objects){
    const x=Math.floor(o.x/size)*size+size/2,z=Math.floor(o.z/size)*size+size/2,id=x+','+z
    if(!cells.has(id))cells.set(id,{x,z,items:[]})
    cells.get(id).items.push(o)
  }
  for(const cell of cells.values())cell.box=vegetationCellBounds(cell.items)
  return cells
}
export function packedVegetationCapacity(patches,radius,stride){
  if(!Number.isInteger(radius)||radius<0||!Number.isInteger(stride)||stride<1)throw new TypeError('Invalid vegetation capacity')
  return Array.from(patches.values(),a=>{const n=a.length/stride;if(!Number.isSafeInteger(n)||n<0)throw new TypeError('Invalid vegetation patch');return n}).sort((a,b)=>b-a)
    .slice(0,(2*radius+1)**2).reduce((n,k)=>n+k,0)
}
export function vegetationFogRange(density){
  return Math.ceil(1.1/Math.max(.0001,density)/2)*2
}
// Bounded draw selection using distances, frustum and caller-authored LODs.
// The returned methods avoid allocations in the per-instance hot path.
export function vegetationPolicy({near,mid,range,smallRadius=.65,smallRange=30,cellPadding=6}){
  if(![near,mid,range,smallRadius,smallRange,cellPadding].every(Number.isFinite)||
    near<0||mid<near||range<0||smallRadius<0||smallRange<0||cellPadding<0)throw new TypeError('Invalid vegetation LOD policy')
  let middle=mid,near2=near*near,range2=range*range,small2=smallRange*smallRange,cell2=(range+cellPadding)**2
  return Object.freeze({
    fog(fogRange){middle=Math.max(near,Math.min(mid,fogRange))},
    cellVisible(cell,camera,frustum){
      return (cell.x-camera.x)**2+(cell.z-camera.z)**2<=cell2&&cell.items.length>0&&frustum.intersectsBox(cell.box)
    },
    lod(o,camera,frustum,lodCount){
      const d=(o.x-camera.x)**2+(o.z-camera.z)**2
      // Culling padding for a bounded animated pose must not change authored
      // mesh-size LOD or small-object draw range.
      const size=o.restRadius??o.bounds.radius
      if(size<smallRadius&&d>small2||d>range2||!frustum.intersectsSphere(o.bounds))return -1
      return Math.min(lodCount-1,size<smallRadius?1:d<near2?0:d<middle*middle?1:2)
    },
  })
}

// Explicitly opt in a static imported mesh. Geometry/textures are shared;
// cloned passes belong to this instance only. Missing/invalid weights or an
// unsupported multi-material/skinned mesh remain completely static.
export function attachVegetationWind(mesh,profile,clock,{maximumWeight=1,shadow='live'}={}){
  if(!['live','neutral'].includes(shadow))throw new TypeError('Invalid vegetation shadow policy')
  if(!mesh?.isMesh||mesh.isSkinnedMesh||Array.isArray(mesh.material)||!mesh.material?.isMaterial||mesh.material.isShaderMaterial||mesh.material.isRawShaderMaterial)return null
  if((profile.limbAmplitude||profile.limbResponseMax)&&!mesh.geometry.getAttribute('limbFlex')||profile.limbResponseMax&&!mesh.geometry.getAttribute('limbGroup'))return null;const peak=inspectVegetationBend(mesh.geometry,profile.attribute??'bend',maximumWeight)
  if(peak===null||peak===0)return null
  const source=mesh.material,oldDepth=mesh.customDepthMaterial,oldDistance=mesh.customDistanceMaterial,oldCull=mesh.frustumCulled
  const cloneWithHooks=material=>{const clone=material.clone();clone.onBeforeCompile=material.onBeforeCompile;clone.customProgramCacheKey=material.customProgramCacheKey;return clone}
  const visible=cloneWithHooks(source),materials=[visible],restore=[applyVegetationWind(visible,profile,clock)]
  mesh.material=visible
  if(shadow==='live'){
    const alpha={map:source.map??null,alphaMap:source.alphaMap??null,alphaTest:source.alphaTest??0,side:source.side}
    const depth=oldDepth?cloneWithHooks(oldDepth):new T.MeshDepthMaterial({...alpha,depthPacking:T.RGBADepthPacking})
    const distance=oldDistance?cloneWithHooks(oldDistance):new T.MeshDistanceMaterial(alpha)
    materials.push(depth,distance);restore.push(applyVegetationWind(depth,profile,clock),applyVegetationWind(distance,profile,clock))
    mesh.customDepthMaterial=depth;mesh.customDistanceMaterial=distance
  }
  // Caller culls a conservatively padded root sphere. Do not mutate the
  // geometry shared with ordinary imported models or use its neutral bounds.
  mesh.frustumCulled=false
  let disposed=false
  return Object.freeze({peak,padding:vegetationWindPadding(peak,profile),materials:Object.freeze(materials),dispose(){
    if(disposed)return;disposed=true
    mesh.material=source;mesh.customDepthMaterial=oldDepth;mesh.customDistanceMaterial=oldDistance;mesh.frustumCulled=oldCull
    for(const undo of restore)undo()
    for(const material of materials)material.dispose()
  }})
}

export {vegetationPoseSnapshot,evaluateVegetationPose} from './vegetation-pose.js'
