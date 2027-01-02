// Bounded, read-only swept tool geometry. The host supplies actual world poses,
// a marker window in fixed simulation time and a native first-contact query.
// No damage, animation clock, movement or game-specific rule lives here.
import R from '@dimforge/rapier3d-compat'

const finite=Number.isFinite
const validPoint=p=>p&&[p.x,p.y,p.z].every(finite)
const validId=id=>typeof id==='string'||Number.isSafeInteger(id)
const validPose=p=>validPoint(p?.base)&&validPoint(p?.tip)
const copy=p=>({x:p.x,y:p.y,z:p.z})
const poseCopy=p=>({base:copy(p.base),tip:copy(p.tip)})
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)
const lerp=(a,b,t)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:a.z+(b.z-a.z)*t})
const poseAt=(a,b,t)=>({base:lerp(a.base,b.base,t),tip:lerp(a.tip,b.tip,t)})
const IDENTITY={x:0,y:0,z:0,w:1},STOP={x:0,y:0,z:0}
const validRadius=r=>finite(r)&&r>=.01&&r<=.5

// Samples spaced no farther than the tool radius, then sweep each sphere in
// the authoritative native solver. This is a bounded fixed-step approximation
// of the actual world tool, not a continuous rotating mesh or a new physics
// scene. Earliest obstruction stops the whole stroke; ties favor obstruction.
export function sweptToolContacts(previous,current,query,{radius=.04}={}){
  if(!validPose(previous)||!validPose(current)||!validRadius(radius)||typeof query!=='function')
    throw new TypeError('Invalid swept tool')
  const length=Math.max(distance(previous.base,previous.tip),distance(current.base,current.tip))
  const count=Math.max(1,Math.ceil(length/radius))
  if(count>128)throw new RangeError('Swept tool sample budget')
  const contacts=new Map()
  let obstruction=null
  for(let j=0;j<=count;j++){
    const from=lerp(previous.base,previous.tip,j/count),to=lerp(current.base,current.tip,j/count)
    const hit=query(from,to,radius)
    if(!hit)continue
    if(!finite(hit.fraction)||hit.fraction<0||hit.fraction>1||typeof hit.blocking!=='boolean'||
      (!hit.blocking&&!validId(hit.id))||(hit.id!=null&&!validId(hit.id))||
      hit.contactPoint!=null&&!validPoint(hit.contactPoint)||hit.contactNormal!=null&&(hit.contactPoint==null||!validPoint(hit.contactNormal)||Math.abs(Math.hypot(hit.contactNormal.x,hit.contactNormal.y,hit.contactNormal.z)-1)>1e-3))throw new TypeError('Invalid native tool contact')
    // Rapier TOI gives sampled sphere centre; label it accurately (not a mesh
    // surface witness) for debugging and accepted-contact adapters.
    const length=distance(from,to),witness=hit.contactPoint&&hit.fraction>1e-7&&length>1e-7,center=lerp(from,to,hit.fraction)
    if(witness&&Math.abs(distance(center,hit.contactPoint)-radius)>Math.max(.001,radius*.025))
      throw new TypeError('Invalid native tool witness radius')
    const event=Object.freeze({id:hit.id??null,fraction:hit.fraction,blocking:hit.blocking,
      point:Object.freeze(center),pointKind:'sweep-center',sample:j/count,
      ...(witness?{contactPoint:Object.freeze(copy(hit.contactPoint)),
        ...(hit.contactNormal?{contactNormal:Object.freeze(copy(hit.contactNormal))}:{}),
        direction:Object.freeze({x:(to.x-from.x)/length,y:(to.y-from.y)/length,z:(to.z-from.z)/length})}:{})})
    if(event.blocking){if(!obstruction||event.fraction<obstruction.fraction)obstruction=event}
    else if(!contacts.has(event.id)||event.fraction<contacts.get(event.id).fraction)contacts.set(event.id,event)
  }
  const accepted=[...contacts.values()].filter(c=>!obstruction||c.fraction<obstruction.fraction-1e-7)
    .sort((a,b)=>a.fraction-b.fraction)
  return Object.freeze({contacts:Object.freeze(accepted),obstruction})
}

