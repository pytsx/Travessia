// Inputs only. A scene contains no baked transforms, poses or outcome flags.
// Tick, held forward/backward, held yaw, optional N·s and local degrees.
function take(name,terrain,ticks,keys){
  const commands=keys.map(([tick,move=0,turn=0,force,angle])=>({tick,move,turn,...(force?{force,angle}:{})}))
  return {name,terrain,ticks,commands}
}
const perturb=[[20,1],[68,1,0,8,76],[78],[223,0,0,36,130],[352,0,0,112,-118]]
export const takes=[
  take('turn','steps',524,[[15,1],[140],[172,0,1],[262],[304,1],[450]]),
  take('reverse','steps',448,[[16,1],[141],[190,-1],[371]]),
  take('grade','slope',520,[[5,0,1],[50],[76,1],[188],[218,0,-1],[308],[341,1],[462]]),
  take('switch','flat',440,[[10,1,1],[80,1,-1],[191,-1,1],[240,-1,-1],[370]]),
  take('curve','flat',810,[[20,1],[77,1,1],[201,1],[274],[340,0,0,95,22]]),
  take('interrupted','steps',820,[[21,1],[98,1,0,91,-14],[103],[170,0,0,22,72],[572,1],[646]]),
  take('series','flat',1440,perturb),
  take('series','slope',1440,perturb),
]
