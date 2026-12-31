import * as T from 'three'
import {createVegetationBranchTable,branchOwnerHash} from './vegetation-branch-response.js'

// Reuse the native Float32 owner hash. The four texels are immutable for
// the lifetime of the visit, never repacked per LOD, pass or wind tick.
export function crownView(descriptors,table=null){
 const rows=descriptors.filter(d=>d.crown)
 if(!rows.length)return null
 const owner=table??createVegetationBranchTable(rows.map((d,i)=>({
   id:String(i),x:d.m.elements[12],z:d.m.elements[14],groups:[]
 })),{capacity:Math.max(256,2**Math.ceil(Math.log2(rows.length*3)))})
 if(!owner)throw Error('Unaddressable crown owner')
 const {salt,mask,keys}=owner,data=new Float32Array((mask+1)*16)
 for(const d of rows){
   const x=Math.fround(d.m.elements[12]),z=Math.fround(d.m.elements[14])
   let i=branchOwnerHash(x,z,salt,mask)
   for(let p=0;p<8;p++,i=(i+1)&mask){
     if(!keys[4*i+3])throw Error('Missing crown owner')
     if(keys[4*i]!==x||keys[4*i+1]!==z)continue
     data.set([x,z,d.crown.wear,1],16*i)
     data.set(d.crown.data,16*i+4)
     break
   }
 }
 const texture=new T.DataTexture(data,4,mask+1,T.RGBAFormat,T.FloatType)
 texture.magFilter=texture.minFilter=T.NearestFilter
 texture.generateMipmaps=false;texture.needsUpdate=true
 return {texture,uniforms:{crownTable:{value:texture},crownMask:{value:mask},crownSalt:{value:salt}}}
}
const declaration=`
uniform highp sampler2D crownTable;
uniform highp int crownMask;
uniform highp uint crownSalt;
int crownOwner(vec2 p){
 uint x=floatBitsToUint(p.x==0.?0.:p.x),z=floatBitsToUint(p.y==0.?0.:p.y);
 uint h=x^(z*0x9e3779b1u)^crownSalt;h^=h>>16u;h*=0x7feb352du;h^=h>>15u;h*=0x846ca68bu;h^=h>>16u;
 int start=int(h&uint(crownMask));
 for(int n=0;n<8;n++){
   int row=(start+n)&crownMask;
   vec4 key=texelFetch(crownTable,ivec2(0,row),0);
   if(key.w<.5)break;
   if(all(equal(key.xy,p)))return row;
 }
 return -1;
}
float crownBud(int row,int i){
 return texelFetch(crownTable,ivec2(2+i/4,row),0)[i%4];
}
// Analytic derivative of the same radial map as growPoint. Inverse
// transpose transports the existing bark normal and graft lighting.
vec3 growCrown(vec3 v,int row,out mat3 jac){
 jac=mat3(1.);
 if(row<0||v.y<=.5)return v;
 vec4 a=texelFetch(crownTable,ivec2(1,row),0);
 float r=length(v.xz),b=r-a.z;
 if(b<=0.)return v;
 float den=b+.12*a.z,w=clamp((v.y-.5)*2.,0.,1.);
 float f=w*w*(3.-2.*w),q=b*b/den*f;
 vec3 u=vec3(v.x,0.,v.z)/r;
 float phi=atan(v.z,v.x)*1.27323954473516+8.;
 int i=int(floor(phi))&7;
 float t=fract(phi),p=crownBud(row,i),diff=crownBud(row,(i+1)&7)-p;
 p+=t*t*(3.-2.*t)*diff;
 float spread=5.*a.z,falloff=spread/(q+spread),gain=.84+.32*falloff;
 float pull=min(.69,.52*p)*gain;
 float pullQ=-min(.69,.52*p)*.32*falloff/(q+spread);
 vec3 dir=vec3(a.x,p*a.w,a.y)-u*pull;
 vec3 dq=u*f*b*(2.*den-b)/(den*den)+vec3(0.,12.*w*(1.-w)*b*b/den,0.);
 vec3 dp=vec3(-u.z,0.,u.x)*(1.27323954473516*6.*t*(1.-t)*diff/r);
 mat3 du=(mat3(1.,0.,0.,0.,0.,0.,0.,0.,1.)-outerProduct(u,u))/r;
 jac+=outerProduct(dir-q*u*pullQ,dq)+q*(outerProduct(vec3(0.,a.w,0.)-u*(p*.52<.69?.52*gain:0.),dp)-pull*du);
 return v+q*dir;
}
`
export function applyCrownGrowth(material,view,{depth=false}={}){
 const prior=material.onBeforeCompile,key=material.customProgramCacheKey.call(material)
 material.customProgramCacheKey=()=>key+'-directional-growth-2-'+Number(depth)
 material.onBeforeCompile=function(shader,renderer){
   prior.call(this,shader,renderer)
   Object.assign(shader.uniforms,view.uniforms)
   const start=depth?'#include <begin_vertex>':'#include <beginnormal_vertex>'
   if(!shader.vertexShader.includes(start))throw Error('Missing growth vertex hook')
   const grow=`
     int crownRow=-1;
     #ifdef USE_INSTANCING
       crownRow=crownOwner(instanceMatrix[3].xz);
     #endif
     mat3 growthJacobian;
     vec3 crownPosition=growCrown(position,crownRow,growthJacobian);
   `
   let s=shader.vertexShader
   if(depth)s=s.replace(start,start+grow+'transformed=crownPosition;')
   else s=s.replace(start,start+grow+`
     if(abs(determinant(growthJacobian))>.001)
       objectNormal=normalize(transpose(inverse(growthJacobian))*objectNormal);
   `).replace('#include <begin_vertex>','#include <begin_vertex>\ntransformed=crownPosition;')
   s=s.replace('vBarkExposure=barkExposure;',`
     float aging=crownRow<0?0.:texelFetch(crownTable,ivec2(0,crownRow),0).z;
     vBarkExposure=clamp(barkExposure*(1.+.25*aging)+.055*aging,0.,1.);`)
   shader.vertexShader=declaration+s
 }
 material.needsUpdate=true
 return material
}