// Clip every sampled interval to the exact authored active marker window.
// One target identity per action, never after cancellation or obstruction.
export function beginToolSweep({window,radius=.04}={},start,initialPose){
  if(!Array.isArray(window)||window.length!==2||!window.every(finite)||
    window[0]<0||window[1]<=window[0]||window[1]>60||!validRadius(radius)||
    !finite(start)||start<0||!validPose(initialPose))throw new TypeError('Invalid tool marker window')
  const [open,close]=window,seen=new Set()
  let previous=poseCopy(initialPose),elapsed=0,closed=false
  return {
    cancel(){closed=true},
    translate(offset){
      if(!validPoint(offset))throw new TypeError('Invalid tool origin offset')
      if(closed)return
      for(const point of [previous.base,previous.tip]){point.x+=offset.x;point.y+=offset.y;point.z+=offset.z}
    },
    advance(now,pose,query){
      if(!finite(now)||now<start+elapsed-1e-9||!validPose(pose)||typeof query!=='function')
        throw new TypeError('Invalid tool sample clock')
      if(closed)return {active:false,contacts:[],obstruction:null}
      const next=now-start,lo=Math.max(open,elapsed),hi=Math.min(close,next)
      let result={contacts:[],obstruction:null}
      if(hi>=lo&&next>elapsed){
        const duration=next-elapsed,a=poseAt(previous,pose,(lo-elapsed)/duration),b=poseAt(previous,pose,(hi-elapsed)/duration)
        const native=sweptToolContacts(a,b,query,{radius})
        const eventTime=e=>Object.freeze({...e,at:start+lo+(hi-lo)*e.fraction})
        result={contacts:native.contacts.filter(e=>!seen.has(e.id)).map(e=>{seen.add(e.id);return eventTime(e)}),
          obstruction:native.obstruction?eventTime(native.obstruction):null}
        if(result.obstruction)closed=true
      }
      previous=poseCopy(pose);elapsed=next
      if(next>=close)closed=true
      return {...result,active:!closed}
    },
  }
}

// Native cylinder hurtbox queries for hosts whose logical actors are not
// registered in the scenery world. Uses the same initialized Rapier/WASM
// shape operations; no extra world, body, transform or integrator.
export function cylinderToolQuery(targets,occlusion=()=>null,{recoverRim=false}={}){
  if(!Array.isArray(targets)||targets.length>120||typeof occlusion!=='function')
    throw new TypeError('Invalid tool target registry')
  const ids=new Set(),entries=targets.map(t=>{
    if(!validId(t?.id)||ids.has(t.id)||![t.x,t.z,t.min,t.max,t.r].every(finite)||t.max<=t.min||t.r<=0)
      throw new TypeError('Invalid tool hurtbox')
    ids.add(t.id)
    return {id:t.id,shape:new R.Cylinder((t.max-t.min)/2,t.r),position:{x:t.x,y:(t.min+t.max)/2,z:t.z}}
  })
  return (from,to,radius)=>{
    if(!validPoint(from)||!validPoint(to)||!validRadius(radius))throw new TypeError('Invalid tool sample')
    const velocity={x:to.x-from.x,y:to.y-from.y,z:to.z-from.z},sphere=new R.Ball(radius)
    let first=occlusion(from,to,radius)
    for(const entry of entries){
      const hit=sphere.castShape(from,IDENTITY,velocity,entry.shape,entry.position,IDENTITY,STOP,0,1,true)
      if(hit&&(!first||hit.time_of_impact<first.fraction-1e-7)){
        // Rapier Shape.castShape witnesses are local to shape 2 (cylinder).
        // This authored cylinder has identity rotation. Start-overlap is
        // never advertised as a material impact surface witness.
        const p=hit.witness2,center=lerp(from,to,hit.time_of_impact),tolerance=Math.max(.001,radius*.025)
        const validSurface=(point,normal)=>validPoint(point)&&validPoint(normal)&&Math.abs(Math.hypot(normal.x,normal.y,normal.z)-1)<=1e-3&&
          Math.abs(distance(center,point)-radius)<=tolerance
        let contactPoint=validPoint(p)?{x:p.x+entry.position.x,y:p.y+entry.position.y,z:p.z+entry.position.z}:null,n=hit.normal2
        let witness=hit.time_of_impact>1e-7&&validSurface(contactPoint,n)
        // At a cylinder rim the cast can return an inaccurate witness. Ask
        // Rapier for the world-space surface at the same TOI, preserving
        // ordering, the radius tolerance and the start-overlap exclusion.
        if(recoverRim&&!witness&&hit.time_of_impact>1e-7){
          const contact=entry.shape.contactShape(entry.position,IDENTITY,sphere,center,IDENTITY,tolerance)
          if(contact&&Math.abs(contact.distance)<=tolerance&&validSurface(contact.point1,contact.normal1)){
            contactPoint=contact.point1;n=contact.normal1;witness=true
          }
        }
        first={id:entry.id,fraction:hit.time_of_impact,blocking:false,
          ...(witness?{contactPoint,contactNormal:copy(n)}:{})}
      }
    }
    return first
  }
}
