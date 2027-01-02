// Data for the native Quaternius rigs. All curls are sampled from UAL1
// Standard, including the staggered release of the ulnar fingers.
import { pairedHandLibrary } from './hand-pairs.js'
import { Matrix4, Quaternion, Vector3 } from 'three'

const sides = ['l', 'r']
const digits = ['index', 'middle', 'ring', 'pinky', 'thumb']
const prepare = phase => ({ clip: 'prepare', phase, fromSide: 'r' })
const channels = (...names) => names.flatMap(name => [1, 2, 3].map(i => name + '-' + i))
const forward = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(
  new Vector3(-1, 0, 0), new Vector3(0, 0, 1), new Vector3(0, 1, 0),
))
export function wristFrame(side, roll = 0) {
  const sign = side === 'l' ? 1 : -1
  const turn = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), sign * roll)
  return {
    space: 'shoulders', position: [sign * .155, .10, .445],
    orientation: forward.clone().multiply(turn).toArray(),
  }
}
function movement(hands, frames, mask) {
  return {
    hands, mask: mask && Object.fromEntries(hands.map(s => [s, mask])),
    phases: frames.map(([at, pose, roll]) => ({
      at, hands: Object.fromEntries(hands.map(s => [s, {
        pose, ...(roll == null ? {} : { target: wristFrame(s, roll) }),
      }])),
    })),
    markers: { held: frames.at(-2)[0] || .5 },
  }
}
const hold = (name, roll) => [[0, name, roll], [1, name, roll]]
const change = (from, to) => [[0, from], [.82, to], [1, to]]

// Oppose the two pads without carrying the knuckles through one another.
function pinchJoint(clip,phase,flex,roll,spread=0,fromSide='r'){
  return {clip,phase,fromSide,adjust:{flex,roll,spread}}
}
export function handLibrary(model) {
  if (!['man', 'woman'].includes(model)) throw new RangeError('Unknown hand profile')
  const poses = {
    fist: {
      source:prepare(.13),
      fingers:{thumb:{clip:'sit-exit',phase:.5,fromSide:'l'}},
      joints:{'pinky-1':{...prepare(.13),adjust:{spread:-.12}}},
    },
    open: { source: prepare(1), fingers: {
      index: { clip: 'talk', phase: 0, fromSide: 'r' }, middle: { clip: 'talk', phase: 0, fromSide: 'r' },
    } },
    grip: { source: prepare(.32), fingers: { thumb: {clip:'talk',phase:0,fromSide:'r'} } },
    // The compact mesh preserves different extrema on the two pads.
    'pinch-right': {source:prepare(.42),joints:model==='man'?{
      'index-1':pinchJoint('prepare',0.2703,-0.13711,-0.05876,0.11752),
      'index-2':pinchJoint('prepare',0.2258,0.0957,-0.025,0),
      'index-3':pinchJoint('idle',0.4712,0.0589,0.025,0),
      'thumb-1':pinchJoint('hit-head',0.1171,0.0712,-0.12,0.12,'l'),
      'thumb-2':pinchJoint('cast',0.4288,0.1,-0.025,0,'l'),
      'thumb-3':pinchJoint('crouch-idle',0.0078,0.1,0.025,0),
    }:{
      'index-1':pinchJoint('prepare',.3256,.0261,-.06,.1176),
      'index-2':pinchJoint('prepare',.2339,.0228,.025),
      'index-3':pinchJoint('push',.6593,-.0391,.025,0,'l'),
      'thumb-1':pinchJoint('kneel-work',.0008,.10208,-.10589,.12,'l'),
      'thumb-2':pinchJoint('sit-enter',.2903,.1,-.0099),
      'thumb-3':{clip:'sit-enter',phase:.173,rotation:[.68771868,-.07595492,-.01760723,.72177825]},
    }},
    pinch: {source:prepare(.42),joints:model==='man'?{
      'index-1':pinchJoint('prepare',.2703,-.1142,-.06,.12),
      'index-2':pinchJoint('prepare',.2771,.0063,.025),
      'index-3':pinchJoint('cast',.4577,.0629,.0152),
      'thumb-1':pinchJoint('cast',.0713,.0253,-.0634,.12),
      'thumb-2':pinchJoint('sit-exit',.4284,.0868,-.025,0,'l'),
      'thumb-3':pinchJoint('prepare',0,.1,.025),
    }:{
      'index-1':pinchJoint('prepare',.3256,.0321,-.06,.12),
      'index-2':pinchJoint('prepare',.232,.0118,-.025),
      'index-3':pinchJoint('push',.6723,-.1,.025,0,'l'),
      'thumb-1':pinchJoint('prepare',.0027,.1097,-.1096,.1096),
      'thumb-2':pinchJoint('sit-enter',.3083,.1,.025),
      'thumb-3':pinchJoint('sit-enter',.1787,.1,.025),
    }},
  }
  const gestures = {}
  for (const side of sides) {
    const add = (name, frames, mask) => {
      gestures[name + '-' + side] = movement([side], frames, mask)
    }
    for (const digit of digits) {
      add('extend-' + digit, hold(digit==='thumb'?'flat':'open'), channels(digit))
      add('curl-' + digit, hold(digit==='thumb'?'pinch':'fist'), channels(digit))
    }
    add('pinch', change('open', side==='r'?'pinch-right':'pinch'), channels('thumb', 'index'))
    add('fist', hold('fist'))
    add('close', change('open', 'fist'))
    add('open', change('fist', 'open'))
    add('grab', change('open', 'grip'))
    add('release', change('grip', 'open'))
    add('present', hold('relaxed', 0), ['wrist'])
    add('palm-up', hold('open', -1.36))
    add('palm-down', hold('open', 1.36))
    add('turn', [[0, 'relaxed', -1.36], [.46, 'relaxed', 0],
      [.9, 'relaxed', 1.36], [1, 'relaxed', 1.36]], ['wrist'])
  }
  gestures['raise-indices'] = movement(sides, hold('open'), channels('index'))
  const paired = pairedHandLibrary(model)
  return { version: '2.1.1', poses: {...poses,...paired.poses}, gestures: {...gestures,...paired.gestures} }
}
