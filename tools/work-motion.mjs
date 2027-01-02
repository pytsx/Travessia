import {motionRest} from '../engine/src/motion-rest.js'
// Authored work strokes use a specific shoulder reach and hip height.
// Preserve those animation channels and plant both feet on the current rig.
const stroke={
  pelvis:[[0,0.0457,0.9318],[0.78797,0,0,0.61571]],
  spine_01:[[0,0.12656,0],[-0.06393,0.00005,0,0.99795]],
  spine_02:[[0,0.11034,0],[-0.05573,-0.00005,0,0.99845]],
  spine_03:[[0,0.1264,0],[-0.101,0,0,0.99489]],
  clavicle_r:[[-0.0293,0.1337,0.04482],[-0.54713,0.32043,0.39128,0.66699]],
  upperarm_r:[[0.0016,0.14107,-0.01229],[0.17233,-0.68586,0.17179,0.68585]],
  lowerarm_r:[[0,0.24034,0],[0.0238,-0.00008,0,0.99972]],
  hand_r:[[0,0.2493,0],[-0.02238,0,0,0.99975]]
}
export function workMotion(rig){
  return motionRest(rig).map(([id,parent,p,q])=>[id,parent,...(stroke[id]??[p,q])])
}
