// CPU counterpart of the actual vegetation shader, using the same packed
// Float32 uniforms and wind image. No independent climate/reaction clock.
const C=Object.freeze({gustBase:.68,gustAmplitude:.32,gustX:.107,gustZ:.083,gustTime:1.17,waveX:.27,waveZ:.18,waveTime:2.18,wave2:.33,wave2X:.79,wave2Time:3.61,flutterX:3.41,flutterZ:2.18,flutterTime:6.1,flutterAmplitude:.18,swayBase:.7,down:.12,legacyZ:.43,maxStrength:2.6,minMagnitude:.001,decodeScale:4,decodeOffset:2})
export const vegetationWindConstants=C
const clamp=(x,min,max)=>Math.min(max,Math.max(min,x)),mix=(a,b,t)=>a+(b-a)*t,f=Math.fround
const finite=(v,n)=>v?.length===n&&Array.from(v).every(x=>Number.isFinite(x)&&Number.isFinite(f(x)))
const transform=(p,m)=>m?[m[0]*p[0]+m[4]*p[1]+m[8]*p[2]+m[12],m[1]*p[0]+m[5]*p[1]+m[9]*p[2]+m[13],m[2]*p[0]+m[6]*p[1]+m[10]*p[2]+m[14]]:p.slice()
export function vegetationPoseSnapshot({tick,time,strength,origin=[0,0],field=null}){
 if(!Number.isSafeInteger(tick)||tick<0||!Number.isFinite(time)||!Number.isFinite(f(time))||!Number.isFinite(strength)||strength<0||strength>C.maxStrength||!finite(origin,2))throw TypeError('Invalid vegetation pose')
 const t=f(time),s=f(strength),o=Object.freeze(Array.from(origin,f));let sample=null,revision=null,fieldInfo=null,copyWindImage=null
 if(field){
  const {size,bytes,bounds,blend}=field
  if(size!==32||!(bytes instanceof Uint8Array)||bytes.length!==size*size*4||!finite(bounds,3)||f(bounds[1])<=0||!Number.isFinite(blend)||blend<0||blend>1)throw TypeError('Invalid vegetation pose field')
  const data=bytes.slice(),[min,scale,bias]=Array.from(bounds,f),b=f(blend);revision=field.revision??null
  if(revision!==null&&(!Number.isSafeInteger(revision)||revision<0))throw TypeError('Invalid wind revision')
  fieldInfo=Object.freeze({size,bounds:Object.freeze([min,scale,bias]),blend:b});copyWindImage=()=>data.slice()
  sample=(x,z)=>{if(!Number.isFinite(x)||!Number.isFinite(z))throw TypeError('Invalid vegetation sample');const gx=clamp(((x-min)*scale+bias)*size-.5,0,size-1),gz=clamp(((z-min)*scale+bias)*size-.5,0,size-1),ix=Math.min(size-2,Math.floor(gx)),iz=Math.min(size-2,Math.floor(gz)),u=gx-ix,v=gz-iz,k=(iz*size+ix)*4,j=k+size*4
   const channel=c=>mix(mix(data[k+c],data[k+4+c],u),mix(data[j+c],data[j+4+c],u),v)/255
   return [mix(channel(0),channel(2),b)*C.decodeScale-C.decodeOffset,mix(channel(1),channel(3),b)*C.decodeScale-C.decodeOffset]}
 }
 return Object.freeze({tick,time:t,strength:s,origin:o,revision,field:fieldInfo,copyWindImage,sampleWind:sample})
}
export function evaluateVegetationPose(snapshot,{position,bend,amplitude,flutter=true,space='world',instanceMatrix=null,modelMatrix=null,batchingMatrix=null}){
 if(!snapshot||!finite(position,3)||!Number.isFinite(f(bend))||bend<0||!Number.isFinite(amplitude)||amplitude<0||amplitude>2||!['batch','world'].includes(space)||typeof flutter!=='boolean'||[instanceMatrix,modelMatrix,batchingMatrix].some(m=>m&&(!finite(m,16)||m[3]!==0||m[7]!==0||m[11]!==0||m[15]!==1)))throw new TypeError('Invalid vegetation vertex pose')
 const batch=transform(transform(Array.from(position,f),batchingMatrix),instanceMatrix),p=space==='world'?transform(batch,modelMatrix):batch
 const x=p[0]+snapshot.origin[0],z=p[2]+snapshot.origin[1],t=snapshot.time
 const gust=C.gustBase+C.gustAmplitude*Math.sin(x*C.gustX+z*C.gustZ-t*C.gustTime),wave=Math.sin(x*C.waveX+z*C.waveZ-t*C.waveTime)+C.wave2*Math.sin(x*C.wave2X-t*C.wave2Time),fl=flutter?Math.sin(x*C.flutterX+z*C.flutterZ-t*C.flutterTime)*C.flutterAmplitude:0
 let sway=amplitude*f(bend)*snapshot.strength*gust*(C.swayBase+wave+fl),dx=1,dz=C.legacyZ
 if(snapshot.sampleWind){const sx=instanceMatrix?instanceMatrix[12]+snapshot.origin[0]:x,sz=instanceMatrix?instanceMatrix[14]+snapshot.origin[1]:z,[wx,wz]=snapshot.sampleWind(sx,sz),mag=Math.max(Math.hypot(wx,wz),C.minMagnitude);dx=wx/mag;dz=wz/mag;sway*=Math.min(mag,C.maxStrength/Math.max(snapshot.strength,C.minMagnitude))}
 const displaced=[p[0]+sway*dx,p[1]-Math.abs(sway)*C.down,p[2]+sway*dz]
 return space==='batch'?transform(displaced,modelMatrix):displaced
}
