// Test-only instrumentation. Install on the exact #347 or control checkout.
import { Vector3, Quaternion } from 'three'
const V=p=>new Vector3().copy(p),Q=p=>new Quaternion().copy(p)
const xyz=p=>[p.x,p.y,p.z],xyzw=q=>[q.x,q.y,q.z,q.w]
const pivot=p=>p.local.clone().applyQuaternion(Q(p.body.rotation())).add(p.body.translation())
const normalModes=['current','native']
export function probe(parts,world,surfaces){
  const lab=globalThis.__torqueLab
  if(!lab)return
  const {mode}=lab
  let rising,previous,aux,requested,command,phase=0
  const net=new Vector3()
  const dt=world.timestep
  function start(state){
    rising=state==='rising'
    aux=[0,0];requested=0;net.set(0,0,0);command=null
  }
  function external(body,t){
    requested+=t.length()
    if(!normalModes.includes(mode)&&!(mode==='riseOff'&&!rising))return
    aux[body===parts[0].body?0:1]+=t.length()
    net.add(t)
    body.applyTorqueImpulse(t,true)
  }
  function snapshot(frame){
    const links=parts.map((p,k)=>{
      const b=p.body,q=Q(b.rotation())
      const j=p.s.joint
      const a={id:p.s.id,role:p.role,parent:parts.indexOf(p.parent),x:xyz(b.worldCom()),q:xyzw(q),
        v:xyz(b.linvel()),w:xyz(b.angvel()),m:b.mass(),I:xyz(b.principalInertia()),
        iq:xyzw(q.clone().multiply(Q(b.principalInertiaLocalFrame()))),pivot:xyz(pivot(p))}
      if(p.pad){a.size=xyz(p.collider.halfExtents());a.soleFrame=xyzw(p.collider.rotation())}
      if(!k)return a
      const parent=Q(p.parent.body.rotation())
      const rel=parent.clone().invert().multiply(q)
      a.axes=(p.axes??[p]).map(m=>{
        const axis=m.axis.clone().applyQuaternion(parent)
        const angle=2*Math.atan2(m.axis.dot(rel)*Math.sign(rel.w),Math.abs(rel.w))
        return {axis:xyz(axis),angle,rate:V(b.angvel()).sub(p.parent.body.angvel()).dot(axis),
          min:m.min,max:m.max,limit:j.torque/(p.axes?3:1)}
      })
      return a
    })
    return {links,dt,g:xyz(world.gravity),tick:phase,com:xyz(frame.center),velocity:xyz(frame.velocity),
      H:xyz(previous.angular),KE:previous.kinetic,patches:previous.patches.map(c=>({
        id:c.id,n:xyz(c.normal),p:xyz(c.point),mu:c.mu,ns:c.ns,slip:c.slip}))}
  }
  function control(frame,state,prepare=false){
    if(lab.defer&&frame?.control?.stage==='protect')return
    if(!frame||!previous||mode!=='qp'||!['balancing','stepping','controlled'].includes(state))return
    const observation=snapshot(frame)
    observation.actor=parts[0].testActor??1
    for(const p of parts)if(p.pad){
      const x=V(p.body.worldCom()),h=frame.center.y-x.y
      const z=frame.center.clone().addScaledVector(frame.velocity,Math.sqrt(Math.max(.05,h)/-world.gravity.y))
      const axis=p.parent.parent.axis.clone().applyQuaternion(Q(p.parent.parent.parent.body.rotation()))
      const dir=new Vector3().crossVectors(axis,new Vector3(0,-1,0)).normalize()
      const span=p.parent.length+p.parent.parent.length
      const along=dir.dot(z.sub(x))
      const reach=Math.min(.48*span,Math.abs(along)*1.4)
      const y=x.clone().addScaledVector(dir,Math.sign(along)*reach)
      const hit=surfaces.sample(y,span*.4,span*.2)
      if(hit)observation.links[parts.indexOf(p)].candidate={point:xyz(hit.point),normal:xyz(hit.normal),span,along}
    }
    if(prepare){lab.pending=observation;return}
    command=lab.solve(observation)
    if(!command?.tau)return
    // ForceBased native motor at each angular axis. At the observed
    // velocity d*(targetSpeed-rate)=tau. Solver torque is not exposed.
    let i=0
    const tip=parts.find(p=>p.s.id===command.swing)
    for(const p of parts)if(p.joint){
      const a=observation.links[parts.indexOf(p)].axes
      let k=0
      for(const m of p.axes??[p]){
        const t=command.tau[i++]
        if(!Number.isFinite(t)||Math.abs(t)>p.s.joint.torque/(p.axes?3:1)+1e-4)throw Error('Invalid QP couple')
        const limb=tip&&(p===tip||p===tip.parent||p===tip.parent.parent)
        const d=Math.max(.01,m.d*(limb ? .35 : 1))
        m.configureMotor(0,a[k++].rate+t/d,0,d)
      }
    }
    if(i!==command.tau.length)throw Error('Axis count')
  }
  function finish(frame,balance){
    previous=balance
    const byId={},feet={}
    for(const p of parts)if(['palm','sole','elbow','knee'].includes(p.role)){
      byId[p.s.id]=[0,0,0,0]
      if(p.pad)feet[p.s.id]=xyz(p.body.worldCom())
    }
    for(const p of balance.patches){
      const a=byId[p.id]??=[0,0,0,0]
      a[0]+=p.ns;a[1]+=p.ns*p.normal.y;a[2]+=p.ns*p.point.y;a[3]+=p.ns*p.slip
    }
    const row={tick:phase,rising,state:frame.state,stage:frame.control?.stage,aux,net:xyz(net),requested,
      referencePd:frame.joints.reduce((a,j)=>a+j.effort,0),margin:frame.margin,tilt:frame.tilt,com:xyz(frame.center),
      vel:xyz(frame.velocity),H:xyz(balance.angular),K:balance.kinetic,feet,byId,
      pen:frame.penetration,gap:frame.gap,command}
    if(lab.detail)row.patch=balance.patches.map(p=>[p.id,...xyz(p.point),...xyz(p.normal),p.ns,p.signed,p.mu,p.slip])
    if(lab.record?.(row))row.snapshot=snapshot(frame)
    phase++
    if(lab.browser)control(frame,frame.state,true)
  }
  return {external,start,finish,control,qp:mode==='qp'}
}
