import {growPoint} from './crown-growth.js'
// CPU counterpart of the actual vegetation shader, using the same packed
// Float32 uniforms and wind image. No independent climate/reaction clock.
const C=Object.freeze({gustBase:.68,gustAmplitude:.32,gustX:.107,gustZ:.083,gustTime:1.17,waveX:.27,waveZ:.18,waveTime:2.18,wave2:.33,wave2X:.79,wave2Time:3.61,flutterX:3.41,flutterZ:2.18,flutterTime:6.1,flutterAmplitude:.18,swayBase:.7,down:.12,legacyZ:.43,maxStrength:2.6,minMagnitude:.001,decodeScale:4,decodeOffset:2})
export const vegetationWindConstants=C
const clamp=(x,min,max)=>Math.min(max,Math.max(min,x)),mix=(a,b,t)=>a+(b-a)*t,f=Math.fround
const finite=(v,n)=>v?.length===n&&Array.from(v).every(x=>Number.isFinite(x)&&Number.isFinite(f(x)))
// The CPU pose and GPU uniforms consume the same admitted clock and wind
// image. Scalar predicates avoid constructing/copying a pose per render.
const finiteFloat=x=>Number.isFinite(x)&&Number.isFinite(f(x))
export const validVegetationClock=(time,strength,x,z)=>finiteFloat(time)&&Number.isFinite(strength)&&strength>=0&&strength<=C.maxStrength&&finiteFloat(x)&&finiteFloat(z)
export const validVegetationWindField=(size,bytes,min,scale,bias,blend)=>size===32&&bytes instanceof Uint8Array&&bytes.length===size*size*4&&finiteFloat(min)&&finiteFloat(scale)&&f(scale)>0&&finiteFloat(bias)&&Number.isFinite(blend)&&blend>=0&&blend<=1
export const validVegetationWindRevision=revision=>revision==null||Number.isSafeInteger(revision)&&revision>=0

const directionTransform=(p,m)=>m?[m[0]*p[0]+m[4]*p[1]+m[8]*p[2],m[1]*p[0]+m[5]*p[1]+m[9]*p[2],m[2]*p[0]+m[6]*p[1]+m[10]*p[2]]:p.slice()
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
export function vegetationPoseSnapshot({tick,time,strength,origin=[0,0],field=null}){
 if(!Number.isSafeInteger(tick)||tick<0||origin?.length!==2||!validVegetationClock(time,strength,origin[0],origin[1]))throw TypeError('Invalid vegetation pose')
 const t=f(time),s=f(strength),o=Object.freeze(Array.from(origin,f));let sample=null,revision=null,fieldInfo=null,copyWindImage=null
 if(field){
  const {size,bytes,bounds,blend}=field
  if(bounds?.length!==3||!validVegetationWindField(size,bytes,bounds[0],bounds[1],bounds[2],blend))throw TypeError('Invalid vegetation pose field')
  const data=bytes.slice(),[min,scale,bias]=Array.from(bounds,f),b=f(blend);revision=field.revision??null
  if(!validVegetationWindRevision(revision))throw TypeError('Invalid wind revision')
  fieldInfo=Object.freeze({size,bounds:Object.freeze([min,scale,bias]),blend:b});copyWindImage=()=>data.slice()
  sample=(x,z)=>{if(!Number.isFinite(x)||!Number.isFinite(z))throw TypeError('Invalid vegetation sample');const gx=clamp(((x-min)*scale+bias)*size-.5,0,size-1),gz=clamp(((z-min)*scale+bias)*size-.5,0,size-1),ix=Math.min(size-2,Math.floor(gx)),iz=Math.min(size-2,Math.floor(gz)),u=gx-ix,v=gz-iz,k=(iz*size+ix)*4,j=k+size*4
   const channel=c=>mix(mix(data[k+c],data[k+4+c],u),mix(data[j+c],data[j+4+c],u),v)/255
   return [mix(channel(0),channel(2),b)*C.decodeScale-C.decodeOffset,mix(channel(1),channel(3),b)*C.decodeScale-C.decodeOffset]}
 }
 return Object.freeze({tick,time:t,strength:s,origin:o,revision,field:fieldInfo,copyWindImage,sampleWind:sample})
}

