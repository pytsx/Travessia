// Surface offsets calibrated for the bundled meshes in model metres.
// These are poses for inspection, never a source of physics/contact events.
import { Matrix4, Quaternion, Vector3 } from 'three'

const sides = ['l','r']
const ref = (clip, phase) => ({clip,phase,fromSide:'l'})
const flat = {
  source:ref('roll',.4),
  fingers:{index:ref('sit-enter',.4),thumb:ref('sit-exit',.4)},
  joints:{'thumb-1':{...ref('sit-exit',.4),adjust:{spread:-.12}}},
}
const tip = {source:{clip:'idle',phase:0},fingers:flat.fingers,
  joints:{'pinky-1':{clip:'idle',phase:0,adjust:{spread:-.09}}}}
const weave = spread => ({
  source:ref('cast',.2), fingers:{thumb:ref('sit-exit',.4)},
  joints:{'index-1':{...ref('cast',0),adjust:{spread}}},
})
function frame(sign, {x, pitch, yaw=0, roll=0, height=.1, depth, lift=0, stagger=0}) {
  const y = new Vector3(0,1,0)
  const orientation = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(
    new Vector3(-1,0,0), new Vector3(0,Math.sin(pitch),Math.cos(pitch)),
    new Vector3(0,Math.cos(pitch),-Math.sin(pitch)),
  )).premultiply(new Quaternion().setFromAxisAngle(y,sign*yaw))
    .multiply(new Quaternion().setFromAxisAngle(y,sign*roll))
  return {space:'shoulders',position:[sign*x,height+sign*lift,depth+sign*stagger],
    orientation:orientation.toArray()}
}
function pair(pose, target, distance, reverse=false) {
  const phases = [[0,distance],[.78,target.x],[1,target.x]]
  return {
    hands:sides, markers:{held:reverse?.22:.78},
    phases:phases.map(([at,x])=>({
      at:reverse?1-at:at,
      hands:Object.fromEntries(sides.map(side=>[side,{
        pose,target:frame(side==='l'?1:-1,{...target,x}),
      }])),
    })).sort((a,b)=>a.at-b.at),
  }
}

export function pairedHandLibrary(model) {
  const large = model==='man'
  const palms = {depth:.38,pitch:1.05,x:large?-.005:-.009,lift:large?.0017:.0005,stagger:large?-.00075:-.00265,
    roll:large?-.28:-.32,yaw:large?0:.075}
  const tips = {depth:.33,pitch:.6,roll:large?0:.50,yaw:-1,x:large?.0423:.0435,lift:large?.0013:-.00105,stagger:large?-.00065:.00095}
  const lace = {height:.09,depth:.29,lift:.014,stagger:-.006,pitch:.08,
    yaw:-1.435,roll:-.2,x:large?.085:.084}
  const apart = {...palms,x:.065}
  const raise = {
    hands:sides, mask:Object.fromEntries(sides.map(s=>[s,['index-1','index-2','index-3']])),
    phases:[[0,'woven'],[.78,'lifted'],[1,'lifted']].map(([at,pose])=>({
      at,hands:{l:{pose},r:{pose}},
    })), markers:{held:.78},
  }
  return {
    poses:{flat,tip,woven:weave(-.12),lifted:weave(.12)},
    gestures:{
      'bring-together':pair('flat',apart,.18),
      'move-apart':pair('flat',apart,.18,true),
      'join-palms':pair('flat',palms,.18),
      'separate-palms':pair('flat',palms,.18,true),
      'touch-indices':pair('tip',tips,.16),
      'cross-indices':pair('tip',{...tips,lift:.024,x:tips.x-.006},.16),
      interlace:pair('woven',lace,.148),
      disentangle:pair('woven',lace,.148,true),
      'lift-woven-indices':raise,
    },
  }
}
