import {proportionFault} from './body-proportions.js'
// Validate connectivity once per immutable reference, before composing variants.
const checked=new WeakMap()
export function validateTopology({points,indices}){
  if(checked.get(indices)===points.length)return
  const n=points.length/3, parents=Int32Array.from({length:n},(_,i)=>i)
  if(!Number.isInteger(n)||n===0||indices.length%3)throw RangeError('Invalid skin buffers')
  const edges=new Map()
  function find(i){
    while(i!==parents[i])i=parents[i]=parents[parents[i]]
    return i
  }
  for(let i=0;i<indices.length;i+=3)for(let j=0;j<3;j++){
    const a=indices[i+j],b=indices[i+(j+1)%3]
    if(!Number.isInteger(a)||a<0||a>=n||a===b)throw RangeError('Invalid skin triangle')
    const id=Math.min(a,b)*n+Math.max(a,b), orientation=a<b?1:-1
    if(!edges.has(id))edges.set(id,orientation)
    else if(edges.get(id)===-orientation)edges.set(id,0)
    else throw RangeError('Non-manifold skin')
    parents[find(a)]=find(b)
  }
  for(const open of edges.values())if(open)throw RangeError('Open skin seam')
  for(let i=1;i<n;i++)if(find(i)!==find(0))throw RangeError('Disconnected skin')
  checked.set(indices,points.length)
}

const clamp=(x,a,b)=>Math.max(a,Math.min(x,b))
const ends={pelvis:'neck_01',neck_01:'Head'}
for(const s of ['l','r'])for(const [a,b] of [
  ['upperarm','lowerarm'],['lowerarm','hand'],['hand','middle_01'],
  ['thigh','calf'],['calf','foot'],['foot','ball']
])ends[a+'_'+s]=b+'_'+s

export function measureBody({points:p,indices,joints,weights,rig,eyes},landmarks,fat){
  // Tetrahedra with one common apex integrate the closed, oriented skin.
  let v=0,x=0,y=0,z=0,height=0,width=0
  for(let i=0;i<indices.length;i+=3){
    const a=indices[i]*3,b=indices[i+1]*3,c=indices[i+2]*3
    const d=p[a]*(p[b+1]*p[c+2]-p[b+2]*p[c+1])+p[a+1]*(p[b+2]*p[c]-p[b]*p[c+2])+p[a+2]*(p[b]*p[c+1]-p[b+1]*p[c])
    v+=d
    x+=d*(p[a]+p[b]+p[c])
    y+=d*(p[a+1]+p[b+1]+p[c+1])
    z+=d*(p[a+2]+p[b+2]+p[c+2])
  }
  const center=[x,y,z].map(sum=>sum/(4*v))
  const volume=v/6, mass=volume*(1000-40*fat)
  const segments={}
  for(const [id,target] of Object.entries(ends)){
    const from=landmarks[id],to=landmarks[target]
    const delta=to.map((val,i)=>val-from[i])
    const length=Math.hypot(...delta)
    segments[id]={from,to,target,length,axis:delta.map(d=>d/length),sum:0,n:0}
  }
  // Measure the unloaded footprint in bind space, independently for each side.
  for(let i=1;i<p.length;i+=3)height=Math.max(height,p[i])
  const soles={}
  for(const side of ['l','r']){
    const sign=side==='l'?1:-1
    let floor=Infinity,heel=Infinity,toe=-Infinity,left=Infinity,right=-Infinity
    for(let i=0;i<p.length;i+=3)if(sign*p[i]>0)floor=Math.min(floor,p[i+1])
    for(let i=0;i<p.length;i+=3){
      if(sign*p[i]<=0||p[i+1]>floor+.012*height)continue
      heel=Math.min(heel,p[i+2]);toe=Math.max(toe,p[i+2])
      left=Math.min(left,p[i]);right=Math.max(right,p[i])
    }
    soles[side]={floor,heel,toe,x:(left+right)/2,radius:(right-left)/2}
  }
  const owners=rig.map(([name])=>segments[name]??(name==='Head'?segments.neck_01:
    name.startsWith('spine')?segments.pelvis:null))
  for(let i=0,j=0;i<p.length;i+=3,j+=4){
    if(p[i+1]<landmarks.spine_03[1])width=Math.max(width,Math.abs(p[i]))
    for(let k=j;k<j+4;k++){
      const s=owners[joints[k]],w=weights[k]
      if(!s||w<=0)continue
      const dx=p[i]-s.from[0],dy=p[i+1]-s.from[1],dz=p[i+2]-s.from[2]
      const h=dx*s.axis[0]+dy*s.axis[1]+dz*s.axis[2]
      s.sum+=w*(dx*dx+dy*dy+dz*dz-h*h)
      s.n+=w
    }
  }
  let sum=0
  for(const [id,s] of Object.entries(segments)){
    s.radius=clamp(Math.sqrt(s.sum/s.n)*.91,.019,id==='pelvis'?.26:.15)
    s.mass=s.radius**2*(id==='neck_01'?height-s.from[1]:s.length)
    sum+=s.mass
    delete s.axis
    delete s.n
    delete s.sum
  }
  for(const s of Object.values(segments))s.mass*=mass/sum
  const radius=clamp(.148+.64*landmarks.upperarm_l[0]+.47*width,.28,.51)
  return {height,soles,eye:eyes[0][1],mass,volume,center,radius,segments,landmarks}
}

export function bodyFault({height,mass,center,eye,segments,landmarks,proportions,soles}){
  if(!(height>1.45&&height<2.15&&eye<height&&eye>height*.86&&
    mass>28&&mass<225&&Math.abs(center[0])<.04&&Math.abs(center[2])<.19&&
    center[1]>height*.43&&center[1]<height*.68))return 'mass or balance'
  for(const [id,s] of Object.entries(segments)){
    if(!(s.mass>.01&&s.length>.045&&s.radius>0&&s.radius<s.length*1.7))return id
  }
  if(soles)for(const side of ['l','r']){
    const pad=soles[side]
    if(!(pad.radius>=.003&&pad.radius<=.5&&pad.toe-pad.heel>=.006&&pad.toe-pad.heel<=1))return 'sole'
  }
  // Opposing long bones must retain clearance in the reference pose.
  for(const id of ['thigh','calf','foot']){
    if(segments[id+'_l'].radius>landmarks[id+'_l'][0]*1.05)return 'leg clearance'
  }
  return proportions ? proportionFault(proportions) : null
}
