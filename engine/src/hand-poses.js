// Catalogs and compositions contain data only. The game supplies the action
// phase; nothing here starts a timer, owns an item, authorizes a hit or casts.
import { handLibrary } from './hand-library.js'
import { Euler, MathUtils, Quaternion, Vector3 } from 'three'
import { upperBody } from './upper-body.js'

const digits=Object.freeze(['index','middle','ring','pinky','thumb'])
const sides=['l','r'], maxStages=64
const digitChannels=Object.freeze(digits.flatMap(d=>[1,2,3].map(j=>d+'-'+j)))
const channels=Object.freeze([...digitChannels,'wrist'])
export const handChannels=Object.freeze({digits:digitChannels,all:channels})
const validId=id=>typeof id==='string'&&/^[a-z][a-z0-9-]{0,63}$/.test(id)
const object=value=>value&&typeof value==='object'&&!Array.isArray(value)
const exact=(value,keys)=>object(value)&&Object.keys(value).every(key=>keys.includes(key))
const fraction=value=>Number.isFinite(value)&&value>=0&&value<=1
// Authored neighbourhood, in radians. Positive flexion closes either hand.
// Only proximal joints can spread. The thumb has more axial opposition.
export function handJointLimits(channel){
  if(!digitChannels.includes(channel))throw new RangeError('Unknown digit joint')
  const base=channel.endsWith('-1'),thumb=channel.startsWith('thumb-')
  return Object.freeze({flex:base?.14:.10,roll:base?(thumb?.12:.06):.025,spread:base?.12:0})
}
function sample(raw,channel){
  if(!exact(raw,['clip','phase','rotation','adjust','fromSide'])||!validId(raw.clip)||!fraction(raw.phase))throw new TypeError('Invalid authored digit sample')
  // Custom joint rotation is relative to the reviewed reference's local
  // frame. The runtime rejects large departures; no arbitrary bend axis
  // or synthetic motion is hidden behind the data contract.
  if(raw.fromSide!==undefined&&!sides.includes(raw.fromSide))throw new TypeError('Invalid source hand')
  let rotation
  if(raw.rotation!=null){
    if(raw.fromSide)throw new TypeError('Cannot reflect raw rotation')
    rotation=vector(raw.rotation,4,1)
    if(Math.abs(Math.hypot(...rotation)-1)>1e-3)throw new TypeError('Joint rotation must be unit')
  }
  let adjust
  if(raw.adjust!=null){
    const limits=handJointLimits(channel)
    if(rotation||!exact(raw.adjust,Object.keys(limits))||Object.entries(raw.adjust).some(
      ([key,n])=>!Number.isFinite(n)||Math.abs(n)>limits[key])||
      Math.hypot(...Object.values(raw.adjust))>.19)throw new RangeError('Joint adjustment exceeds limits')
    adjust=Object.freeze({...raw.adjust})
  }
  return Object.freeze({clip:raw.clip,phase:raw.phase,...(raw.fromSide?{fromSide:raw.fromSide}:{}),...(rotation?{rotation}:{}),...(adjust?{adjust}:{})})
}
// A pose uses one known clip sample, optionally overriding entire fingers
// with separate authored samples. No arbitrary Euler offsets or new bones.
export function defineDigitalPose(raw){
  if(!exact(raw,['source','fingers','joints'])||!raw.source||
    (raw.fingers!=null&&(!object(raw.fingers)||Object.keys(raw.fingers).some(name=>!digits.includes(name)))))
    throw new TypeError('Invalid digital pose')
  if(raw.joints!=null&&(!object(raw.joints)||Object.keys(raw.joints).some(name=>!digitChannels.includes(name))))
    throw new TypeError('Invalid digital joint override')
  return Object.freeze({source:sample(raw.source),fingers:Object.freeze(Object.fromEntries(
    Object.entries(raw.fingers??{}).map(([name,ref])=>[name,sample(ref)]))),
    joints:Object.freeze(Object.fromEntries(Object.entries(raw.joints??{}).map(([name,ref])=>[name,sample(ref,name)])))})
}
const source=(clip,phase)=>({clip,phase})
const open=source('prepare',1),closed=source('idle',0),curved=source('prepare',.25)
const pose=source=>defineDigitalPose({source})
export const standardDigitalPoses=Object.freeze({
  relaxed:pose(source('talk',0)),palm:pose(open),grasp:pose(curved),
  point:defineDigitalPose({source:closed,fingers:{index:open,thumb:curved}}),
})
function vector(raw,size,max){
  if(!Array.isArray(raw)||raw.length!==size||raw.some(n=>!Number.isFinite(n)||Math.abs(n)>max))
    throw new TypeError('Invalid wrist frame vector')
  return Object.freeze([...raw])
}
// Wrist frame quaternion is relative to the anchor frame, never a per-bone
// write. Optional named socket references must resolve to a live Object3D.
function palmTarget(raw){
  if(raw==null)return null
  if(!exact(raw,['space','socket','position','orientation','gain'])||!['shoulders','socket'].includes(raw.space)||
    (raw.space==='socket'?!validId(raw.socket):raw.socket!=null)||
    (raw.gain!=null&&!fraction(raw.gain))) throw new TypeError('Invalid palm target')
  const orientation=vector(raw.orientation,4,1),length=Math.hypot(...orientation)
  if(Math.abs(length-1)>1e-3)throw new TypeError('Wrist orientation must be a unit quaternion')
  return Object.freeze({space:raw.space,...(raw.space==='socket'?{socket:raw.socket}:{}),
    position:vector(raw.position,3,2),orientation,gain:raw.gain??1})
}
function handFrame(raw){
  if(!exact(raw,['pose','target'])||raw.pose==null)throw new TypeError('Invalid hand frame')
  const pose=typeof raw.pose==='string'?(validId(raw.pose)?raw.pose:null):defineDigitalPose(raw.pose)
  if(!pose)throw new TypeError('Invalid pose reference')
  return Object.freeze({pose,target:palmTarget(raw.target)})
}
export function defineHandGesture(raw){
  if(!exact(raw,['hands','phases','markers','mask'])||!Array.isArray(raw.hands)||!raw.hands.length||
    new Set(raw.hands).size!==raw.hands.length||raw.hands.some(side=>!sides.includes(side))||
    !Array.isArray(raw.phases)||raw.phases.length<2||raw.phases.length>maxStages||
    raw.phases[0]?.at!==0||raw.phases.at(-1)?.at!==1)throw new TypeError('Invalid hand gesture')
  const hands=Object.freeze([...raw.hands]),markers=raw.markers??{}
  if(!object(markers)||Object.keys(markers).length>maxStages||Object.entries(markers).some(([id,t])=>!validId(id)||!fraction(t)))
    throw new TypeError('Invalid gesture markers')
  let prev=-1
  const phases=raw.phases.map(frame=>{
    if(!exact(frame,['at','hands'])||!fraction(frame.at)||frame.at<=prev||
      !exact(frame.hands,hands)||hands.some(side=>!frame.hands[side]))throw new TypeError('Invalid gesture phase')
    prev=frame.at
    return Object.freeze({at:frame.at,hands:Object.freeze(Object.fromEntries(hands.map(side=>[side,handFrame(frame.hands[side])])))})
  })
  if(raw.mask!=null&&!exact(raw.mask,hands))throw new TypeError('Invalid gesture mask')
  const mask=Object.freeze(Object.fromEntries(hands.map(side=>{
    const defaults=phases.some(f=>f.hands[side].target)?channels:digitChannels
    const selected=raw.mask?.[side]??defaults
    if(!Array.isArray(selected)||!selected.length||new Set(selected).size!==selected.length||
      selected.some(ch=>!channels.includes(ch))||phases.some(f=>f.hands[side].target)&&!selected.includes('wrist'))
      throw new TypeError('Invalid channel mask')
    return [side,Object.freeze([...selected])]
  })))
  return Object.freeze({hands,mask,phases:Object.freeze(phases),markers:Object.freeze({...markers})})
}
function registry(raw,parse){
  if(!object(raw)||Object.keys(raw).length>128)throw new TypeError('Invalid hand catalog')
  return Object.freeze(Object.fromEntries(Object.entries(raw).map(([id,value])=>{
    if(!validId(id))throw new TypeError('Invalid catalog identifier')
    return [id,parse(value)]
  })))
}
function resolvePose(catalog,reference){
  if(typeof reference!=='string')return reference
  if(!Object.hasOwn(catalog.poses,reference))throw new RangeError('Unknown digital pose: '+reference)
  return catalog.poses[reference]
}
export function createHandPoseCatalog({version,poses={},gestures={}}){
  if(typeof version!=='string'||!/^\d+\.\d+\.\d+$/.test(version))throw new TypeError('Invalid hand catalog version')
  const c=Object.freeze({version,poses:registry(poses,defineDigitalPose),gestures:registry(gestures,defineHandGesture)})
  for(const g of Object.values(c.gestures))for(const f of g.phases)for(const h of Object.values(f.hands))resolvePose(c,h.pose)
  return c
}
// Catalog extension is immutable and explicit. No global registry, no silent
// replacement of an existing named gesture. Version identifies exact data.
export function extendHandPoseCatalog(catalog,{version,poses={},gestures={}}){
  if(version===catalog.version||Object.keys(poses).some(id=>Object.hasOwn(catalog.poses,id))||
    Object.keys(gestures).some(id=>Object.hasOwn(catalog.gestures,id)))throw new TypeError('Catalog conflict')
  return createHandPoseCatalog({version,poses:{...catalog.poses,...poses},gestures:{...catalog.gestures,...gestures}})
}
const single=(side,name)=>defineHandGesture({hands:[side],phases:[0,1].map(at=>({at,hands:{[side]:{pose:name}}}))})
// Model-relative generic two-hand silhouettes for the bundled humanoids.
// Approximation only: actual palm contact is deliberately not a catalog
// promise. A different rig may require its own calibrated targets.
const pairedPalms=distance=>defineHandGesture({hands:sides,phases:[0,1].map(at=>({
  at,hands:Object.fromEntries(sides.map(side=>[side,{pose:'palm',target:{
    space:'shoulders',position:[side==='l'?distance:-distance,.09,.37],
    orientation:[0,Math.sqrt(.9),Math.sqrt(.1),0],
  }}])),
})),markers:{held:.5}})
export const standardHandCatalog=createHandPoseCatalog({version:'1.0.0',poses:standardDigitalPoses,
  gestures:{...Object.fromEntries(sides.flatMap(side=>Object.keys(standardDigitalPoses).map(name=>[name+'-'+side,single(side,name)]))),
    'palms-apart':pairedPalms(.19),'palms-approach':pairedPalms(.065)}})