// Optional woody profile expressed in the same local units as geometry.
export function coherentTreeProfile(input){
 if(!input||typeof input!=='object'||!['radius','radial','maxHeight'].every(k=>Number.isFinite(input[k])&&input[k]>0&&input[k]<=100)||input.radial<input.radius||Object.keys(input).length!==3)throw TypeError('Invalid coherent tree wind profile')
 return Object.freeze({radius:input.radius,radial:input.radial,maxHeight:input.maxHeight})
}
function validateFrame(snapshot,{amplitude,flutter=true,space='world',instanceMatrix=null,modelMatrix=null,batchingMatrix=null,limbAmplitude=0,limbResponseMax=0,coherentTree=null}){
 if(!snapshot||!Number.isFinite(amplitude)||amplitude<0||amplitude>2||!['batch','world'].includes(space)||typeof flutter!=='boolean'||!Number.isFinite(limbAmplitude)||limbAmplitude<0||limbAmplitude>.1||!Number.isFinite(limbResponseMax)||limbResponseMax<0||limbResponseMax>.65||[instanceMatrix,modelMatrix,batchingMatrix].some(m=>m&&(!finite(m,16)||m[3]!==0||m[7]!==0||m[11]!==0||m[15]!==1)))throw new TypeError('Invalid vegetation vertex pose')
 if(coherentTree){coherentTreeProfile(coherentTree);if(space!=='batch'||!instanceMatrix||batchingMatrix)throw TypeError('Coherent tree wind requires a batch-space instance')}
}
export function prepareVegetationPoseFrame(snapshot,options){
 validateFrame(snapshot,options)
 const crown=options.crown?.data,point=crown?new Float64Array(3):null
 if(crown&&(!finite(crown,12)||!(crown[2]>0&&crown[3]>0)))throw TypeError('Invalid crown pose')
 const {amplitude,flutter=true,space='world',instanceMatrix:im=null,modelMatrix:mm=null,batchingMatrix:bm=null,limbAmplitude=0,limbResponseMax=0,coherentTree=null}=options,world=space==='world',t=snapshot.time,strength=snapshot.strength,ox=snapshot.origin[0],oz=snapshot.origin[1]
 // All inputs are immutable for this canonical frame. The field sample at
 // instance origin and the structural volume determinant do not depend on vertex.
 const wind=(wx,wz)=>{const mag=Math.max(Math.hypot(wx,wz),C.minMagnitude);return [wx/mag,wz/mag,Math.min(mag,C.maxStrength/Math.max(strength,C.minMagnitude))]}
 const fixedWind=im&&snapshot.sampleWind?wind(...snapshot.sampleWind(im[12]+ox,im[14]+oz)):null
 let tree=null
 if(coherentTree){
  // Root-phase forcing shared by every wood/leaf/plate vertex. Authored
  // beam size is scaled by actual instance columns (not artist wind color).
  const r=f(coherentTree.radius),radial=f(coherentTree.radial),height=f(coherentTree.maxHeight),
    sx=Math.hypot(im[0],im[1],im[2]),sz=Math.hypot(im[8],im[9],im[10]),
    h=4.5*Math.hypot(im[4],im[5],im[6]),radius=Math.max(.001,r*Math.sqrt(sx*sz)),
    gain=Math.min(1e6,Math.min(100,h/8)**3*Math.min(100,.5/radius)**4),stiff=.2+.2*gain/(1+gain),
    bound=Math.max(.001,radial*Math.max(sx,sz)+height*Math.hypot(im[4],im[6])),
    rootX=im[12],rootY=im[13],rootZ=im[14],x=rootX+ox,z=rootZ+oz,
    gust=C.gustBase+C.gustAmplitude*Math.sin(x*C.gustX+z*C.gustZ-t*C.gustTime),
    wave=Math.sin(x*C.waveX+z*C.waveZ-t*C.waveTime)+C.wave2*Math.sin(x*C.wave2X-t*C.wave2Time)
  tree={stiff,bound,rootX,rootY,rootZ,gust,wave}
 }
 let det2=1
 if(limbAmplitude){const tx=p=>{const q=directionTransform(directionTransform(p,bm),im);return world?directionTransform(q,mm):q},det=dot(tx([1,0,0]),cross(tx([0,1,0]),tx([0,0,1])));det2=Math.max(.000001,det*det)}
 // Internal canonical array kernel. Geometry and response arrays were validated
 // by their owning surface before this frame is prepared.
 return function pose(position,at,bend,limbFlex,li,limbResponse,ri,out,oi,groundY=0){
  let px=f(position[at]),py=f(position[at+1]),pz=f(position[at+2]),x,y,z
  if(crown){growPoint(crown,px,py,pz,point);px=point[0];py=point[1];pz=point[2]}
  if(bm){x=bm[0]*px+bm[4]*py+bm[8]*pz+bm[12];y=bm[1]*px+bm[5]*py+bm[9]*pz+bm[13];z=bm[2]*px+bm[6]*py+bm[10]*pz+bm[14];px=x;py=y;pz=z}
  if(im){x=im[0]*px+im[4]*py+im[8]*pz+im[12];y=im[1]*px+im[5]*py+im[9]*pz+im[13];z=im[2]*px+im[6]*py+im[10]*pz+im[14];px=x;py=y;pz=z}
  if(groundY)py+=groundY;
  if(world&&mm){x=mm[0]*px+mm[4]*py+mm[8]*pz+mm[12];y=mm[1]*px+mm[5]*py+mm[9]*pz+mm[13];z=mm[2]*px+mm[6]*py+mm[10]*pz+mm[14];px=x;py=y;pz=z}
  x=px+ox;z=pz+oz
  const gust=tree?.gust??(C.gustBase+C.gustAmplitude*Math.sin(x*C.gustX+z*C.gustZ-t*C.gustTime)),wave=tree?.wave??(Math.sin(x*C.waveX+z*C.waveZ-t*C.waveTime)+C.wave2*Math.sin(x*C.wave2X-t*C.wave2Time)),fl=flutter?Math.sin(x*C.flutterX+z*C.flutterZ-t*C.flutterTime)*C.flutterAmplitude:0
  let sway=amplitude*f(bend)*strength*gust*(C.swayBase+wave+(tree?0:fl)),dx=1,dz=C.legacyZ,windScale=1
  if(snapshot.sampleWind){const w=fixedWind??wind(...snapshot.sampleWind(x,z));dx=w[0];dz=w[1];windScale=w[2];sway*=windScale}
  if(tree){
   // Continuous small-angle section rotation around the rooted axis.
   // All vertices at a section share the same curvature; bound lateral
   // lever by the actual geometry radius so existing wind AABBs stay safe.
   if(!snapshot.sampleWind){const d=Math.hypot(dx,dz);dx/=d;dz/=d}
   const d=sway*tree.stiff,localY=Math.max(.001,py-tree.rootY),
     slope=2*d/localY,rotation=Math.max(-Math.abs(d)/tree.bound,Math.min(Math.abs(d)/tree.bound,slope/Math.sqrt(1+slope*slope))),
     c=Math.sqrt(Math.max(0,1-rotation*rotation)),q=(px-tree.rootX)*dx+(pz-tree.rootZ)*dz,
     offset=d+q*(c-1),flutterOffset=amplitude*f(bend)*strength*gust*fl*windScale
   px+=(offset+flutterOffset)*dx;py-=q*rotation;pz+=(offset+flutterOffset)*dz
  }else{px+=sway*dx;py-=Math.abs(sway)*C.down;pz+=sway*dz}
  const w=limbFlex?f(limbFlex[li+3]):0
  if(limbAmplitude&&w){
   const lx=f(limbFlex[li]),ly=f(limbFlex[li+1]),lz=f(limbFlex[li+2]),gain=Math.hypot(lx,ly,lz)
   if(gain>=.000001){
    let ax=lx/gain,ay=ly/gain,az=lz/gain
    if(bm){x=bm[0]*ax+bm[4]*ay+bm[8]*az;y=bm[1]*ax+bm[5]*ay+bm[9]*az;z=bm[2]*ax+bm[6]*ay+bm[10]*az;ax=x;ay=y;az=z}
    if(im){x=im[0]*ax+im[4]*ay+im[8]*az;y=im[1]*ax+im[5]*ay+im[9]*az;z=im[2]*ax+im[6]*ay+im[10]*az;ax=x;ay=y;az=z}
    if(world&&mm){x=mm[0]*ax+mm[4]*ay+mm[8]*az;y=mm[1]*ax+mm[5]*ay+mm[9]*az;z=mm[2]*ax+mm[6]*ay+mm[10]*az;ax=x;ay=y;az=z}
    const scale=Math.hypot(ax,ay,az);if(scale>=.000001){const s2=scale*scale,effective=gain*clamp(s2*s2*scale/det2,.25,4),nx=ax/scale,ny=ay/scale,nz=az/scale,along=dx*nx+dz*nz,localSway=limbAmplitude*w*(effective/(1+effective))*strength*gust*(.7+wave)*windScale;px+=(dx-nx*along)*localSway;py+=-ny*along*localSway;pz+=(dz-nz*along)*localSway}else{px+=0;py+=0;pz+=0}
   }else{px+=0;py+=0;pz+=0}
  }
  if(limbResponseMax&&limbResponse&&w){px+=f(limbResponse[ri])*w;py+=f(limbResponse[ri+1])*w;pz+=f(limbResponse[ri+2])*w}
  if(!world&&mm){x=mm[0]*px+mm[4]*py+mm[8]*pz+mm[12];y=mm[1]*px+mm[5]*py+mm[9]*pz+mm[13];z=mm[2]*px+mm[6]*py+mm[10]*pz+mm[14];px=x;py=y;pz=z}
  out[oi]=px;out[oi+1]=py;out[oi+2]=pz
 }
}
export function evaluateVegetationPose(snapshot,options){
 const {position,bend,limbAmplitude=0,limbFlex=null,limbResponseMax=0,limbResponse=null,groundY=0}=options
 if(!Number.isFinite(groundY)||Math.abs(groundY)>8||groundY&&options.space!=='batch')throw TypeError('Invalid root ground pose')
 if(!finite(position,3)||!Number.isFinite(f(bend))||bend<0||(limbAmplitude>0||limbResponseMax>0)&&(!finite(limbFlex,4)||limbFlex[3]<0||limbFlex[3]>1)||limbResponse&&!finite(limbResponse,3)||limbResponse&&Math.hypot(...limbResponse)>limbResponseMax+1e-6)throw new TypeError('Invalid vegetation vertex pose')
 const evaluate=prepareVegetationPoseFrame(snapshot,options),out=[0,0,0];evaluate(position,0,bend,limbFlex,0,limbResponse,0,out,0,groundY);return out
}
