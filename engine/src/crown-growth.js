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
export function solveCrownGrowth(model,m,field){
 const sx=Math.hypot(m[0],m[2]),sy=m[5],x=m[12],y=m[13],z=m[14]
 if(!(sx>0&&sy>0&&model.baseRadius>0))throw RangeError('Invalid crown scale')
 const {dx,dz,wear}=growthSignal(field.genesis,x,z,Math.max(2,sx*model.radial*.6))
 const data=new Float32Array(12)
 data[0]=(dx*m[0]+dz*m[2])/sx;data[1]=(dx*m[8]+dz*m[10])/sx
 data[2]=model.baseRadius*.82;data[3]=sx/sy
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
