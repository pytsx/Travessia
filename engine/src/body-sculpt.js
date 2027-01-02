// Strokes live in metres on the neutral skin. Neither an animation frame nor
// a camera transform is saved. The same field drives preview, game and cloth.
export const strokeLimit=96
const triple=a=>Array.isArray(a)&&a.length===3&&Array.from(a).every(Number.isFinite)
const ramp=(x,a,b)=>{
  const t=Math.min(1,Math.max(0,(x-a)/(b-a)))
  return t*t*(3-2*t)
}
export function sculptStrokes(input){
  if(!Array.isArray(input)||input.length>strokeLimit)throw RangeError('Invalid sculpt history')
  return Object.freeze(Array.from(input,s=>{
    if(!s||Object.getPrototypeOf(s)!==Object.prototype||
        Object.keys(s).some(k=>!['at','radius','delta','mirror','erase'].includes(k))||
        !triple(s.at)||Math.abs(s.at[0])>1||s.at[1]<-.02||s.at[1]>1.9||Math.abs(s.at[2])>.3||
        !Number.isFinite(s.radius)||s.radius<.006||s.radius>.16||typeof s.mirror!=='boolean'||
        !triple(s.delta)||Math.hypot(...s.delta)>s.radius*.26||
        s.erase!==undefined&&(!Number.isFinite(s.erase)||s.erase<0||s.erase>1))
      throw RangeError('Invalid sculpt stroke')
    return Object.freeze({at:Object.freeze([...s.at]),radius:s.radius,delta:Object.freeze([...s.delta]),
      mirror:s.mirror,erase:s.erase??0})
  }))
}

// Cubic in squared distance, with zero slope at the brush boundary. Overlap
// across the centreline never doubles the effect of a symmetric stroke.
function influence(dx,d2,r2){
  const v=1-(dx*dx+d2)/r2
  return v>0?v*v*v:0
}
export function brushWeight(x,y,z,s,eye,side){
  const dy=y-s.at[1],dz=z-s.at[2],d2=dy*dy+dz*dz,r2=s.radius*s.radius
  if(d2>=r2)return 0
  const a=influence(x-s.at[0],d2,r2),b=s.mirror?influence(x+s.at[0],d2,r2):0
  if(a+b===0)return 0
  const u=Math.abs(x)
  // Preserve the corneal opening, brow attachment, scalp and floor contact.
  const socket=z>.035 && y>1.61 ? 1-ramp(Math.hypot(u-.032,(y-eye)*1.25),.015,.027):0
  const brow=y>eye && z>.03 ? (1-ramp(Math.abs(y-eye-.014),.006,.019))*(1-ramp(u,.052,.07)):0
  const mask=ramp(y,.003,.023)*(1-ramp(y,eye+.042,eye+.105))*(1-Math.max(socket,brow))
  if(side)side.x=(a-b)/(a+b)
  return (a+b-a*b)*mask
}
const side={x:0}
function apply(out,i,x,y,z,s,eye,gain=1){
  const f=brushWeight(x,y,z,s,eye,side)
  if(!f)return
  const head=ramp(y,1.57,1.62),neck=ramp(y,1.46,1.53)*(1-head)
  const foot=1-ramp(y,.045,.16),finger=ramp(Math.abs(x),.661,.803)
  const limit=.032-.020*head-.027*neck-.027*foot-.027*finger
  const keep=1-f*(s.erase??0)
  const dx=out[i]*keep+s.delta[0]*f*side.x
  const up=out[i+1]*keep+s.delta[1]*f
  const front=out[i+2]*keep+s.delta[2]*f
  const scale=Math.min(1,Math.max(.002,limit)/Math.max(1e-10,Math.hypot(dx,up,front)))
  out[i]+=(dx*scale-out[i])*gain
  out[i+1]+=(up*scale-out[i+1])*gain
  out[i+2]+=(front*scale-out[i+2])*gain
}

export function sculptOffset(strokes,x,y,z,eye,gains){
  const out=[0,0,0]
  for(let k=0;k<strokes.length;k++)apply(out,0,x,y,z,strokes[k],eye,gains?.[k])
  return out
}

// A displacement cap alone still permits a spike when a tiny brush is
// applied repeatedly. Bound the change across each affected mesh edge
// relative to its unsmoothed length. Solve for the largest safe fraction
// of this stroke. Previous strokes and distant features remain unchanged.
function safeFraction(points,indices,previous,next,priorGain){
  let gain=1
  for(let k=0;k<indices.length;k++){
    const a=3*indices[k],b=3*indices[k+(k%3===2?-2:1)]
    const x=previous[a]-previous[b],y=previous[a+1]-previous[b+1],z=previous[a+2]-previous[b+2]
    const dx=next[a]-next[b]-x,dy=next[a+1]-next[b+1]-y,dz=next[a+2]-next[b+2]-z
    const d=dx*dx+dy*dy+dz*dz
    if(d<1e-18)continue
    const u=points[a]-points[b]-priorGain*x
    const v=points[a+1]-points[b+1]-priorGain*y
    const w=points[a+2]-points[b+2]-priorGain*z
    const budget=.76**2*(u*u+v*v+w*w)
    const dot=x*dx+y*dy+z*dz
    const remaining=Math.max(0,budget-x*x-y*y-z*z)
    if(gain*(gain*d+2*dot)>remaining)
      gain=Math.max(0,(Math.sqrt(dot*dot+d*remaining)-dot)/d)
  }
  return gain
}

function affected(pattern,at,radius,mirror){
  const ids=[],x=mirror?Math.abs(at[0]):at[0]
  for(let i=0;i<pattern.length;i+=3){
    const dx=(mirror?Math.abs(pattern[i]):pattern[i])-x
    if(dx*dx+(pattern[i+1]-at[1])**2+(pattern[i+2]-at[2])**2<radius**2)ids.push(i)
  }
  return ids
}
function propose(base,points,old,next,ids,stroke,priorGain){
  const pattern=base.points
  next.set(old)
  for(const i of ids)apply(next,i,pattern[i],pattern[i+1],pattern[i+2],stroke,base.eyes[0][1])
  return safeFraction(points,base.indices,old,next,priorGain)
}

export function sculptSkin(base,points,strokes,gain){
  const offsets=new Float32Array(points.length),next=new Float32Array(points.length)
  const gains=[]
  for(const s of strokes){
    const ids=affected(base.points,s.at,s.radius,s.mirror)
    const f=propose(base,points,offsets,next,ids,s,0)
    gains.push(f)
    for(const i of ids)for(let k=i;k<i+3;k++)offsets[k]+=(next[k]-offsets[k])*f
  }
  for(let i=0;i<points.length;i++)points[i]+=offsets[i]*gain
  return {offsets,gains}
}

// Re-evaluate from the drag's initial state, independent of event count.
export function sculptPatch(source,at,radius,mirror){
  const {pattern,points,reference,sculptGain=1}=source
  const ids=affected(pattern,at,radius,mirror)
  const offsets=source.offsets??new Float32Array(points.length)
  const changes=new Float32Array(points.length)
  return (target,stroke)=>{
    const f=propose(reference,points,offsets,changes,ids,stroke,sculptGain)
    let changed=false
    for(const i of ids)for(let j=i;j<i+3;j++){
      const delta=(changes[j]-offsets[j])*f
      if(Math.abs(delta)>1e-6)changed=true
      target[j]=points[j]+delta*sculptGain
    }
    return changed
  }
}
