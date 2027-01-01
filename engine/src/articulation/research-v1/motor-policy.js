import {Vector3,Quaternion} from 'three'
import {soleReaction} from './reaction.js'
import {roles,bound,motorContract,stalledContract,plateauContract,responsiveContract,recoveryContract,rescueContract,readMotorPolicy,motorOutput,motorCommand} from '../../motor-policy-format.js'
export {motorContract,stalledContract,plateauContract,responsiveContract,recoveryContract,rescueContract,readMotorPolicy,motorOutput,motorCadence,motorCommand,motorTier} from '../../motor-policy-format.js'
export function motorAdapter(value,recipe,parts,dt,scale,gravity){
  let policy,reason
  try{
    policy=readMotorPolicy(value)
    if(!recipe.recovery?.bilateralReplant||!recipe.recovery.contactTransfer||
      recipe.supports.length!==2||Math.abs(dt-1/60)>1e-7||!(gravity>0))reason='perfil incompatível'
  }catch{reason='pesos inválidos'}
  if(reason)return {prepare(){},apply:(p,m,i,a)=>a,status:()=>({fallback:reason})}
  const responsive=policy.contract===responsiveContract
  const recovery=policy.contract===recoveryContract,rescue=policy.contract===rescueContract
  const rich=responsive||recovery||rescue
  // The contact response assigns roles after the adapter is constructed.
  let palms
  let mode=''
  const byId=new Map(parts.map(p=>[p.s.id,p]))
  const previous=new Map(),loads=new Map()
  const down=new Vector3(),velocity=new Vector3(),pressure=new Vector3(),inverse=new Quaternion()
  const normal=new Vector3(),goal=new Vector3()
  let active=false,stage='',age=0,quiet=0,context,rows=[],stepCount=0
  function prepare(f,state,control,desired){
    rows=[]
    mode=state
    if(!f||f.revision||(responsive?!['balancing','stepping','falling','rising'].includes(state):state!=='rising')){
      previous.clear();age=quiet=0;active=false;stage=''
      return
    }
    // v3 requires a continuous low-COM-speed interval in the same phase.
    // Reaching a new stage or resuming motion invalidates the evidence.
    quiet=stage===control.stage&&f.velocity.length()<.075*scale?quiet+dt:0
    age=stage===control.stage?age+dt:0
    stage=control.stage
    // A late residual only. Preserve the reflex and first weight transfer
    // until a measured self contact or a stalled phase requires a response.
    if(responsive)active=true
    if(!active){
      // v2 cedes the ordinary recovery window to the incumbent. A collision
      // alone must not commandeer a progressing transfer.
      if(rescue){
        // A second attempt from a seated torso, or a diverging capture
        // point after a sustained loaded transfer. Neither a routine
        // extension nor a long final stabilization alone is a failure.
        active=(stage==='brace'&&age===0&&control.restarts>0&&f.tilt<1&&control.face<0)||
          (stage==='transfer'&&age>1.5&&control.face>0&&f.margin!=null&&f.margin<-.075*scale)
      }else if(recovery){
        // Gate on observed dwell or a physical loss of support. Once open,
        // stay in this lease through extension, including another retry.
        active=control.restarts>0||(stage==='transfer'&&age>1.65)||
          (stage==='settle-up'&&age>1)||(stage==='gather'&&age>1)
      }else if(policy.contract===plateauContract){
        active=quiet>.5&&((stage==='transfer'&&age>2.07)||(stage==='settle-up'&&age>.96)||
          (stage==='gather'&&age>1.56))
      }else active=policy.contract===stalledContract?
        (stage==='transfer'&&age>2.07)||(stage==='settle-up'&&age>.96)||(stage==='gather'&&age>1.56):
        (f.deepest?.own&&f.penetration>.0015)||(stage==='transfer'&&age>.85)||
        (stage==='settle-up'&&age>.45)||(stage==='gather'&&age>1.1)
    }
    if(!active)return
    stepCount++
    inverse.copy(parts[0].solved).invert()
    down.set(0,-1,0).applyQuaternion(inverse)
    velocity.copy(f.velocity).applyQuaternion(inverse).divideScalar(3*scale)
    pressure.set(0,0,0)
    if(f.margin!=null)pressure.copy(f.base.pressure).sub(f.center).applyQuaternion(inverse).divideScalar(scale)
    goal.set(desired?.x??0,0,desired?.z??0).applyQuaternion(inverse).divideScalar(3*scale)
    loads.clear()
    normal.set(0,0,0)
    let friction=0,total=0
    for(const row of f.reactions){
      const part=byId.get(row.id)
      if(!part||part.pad&&!soleReaction(row))continue
      const load=row.ns/(dt*gravity*f.mass)
      for(const key of [part.role,part.role+part.sign])loads.set(key,(loads.get(key)??0)+load)
      if(row.patch){
        friction+=load*row.patch.friction
        normal.addScaledVector(row.patch.normal,load)
        total+=load
      }
    }
    normal.normalize().applyQuaternion(inverse)
    context=[down.x,down.y,down.z,velocity.x,velocity.y,velocity.z,pressure.x/.4,pressure.y/1.5,pressure.z/.4,
      f.margin==null?-2:f.margin/(.2*scale),f.tilt/Math.PI,f.spin/12,f.mass/80,f.penetration/.004,
      Number(!!f.deepest?.own),...['sole','palm','knee','elbow'].map(r=>loads.get(r)??0),
      total?friction/total:0,normal.x,normal.z,control.face,control.stand,age/2,
      ...['transfer','gather','extend','settle-up'].map(k=>Number(k===stage)),goal.x,goal.z]
  }
  function apply(p,m,i,aim,angle,speed){
    if(!active||!roles.includes(p.role)&&!(rich&&p.role==='palm'))return aim
    const chain=['hip','knee','sole'].includes(p.role)?'sole':'palm'
    const range=Math.max(.01,m.max-m.min),prev=previous.get(m)??0
    const x=[...context,p.sign,i/2,(angle-m.min)/range,(aim-angle)/range,speed/12,p.s.joint.torque/200,
      p.length/(.5*scale),loads.get(chain+p.sign)??0,loads.get(chain+(-p.sign))??0,prev,
      m.min/Math.PI,m.max/Math.PI,...roles.map(k=>Number(k===p.role))]
    if(rich){
      palms??=parts.filter(hand=>hand.role==='palm')
      const palm=palms.find(hand=>hand.sign===p.sign)
      const arrival=mode==='falling'?palm?.arrival:Infinity
      x.push(Number(p.role==='palm'),...['balancing','stepping','falling','rising'].map(s=>Number(mode===s)),
        Number(stage==='protect'),Number(stage==='yield'),-p.body.linvel().y/(4*scale),
        Number.isFinite(arrival)?Math.max(0,Math.min(1,1-arrival/.25)):0)
    }
    const action=motorOutput(policy.weights,x)
    if(!Number.isFinite(action))return aim
    const base=Math.max(m.min,Math.min(m.max,aim))
    const {smooth,target}=motorCommand(action,prev,base,m.min,m.max)
    previous.set(m,smooth)
    rows.push({id:p.s.id,role:p.role,axis:i,base,target,delta:target-base,angle,min:m.min,max:m.max,speed,...(rich?{x,action,smooth}:{})})
    return target
  }
  return {prepare,apply,status:()=>({generation:policy.generation,steps:stepCount,active,axes:rows})}
}
