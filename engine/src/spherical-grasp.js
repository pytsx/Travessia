import * as T from 'three'

// Presentation-only contact proxy in the actual wrist frame, not a world
// collider or rigid body. The same center/radius can anchor a held visual.
// The solver uses actual bone lengths and bounded phalanx capsules to keep
// the posed finger surface from interpenetrating the proxy.
const names=['index','middle','ring','pinky','thumb'],v=()=>new T.Vector3(),q=()=>new T.Quaternion()
const X=new T.Vector3(1,0,0),Y=new T.Vector3(0,1,0),Z=new T.Vector3(0,0,1)
const profiles=new WeakSet()
export function defineSphericalGrasp({center,radius,chargeCenter=center,chargeRadius=radius}){
 const vector=a=>Array.isArray(a)&&a.length===3&&a.every(x=>Number.isFinite(x)&&Math.abs(x)<=.3)
 if(!vector(center)||!vector(chargeCenter)||![radius,chargeRadius].every(r=>Number.isFinite(r)&&r>=.025&&r<=.085)||chargeRadius<radius)throw RangeError('Invalid hand sphere proxy')
 const result=Object.freeze({center:Object.freeze([...center]),radius,chargeCenter:Object.freeze([...chargeCenter]),chargeRadius})
 profiles.add(result);return result
}
export const isSphericalGrasp=value=>profiles.has(value)
export function sphericalGraspSample(profile,side,charge,out){
 if(!profiles.has(profile)||!['l','r'].includes(side)||!Number.isFinite(charge)||!out?.isVector3)throw TypeError('Invalid sphere grasp sample')
 const t=T.MathUtils.clamp(charge,0,1)
 out.set(T.MathUtils.lerp(profile.center[0],profile.chargeCenter[0],t),T.MathUtils.lerp(profile.center[1],profile.chargeCenter[1],t),T.MathUtils.lerp(profile.center[2],profile.chargeCenter[2],t))
 if(side==='l')out.x*=-1
 return T.MathUtils.lerp(profile.radius,profile.chargeRadius,t)
}
const clamp=T.MathUtils.clamp
const pointSegment=(p,a,b)=>{
 const x=b.x-a.x,y=b.y-a.y,z=b.z-a.z,px=p.x-a.x,py=p.y-a.y,pz=p.z-a.z
 const t=clamp((px*x+py*y+pz*z)/Math.max(1e-12,x*x+y*y+z*z),0,1)
 return Math.hypot(px-t*x,py-t*y,pz-t*z)
}
// Robust closest finite segments (including degenerate end cases).
function segmentDistance(a,b,c,d){
 const x=b.x-a.x,y=b.y-a.y,z=b.z-a.z,X=d.x-c.x,Y=d.y-c.y,Z=d.z-c.z,rx=a.x-c.x,ry=a.y-c.y,rz=a.z-c.z
 const A=x*x+y*y+z*z,B=x*X+y*Y+z*Z,C=X*X+Y*Y+Z*Z,D=x*rx+y*ry+z*rz,E=X*rx+Y*ry+Z*rz
 const den=A*C-B*B
 let s=den>1e-12?clamp((B*E-C*D)/den,0,1):0,t=clamp((B*s+E)/Math.max(C,1e-12),0,1)
 s=clamp((B*t-D)/Math.max(A,1e-12),0,1);t=clamp((B*s+E)/Math.max(C,1e-12),0,1)
 return Math.hypot(rx+s*x-t*X,ry+s*y-t*Y,rz+s*z-t*Z)
}
function digitChain(bones,side,name,restByName){
 const chain=[1,2,3].map(j=>bones[name+'_0'+j+'_'+side])
 if(chain.some(b=>!b?.isBone))throw Error('Missing sphere grasp phalanx '+name)
 const tip=chain[2].children.find(b=>b.isBone&&b.name.includes('_04_'))
 if(!tip)throw Error('Missing sphere grasp tip '+name)
 const lengths=[chain[1].position.length(),chain[2].position.length(),tip.position.length()]
 return {name,chain,positions:[...chain.map(b=>b.position.clone()),tip.position.clone()],rest:chain.map(b=>(restByName?.get(b.name)??b.quaternion).clone()),radii:lengths.map(l=>clamp(l*.27,.0055,.010))}
}
function forward(digit,angles,side){
 const {positions,rest,radii,name}=digit,thumb=name==='thumb',qs=[],points=[positions[0].clone()]
 let orientation=q(),at=points[0].clone()
 for(let i=0;i<3;i++){
  const joint=rest[i].clone()
  if(i===0){
   joint.multiply(q().setFromAxisAngle(Z,angles[3]*(side==='r'?1:-1)))
   if(thumb)joint.multiply(q().setFromAxisAngle(Y,angles[4]*(side==='r'?1:-1)))
  }
  joint.multiply(q().setFromAxisAngle(X,angles[i]));qs.push(joint)
  orientation.multiply(joint);at=at.clone().add(positions[i+1].clone().applyQuaternion(orientation));points.push(at)
 }
 return {qs,points,radii,name,angles:[...angles]}
}
const targets={index:[.16,.80,.56],middle:[.12,.98,.17],ring:[.12,.95,-.28],pinky:[.23,.69,-.68],thumb:[.15,-.53,.84]}
function assess(pose,center,radius,others,target){
 let penetration=0,crossing=0,minGap=Infinity,penalty=0
 for(let i=0;i<3;i++){
  const gap=pointSegment(center,pose.points[i],pose.points[i+1])-radius-pose.radii[i]
  minGap=Math.min(minGap,gap);penetration=Math.max(penetration,-gap);penalty+=Math.max(0,.0016-gap)**2
  for(const prior of others)for(let j=0;j<3;j++){
   const cross=pose.radii[i]+prior.radii[j]-segmentDistance(pose.points[i],pose.points[i+1],prior.points[j],prior.points[j+1])
   crossing=Math.max(crossing,cross);penalty+=Math.max(0,cross+.0005)**2*1.4
  }
 }
 const tip=pose.points[3],tipGap=tip.distanceTo(center)-radius-pose.radii[2]
 const contact=tip.distanceTo(target),angles=pose.angles
 // A hard collision constraint is represented by a very steep penalty.
 // Reach/contact is secondary and cannot justify an intersecting finger.
 // A weak nominal curl regularizer avoids extreme incidental solutions.
 const nominal=pose.name==='thumb'?[.22,.45,.35,0,0]:[.62,.78,.48,0,0]
 const regular=angles.reduce((n,a,i)=>n+(a-nominal[i])**2,0)
 const score=penalty*8000+tipGap**2*18+contact**2*8+regular*.00007
 return {score,penetration,crossing,minGap,tipGap}
}
function solveDigit(digit,side,center,radius,others,previous){
 const thumb=digit.name==='thumb',direction=new T.Vector3(...targets[digit.name]);if(side==='l')direction.x*=-1
 // Across-finger ordering derives from actual lateral base and target
 // direction, keeping thumb on the opposite hemisphere.
 const target=center.clone().addScaledVector(direction.normalize(),radius+digit.radii[2]+.002)
 const low=thumb?[-.42,0,0,-.70,-.75]:[0,0,0,-.38,0],high=thumb?[.65,1.12,1.0,.70,.75]:[1.24,1.43,1.08,.38,0]
 const starts=thumb?[[.12,.40,.26,0,0],[.25,.45,.25,-.3,.35],[.0,.25,.15,.3,-.35]]:[[.65,.75,.45,0,0],[.9,.55,.2,0,0],[.4,1.05,.70,0,0]]
 if(previous)starts.splice(0,starts.length,previous.angles)
 let best=null
 const check=angles=>{const pose=forward(digit,angles,side),metric=assess(pose,center,radius,others,target);if(previous)metric.score+=angles.reduce((s,a,i)=>s+(a-previous.angles[i])**2,0)*.0015;return {...pose,...metric}}
 for(const start of starts){
  let a=[...start],current=check(a)
  for(const step of (previous?[.12,.07,.035,.018,.009,.0045]:[.26,.16,.09,.045,.022,.011,.0055])){
   for(let sweep=0;sweep<3;sweep++){
    let improved=false
    for(let j=0;j<a.length;j++)for(const sign of [-1,1]){
     const b=[...a];b[j]=clamp(b[j]+sign*step,low[j],high[j]);if(b[j]===a[j])continue
     const next=check(b)
     if(next.score<current.score-1e-12){a=b;current=next;improved=true}
    }
    if(!improved)break
   }
  }
  if(!best||current.score<best.score)best=current
 }
 return best
}
export function sphericalGraspSolver(bones,side,profile,restByName){
 if(!profiles.has(profile)||!['l','r'].includes(side))throw TypeError('Invalid sphere grasp solver')
 const chains=names.map(name=>digitChain(bones,side,name,restByName)),center=v()
 // Capture real rest transforms only once, at rig construction. Solve once
 // at five bounded charge knots, warm-starting each from the previous
 // solution for a continuous grasp, not per render frame.
 function solve(charge,previous){
  const radius=sphericalGraspSample(profile,side,charge,center),poses=[]
  for(let i=0;i<chains.length;i++)poses.push(solveDigit(chains[i],side,center,radius,poses,previous?.poses[i]))
  return {center:center.clone(),radius,poses}
 }
 const knots=[];for(const t of [0,.25,.5,.75,1])knots.push(solve(t,knots.at(-1)))
 const ready=knots[0],charged=knots.at(-1)
 const endpointsValid=knots.every(s=>s.poses.every(p=>p.penetration<=.00002&&p.crossing<=.00002&&Math.abs(p.tipGap)<=.005))
 function interval(charge){const t=clamp(charge,0,1)*(knots.length-1),i=Math.min(knots.length-2,Math.floor(t));return [knots[i],knots[i+1],t-i]}
 function receipt(charge=0,gain=1){
  const r=sphericalGraspSample(profile,side,charge,center)*Math.sqrt(clamp(gain,0,1)),poses=[]
  for(let i=0;i<chains.length;i++){
   const [k0,k1,t]=interval(charge),a=k0.poses[i],b=k1.poses[i],angles=a.angles.map((x,j)=>T.MathUtils.lerp(x,b.angles[j],t)*gain)
   const pose=forward(chains[i],angles,side);poses.push({...pose,...assess(pose,center,r,poses,pose.points[3])})
  }
  return {center:center.toArray(),radius:r,poses:poses.map(p=>({name:p.name,angles:p.angles,points:p.points.map(x=>x.toArray()),radii:p.radii,penetration:p.penetration,crossing:p.crossing,tipGap:p.tipGap}))}
 }
 const turn=q()
 function quaternion(name,index,charge,out){
   const [k0,k1,t]=interval(charge),i=names.indexOf(name),a=k0.poses[i].angles,b=k1.poses[i].angles
   const value=j=>T.MathUtils.lerp(a[j],b[j],t)
   out.copy(chains[i].rest[index])
   if(index===0){
    out.multiply(turn.setFromAxisAngle(Z,value(3)*(side==='r'?1:-1)))
    if(name==='thumb')out.multiply(turn.setFromAxisAngle(Y,value(4)*(side==='r'?1:-1)))
   }
   return out.multiply(turn.setFromAxisAngle(X,value(index)))
 }
 const current=chains.map(d=>d.chain.map(()=>q())),target=chains.map(d=>d.chain.map(()=>q())),trial=chains.map(d=>d.chain.map(()=>q()))
 const contactPoints=chains.map(()=>Array.from({length:4},v)),orientation=q(),segment=v()
 function check(rotations,radius){
  for(let i=0;i<chains.length;i++){const d=chains[i],p=contactPoints[i];p[0].copy(d.positions[0]);orientation.identity();for(let j=0;j<3;j++){orientation.multiply(rotations[i][j]);p[j+1].copy(p[j]).add(segment.copy(d.positions[j+1]).applyQuaternion(orientation))}}
  let penetration=0,crossing=0,tipGap=0
  for(let i=0;i<chains.length;i++)for(let j=0;j<3;j++){
   const a=chains[i],p=contactPoints[i]
   penetration=Math.max(penetration,radius+a.radii[j]-pointSegment(center,p[j],p[j+1]))
   if(j===2)tipGap=Math.max(tipGap,Math.abs(p[3].distanceTo(center)-radius-a.radii[j]))
   for(let k=0;k<i;k++)for(let l=0;l<3;l++){
    const b=chains[k],other=contactPoints[k];crossing=Math.max(crossing,a.radii[j]+b.radii[l]-segmentDistance(p[j],p[j+1],other[l],other[l+1]))
   }
  }
  return {penetration,crossing,tipGap}
 }
 function enforce(charge,gain){
  if(!(gain>0))return {penetration:0,crossing:0,adjusted:false}
  if(!endpointsValid)return {penetration:0,crossing:0,adjusted:false,unresolved:true}
  const radius=sphericalGraspSample(profile,side,charge,center)*Math.sqrt(clamp(gain,0,1))
  for(let i=0;i<chains.length;i++)for(let j=0;j<3;j++)current[i][j].copy(chains[i].chain[j].quaternion)
  const initial=check(current,radius)
  // Only project poses that penetrate/cross or lose full-gain contact.
  // The ordinary blended ready gesture is unchanged when admissible.
  const valid=m=>m.penetration<=.00002&&m.crossing<=.00002&&(gain<.995||m.tipGap<=.005)
  if(valid(initial))return {...initial,adjusted:false}
  for(let i=0;i<chains.length;i++)for(let j=0;j<3;j++)quaternion(chains[i].name,j,charge,target[i][j])
  const end=check(target,radius)
  if(!valid(end))return {...initial,adjusted:false,unresolved:true}
  // Maintain a valid upper endpoint throughout the search; this does not
  // assume that intermediate contacts are strictly monotone.
  let low=0,high=1
  const sample=t=>{for(let i=0;i<chains.length;i++)for(let j=0;j<3;j++)trial[i][j].copy(current[i][j]).slerp(target[i][j],t);return check(trial,radius)}
  for(let k=0;k<12;k++){const t=(low+high)*.5;if(valid(sample(t)))high=t;else low=t}
  const result=sample(high)
  for(let i=0;i<chains.length;i++)for(let j=0;j<3;j++)chains[i].chain[j].quaternion.copy(trial[i][j])
  return {...result,adjusted:true}
 }
 function measure(charge,gain){const radius=sphericalGraspSample(profile,side,charge,center)*Math.sqrt(clamp(gain,0,1));for(let i=0;i<chains.length;i++)for(let j=0;j<3;j++)current[i][j].copy(chains[i].chain[j].quaternion);return check(current,radius)}
 return {ready,charged,receipt,quaternion,enforce,measure}
}
