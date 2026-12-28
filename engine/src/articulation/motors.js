import R from '@dimforge/rapier3d-compat'
import { Vector3 } from 'three'
import { clamp } from '../physics.js'

// Generic and spherical JS wrappers have no motor methods in 0.19.3.
// The shipped WASM set exposes per-axis motors and limits. RawJointAxis
// AngX/Y/Z = 3/4/5 (indices, NOT the bit mask from JointAxesMask).
export function sphericalDrives(world,joint,definition){
  const native=world.impulseJoints.raw, handle=joint.handle
  if(R.version()!=='0.19.3'||typeof native.jointConfigureMotor!=='function')
    throw Error('Unsupported Rapier angular drive binding')
  return [[definition.min,definition.max],...definition.swing].map(([min,max],i)=>{
    const axis=3+i
    native.jointSetLimits(handle,axis,min,max)
    if(!native.jointLimitsEnabled(handle,axis) ||
      Math.abs(native.jointLimitsMin(handle,axis)-min)>1e-5 ||
      Math.abs(native.jointLimitsMax(handle,axis)-max)>1e-5)throw Error('Angular limit readback failed')
    native.jointConfigureMotorModel(handle,axis,R.MotorModel.ForceBased)
    return {min,max,axis:new Vector3().setComponent(i,1),target:0,effort:0,
      configureMotor:(target,speed,k,d)=>native.jointConfigureMotor(handle,axis,target,speed,k,d)}
  })
}

export function driveAxis(motor,j,target,angle,speed,control,budget){
  target=clamp(target,motor.min,motor.max)
  const demand=Math.abs((target-angle)*j.stiffness-speed*j.damping)
  const gain=control*Math.min(1,budget/Math.max(1e-6,demand))
  motor.k=j.stiffness*gain
  motor.d=j.damping*gain
  motor.configureMotor(target,0,motor.k,motor.d)
  return demand*gain
}