// Explicitly opt into the expanded data. Keep 1.x entries and references intact.
export function createNativeHandCatalog(model){
  const {version,poses,gestures}=handLibrary(model)
  // Rebind only the opt-in profile's two legacy closed shapes. The 1.0
  // registry, its extensions and the original mixer clips are untouched.
  return createHandPoseCatalog({version,
    poses:{...standardHandCatalog.poses,...poses,grasp:poses.grip,point:poses.tip},
    gestures:{...standardHandCatalog.gestures,...gestures},
  })
}
function resolveGesture(catalog,reference){
  if(typeof reference==='string'){
    if(!Object.hasOwn(catalog.gestures,reference))throw new RangeError('Unknown gesture: '+reference)
    return catalog.gestures[reference]
  }
  return defineHandGesture(reference)
}
// Durations/transition intervals are declarative relative units: the caller
// chooses the real action duration. Every segment must explicitly own the
// same slots; unoccupied/occupied ownership stays with the game.
export function composeHandGestures(catalog,segments){
  if(!Array.isArray(segments)||!segments.length||segments.length>maxStages)throw new TypeError('Invalid hand sequence')
  let total=0,slots,mask,phases=[],markers={}
  for(const [i,entry] of segments.entries()){
    if(!exact(entry,['gesture','duration','transition'])||
      !Number.isFinite(entry.duration)||entry.duration<=0||entry.duration>60||
      (i===0?entry.transition!=null&&entry.transition!==0:!Number.isFinite(entry.transition)||entry.transition<=0||entry.transition>60))
      throw new TypeError('Invalid gesture duration/transition')
    const g=resolveGesture(catalog,entry.gesture)
    slots??=g.hands;mask??=g.mask
    if(slots.some(side=>mask[side].length!==g.mask[side]?.length||mask[side].some(ch=>!g.mask[side].includes(ch))))throw new TypeError('Gesture channel mismatch')
    if(slots.length!==g.hands.length||slots.some(side=>!g.hands.includes(side)))throw new TypeError('Gesture slot mismatch')
    total+=entry.transition??0
    for(const f of g.phases){
      phases.push({at:total+f.at*entry.duration,hands:Object.fromEntries(slots.map(side=>{
        const h=f.hands[side];return [side,{pose:resolvePose(catalog,h.pose),target:h.target}]
      }))})
    }
    for(const [id,time] of Object.entries(g.markers))markers['s'+i+'-'+id]=total+time*entry.duration
    total+=entry.duration
  }
  if(phases.length>maxStages)throw new RangeError('Too many composed phases')
  return Object.freeze({catalogVersion:catalog.version,duration:total,
    gesture:defineHandGesture({hands:slots,mask,phases:phases.map(f=>({...f,at:f.at/total})),
      markers:Object.fromEntries(Object.entries(markers).map(([id,time])=>[id,time/total]))})})
}
// Runtime-only compilation caches immutable clip samples per joint. The
// caller restores/evaluates the native mixer before every application.
export function createHandGestureSampler(bones,clips,catalog,reference,{resolveSocket}={}){
  const gesture=resolveGesture(catalog,reference),out=new Quaternion(),cache=new Map()
  const rows=gesture.hands.flatMap(side=>digits.flatMap(digit=>[1,2,3].filter(j=>gesture.mask[side].includes(digit+'-'+j)).map(j=>{
    const name=digit+'_0'+j+'_'+side,bone=bones[name]
    if(!bone?.isBone)throw new RangeError('Missing authored digit joint: '+name)
    const frames=gesture.phases.map(f=>{
      const p=resolvePose(catalog,f.hands[side].pose),s=p.joints[digit+'-'+j]??p.fingers[digit]??p.source,k=name+':'+JSON.stringify(s)
      if(!cache.has(k)){
        const sampledName=digit+'_0'+j+'_'+(s.fromSide??side)
        const clip=Object.hasOwn(clips,s.clip)?clips[s.clip]:null
        const track=clip?.tracks.find(t=>t.name===sampledName+'.quaternion')
        if(!track)throw new RangeError('Missing authored digit track: '+k)
        const reference=new Quaternion().fromArray(track.createInterpolant().evaluate(clip.duration*s.phase)).normalize()
        // Both native digit hierarchies are reflected across local X.
        if(s.fromSide && s.fromSide!==side){
          reference.y*=-1
          reference.z*=-1
        }
        if(s.adjust){
          const {flex=0,roll=0,spread=0}=s.adjust,sign=side==='l'?1:-1
          reference.multiply(new Quaternion().setFromEuler(new Euler(flex,sign*roll,sign*spread)))
        }
        if(s.rotation){
          const custom=new Quaternion().fromArray(s.rotation).normalize()
          if(reference.angleTo(custom)>.20)throw new RangeError('Custom joint rotation exceeds authored neighborhood: '+name)
          cache.set(k,custom)
        }else cache.set(k,reference)
      }
      return cache.get(k)
    })
    return {bone,frames}
  })))
  const root=bones.root?.parent,hasTargets=gesture.phases.some(f=>gesture.hands.some(s=>f.hands[s].target))
  // Reuse the current anatomical IK, including bounded bend/roll; never a
  // second solver or camera-specific skeletal mutation.
  const upper=hasTargets?upperBody(bones):null
  const point=new Vector3(),point2=new Vector3(),center=new Vector3(),scratch=new Vector3()
  const orientation=new Quaternion(),orientation2=new Quaternion(),frame=new Quaternion()
  function target(t,p,q){
    if(!t)return false
    const anchor=t.space==='socket'?resolveSocket?.(t.socket):root
    if(!anchor?.isObject3D)return false
    p.fromArray(t.position)
    if(t.space==='shoulders'){
      center.copy(bones.upperarm_l.getWorldPosition(scratch)).add(bones.upperarm_r.getWorldPosition(scratch)).multiplyScalar(.5)
      root.worldToLocal(center);p.add(center)
    }
    anchor.updateWorldMatrix(true,false);anchor.localToWorld(p)
    q.fromArray(t.orientation).normalize().premultiply(anchor.getWorldQuaternion(frame))
    return true
  }
  return (phase,{gain=1,occupied=[]}={})=>{
    if(!fraction(phase)||!fraction(gain)||!Array.isArray(occupied)||occupied.some(s=>!sides.includes(s)))throw new TypeError('Invalid external gesture phase')
    if(gain===0)return {missing:[]}
    const end=Math.max(1,gesture.phases.findIndex(p=>p.at>=phase)),a=gesture.phases[end-1],b=gesture.phases[end]
    const t=MathUtils.smoothstep(phase,a.at,b.at),missing=[]
    if(upper&&gain>0)for(const side of gesture.hands){
      if(occupied.includes(side)||!gesture.mask[side].includes('wrist'))continue
      const ta=a.hands[side].target,tb=b.hands[side].target
      if(!ta&&!tb)continue
      // Missing socket disables this optional IK; never teleports to zero or
      // falls back to a foreign anchor. It does not imply gameplay contact.
      const okA=target(ta,point,orientation),okB=target(tb,point2,orientation2)
      if((ta&&!okA)||(tb&&!okB)){missing.push(side);continue}
      if(okA&&okB){
        point.lerp(point2,t);orientation.slerp(orientation2,t)
        upper.articulate(side,point,orientation,gain*MathUtils.lerp(ta.gain,tb.gain,t))
      }else if(okA)upper.articulate(side,point,orientation,gain*ta.gain*(1-t))
      else if(okB)upper.articulate(side,point2,orientation2,gain*tb.gain*t)
    }
    for(const {bone,frames} of rows){
      if(!occupied.includes(bone.name.at(-1)))bone.quaternion.slerp(out.copy(frames[end-1]).slerp(frames[end],t),gain)
    }
    return {missing}
  }
}
// Layer ordering is declared by the game. A higher priority can intentionally
// override precisely named channels; ambiguous equal-priority writes fail
// before any pose is applied. All layers share the caller's phase or receive
// explicit phases, never an independently advancing clock.
export function createHandGestureLayers(bones,clips,catalog,layers,options={}){
  if(!Array.isArray(layers)||!layers.length||layers.length>16)throw new TypeError('Invalid gesture layers')
  const used=new Set()
  const ordered=layers.map(raw=>{
    if(!exact(raw,['id','priority','gesture'])||!validId(raw.id)||used.has(raw.id)||
      !Number.isSafeInteger(raw.priority)||Math.abs(raw.priority)>100)throw new TypeError('Invalid gesture layer')
    used.add(raw.id)
    const g=resolveGesture(catalog,raw.gesture)
    return {...raw,g,apply:createHandGestureSampler(bones,clips,catalog,g,options)}
  }).sort((a,b)=>a.priority-b.priority)
  const claimed=new Set()
  for(const layer of ordered)for(const side of layer.g.hands)for(const ch of layer.g.mask[side]){
    const key=layer.priority+':'+side+':'+ch
    if(claimed.has(key))throw new TypeError('Ambiguous gesture layer channel: '+key)
    claimed.add(key)
  }
  return (phase,{gain=1,occupied=[],phases={},gains={}}={})=>{
    if(!fraction(phase)||!fraction(gain)||!Array.isArray(occupied)||occupied.some(s=>!sides.includes(s))||
      !exact(phases,ordered.map(l=>l.id))||Object.values(phases).some(p=>!fraction(p))||
      !exact(gains,ordered.map(l=>l.id))||Object.values(gains).some(g=>!fraction(g)))
      throw new TypeError('Invalid external layer phase')
    return ordered.map(l=>({id:l.id,...l.apply(Object.hasOwn(phases,l.id)?phases[l.id]:phase,{gain:gain*(Object.hasOwn(gains,l.id)?gains[l.id]:1),occupied})}))
  }
}

