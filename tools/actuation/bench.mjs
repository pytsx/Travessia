import R from '@dimforge/rapier3d-compat'
import { Quaternion,Vector3 } from 'three'
import { sphericalDrives,driveAxis } from '../../engine/src/articulation/motors.js'
import { coordinate,recruit } from '../../engine/src/articulation/recruitment.js'

const v=(x=0,y=0,z=0)=>new Vector3(x,y,z),q=()=>new Quaternion()
const x=v(1),y=v(0,1),z=v(0,0,1)
const V=a=>v().copy(a),rot=b=>q().copy(b.rotation())
const twist=(a,u)=>2*Math.atan2((a.w<0?-1:1)*(a.x*u.x+a.y*u.y+a.z*u.z),Math.abs(a.w))
const dt=1/60
export const cases=['pulse','inverted','mixed','stop','damping','contact','release']

// Both dynamic centres coincide with the pivot. The base has no external
// contact, gravity, drag or translation moment. Its angular momentum change
// gives the joint impulse even when the other arm hits the frictionless floor.
// The motor cannot be separated from a hard stop at a limit.
export function bench(kind,mode,trial,scale=1){
  const w=new R.World(v())
  w.timestep=dt
  w.numSolverIterations=8
  const ball=kind==='ball',contact=trial==='contact'
  const basis=q().setFromAxisAngle(y,.71).multiply(q().setFromAxisAngle(x,contact?0:.48))
    .multiply(q().setFromAxisAngle(z,contact?0:-.36))
  const m0=.105*scale,m1=.042*scale,I=1/(1/m0+1/m1)
  const height=.17,r=.036,length=.42
  function add(i){
    return w.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(0,height,0).setRotation(basis)
      .setCanSleep(false).setAdditionalMassProperties(1,v(),v(i,i,i),q()))
  }
  const a=add(m0),b=add(m1)
  let toe,ground
  if(contact){
    toe=w.createCollider(R.ColliderDesc.ball(r).setTranslation(0,0,length).setDensity(0).setFriction(0),b)
    ground=w.createCollider(R.ColliderDesc.cuboid(2,.05,2).setTranslation(0,-.05,0).setFriction(0))
  }
  const def={min:-1.56,max:1.56,swing:[[-.72,.72],[-.78,.78]],stiffness:ball?165:62,damping:ball?12:5}
  const descriptor=ball?R.JointData.spherical(v(),v()):R.JointData.revolute(v(),v(),x)
  const joint=w.createImpulseJoint(descriptor,a,b,true)
  joint.setContactsEnabled(false)
  const axes=ball?sphericalDrives(w,joint,def):[{axis:x,min:def.min,max:def.max,configureMotor:(...args)=>joint.configureMotor(...args)}]
  if(!ball){
    joint.setLimits(def.min,def.max)
    joint.configureMotorModel(R.MotorModel.ForceBased)
  }
  const cap=ball?142/3:21
  const ws=body=>V(body.angvel())
  const H=()=>ws(a).multiplyScalar(m0).addScaledVector(ws(b),m1)
    .add(V(a.worldCom()).cross(a.linvel())).add(V(b.worldCom()).cross(b.linvel()))
  const K=()=>.5*(m0*ws(a).lengthSq()+m1*ws(b).lengthSq()+V(a.linvel()).lengthSq()+V(b.linvel()).lengthSq())
  const relative=()=>rot(a).invert().multiply(rot(b))
  const rate=()=>ws(b).sub(a.angvel()).applyQuaternion(rot(a).invert())
  try{
    w.step()
    if(Math.abs(a.principalInertia().x-m0)>1e-6||Math.abs(b.principalInertia().x-m1)>1e-6)throw Error('Unexpected inertia')
    if(trial==='damping'||trial==='release'){
      const u=x.clone().applyQuaternion(basis)
      a.applyTorqueImpulse(u.clone().multiplyScalar(-5*I),true)
      b.applyTorqueImpulse(u.clone().multiplyScalar(5*I),true)
    }
    const start=H(),out=[]
    for(let t=0;t<120;t++){
      const goal=trial==='stop'?2:trial==='damping'||trial==='release'?0:
        (trial==='inverted'?-1:1)*(t<50?1.18:t<87?-.45:.15)
      const target=trial==='mixed'&&ball?[goal,.61,-.53]:[goal,0,0]
      const before=ws(a),parent=rot(a),local=relative(),omega=rate()
      const command=[],gains=[]
      for(const [i,m] of axes.entries()){
        const pos=(mode==='current'?twist:coordinate)(local,m.axis)
        const vel=omega.dot(m.axis)
        if(trial==='release'){
          if(mode==='current')m.configureMotor(0,0,0,0)
          command.push(mode==='free'||mode==='current'?0:recruit(m,def,0,pos,vel,0,cap,I,dt))
        }else if(trial==='damping'){
          m.configureMotor(0,0,0,def.damping)
          command.push(Math.abs(vel*def.damping))
        }else if(mode==='current')command.push(driveAxis(m,def,target[i],pos,vel,1,cap))
        else {
          const closing=toe?-b.velocityAtPoint(toe.translation()).y:0
          const gap=toe?toe.translation().y-r:Infinity
          // Allow work until one tick plus the stopping distance under
          // the command budget (t_stop/2 expressed as distance/speed).
          const t=gap>0&&closing>0?gap/closing:Infinity
          const stopping=dt+I*Math.abs(vel)/(2*cap)
          const arrival=mode==='brake'||(mode==='work'&&t<=stopping)?t:Infinity
          command.push(recruit(m,def,target[i],pos,vel,1,cap,I,dt,.04,arrival))
        }
        gains.push([m.k,m.d])
      }
      w.step()
      const actual=before.sub(a.angvel()).multiplyScalar(m0/dt).applyQuaternion(parent.invert())
      const jointAngle=axes.map(m=>coordinate(relative(),m.axis))
      const stop=jointAngle.some((n,i)=>n>=axes[i].max-1e-4||n<=axes[i].min+1e-4)
      let normal=0,depth=toe?Math.max(0,r-toe.translation().y):0
      if(contact)w.contactPair(toe,ground,m=>{
        for(let i=0;i<m.numContacts();i++){
          normal+=m.contactImpulse(i)/dt
          depth=Math.max(depth,-m.contactDist(i))
        }
      })
      out.push({t,target,angle:jointAngle,rate:rate().toArray(),command,gains,actual:actual.toArray(),stop,
        energy:K(),drift:H().sub(start).length(),gap:V(a.translation()).distanceTo(b.translation()),
        normal,depth,tip:toe?V(toe.translation()).toArray():undefined,a:rot(a).toArray(),b:rot(b).toArray(),origin:V(a.translation()).toArray(),originB:V(b.translation()).toArray()})
    }
    return out
  }finally{w.free()}
}

export function stats(rows){
  const max=f=>Math.max(...rows.map(f)),measure=s=>Math.abs(s.actual[0])
  const n=rows.filter(s=>s.normal>0)
  return {tau:max(measure),peakSpeed:max(s=>Math.abs(s.rate[0])),initial:rows[0].actual[0],end:rows.at(-1).angle[0],
    t90:rows.find(s=>Math.abs(s.angle[0])>=1.18*.9)?.t,energy:max(s=>s.energy),lastK:rows.at(-1).energy,
    drift:max(s=>s.drift),peak:max(s=>Math.abs(s.angle[0])),contact:n.length,normal:max(s=>s.normal),
    depth:max(s=>s.depth)*1000,gap:max(s=>s.gap)*1000}
}
