// A coarse, advected meteorological field, not a fluid solver. Coordinates
// are metres in the horizontal plane; time is the fixed simulation clock.
// Each visit retains two snapshots and a single packed wind image. Neither
// moving the observer nor rendering additional cameras advances the field.
import { clamp, noise, random } from './physics.js'
import {createRegionalClimatology} from './regional-climatology.js'

const mix=(a,b,k)=>a+(b-a)*k
const smooth=x=>{const k=clamp(x,0,1);return k*k*(3-2*k)}
const keys=['pressure','temperature','humidity','cloud','windX','windZ','gust']
const N=keys.length
const roundWind=v=>Math.round(clamp(v/2*.5+.5,0,1)*255)

// Both the long-term terrain solver and the live front use this bearing.
export function atmosphericAxes(seed){
 const rng=random(seed^0x7ad921)
 return {phase:rng()*Math.PI*2,phase2:rng()*Math.PI*2,bearing:rng()*Math.PI*2}
}
export function terrainWind(x,z,dx,dz,canopy=0,out={}){
 const slope2=dx*dx+dz*dz,along=x*dx+z*dz
 // Project part of the current along contours. A descending lee and
 // rough vegetation dissipate momentum even when the incident flow turns.
 const projection=.85*along/(.18+slope2)
 const shelter=clamp(.64*Math.max(0,-along)+.22*Math.sqrt(slope2)+.34*canopy,0,.86)
 out.windX=(x-dx*projection)*(1-shelter)
 out.windZ=(z-dz*projection)*(1-shelter)
 out.shelter=shelter
 return out
}
export function meteorology({seed=0,size=32,cell=10,originX=0,originZ=0,interval=.25,sky=false,frontProfile="legacy",climatology,terrainHistory,windBearing}={}) {
  if(windBearing!==undefined&&(!Number.isFinite(windBearing)||windBearing<0||windBearing>=360))throw new RangeError('Invalid prevailing wind')
  if(!Number.isInteger(seed)||!Number.isInteger(size)||size<4||size>64||
    ![cell,interval,originX,originZ].every(Number.isFinite)||cell<=0||interval<=0||typeof sky!=='boolean'||!['legacy','coherent-v1','air-mass-v2'].includes(frontProfile))
    throw new RangeError('Invalid meteorology grid')
  const low=-(size-1)*cell*.5, high=-low, n=noise(seed^0x17c419), humidNoise=noise(seed^0x44fa17)
  const {phase,phase2,bearing:seeded}=atmosphericAxes(seed)
  // Azimuth of transport, clockwise from north (-Z). Keep the same
  // random stream; terrain-history shelter modifies the live flow below.
  const bearing=windBearing===undefined?seeded:(windBearing-90)*Math.PI/180
  const cx=Math.cos(bearing),cz=Math.sin(bearing),coherent=frontProfile==="coherent-v1",macro=frontProfile==="air-mass-v2"
  const rotationX=Math.cos(phase),rotationZ=Math.sin(phase),macroScale=1/180
  let a=new Float32Array(size*size*N),b=new Float32Array(a.length),bucket=NaN,revision=0,blend=0
  const windImage=new Uint8Array(size*size*4),skyImage=sky?new Uint8Array(size*size*4):null
  // Optional static offsets are compiled once from the same habitat as the
  // world generator. The live two-snapshot weather grid remains authoritative.
  const normals=climatology===undefined?null:createRegionalClimatology(climatology)
  if(normals&&(normals.recipe.originX!==originX||normals.recipe.originZ!==originZ))throw new RangeError('Climatology origin must match weather field')
  const offsets=normals?new Float32Array(size*size*2):null
  if(normals){const profile={};for(let iz=0,k=0;iz<size;iz++)for(let ix=0;ix<size;ix++,k+=2){
    normals.sampleAt(originX+low+ix*cell,originZ+low+iz*cell,profile)
    // Bias only automatic geographic wet potential; shared humidity gate
    // already governs regional rainfall, clouds and visibility. .5 is neutral.
    offsets[k]=.35*(profile.humidity-.5)+.55*(profile.precipitation-.5)
    offsets[k+1]=.60*(profile.temperature-.5)
  }}
  // Only condition cells actually covered by an immutable local history.
  const terrain=terrainHistory?new Array(size*size):null,windSample={}
  if(terrain)for(let j=0;j<size;j++)for(let i=0;i<size;i++){
    const x=low+i*cell,z=low+j*cell,{x0,z0,cells,step}=terrainHistory
    if(x>=x0&&z>=z0&&x<=x0+cells*step&&z<=z0+cells*step)
      terrain[j*size+i]=terrainHistory.sampleAt(x,z,{},['slopeX','slopeZ','canopy'])
  }
  let fieldTime=0
  // Sample the same global continuum regardless of region. Adjacent grids
  // on aligned lattices have identical overlapping values and directions.
  function pressure(x,z,t){
    const u=x-t*.9*cx,v=z-t*.9*cz
    // Broad coherent pressure systems retain the same global advection.
    if(macro){
      // Advect pressure systems as broad two-dimensional masses, without a
      // periodic directional sine which creates parallel rain bands.
      const rx=(u*rotationX-v*rotationZ)*macroScale,rz=(u*rotationZ+v*rotationX)*macroScale
      return clamp(.5+.8*n(rx,rz)+.10*humidNoise(rx*2.1,rz*2.1),0,1)
    }
    if(coherent)return clamp(.5+.16*Math.sin(u*.018+v*.011+phase)+.46*n(u*.014,v*.014),0,1)
    return clamp(.5+.34*Math.sin(u*.051+v*.031+phase)+.16*n(u*.018,v*.018),0,1)
  }
  const humidityAtAdvected=(p,u,v,rx=(u*rotationX-v*rotationZ)*macroScale,rz=(u*rotationZ+v*rotationX)*macroScale)=>clamp(.79-.67*p+(macro?.035*humidNoise(rx*2.7,rz*2.7):coherent?.08*humidNoise(u*.012,v*.012):.18*humidNoise(u*.044,v*.044)),0,1)
  // Authored regional normals take precedence. Old fields retain the same
  // six-reference-time habitat approximation without advancing live weather.
  function habitatHumidity(x,z){
   if(!Number.isFinite(x)||!Number.isFinite(z))throw new RangeError('Invalid habitat position')
   if(normals)return normals.local.sampleAt(x,z).humidity
   x=originX+clamp(x,low,high);z=originZ+clamp(z,low,high)
   let h=0;for(const t of [0,31,67,113,179,263])h+=humidityAtAdvected(pressure(x,z,t),x-t*.9*cx,z-t*.9*cz)
   return h/6
  }
  function generate(out,t){
    for(let iz=0;iz<size;iz++)for(let ix=0;ix<size;ix++){
      const x=originX+low+ix*cell,z=originZ+low+iz*cell,i=(iz*size+ix)*N
      const p=pressure(x,z,t),u=x-t*.9*cx,v=z-t*.9*cz
      const rx=(u*rotationX-v*rotationZ)*macroScale,rz=(u*rotationZ+v*rotationX)*macroScale
      const staticIndex=(iz*size+ix)*2
      const h=clamp(.79-.67*p+(macro?.035*humidNoise(rx*2.7,rz*2.7):coherent?.08*humidNoise(u*.012,v*.012):.18*humidNoise(u*.044,v*.044))+(offsets?offsets[staticIndex]:0),0,1)
      const heat=clamp(.53+(macro?.23*humidNoise(rx*.7,rz*.7):.23*Math.sin(u*.022-v*.019+phase2))+.13*p+(offsets?offsets[staticIndex+1]:0),0,1)
      const cloud=smooth((h-.22)/.56)
      // Pressure gradients rotate the prevailing current toward low pressure;
      // bounded local gusts travel across the world rather than the camera.
      const d=macro?12:4
      const dx=pressure(x+d,z,t)-pressure(x-d,z,t),dz=pressure(x,z+d,t)-pressure(x,z-d,t)
      const gust=clamp(.5+.34*Math.sin(u*(macro?.048:.098)-v*(macro?.037:.083)-t*.3+phase2)+.16*humidNoise(u*(macro?.04:.12),v*(macro?.04:.12)),0,1)
      const wx=cx-dx*4+dz*2,wz=cz-dz*4-dx*2,mag=Math.hypot(wx,wz)||1
      const speed=.68+.36*gust+.20*(1-p)
      out[i]=p;out[i+1]=heat;out[i+2]=h;out[i+3]=cloud
      const site=terrain?.[iz*size+ix]
      if(site){
        terrainWind(wx/mag,wz/mag,site.slopeX,site.slopeZ,site.canopy,windSample)
        out[i+4]=windSample.windX*speed;out[i+5]=windSample.windZ*speed
      }else{out[i+4]=wx/mag*speed;out[i+5]=wz/mag*speed}
      out[i+6]=gust
    }
  }
  function update(t){
    if(!Number.isFinite(t)||t<0)throw new RangeError('Invalid field time')
    const next=Math.floor(t/interval)
    if(next!==bucket){
      if(next===bucket+1){const old=a;a=b;b=old}
      else generate(a,next*interval)
      generate(b,(next+1)*interval)
      bucket=next;revision++
      for(let i=0,j=0;i<a.length;i+=N,j+=4){
        windImage[j]=roundWind(a[i+4]);windImage[j+1]=roundWind(a[i+5])
        windImage[j+2]=roundWind(b[i+4]);windImage[j+3]=roundWind(b[i+5])
        // Existing meteorological snapshots only; never a second field.
        if(skyImage){skyImage[j]=Math.round(a[i+2]*255);skyImage[j+1]=Math.round(a[i+3]*255);skyImage[j+2]=Math.round(b[i+2]*255);skyImage[j+3]=Math.round(b[i+3]*255)}
      }
    }
    blend=clamp(t/interval-next,0,1);fieldTime=t
  }
  function sample(x,z,out={}){
    if(!Number.isFinite(x)||!Number.isFinite(z))throw new RangeError('Invalid field position')
    const gx=clamp((x-low)/cell,0,size-1),gz=clamp((z-low)/cell,0,size-1)
    const ix=Math.min(size-2,Math.floor(gx)),iz=Math.min(size-2,Math.floor(gz)),u=gx-ix,v=gz-iz
    const i=(iz*size+ix)*N,j=i+size*N
    for(let k=0;k<N;k++){
      const first=mix(mix(a[i+k],a[i+N+k],u),mix(a[j+k],a[j+N+k],u),v)
      const next=mix(mix(b[i+k],b[i+N+k],u),mix(b[j+k],b[j+N+k],u),v)
      out[keys[k]]=mix(first,next,blend)
    }
    return out
  }
  update(0)
  return Object.freeze({update,sample,habitatHumidity,size,cell,min:low,max:high,originX,originZ,interval,windImage,...(coherent||macro?{frontProfile}:{}),...(normals?{climatology:normals.local}:{}),
    get blend(){return blend},get revision(){return revision},get bytes(){return a.byteLength+b.byteLength+windImage.byteLength+(skyImage?.byteLength??0)+(offsets?.byteLength??0)},
    ...(skyImage?{skyImage,advection:Object.freeze([cx*.9,cz*.9]),skyNoiseOffset:(seed>>>0)%4096/4096}:{}),get fieldTime(){return fieldTime}})
}