// Reflection of model-space targets exchanges anatomical slots. Socket IDs
// are explicit because mirrored props may use different named anchors.
// Fixed custom local quaternions must be authored for the destination rig.
export function mirrorHandGesture(raw,{sockets={},catalog=standardHandCatalog}={}){
  const g=defineHandGesture(raw),opposite=s=>s==='l'?'r':'l'
  function mirroredPose(p){
    p=resolvePose(catalog,p)
    if([p.source,...Object.values(p.fingers),...Object.values(p.joints)].some(s=>s.rotation))
      throw new TypeError('Author custom local joint rotation for the mirrored slot')
    return p
  }
  function mirroredTarget(t){
    if(!t)return null
    const [x,y,z]=t.position,[qx,qy,qz,qw]=t.orientation
    if(t.space==='socket'&&(!Object.hasOwn(sockets,t.socket)||!validId(sockets[t.socket])))
      throw new TypeError('Explicit mirrored socket required')
    return {...t,...(t.space==='socket'?{socket:sockets[t.socket]}:{}),
      position:[-x,y,z],orientation:[qx,-qy,-qz,qw]}
  }
  return defineHandGesture({hands:g.hands.map(opposite),mask:Object.fromEntries(g.hands.map(s=>[opposite(s),g.mask[s]])),markers:g.markers,
    phases:g.phases.map(f=>({at:f.at,hands:Object.fromEntries(g.hands.map(s=>[opposite(s),{
      pose:mirroredPose(f.hands[s].pose),target:mirroredTarget(f.hands[s].target),
    }]))}))})
}

