// Rest growth is evaluated before the native wind/impact pose. A tree
// stores two steering components and eight continuous directional buds.
// The woody shell, LODs, grafts, twigs and leaf sprays share this map.
const unit=v=>Math.max(0,Math.min(1,v))
const smooth=v=>v*v*(3-2*v)
const angle=(x,z)=>Math.atan2(z,x)*(4/Math.PI)+8
function reach(r,y,base){
 const q=Math.max(0,r-base)
 return q*q/(q+.12*base)*smooth(unit((y-.5)*2))
}
// The older wood rises close to the trunk. The tips can spread again
// as light opens up. Bound radial compression to keep lateral thickness.
function pull(p,q,base){
 return Math.min(.69,.52*p)*(.84+.32*5*base/(q+5*base))
}
const envelopes=new WeakMap()
function envelope(model){
 let samples=envelopes.get(model)
 if(samples)return samples
 // Cache the lower woody support in each narrow horizontal column.
 // Retain the original coordinates, including LOD-only bark edges.
 const columns=new Map()
 for(const [data,,p] of model.wood)for(let i=0;i<data.length;i+=5){
   const x=data[i],y=data[i+1],z=data[i+2]
   if(p?.limbGroups?!p.limbGroups[i/5]:y<1)continue
   const r=Math.hypot(x,z),u=angle(x,z),a=Math.floor(u)&7,t=smooth(u-Math.floor(u))
   const key=Math.floor(x*14)*4096+Math.floor(z*14)
   const old=columns.get(key)
   if(old&&old.y<=y)continue
   columns.set(key,{x,y,z,r,a,b:(a+1)&7,t,reach:reach(r,y,model.baseRadius*.82),flex:p?.limbFlex?.[i/5*4+3]??0})
 }
 samples=Array.from(columns.values())
 envelopes.set(model,samples)
 return samples
}

// Eight neighbouring light samples, conditioned on occupancy, and a
// time-integrated wind load. Convert the world signal to the tree's yaw.
export function growthSignal(history,x,z,radius){
 if(!history)return {dx:0,dz:0,wear:0}
 const site=history.sampleAt(x,z),q={},channels=['exposure','canopy','height']
 let dx=0,dz=0
 for(let i=0;i<8;i++){
   const u=Math.cos(i*Math.PI/4),v=Math.sin(i*Math.PI/4)
   history.sampleAt(x+radius*u,z+radius*v,q,channels)
   const light=q.exposure*(1-.72*q.canopy)*(1-unit((q.height-site.height)/radius))
   dx+=u*light;dz+=v*light
 }
 const age=1-Math.exp(-history.age/60)
 return {dx:.048*dx*age+.085*site.windLoadX,dz:.048*dz*age+.085*site.windLoadZ,wear:site.weathering}
}

