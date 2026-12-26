// A camera-independent authored contact envelope. A game can calibrate the
// sweep with its measured world animation, retaining its authored reach.
import { castDisc } from './contacts.js'
import { angle, dist, turn } from './physics.js'
const finite = Number.isFinite
export function validateStrikeEnvelope(spec) {
  const {duration,reach,halfAngle,curve}=spec??{}
  if (![duration,reach,halfAngle].every(v=>finite(v)&&v>0) || halfAngle>Math.PI ||
    !Array.isArray(curve)||curve.length<2 ||
    curve.some(p=>!Array.isArray(p)||p.length!==2||!p.every(finite)||p[0]<0||p[0]>1) ||
    Math.sign(curve[0][1])*Math.sign(curve.at(-1)[1])!==-1) throw new TypeError('Invalid strike envelope')
  const direction=Math.sign(curve.at(-1)[1]-curve[0][1])
  if(curve.some((p,i)=>i>0&&(p[0]<=curve[i-1][0]||(p[1]-curve[i-1][1])*direction<=0)))
    throw new TypeError('Invalid strike direction')
  return spec
}
function heading(curve, phase, halfAngle) {
  let i=1
  while(i<curve.length-1&&curve[i][0]<phase)i++
  const [a,x]=curve[i-1],[b,y]=curve[i]
  const v=x+(y-x)*Math.max(0,Math.min(1,(phase-a)/(b-a)))
  return v*halfAngle/(v>=0?Math.max(curve[0][1],curve.at(-1)[1]):-Math.min(curve[0][1],curve.at(-1)[1]))
}
export function strikeWindow(spec) {
  validateStrikeEnvelope(spec)
  return [spec.duration*spec.curve[0][0], spec.duration*spec.curve.at(-1)[0]]
}
export function beginStrike(envelope, start) {
  const spec=validateStrikeEnvelope(structuredClone(envelope))
  if (!finite(start)||start<0)throw new TypeError('Invalid strike clock')
  const [open,close]=strikeWindow(spec),seen=new WeakSet()
  let previous=0,cancelled=false
  return {
    cancel(){cancelled=true},
    advance(now,source,targets,visible,contact) {
      if(!finite(now)||now<start+previous-1e-9)throw new RangeError('Strike time reversed')
      if(![source.x,source.z,source.yaw].every(finite))throw new TypeError('Invalid strike pose')
      const elapsed=now-start
      if(cancelled||previous>=close)return false
      const lo=Math.max(open,previous),hi=Math.min(close,elapsed)
      previous=elapsed
      if(hi+1e-9<lo)return true
      const a=heading(spec.curve,lo/spec.duration,spec.halfAngle),b=heading(spec.curve,hi/spec.duration,spec.halfAngle)
      for(const entry of targets){
        const target=entry.body??entry
        if(seen.has(target))continue
        const radius=entry.radius??target.r??0,d=dist(source,target)
        if(!finite(d)||!finite(radius)||radius<0||d>=spec.reach+radius)continue
        const relative=turn(source.yaw,angle(source,target))
        // Preserve the authored center cone, with target radius extending
        // radial reach as before. Coincident bodies are inside every sector.
        if(d>1e-5&&(relative<Math.min(a,b)-1e-9||relative>Math.max(a,b)+1e-9))continue
        if(!visible(target,entry))continue
        seen.add(target)
        contact(target,start+hi,entry)
      }
      return elapsed<close
    }
  }
}

// Experimental strict geometry path for a sampled *world* blade. At each
// axial sample sweep a small disc with a target's vertical slab; this is a
// bounded discrete approximation, not a continuous triangle/mesh solver.
// Callers may use contact positions for native scenery tests. Never feed
// a camera-local cosmetic blade or install this as an implicit game rule.
export function strictBladeContacts(previous,current,targets,{radius=.04,slab,visible=()=>true}={}){
  const valid=p=>p&&[p.x,p.y,p.z].every(finite)
  if(![previous?.base,previous?.tip,current?.base,current?.tip].every(valid)||
      !finite(radius)||radius<=0||typeof slab!=='function')throw new TypeError('Invalid blade sample')
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)
  const length=Math.max(distance(previous.base,previous.tip),distance(current.base,current.tip))
  const count=Math.max(1,Math.ceil(length/(2*radius)))
  if(count>128)throw new RangeError('Blade sample budget exceeded')
  const lerp=(a,b,t)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:a.z+(b.z-a.z)*t})
  const hits=[]
  for(const body of targets){
    if(!body||![body.x,body.z,body.r].every(finite)||body.r<0)throw new TypeError('Invalid hurtbox')
    const bounds=slab(body)
    if(!bounds)continue
    if(![bounds.min,bounds.max].every(finite)||bounds.min>bounds.max)throw new TypeError('Invalid hurtbox slab')
    let first=null
    for(let j=0;j<=count;j++){
      const a=lerp(previous.base,previous.tip,j/count),b=lerp(current.base,current.tip,j/count)
      const hit=castDisc(a,b,[body],radius,()=>({min:bounds.min-radius,max:bounds.max+radius}))
      if(hit&&(!first||hit.fraction<first.fraction)&&visible(hit,a,b))first=hit
    }
    if(first)hits.push(first)
  }
  return hits.sort((a,b)=>a.fraction-b.fraction)
}