// Pure mapping from the host clock to existing sequence/layer samplers.
// Scrubbing, looping and marker dispatch remain responsibilities of the host.
export function createHandPerformance(bones, clips, catalog, config, options = {}) {
  if (!exact(config, ['tracks','speed','amplitude']) || !Array.isArray(config.tracks) ||
      !config.tracks.length || config.tracks.length > 16) throw new TypeError('Invalid hand performance')
  const { speed = 1, amplitude = 1 } = config
  if (!Number.isFinite(speed) || speed < .1 || speed > 4 || !fraction(amplitude))
    throw new RangeError('Invalid speed or amplitude')
  const markers = []
  const tracks = config.tracks.map(track => {
    if (!exact(track, ['id','priority','segments','offset','amplitude','fadeIn','fadeOut','curve']))
      throw new TypeError('Invalid hand track')
    const { id, priority, offset = 0, amplitude = 1, fadeIn = 0, fadeOut = 0, curve = 'smooth' } = track
    const { duration, gesture } = composeHandGestures(catalog, track.segments)
    if (![offset,fadeIn,fadeOut].every(t => Number.isFinite(t) && t >= 0 && t <= 60) ||
        !['smooth','linear'].includes(curve) || !fraction(amplitude) || fadeIn + fadeOut > duration)
      throw new RangeError('Invalid hand envelope')
    for (const [name,phase] of Object.entries(gesture.markers))
      markers.push(Object.freeze({ track:id, name, time:(offset + phase * duration) / speed }))
    return { id, priority, offset, amplitude, fadeIn, fadeOut, duration, gesture, curve }
  })
  const apply = createHandGestureLayers(bones, clips, catalog,
    tracks.map(({id,priority,gesture}) => ({id,priority,gesture})), options)
  const duration = Math.max(...tracks.map(t => t.offset + t.duration)) / speed
  const phases = Object.create(null), gains = Object.create(null)
  function sample(time, { occupied = [], cancelAt = null, release = .18 } = {}) {
    if (!Number.isFinite(time) || time < 0 || !Number.isFinite(release) || release <= 0 ||
        (cancelAt !== null && (!Number.isFinite(cancelAt) || cancelAt < 0)))
      throw new RangeError('Invalid hand playback time')
    const frozen = cancelAt !== null && time >= cancelAt
    const elapsed = (frozen ? cancelAt : time) * speed
    const gain = amplitude * (frozen ? 1 - MathUtils.smoothstep(time - cancelAt, 0, release) : 1)
    for (const t of tracks) {
      const local = elapsed - t.offset
      phases[t.id] = MathUtils.clamp(local / t.duration, 0, 1)
      const ease = t.curve === 'linear' ? MathUtils.clamp : MathUtils.smoothstep
      const enter = t.fadeIn ? ease(local / t.fadeIn,0,1) : 1
      const exit = t.fadeOut ? ease((t.duration-local) / t.fadeOut,0,1) : 1
      const cut = options.halfOpen && elapsed >= t.offset+t.duration && elapsed < duration*speed
      gains[t.id] = local < 0 || local > t.duration || cut ? 0 : t.amplitude * enter * exit
    }
    return apply(0, { phases, gains, gain, occupied })
  }
  return Object.freeze({ duration, markers:Object.freeze(markers.sort((a,b) => a.time-b.time)), sample })
}

export { defineHandSequence, compileHandSequence, handSequenceRegistry } from './hand-sequence.js'
