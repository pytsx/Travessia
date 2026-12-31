// One small shared network per lease. No world handles, sampling clock,
// scene keys or screen-space inputs enter the portable inference function.
import {Vector3,Quaternion} from 'three'
import {soleReaction} from './reaction.js'

const roles=['hip','knee','sole','trunk','shoulder','elbow']
const inputs=[
  'downX','downY','downZ','vx/3','vy/3','vz/3','pressureX/.4','pressureY/1.5','pressureZ/.4',
  'capture/.2','tilt/pi','spin/12','bodyMass/80','penetration/.004','own','soleLoad','handLoad',
  'kneeLoad','elbowLoad','friction','groundX','groundZ','face','stand','stageTime/2',
  'transfer','gather','extend','stabilize','requestedX/3','requestedZ/3',
  'side','axis/2','angle/range','error/range','speed/12','torque/200','length/.5',
  'chainLoad','contralateralLoad','previous','jointMin/pi','jointMax/pi',...roles
]
const width=8,stride=inputs.length+1,count=(stride+1)*width+1
const bound=(x,r=1)=>Math.max(-r,Math.min(r,x))
const squash=x=>x/(1+Math.abs(x))
export const motorContract=Object.freeze({schema:'travessia.motor/1',anatomy:'contact-transfer/biped',
  input:inputs.join(' '),hidden:width,activation:'softsign',clip:2,output:'residual-rad',max:.12,hz:60,count})
export const stalledContract=Object.freeze({...motorContract,schema:'travessia.motor/2',schedule:'stalled-recovery'})
export const plateauContract=Object.freeze({...motorContract,schema:'travessia.motor/3',schedule:'low-motion'})
// Extend, never reinterpret, the first 49 channels of the archived policies.
const responsiveInputs=[...inputs,'palm','balancing','stepping','falling','rising','protect','yield','closing/4','palmApproach']
const jointCount=(responsiveInputs.length+2)*width+1
export const responsiveContract=Object.freeze({...motorContract,schema:'travessia.motor/4',schedule:'physical-response',
  input:responsiveInputs.join(' '),count:jointCount+29,slew:.12,
  cadence:'speed/4 requested/4 turn/3 planted/2 previous',cadenceHidden:4,cadenceMax:.08,cadenceSlew:.05})
export function readMotorPolicy(value){
  const contract=[motorContract,stalledContract,plateauContract,responsiveContract].find(c=>value?.contract?.schema===c.schema)
  if(!contract)throw RangeError('Política motora incompatível')
  if(!value||Object.keys(value).sort().join()!=='contract,generation,weights'||
    !Number.isSafeInteger(value.generation)||value.generation<0||value.generation>1e6||
    !Array.isArray(value.weights)||value.weights.length!==contract.count||
    Array.from(value.weights).some(n=>!Number.isFinite(n)||Math.abs(n)>4)||
    !value.contract||Object.keys(value.contract).length!==Object.keys(contract).length||
    Object.entries(contract).some(([k,v])=>value.contract[k]!==v))throw RangeError('Política motora incompatível')
  return Object.freeze({contract,generation:value.generation,weights:Object.freeze(value.weights.slice())})
}
export function motorOutput(weights,x){
  const count=weights.length===responsiveContract.count?jointCount:weights.length,stride=x.length+1
  if(count!==(stride+1)*width+1||weights.length!==motorContract.count&&weights.length!==responsiveContract.count)throw RangeError('Motor observation shape')
  let out=weights[count-1]
  for(let j=0;j<width;j++){
    let y=weights[j*stride]
    for(let k=0;k<x.length;k++)y+=weights[j*stride+1+k]*bound(x[k],2)
    out+=weights[width*stride+j]*squash(y)
  }
  return squash(out)
}
// Cadence is an adjustment to the duration of the next stride. No
// modification to body position, support identity or the active landing.
export function motorCadence(weights,x){
  if(weights.length!==responsiveContract.count||x.length!==5)throw RangeError('Stride observation shape')
  let y=weights[jointCount+28]
  for(let j=0;j<4;j++){
    const offset=jointCount+j*6
    let z=weights[offset]
    for(let k=0;k<5;k++)z+=weights[offset+1+k]*bound(x[k],2)
    y+=weights[jointCount+24+j]*squash(z)
  }
  const action=squash(y),smooth=x[4]+bound(action-x[4],responsiveContract.cadenceSlew)
  return {action,smooth,target:1+smooth*responsiveContract.cadenceMax}
}
export function motorCommand(action,prev,base,min,max){
  const smooth=prev+bound(action-prev,.12)
  const target=Math.max(min,Math.min(max,base+smooth*motorContract.max))
  return {smooth,target}
}
// Sleeping/reference actors need no residual. Dynamic/critical contacts
// always run at fixed rate. Never downsample a contact or release a lease.
export function motorTier({dynamic,impact,important,transferring,distance,near,far}){
  if(dynamic||impact||important||transferring||distance<=near)return 'near'
  return distance>=far?'far':'reduced'
}

export function motorAdapter(value,recipe,parts,dt,scale,gravity){
  let policy,reason
  try{
    policy=readMotorPolicy(value)
    if(!recipe.recovery?.bilateralReplant||!recipe.recovery.contactTransfer||
      recipe.supports.length!==2||Math.abs(dt-1/60)>1e-7||!(gravity>0))reason='perfil incompatível'
  }catch{reason='pesos inválidos'}
  if(reason)return {prepare(){},apply:(p,m,i,a)=>a,status:()=>({fallback:reason})}
  const responsive=policy.contract===responsiveContract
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
      if(policy.contract===plateauContract){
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
    if(!active||!roles.includes(p.role)&&!(responsive&&p.role==='palm'))return aim
    const chain=['hip','knee','sole'].includes(p.role)?'sole':'palm'
    const range=Math.max(.01,m.max-m.min),prev=previous.get(m)??0
    const x=[...context,p.sign,i/2,(angle-m.min)/range,(aim-angle)/range,speed/12,p.s.joint.torque/200,
      p.length/(.5*scale),loads.get(chain+p.sign)??0,loads.get(chain+(-p.sign))??0,prev,
      m.min/Math.PI,m.max/Math.PI,...roles.map(k=>Number(k===p.role))]
    if(responsive){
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
    rows.push({id:p.s.id,role:p.role,axis:i,base,target,delta:target-base,angle,min:m.min,max:m.max,speed,...(responsive?{x,action,smooth}:{})})
    return target
  }
  return {prepare,apply,status:()=>({generation:policy.generation,steps:stepCount,active,axes:rows})}
}
