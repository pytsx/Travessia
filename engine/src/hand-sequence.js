// Data adapter. The catalog, layer mixer, IK and host time all keep their
// current owners. Nothing in a document is a callback or a socket binding.
import {
  createHandPerformance, createNativeHandCatalog, defineDigitalPose,
  defineHandGesture, handChannels, standardHandCatalog,
} from './hand-poses.js'

const profiles = new Map()
const sides = ['l','r']
function check(condition, field) {
  if (!condition) throw new TypeError('Hand sequence: ' + field)
}
function record(value, keys) {
  check(value && typeof value === 'object' && !Array.isArray(value) &&
    [Object.prototype,null].includes(Object.getPrototypeOf(value)) &&
    (!keys || Object.keys(value).every(k => keys.includes(k))), keys?.join('/') ?? 'object')
}
const valid = id => typeof id === 'string' && /^[a-z][a-z0-9-]{0,47}$/.test(id)
const range = (n,min,max) => Number.isFinite(n) && n >= min && n <= max
function freeze(value) {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) freeze(child)
    Object.freeze(value)
  }
  return value
}
function poseFrom(catalog, raw) {
  record(raw, ['base','joints'])
  check(valid(raw.base) && Object.hasOwn(catalog.poses,raw.base), 'pose base')
  const base = catalog.poses[raw.base]
  record(raw.joints,handChannels.digits)
  const joints = {...base.joints}
  for (const [name,adjust] of Object.entries(raw.joints)) {
    record(adjust,['roll','flex','spread'])
    const source = joints[name] ?? base.fingers[name.split('-')[0]] ?? base.source
    // Absolute adjustment from the original sample, never cumulative.
    joints[name] = {...source,adjust:{...source.adjust,...adjust}}
  }
  return defineDigitalPose({...base,joints})
}
function select(catalog, poses, clip) {
  const {hand,gesture,pose,mask} = clip
  check([...sides,'both'].includes(hand) && (('gesture' in clip) !== ('pose' in clip)), 'source/hand')
  const hands = hand === 'both' ? sides : [hand]
  let source
  if ('pose' in clip) {
    check(valid(pose) && poses.has(pose), 'custom pose')
    source = defineHandGesture({hands, phases:[0,1].map(at=>({at,
      hands:Object.fromEntries(hands.map(s=>[s,{pose:poses.get(pose)}]))}))})
  } else {
    check(valid(gesture) && Object.hasOwn(catalog.gestures,gesture), 'gesture')
    source = catalog.gestures[gesture]
  }
  // Unilateral entries have authored siblings. Never reflect a calibrated
  // local rotation by guessed signs or silently expand the source mask.
  const entries = hands.map(s => {
    const g = source.hands.includes(s) ? source :
      catalog.gestures[gesture.replace(/-[lr]$/, '-'+s)]
    check(g?.hands.includes(s) && g.phases.length===source.phases.length &&
      g.phases.every((f,i)=>f.at===source.phases[i].at), 'hand variant')
    return g
  })
  let channels
  if ('mask' in clip) {
    check(Array.isArray(mask) && mask.length>0 && mask.length<=16, 'mask')
    channels = mask.flatMap(key=>{
      check(typeof key==='string', 'channel')
      const matches = handChannels.all.filter(ch=>ch===key || ch.split('-')[0]===key)
      check(matches.length,'channel')
      return matches
    })
    check(new Set(channels).size===channels.length, 'repeated channel')
  }
  const mapHands = fn => Object.fromEntries(hands.map((s,i)=>[s,fn(s,entries[i])]))
  return defineHandGesture({hands, markers:source.markers,
    mask:mapHands((s,g)=>{
      check(!channels || channels.every(ch=>g.mask[s].includes(ch)), 'mask outside source')
      return channels ?? g.mask[s]
    }),
    phases:source.phases.map(({at},i)=>({at,hands:mapHands((s,g)=>{
      const frame = g.phases[i].hands[s]
      return channels && !channels.includes('wrist') ? {pose:frame.pose} : frame
    })})),
  })
}
function prepare(raw) {
  record(raw,['format','version','id','revision','model','catalogVersion','speed','cancel','clips','poses','markers'])
  check(raw.format==='travessia.hand-sequence' && raw.version===1 && valid(raw.id) &&
    Number.isSafeInteger(raw.revision) && raw.revision>0, 'format/version/id/revision')
  check(['man','woman'].includes(raw.model),'model')
  if (!profiles.has(raw.model)) profiles.set(raw.model,createNativeHandCatalog(raw.model))
  const catalog = raw.catalogVersion===standardHandCatalog.version ? standardHandCatalog : profiles.get(raw.model)
  check(raw.catalogVersion===catalog.version,'catalogVersion')
  check(range(raw.speed,.1,4),'speed')
  record(raw.cancel,['release'])
  check(range(raw.cancel.release,.04,3),'release')
  record(raw.poses)
  check(Object.keys(raw.poses).length<=32,'pose count')
  const poses = new Map()
  for (const [key,pose] of Object.entries(raw.poses)) {
    check(valid(key),'pose id')
    poses.set(key,poseFrom(catalog,pose))
  }
  check(Array.isArray(raw.clips) && raw.clips.length>0 && raw.clips.length<=16,'clips (1–16)')
  const ids = new Set()
  const tracks = []
  let length = 0
  for (const clip of raw.clips) {
    record(clip,['id','gesture','pose','hand','mask','start','duration','intensity','priority','curve','speed','fadeIn','fadeOut'])
    const {id,start,duration,intensity,priority,curve,speed,fadeIn,fadeOut} = clip
    check(valid(id) && !ids.has(id),'clip id')
    ids.add(id)
    check(range(start,0,60) && range(duration,.05,60) && range(speed,.1,4) &&
      range(duration/speed,.05,60) && range(intensity,0,1) &&
      Number.isInteger(priority) && range(priority,-100,100), 'clip timing/priority')
    check(['linear','smooth'].includes(curve) && range(fadeIn,0,duration) &&
      range(fadeOut,0,duration) && fadeIn+fadeOut<=duration, 'envelope')
    const gesture = select(catalog,poses,clip)
    const end = start+duration/speed
    for (const other of tracks) {
      if (other.priority!==priority || other.end<=start+1e-9 || end<=other.offset+1e-9) continue
      const prior = other.segments[0].gesture
      check(!gesture.hands.some(s=>gesture.mask[s].some(ch=>prior.mask[s]?.includes(ch))),
        'overlapping channels at equal priority: '+other.id+' / '+id)
    }
    length = Math.max(length,end)
    tracks.push({id,offset:start,end,priority,curve,amplitude:intensity,
      fadeIn:fadeIn/speed,fadeOut:fadeOut/speed,segments:[{gesture,duration:duration/speed}]})
  }
  check(length<=60 && length/raw.speed<=60, 'duration > 60s')
  check(Array.isArray(raw.markers) && raw.markers.length<=32,'markers')
  const names = new Set()
  const markers = Array.from(raw.markers,m=>{
    record(m,['id','at'])
    check(valid(m.id) && !names.has(m.id) && range(m.at,0,length),'marker id/time')
    names.add(m.id)
    return {id:m.id,at:m.at/raw.speed}
  }).sort((a,b)=>a.at-b.at)
  // Existing layer IDs must have a total order even for nonconcurrent
  // clips. Later starts win at an exact shared cut (no double ownership).
  const ordered = tracks.sort((a,b)=>a.priority-b.priority || a.offset-b.offset)
    .map(({end,...track},priority)=>({...track,priority}))
  return {catalog,config:{speed:raw.speed,tracks:ordered},duration:length/raw.speed,markers:freeze(markers)}
}

export function defineHandSequence(raw) {
  prepare(raw)
  return freeze(structuredClone(raw))
}
export function compileHandSequence(raw) {
  const {catalog,config,duration,markers} = prepare(raw)
  const release = raw.cancel.release
  return Object.freeze({duration,markers,release,bind(bones,clips) {
    const plan = createHandPerformance(bones,clips,catalog,config,{halfOpen:true})
    return Object.freeze({catalogMarkers:plan.markers, sample(time,{occupied,cancelAt}={}) {
      return plan.sample(time,{occupied,cancelAt,release})
    }})
  }})
}

export function handSequenceRegistry() {
  const items = new Map()
  return Object.freeze({
    register(raw) {
      const doc = defineHandSequence(raw)
      const key = doc.id+'@'+doc.revision
      check(!items.has(key), 'already registered: '+key)
      items.set(key,doc)
      return doc
    },
    get(id,revision) { return items.get(id+'@'+revision) },
    list() { return [...items.values()] },
  })
}