// Solve a crown ONCE, against the real triangular surface. Never change
// an authored origin, trunk diameter, terrain vertex or tree count.
export function solveCrownGrowth(model,m,field,oak=null){
 const sx=Math.hypot(m[0],m[2]),sy=m[5],x=m[12],y=m[13],z=m[14]
 if(!(sx>0&&sy>0&&model.baseRadius>0))throw RangeError('Invalid crown scale')
 const {dx,dz,wear}=growthSignal(field.genesis,x,z,Math.max(2,sx*model.radial*.6))
 const data=new Float32Array(12)
 data[0]=(dx*m[0]+dz*m[2])/sx;data[1]=(dx*m[8]+dz*m[10])/sx
 data[2]=model.baseRadius*.82;data[3]=sx/sy
 // Translate the reference crown ratio into the existing eight buds.
 // A radial envelope is wider than a mean crown. Only lift excess
 // spread, with a tip rise budget relative to the host's trunk height.
 if(oak){
   const radius=model.radial*sx,height=model.box.max.y*sy
   const excess=unit(1-oak.aspect*height/(2*radius*.75))
   data.fill(Math.min(.62,.32*height/radius)*excess,4)
 }
 const samples=envelope(model),next=new Float32Array(8)
 let passes=0,deficit=0
 const height=field.height
 for(;passes<9;passes++){
   next.fill(0);deficit=0
   for(const s of samples){
     const u=data[s.a+4]*(1-s.t)+data[s.b+4]*s.t
     const q=s.reach,contraction=1-q*pull(u,q,data[2])/Math.max(.00001,s.r)
     const px=s.x*contraction+q*data[0],pz=s.z*contraction+q*data[1]
     const X=x+m[0]*px+m[8]*pz,Z=z+m[2]*px+m[10]*pz,Y=y+sy*s.y+sx*q*u
     // Reserve a swept volume for gusts and the complete woody section.
     // Far below a bud only the centre test is needed.
     const gap=Y-height(X,Z)
     if(gap>2.6)continue
     const wind=.12+.22*s.flex+.20*(s.y/4.6)**2
     const top=Math.max(height(X+wind,Z),height(X-wind,Z),height(X,Z+wind),height(X,Z-wind),Y-gap)
     const shortfall=top+.13+.18*s.flex+.18*(s.y/4.6)**2-Y
     if(shortfall<=0)continue
     deficit=Math.max(deficit,shortfall)
     const want=Math.min(1.75,u+Math.max(.075,.54*shortfall/Math.max(.1,q*sx)))
     if(s.t<.94)next[s.a]=Math.max(next[s.a],want)
     if(s.t>.06)next[s.b]=Math.max(next[s.b],want)
   }
   if(deficit<.001)break
   for(let k=0;k<8;k++)data[4+k]=Math.max(data[k+4],next[k],.52*next[(k+1)&7],.52*next[(k+7)&7])
 }
 const peak=Math.max(...data.subarray(4)),steer=Math.hypot(data[0],data[1])
 const radius=Math.max(0,model.radial-data[2])*sx
 const padding=radius*Math.hypot(peak,steer+pull(peak,0,data[2]))
 return {data,wear,padding,passes,deficit}
}

// The campaign already encloses a cylinder in a sphere. Growth contracts
// laterally as it lifts the crown, so adding the entire displacement to this
// sphere overdraws neighbouring cells. Bound the largest radius and rise
// together per vertical band, once per shared tree. Keep full displacement
// padding for the contact AABBs, light volumes and mirror passes.
const bandsByModel=new WeakMap()
export function crownSpherePadding(model,m,crown){
 const {min,max}=model.box,half=(max.y-min.y)/2
 let bands=bandsByModel.get(model)
 if(!bands){
   bands=new Float64Array(16)
   // Directional LODs are index prefixes over one shared leaf buffer.
   for(const [v] of [...model.wood,model.leaf[0],...model.sectors])
     for(let k=0;k<v.length;k+=5){
       const i=Math.min(15,Math.floor(8*(v[k+1]-min.y)/half))
       bands[i]=Math.max(bands[i],Math.hypot(v[k],v[k+2]))
     }
   bandsByModel.set(model,bands)
 }
 const sx=Math.hypot(m[0],m[2]),sy=m[5],a=crown.data
 const peak=Math.max(...a.subarray(4)),steer=Math.hypot(a[0],a[1])
 const original=Math.hypot(model.radial*sx,half*sy)
 let radius=original
 for(let i=0;i<bands.length;i++){
   // q is nonnegative and bounded by radial distance beyond the stem.
   // Radial pull is always contractive. Ignore that saving for safety.
   const r=bands[i]*sx,q=Math.max(0,bands[i]-a[2])*sx
   const low=(i-8)*half*sy/8,high=(i-7)*half*sy/8+q*peak
   radius=Math.max(radius,Math.hypot(r+q*steer,Math.max(-low,high)))
 }
 return Math.min(crown.padding,radius-original+.001)
}

// Canonical CPU deformation. These local coordinates are fed to the
// original reaction matrix, coherent wind and articulation kernels.
export function growPoint(data,x,y,z,out){
 const r=Math.sqrt(x*x+z*z),q=reach(r,y,data[2])
 if(!q){out[0]=x;out[1]=y;out[2]=z;return out}
 const u=angle(x,z),a=Math.floor(u)&7,t=smooth(u-Math.floor(u))
 const p=data[a+4]*(1-t)+data[4+((a+1)&7)]*t
 const c=1-q*pull(p,q,data[2])/r
 out[0]=x*c+q*data[0];out[1]=y+q*p*data[3];out[2]=z*c+q*data[1]
 return out
}
