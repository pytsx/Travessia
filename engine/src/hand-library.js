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

export function handLibrary(model) {
  if (!['man', 'woman'].includes(model)) throw new RangeError('Unknown hand profile')
  const poses = {
    fist: {
      source:prepare(.13),
      fingers:{thumb:{clip:'sit-exit',phase:.5,fromSide:'l'}},
      joints:{'pinky-1':{...prepare(.13),adjust:{spread:-.09}}},
    },
    open: { source: prepare(1), fingers: {
      index: { clip: 'talk', phase: 0, fromSide: 'r' }, middle: { clip: 'talk', phase: 0, fromSide: 'r' },
    } },
    grip: { source: prepare(.32), fingers: { thumb: {clip:'talk',phase:0,fromSide:'r'} } },
    pinch: model === 'man' ? {
      source: prepare(.42), fingers: { index: prepare(.276), thumb: prepare(.15) },
      joints: {
        'index-1': prepare(.18), 'index-3': prepare(.55),
        'thumb-1': { ...prepare(.15), adjust: { spread: .12 } },
      },
    } : {
      source: prepare(.42), fingers: { index: prepare(.27), thumb: prepare(.485) },
    },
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
    add('pinch', change('open', 'pinch'), channels('thumb', 'index'))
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
