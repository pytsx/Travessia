export const baseContextual = Object.freeze(['idle', 'talk', 'attack', 'guard', 'cast', 'prepare', 'death', 'hit'])
export const humanMotionCatalog = Object.freeze({
  locomotion: Object.freeze(['walk', 'run', 'back', 'right', 'left', 'jump', 'land']),
  contextual: Object.freeze([...baseContextual,
    'crouch-idle', 'crouch-walk', 'drive', 'kneel-work', 'torch', 'interact', 'pickup', 'push',
    'sit-enter', 'sit-idle', 'sit-exit', 'sit-talk', 'walk-formal', 'dance', 'roll', 'hit-head']),
  aquatic: Object.freeze(['tread', 'swim', 'sit']),
})

