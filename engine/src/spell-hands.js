import * as T from 'three'
import { upperBody } from './upper-body.js'

const { clamp, smoothstep } = T.MathUtils
const digitPattern = /^(index|middle|ring|pinky|thumb)_0[123]_[lr]$/
const sides = ['l', 'r']
const fingerNames=['index','middle','ring','pinky','thumb']
const legacyHands=Object.freeze({weapon:'r',magic:'l'})
export const oppositeHand=side=>side==='r'?'l':'r'
// Equipment/ability hand ownership is supplied by the game. The historical
// split remains the default; a shared dominant hand is a valid policy.
export function resolveActionHands(value){
  if(value==null)return legacyHands
  if(!sides.includes(value.weapon)||!sides.includes(value.magic))throw new TypeError('Invalid action hand')
  return value
}

const vector = () => new T.Vector3()
const quaternion = () => new T.Quaternion()

// An interaction frame rooted at the actual shoulder line. The game declares
// time-normalized palm targets in this frame, in model metres relative to
// shoulder midpoint; the engine has no knowledge of any spell/ability name.
export function defineHandInteraction({ activeHands, phases, fingerWeights, markers={prepared:.25,released:.48,recover:.76}, prepareClip = 'prepare', releaseClip = 'cast', castFromPrepared = false }) {
  if(!Number.isFinite(markers.prepared)||!Number.isFinite(markers.released)||!Number.isFinite(markers.recover)||!(0<markers.prepared&&markers.prepared<markers.released&&markers.released<markers.recover&&markers.recover<1)) throw new TypeError('Invalid hand phase markers')
  if(typeof castFromPrepared!=='boolean')throw new TypeError('Invalid cast phase mapping')
  if(typeof prepareClip!=='string'||!prepareClip||typeof releaseClip!=='string'||!releaseClip) throw new TypeError('Invalid authored clip name')
  if (!Array.isArray(activeHands) || !activeHands.length || new Set(activeHands).size !== activeHands.length ||
    activeHands.some(side => !sides.includes(side))) throw new TypeError('Invalid hand slots')
  if(fingerWeights!=null && (typeof fingerWeights!=='object'||Array.isArray(fingerWeights)||
    Object.keys(fingerWeights).some(side=>!activeHands.includes(side))))throw new TypeError('Invalid finger slots')
  const fingers=Object.freeze(Object.fromEntries(activeHands.map(side=>{
    const weights=fingerWeights?.[side]??{}
    if(typeof weights!=='object'||Array.isArray(weights)||Object.entries(weights).some(([name,value])=>!fingerNames.includes(name)||!Number.isFinite(value)||value<0||value>1))
      throw new TypeError('Invalid native finger weights')
    return [side,Object.freeze({...weights})]
  })))
  if (!Array.isArray(phases) || phases.length < 2 || phases[0].at !== 0 || phases.at(-1).at !== 1)
    throw new TypeError('Hand interaction phases must span 0..1')
  let last = -1
  const clean = phases.map(({ at, hands, anchor }) => {
    if (!Number.isFinite(at) || at <= last || at > 1) throw new TypeError('Unordered hand phase')
    last = at
    const slots = {}
    for (const side of activeHands) {
      const { position, normal } = hands?.[side] ?? {}
      if (!Array.isArray(position) || position.length !== 3 || position.some(v => !Number.isFinite(v) || Math.abs(v) > 1) ||
        !Array.isArray(normal) || normal.length !== 3 || normal.some(v => !Number.isFinite(v)) || Math.hypot(...normal) < .01)
        throw new TypeError('Invalid palm target')
      slots[side] = Object.freeze({ position: Object.freeze([...position]), normal: Object.freeze([...normal]) })
    }
    const weights=Object.fromEntries(activeHands.map(side=>[side,anchor?.[side]??(anchor?0:1)]))
    const sum=Object.values(weights).reduce((a,b)=>a+b,0)
    if(!Number.isFinite(sum)||sum<=0||Object.values(weights).some(v=>!Number.isFinite(v)||v<0))
      throw new TypeError('Invalid hand anchor weights')
    for(const side of activeHands)weights[side]/=sum
    return Object.freeze({ at, hands: Object.freeze(slots), anchor:Object.freeze(weights) })
  })
  return Object.freeze({ activeHands: Object.freeze([...activeHands]), fingerWeights:fingers, phases: Object.freeze(clean), markers:Object.freeze({...markers}), prepareClip, releaseClip, castFromPrepared })
}

