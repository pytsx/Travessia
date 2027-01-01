// One small shared network per lease. No world handles, sampling clock,
// scene keys or screen-space inputs enter the portable inference function.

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
// R5 keeps all 58 sensor channels. There is no stride head, only a
// rate-limited residual during a late or interrupted recovery.
export const recoveryContract=Object.freeze({...motorContract,schema:'travessia.motor/5',
  schedule:'recovery-retry',input:responsiveInputs.join(' '),count:jointCount,slew:.12})
// Same frozen axes and joint limits, different eligibility for action.
export const rescueContract=Object.freeze({...recoveryContract,schema:'travessia.motor/6',schedule:'support-loss'})
export function readMotorPolicy(value){
  const contract=[motorContract,stalledContract,plateauContract,responsiveContract,recoveryContract,rescueContract].find(c=>value?.contract?.schema===c.schema)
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
  if(count!==(stride+1)*width+1||![motorContract.count,responsiveContract.count,recoveryContract.count].includes(weights.length))throw RangeError('Motor observation shape')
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


export {roles,bound}