// The existing weather clock remains authoritative for solar time, authored
// modes, manual transitions and lightning. Only the automatic envelope is
// geographically modulated; forced modes still reach their original values.
// Water swell stays on the common legacy envelope so collision/wave phase is
// not changed by where the observer happens to stand.
export function spatialClimate(clock,options={}){
  const field=meteorology(options),state={...clock.state,spatial:true,windTravelX:0,windTravelZ:0}
  const skyEnvelope=new Float32Array(4),skyView=field.skyImage?Object.freeze({field,from:skyEnvelope,to:skyEnvelope,mix:0}):null
  const scratch={},local={},phaseTime=Number.isFinite(options.phaseTime)&&options.phaseTime>=0?options.phaseTime:0
  const baseOffset=clock.state.time,saved=options.checkpoint
  let x=options.x??0,z=options.z??0,lastTime=0,fieldTime=phaseTime,weight=clock.state.mode==='auto'?1:0,from=weight,target=weight,transition=-Infinity
  if(saved?.version===1&&saved.base?.time===baseOffset&&[saved.from,saved.target].every(v=>Number.isFinite(v)&&v>=0&&v<=1)&&
    (saved.transition===null||Number.isFinite(saved.transition)&&saved.transition>=0&&saved.transition<=baseOffset)&&
    [saved.windTravelX,saved.windTravelZ].every(v=>Number.isFinite(v)&&Math.abs(v)<=1e9)){
    from=saved.from;target=saved.target;transition=saved.transition??-Infinity
    state.windTravelX=saved.windTravelX;state.windTravelZ=saved.windTravelZ
  }
  function sampleAt(px,pz,out={},sourceField=field){
    sourceField.sample(px,pz,scratch)
    return applySample(out)
  }
  function applySample(out){
    const base=clock.state
    const wet=smooth((scratch.humidity-.40)/.28)
    const veil=smooth((scratch.humidity-.22)/.55)
    out.pressure=scratch.pressure;out.temperature=scratch.temperature;out.humidity=scratch.humidity
    out.rain=base.rain*mix(1,wet,weight)
    out.fog=base.fog*mix(1,veil,weight)
    out.storm=base.storm*mix(1,wet,weight)
    out.cloud=clamp(out.rain*.69+out.fog*.48+out.storm*.15+weight*.18*scratch.cloud,0,1)
    out.gust=scratch.gust
    out.windScale=base.wind
    const localWind=clamp(Math.hypot(scratch.windX,scratch.windZ)*base.wind,0,2.54)
    out.wind=mix(base.wind,localWind,weight)
    const magnitude=Math.hypot(scratch.windX,scratch.windZ)||1
    out.windX=scratch.windX/magnitude*out.wind
    out.windZ=scratch.windZ/magnitude*out.wind
    return out
  }
  function update(t,px=x,pz=z,worldTime=t+phaseTime,sourceField=field,sourceZOffset=0){
    // Reject a malformed observer/field time before the base clock, packed
    // images or integrated wind travel can partially advance. A caller
    // may correct its input and retry the same tick without losing motion.
    if(!Number.isFinite(t)||t<lastTime||!Number.isFinite(baseOffset+t))throw new RangeError('Expected monotonic simulation time')
    // The live facade admits a different local clock (including a parked
    // destination), but its absolute weather observation cannot rewind.
    // Pure meteorology.update retains independent historical queries.
    if(!Number.isFinite(worldTime)||worldTime<fieldTime)throw new RangeError('Invalid field time')
    if(!Number.isFinite(px)||!Number.isFinite(pz)||!Number.isFinite(sourceZOffset)||!Number.isFinite(pz+sourceZOffset))throw new RangeError('Invalid field position')
    const alternate=sourceField!==field
    if(alternate){
      // Bridge fields are updated by their own owner before this call.
      // Sample an alternate authority once, before publishing local state;
      // a pure adapter which throws or omits a channel cannot consume time.
      if(typeof sourceField?.sample!=='function'||('fieldTime' in sourceField&&sourceField.fieldTime!==worldTime))
        throw new RangeError('Invalid alternate weather field')
      for(const key of keys)scratch[key]=NaN
      sourceField.sample(px,pz+sourceZOffset,scratch)
      for(const key of keys)if(!Number.isFinite(scratch[key]))throw new RangeError('Invalid alternate weather sample')
      if('fieldTime' in sourceField&&sourceField.fieldTime!==worldTime)throw new RangeError('Invalid alternate weather field')
    }
    const base=field.frontProfile==='air-mass-v2'?clock.updateAutomatic(baseOffset+t,worldTime):clock.update(baseOffset+t),dt=t-lastTime
    x=px;z=pz;lastTime=t;fieldTime=worldTime
    weight=mix(from,target,smooth((base.time-transition)/2.4))
    field.update(worldTime)
    if(skyView){skyEnvelope[0]=base.rain;skyEnvelope[1]=base.fog;skyEnvelope[2]=base.storm;skyEnvelope[3]=weight}
    if(alternate)applySample(local)
    else sampleAt(x,z+sourceZOffset,local,field)
    Object.assign(state,base,local)
    const stormRatio=base.storm?local.storm/base.storm:1
    state.flash=base.flash*stormRatio
    state.thunder=base.thunder*stormRatio
    state.windTravelX+=dt*state.windX;state.windTravelZ+=dt*state.windZ
    return state
  }
  function set(mode){
    clock.set(mode);from=weight;target=mode==='auto'?1:0;transition=clock.state.time;state.mode=mode
    return mode
  }
  const modes=['auto','rain','storm','fog','clear']
  update(0)
  return {state,field,skyField:()=>skyView,update,sampleAt,set,advance:()=>clock.advance(),next:()=>set(modes[(modes.indexOf(state.mode)+1)%modes.length]),
    checkpoint:()=>({version:1,base:clock.checkpoint(),from,target,transition:Number.isFinite(transition)?transition:null,
      windTravelX:state.windTravelX,windTravelZ:state.windTravelZ}),
    get fieldTime(){return fieldTime}}
}