// Mirror the data contract rather than fabricating new bones or clips.
export function mirrorHandInteraction(profile){
  const mirror=v=>[-v[0],v[1],v[2]]
  return defineHandInteraction({
    activeHands:profile.activeHands.map(oppositeHand),markers:profile.markers,
    fingerWeights:Object.fromEntries(profile.activeHands.map(side=>[oppositeHand(side),profile.fingerWeights?.[side]??{}])),
    prepareClip:profile.prepareClip,releaseClip:profile.releaseClip,castFromPrepared:profile.castFromPrepared,
    phases:profile.phases.map(({at,hands,anchor})=>({at,
      hands:Object.fromEntries(profile.activeHands.map(side=>[oppositeHand(side),{
        position:mirror(hands[side].position),normal:mirror(hands[side].normal),
      }])),
      anchor:Object.fromEntries(profile.activeHands.map(side=>[oppositeHand(side),anchor[side]])),
    })),
  })
}

// Select one declared interaction from the accepted action snapshot. Both
// camera rigs and the preview receive the same validated immutable profile.
export function resolveRankInteraction(profiles,rank=1,variant='tap'){
  if(!profiles)return undefined
  const id=Number.isSafeInteger(rank)&&rank>0?rank:1
  const entry=Object.hasOwn(profiles,id)?profiles[id]:profiles[1]
  if(entry?.activeHands)return entry
  return entry?.[variant==='hold'?'hold':'tap']??entry?.tap??entry?.hold
}
export function handInteractionPhase(input = {}) {
  const profile = input.handInteraction
  if (!profile || !input.magic || input.armed || !(input.charge > 0 || input.casting || input.castPhase > 0)) return null
  const charging = input.charge > 0
  // Existing charge/cast clock is the only source of phase. Held charge
  // stops at the declared preparation marker. Immediate-authority casts can
  // opt into advancing from the ready pose instead of replaying a windup
  // after the action has already fired. No additional action clock.
  const {prepared,released,recover}=profile.markers
  const castPhase=clamp(input.castPhase??0,0,1)
  const phase = charging ? prepared * clamp(input.charge,0,1) : input.heavy||profile.castFromPrepared?prepared+(1-prepared)*castPhase:castPhase
  const gain = charging ? smoothstep(phase,0,prepared*.48) :
    (input.heavy ? 1 : profile.castFromPrepared?smoothstep(castPhase,0,.10):smoothstep(phase,0,prepared*.72)) * (1-smoothstep(phase,recover,1))
  return {profile, phase, gain, charging, stage:phase<prepared?'prepare':phase<released?'ready':phase<recover?'release':'recover'}
}

function phasePair(state){
  const {profile,phase}=state
  const end=Math.max(1,profile.phases.findIndex(p=>p.at>=phase))
  const a=profile.phases[end-1],b=profile.phases[end]
  return [a,b,smoothstep(phase,a.at,b.at)]
}

// Presentation-only point: blend actual world/render socket positions using
// the game's phase-declared weights. This never claims a hit or projectile.
export function handInteractionAnchor(state, slots, out){
  if(!state)return false
  const [a,b,t]=phasePair(state)
  if(state.profile.activeHands.some(side=>!slots[side]?.isVector3))return false
  let x=0,y=0,z=0
  for(const side of state.profile.activeHands){const w=T.MathUtils.lerp(a.anchor[side],b.anchor[side],t),p=slots[side];x+=p.x*w;y+=p.y*w;z+=p.z*w}
  out.set(x,y,z)
  return true
}
function sampled(clip, name) {
  const t = clip?.tracks.find(track => track.name === name + '.quaternion')
  return t ? { duration: clip.duration, sample: t.createInterpolant() } : null
}

// Preserve the native pose + authored finger curves; IK corrects contact
// toward the requested palm targets without moving, stretching or rescaling
// any bone. No secondary action timer, no view-specific profile.
export function handInteractionSampler(bones, clips) {
  const root = bones.root.parent
  const upper = upperBody(bones)
  const shoulders = vector(), scratch = vector(), model = quaternion()
  const normal = vector(), palmAxis = vector(), world = quaternion()
  const correction = quaternion(), result = quaternion(), current = quaternion(), frame=quaternion(), authoredQ=quaternion()
  const euler=new T.Euler(0,0,0,'YXZ')
  const target = vector()
  const curves = new WeakMap()
  const continuity=Object.fromEntries(sides.map(side=>[side,{state:null,initialized:false,chain:['upperarm_','lowerarm_','hand_'].map(name=>({bone:bones[name+side],last:quaternion()}))}]))
  // Smooth only consecutive realtime poses. A seek to a different action
  // phase (e.g. a replay/preview) samples the exact requested pose, not stale
  // history. The authority, phase and contact clocks are never delayed.
  function smoothPose(side,state,dt,starting=false){
    if(!Number.isFinite(dt)||dt<=0)return
    const entry=continuity[side],last=entry.state
    const continuous=entry.initialized&&dt<=.10&&(
      state&&last&&state.profile===last.profile&&(last.heavy===state.heavy&&Math.abs(state.phase-last.phase)<=.12||last.charging&&!state.charging)
      ||state&&!last&&starting||!state&&last)
    if(continuous){
      const amount=dt*32
      for(const {bone,last} of entry.chain)bone.quaternion.copy(last.rotateTowards(bone.quaternion,amount))
    }
    for(const {bone,last} of entry.chain)last.copy(bone.quaternion)
    entry.state=state;entry.initialized=true
  }
  const digits = Object.entries(bones).filter(([name]) => digitPattern.test(name)).map(([name,bone]) => ({
    name, bone, side: name.at(-1), finger:name.slice(0,name.indexOf('_')), rest: bone.quaternion.clone(),
  }))
  function tracks(profile){
    if(!curves.has(profile)){
      if(!clips[profile.prepareClip]||!clips[profile.releaseClip]) throw new RangeError('Missing authored hand clip')
      curves.set(profile, digits.map(({name})=>({
        prepare:sampled(clips[profile.prepareClip],name),release:sampled(clips[profile.releaseClip],name),
      })))
    }
    return curves.get(profile)
  }
  return function apply(input,dt) {
    const state = handInteractionPhase(input)
    if (!state || state.gain <= 0) {
      for(const side of sides){
        // A newly equipped item immediately owns its original grip and pose.
        if(input.armed||!input.magic)continuity[side].state=null
        smoothPose(side,state&&state.profile.activeHands.includes(side)?{...state,heavy:!!input.heavy}:null,dt,!!state&&(input.castPhase??0)<.10)
      }
      return false
    }
    const {profile,phase,charging} = state
    // The immediate tap retains its existing accepted phase/anchor contract;
    // visually ease into the constrained joint pose over the first frames.
    const gain=!charging&&!input.heavy&&profile.castFromPrepared
      ? Math.min(state.gain,smoothstep(input.castPhase??0,0,.18)) : state.gain
    const [a,b,t]=phasePair(state)
    root.updateWorldMatrix(true,true)
    // Model-space shoulder center supplies support for different humanoid
    // dimensions while existing root orientation follows the actual actor.
    shoulders.copy(bones.upperarm_l.getWorldPosition(scratch))
      .add(bones.upperarm_r.getWorldPosition(scratch)).multiplyScalar(.5)
    root.worldToLocal(shoulders)
    root.getWorldQuaternion(model)
    for(const side of profile.activeHands){
      const from=a.hands[side],to=b.hands[side]
      if(!from||!to)continue
      target.fromArray(from.position).lerp(scratch.fromArray(to.position),t).add(shoulders)
      // Align interaction frame with supplied aim (camera only supplies its
      // existing pitch/yaw; profile itself remains identical).
      const pitch=clamp(input.pitch??0,-.75,.75)
      const yaw=clamp(input.yaw??0,-.5,.5)
      frame.setFromEuler(euler.set(-pitch,yaw,0,'YXZ'))
      target.sub(shoulders).applyQuaternion(frame).add(shoulders)
      root.localToWorld(target)
      normal.fromArray(from.normal).normalize()
      correction.setFromUnitVectors(normal,scratch.fromArray(to.normal).normalize())
      result.identity().slerp(correction,t)
      normal.applyQuaternion(result).applyQuaternion(frame).applyQuaternion(model)
      const hand=bones['hand_'+side]
      hand.getWorldQuaternion(current)
      palmAxis.set(side==='l'?1:-1,0,0).applyQuaternion(current)
      correction.setFromUnitVectors(palmAxis.normalize(),normal)
      // Limit roll from the actual sampled/gesture wrist in each pose.
      // The arm-contact solver enforces a stable anatomical hinge plane.
      result.identity().slerp(correction,Math.min(1,.82/Math.max(.0001,correction.angleTo(world.identity()))))
        .multiply(current)
      upper.articulate(side,target,result,gain)
      smoothPose(side,{...state,heavy:!!input.heavy},dt,charging?input.charge<.12:(input.castPhase??0)<.10)
      hand.updateWorldMatrix(true,true)
    }
    const authored=tracks(profile)
    for(let i=0;i<digits.length;i++){
      const {bone,side,rest,finger}=digits[i]
      if(!profile.activeHands.includes(side))continue
      const ready=profile.markers.prepared
      const clip=charging||phase<=ready?authored[i].prepare:authored[i].release
      const normalized=charging||phase<=ready?clamp(phase/ready,0,1):clamp((phase-ready)/(1-ready),0,1)
      // Open rest mixed with the existing authored finger shape: the
      // interaction uses actual captured curves and deterministic phase.
      const q=clip?authoredQ.fromArray(clip.sample.evaluate(normalized*clip.duration)).normalize():rest
      const weight=profile.fingerWeights?.[side]?.[finger]??.50
      result.copy(rest).slerp(q,weight)
      bone.quaternion.slerp(result,gain)
    }
    root.updateWorldMatrix(true,true)
    return true
  }
}
