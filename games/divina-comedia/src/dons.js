import { AbilityBook } from '@travessia/engine'
import {recordBrasaRelease} from './brasa-ready-state.js'
import { castCameraImpulse } from './cast-camera.js'
import {vegetationAreaVisibility} from './vegetation-area-visibility.js'
import { angle, turn, dist, ground } from './mundo.js'

import { gameSpec } from '../game.js'
export const gifts = gameSpec.abilities
export const slots = ['sword', ...Object.keys(gifts)]
import {starters,unlockChapters} from './adventure-content.js'
export {starters,unlockChapters}
// The engine issues a one-use receipt for a paid cast. Practice improves
// efficiency inside the current form. Only a teacher can change its rank.
class ApprenticeBook extends AbilityBook {
  improve(){return false}
  progress(id){
    const rank=this.rank(id)
    if(!rank)return {rank,sublevel:0,earned:0,need:0}
    const need=gifts[id].practice[rank-1]??24
    const earned=Math.min(need,Math.max(0,this.profile.practice[id]||0))
    return {rank,earned,need,sublevel:earned===need?3:earned>=need/2?2:1}
  }
  sublevel(id){return this.progress(id).sublevel}
  current(id){
    const base=super.current(id)
    return base&&{...base,cost:base.cost-this.sublevel(id)+1}
  }
  recordPractice(token){
    const id=this.practices.get(token)
    if(!id)return null
    this.practices.delete(token)
    const before=this.progress(id)
    if(before.rank!==token.rank||before.earned===before.need)return null
    this.profile.practice[id]=before.earned+1
    const next=this.progress(id)
    return {id,...next,advanced:next.sublevel!==before.sublevel}
  }
  teach(id){
    const {rank,sublevel}=this.progress(id)
    if(!rank||sublevel!==3||!gifts[id].ranks[rank])return null
    this.profile.ranks[id]=rank+1
    this.profile.practice[id]=0
    return {id,advanced:true,from:rank,to:rank+1,...this.progress(id)}
  }
}
export function progression(s, studio,defeatMastery=true) {
  if (!starters.includes(s.origin)) s.origin = 'fire'
  const order = [
    s.origin,
    ...starters.filter((id) => id !== s.origin),
    'heal',
    'bolt',
    'ward',
    'gust',
    'drain',
  ]
  if(s.openWorld){
    const book=new ApprenticeBook(gifts,(s.gifts??={}))
    book.unlock(s.origin)
    return {book,order}
  }
  const book = new AbilityBook(gifts, (s.gifts ??= {}),{defeatMastery})
  const open = s.free || studio
  for (const [i, id] of order.entries()) if (open || s.chapter >= unlockChapters[i]) book.unlock(id)
  if (open) {
    book.reward('practice', 10)
    book.reward('practice-expanded', 6)
  } else {
    for (let i = 0; i <= s.chapter; i++) if (s.levels[i]?.taken?.length) book.reward('chapter-' + i)
    for (const i of s.stars) book.reward('star-' + i)
  }
  return { book, order }
}

export function aligned(g, point, range, cone = 0.23) {
  const p = g.p,
    heading = g.effectiveAim?.() ?? p,
    d = dist(p, point)
  if (d > range || !g.canSee(p, point)) return false
  if (d < 1.8 && g.i !== 7) return true
  if (d < 0.3) return false
  const pitch = Math.atan2(ground(g.field, point.x, point.z) + 1.5 - g.eye(p), d)
  return (
    Math.abs(turn(heading.yaw, angle(p, point))) < cone + 0.6 / d &&
    Math.abs(heading.pitch - pitch) < cone + 0.7 / d
  )
}

// Resolve a gift against the authoritative game world. Both a normal paid
// cast and the once-earned rank release use this exact effect path.
// Immutable presentation context accompanies only the actual resolved effect
// emitted by the existing authority path. It is not a cast request or save.
const giftPresentation=(kind,rank,sublevel,heavy,source)=>Object.freeze({kind,rank,sublevel,heavy:!!heavy,source})
function applyGift(g,id,heavy,rank,base,{combatOnly=false,presentation}={}){
  const p=g.p,heading=g.effectiveAim?.()??p
  let useful=false,projectile=null,ward=false,cameraTravel=null,missedTarget=false
  const toward = target => ({ x: target.x-p.x, y:g.eye(target)-g.eye(p), z:target.z-p.z })
  const r = heavy
    ? {
        ...base,
        damage: (base.damage ?? 0) * 1.65,
        radius: (base.radius ?? 0) + 4,
        hp: (base.hp ?? 0) * 1.5,
        seconds: (base.seconds ?? 0) + 2,
      }
    : base
  const ritual = !combatOnly && g.trial?.spell(id, r,presentation)
  if (ritual) { return {useful:true,ritual:true,projectile,ward,cameraTravel} }
  if (id === 'fire') {
    const rangeM=r.reachM[heavy?'hold':'tap']
    g.shoot(p, g.aim(rangeM, 0.135, true), 'fire', r.damage,0,null,{maxDistanceM:rangeM})
    projectile = g.shots.at(-1)
    projectile.rank = rank
    projectile.heavy = heavy
  } else if (id === 'ice') {
    g.send('nova', { x: p.x, z: p.z, radius: r.radius, presentation })
    g.sparks(p, 'ice', 36,undefined,presentation)
    for (const m of g.alive)
      if (dist(p, m) < r.radius && g.canSee(p, m)) {
        const freeze = m.boss ? 1.4 : rank === 3 ? 4 : 2.7
        const before = [m.hp,m.frozenUntil,m.stun]
        g.effects.apply('freeze', m, g.time, { freeze, stun: m.boss ? .75 : g.time+freeze-g.time, amount:r.damage }, p)
        useful ||= m.hp < before[0] || m.frozenUntil > (before[1]??0) || m.stun > (before[2]??0)
      }
  } else if (id === 'pull') {
    const targets = heavy ? near(g, r.range) : [g.aim(r.range, 0.21, true)].filter(Boolean)
    if (!targets.length) {
      if(combatOnly)return null
      missedTarget=true
    }
    // Only paid input casts carry presentation metadata. The actual rank
    // release path keeps its own existing gameplay and cinematic behavior.
    if(!combatOnly&&targets.length)cameraTravel=toward(heavy?g.nearest(targets):targets[0])
    for (const m of targets) {
      g.tether(m,'pull',null,presentation)
      const before = [m.hp,m.boundUntil,m.pulling,m.stun]
      g.effects.apply('bind',m,g.time,{stun:m.boss ? .45 : 1.15},p)
      g.effects.apply('pull',m,g.time,{},p)
      g.effects.apply('damage',m,g.time,{amount:r.damage},p)
      useful ||= m.hp < before[0] || m.boundUntil > (before[1]??0) || m.pulling > (before[2]??0) || m.stun > (before[3]??0)
    }
  } else if (id === 'bolt' || id === 'drain') {
    let m = g.aim(gifts[id].targetRangeM, 0.21, true)
    if (heavy && id === 'drain') m = g.nearest(near(g, gifts.drain.chargedAreaM))
    if (!m) {
      if(combatOnly)return null
      missedTarget=true
    }
    if(!combatOnly&&m)cameraTravel=toward(m)
    const chain = !!m && id === 'bolt' && g.effects.combine('conduction',m,g.time)
    if (chain) g.send('toast', 'Laço + Raio · Condução')
    const count = heavy ? 4 : chain ? 3 : 1
    let previous = null
    const seen = new Set()
    for (let i = 0; i < count && m; i++) {
      seen.add(m)
      const hp = m.hp, stun=m.stun
      g.tether(m, id, id === 'bolt' ? previous : null,presentation)
      previous = m
      g.effects.apply('damage',m,g.time,{amount:r.damage*(i ? .72 : 1)},p,{combo:chain?'conduction':undefined})
      if (id === 'drain') g.effects.apply('restore',p,g.time,{amount:(hp-m.hp)*.5},m)
      else g.effects.apply('shock',m,g.time,{},p)
      useful ||= m.hp < hp || m.stun > (stun??0)
      const from = id === 'bolt' ? m : p
      if (i + 1 < count)
        m = g.nearest(
          g.alive.filter(
            (x) =>
              !seen.has(x) && dist(x, from) < (id === 'bolt' ? gifts.bolt.chainHopM : gifts.drain.chargedAreaM) && g.canSee(from, x),
          ),
          from,
        )
    }
  } else if (id === 'gust') {
    const enemies = near(g, gifts.gust.areaM).filter(
      (m) => heavy || Math.abs(turn(heading.yaw, angle(p, m))) < 0.85,
    )
    if (!enemies.length&&combatOnly) return null
    for (const m of enemies) {
      const before=[m.hp,m.stun,m.wind,m.push]
      const frozen = g.effects.combine('shatter',m,g.time)
      if (frozen) {
        g.send('toast', 'Geada + Vendaval · Estilhaço')
      }
      push(g, m, r.range)
      g.effects.apply('damage',m,g.time,{amount:r.damage*(frozen||1)},p)
      useful ||= m.hp < before[0] || m.stun > (before[1]??0) || m.wind < before[2] || m.push !== before[3]
    }
    g.send('nova', { x: p.x, z: p.z, radius: gifts.gust.areaM, kind: 'gust',presentation })
  } else if (id === 'heal') {
    if (combatOnly && p.hp >= p.max && !heavy && !(g.boss?.kind === 'Dragão do Lete' && g.boss.duel.cast))
      return null
    if (heavy) for (const m of near(g,gifts.heal.chargedAreaM)) { const hp=m.hp; g.effects.apply('damage',m,g.time,{amount:Math.round(r.hp*.6)},p); useful ||= m.hp<hp }
    const before=[p.hp,p.energy]
    g.effects.apply('restore',p,g.time,{amount:r.hp},p)
    if (rank === 3) g.effects.apply('energize',p,g.time,{},p)
    useful ||= p.hp > before[0] || p.energy > before[1]
    g.sparks(p, 'holy', 40,undefined,presentation)
  } else if (id === 'ward') {
    g.effects.apply('protect',p,g.time,{seconds:r.seconds},p)
    p.mirror = heavy
    ward = true
    p.wardRank = rank
    if (heavy) for (const m of near(g, gifts.ward.chargedAreaM)) { const before=[m.stun,m.wind,m.push]; push(g,m,gifts.ward.chargedPushM); useful ||= m.stun>(before[0]??0)||m.wind<before[1]||m.push!==before[2] }
    g.sparks(p, 'ward', 36,undefined,presentation)
  }
  return {useful,projectile,ward,cameraTravel,missedTarget}
}
function finishGiftEffect(g,id){
  const p=g.p
  let useful=false
  const duel = g.boss?.duel
  if (duel?.started && !duel.frost && !duel.spec) duel.reprise = id
  if (id === 'heal' && duel?.cast && g.boss.kind === 'Dragão do Lete') {
    duel.breakGuard(g, g.boss, 'Eunoé', 3)
    g.effects.apply('damage',g.boss,g.time,{amount:65},p)
    useful = true
  }
  return useful
}

// Shared real release sound and sparks for paid and earned casts.
function giftFeedback(g,id,heavy,presentation,projectile,missedTarget=false){
  const p=g.p
  if (heavy) {
    g.fx('burst', 0.58)
    g.sparks(p, id === 'heal' ? 'holy' : id, 46,undefined,presentation,projectile?Object.freeze({kind:'gift-release',projectile}):undefined)
  }else if(missedTarget){
    // An accepted empty release has source feedback, not a fabricated
    // tether, projectile contact, target damage or useful practice.
    g.sparks(p,id,18,undefined,presentation)
  }
  g.fx(
    {
      ice: 'ice',
      fire: 'cast',
      pull: 'dash',
      heal: 'bell',
      ward: 'bell',
      bolt: 'clash',
      gust: 'dash',
      drain: 'cast',
    }[id],
  )
}

// No extra input, mana, cooldown, cast counter or practice token. The Game
// consumes its earned grant first; native release feedback is shared.
export function releaseRankGift(g,id,rank){
  return g.withDefeatResolution(()=>releaseRankGiftEffect(g,id,rank),true)
}
function releaseRankGiftEffect(g,id,rank){
  const gift=gifts[id],base=gift?.ranks?.[rank-1]
  if(!base)return false
  const heavy=typeof gift.alt==='string'&&gift.alt.length>0
  const presentation=giftPresentation(id,rank,1,heavy,'earned')
  const result=applyGift(g,id,heavy,rank,base,{combatOnly:true,presentation})
  if(!result)return false
  if(result.projectile){result.projectile.rankBonus=true;result.projectile.sublevel=1}
  if(result.ward){g.p.wardPractice=null;g.p.wardBonus=true}
  finishGiftEffect(g,id)
  giftFeedback(g,id,heavy,presentation,result.projectile)
  return true
}

export function castGift(g,id,heavy=false){
  return g.withDefeatResolution(()=>castGiftEffect(g,id,heavy))
}
function castGiftEffect(g,id,heavy){
  if(g.loadout.active!==id)return
  const p=g.p,book=g.book
  if(!book.rank(id)||(id==='fire'&&p.wait>0))return
  const rank=book.rank(id),sublevel=book.sublevel(id)
  if(g.open&&heavy&&rank===1)return
  const presentation=giftPresentation(id,rank,sublevel,heavy,'paid')
  let outcome=null
  const action=book.castTracked(id,g.time,p.mana,base=>!!(outcome=applyGift(g,id,heavy,rank,base,{presentation})),
    heavy ? 1.6 : 1,
  )
  if (!action) {
    const base=book.current(id),cost=heavy?Math.ceil(base.cost*1.6):base.cost
    if(p.mana<cost)g.send('toast', 'Mana insuficiente')
    else if(book.remaining(id,g.time))g.send('toast','Aguarde a recarga')
    return
  }
  p.rankReleaseVisual=null
  const {spec,token} = action
  let {useful,projectile,ward,cameraTravel}=outcome
  if(projectile){
    projectile.practiceToken=token;projectile.sublevel=sublevel
    if(id==='fire')recordBrasaRelease(g,projectile)
    // Accepted paid cast, not a VFX or an extra terrain action. The host
    // only consumes this payload where it exposes an editable capability.
    const stimulus=gifts[id]?.physicalStimulus?.[heavy?'hold':'tap']
    const stimulusSource=g.voxelSelvaFar?g.voxelPreview?.magicSource:!g.voxelMode?(g.vegetationResponse?.sourceId??g.heightfieldVisit?.sourceId):null
    if(stimulus&&stimulusSource)projectile.physicalStimulus=Object.freeze({...stimulus,sourceId:stimulusSource})
    const heat=gifts[id]?.thermalStimulus?.[heavy?'hold':'tap']
    const heatSource=!g.voxelMode&&g.materialRegion?g.materialState?.sourceId:null
    if(heat&&heatSource)projectile.thermalStimulus=Object.freeze({...heat,sourceId:heatSource})
  }
  if(ward){p.wardPractice=token;p.wardBonus=false}
  useful = finishGiftEffect(g,id) || useful
  p.mana = Math.max(0, p.mana - spec.cost)
  p.heavy = heavy
  p.castRank = rank
  p.castSublevel=sublevel
  p.castAbility = id
  p.castVariant = heavy ? 'hold' : 'tap'
  p.castKind = id === 'heal' ? 'holy' : id
  p.castDuration = heavy ? 0.64 : id === 'fire' ? 0.33 : 0.46
  p.cast = p.castDuration * (heavy ? 0.73 : 1)
  if (id === 'fire') p.wait = spec.cooldown
  if (id === 'ice') p.iceCD = spec.cooldown
  if (id === 'heal') p.healCD = spec.cooldown
  g.data.spells++
  // A paid release is independent of actor admission. No ritual, earned
  // release, preview/voxel/bridge or scene-owned fallback. One visit-owned
  // packet; the physical receiver still validates actual visible plants.
  const area=gifts[id]?.areaStimulus?.[heavy?'hold':'tap'],reaction=g.vegetationResponse
  if(area&&!outcome.ritual&&g.i===0&&!g.data.free&&!g.voxelMode&&!g.connection&&g.forestVisit?.reaction===reaction&&g.forestVisit.matches(g)&&!reaction.state.disposed){
    const {halfAngleRad,heightM,...authored}=area,aim=g.effectiveAim?.()??p,
      positionM=[p.x,g.eye(p)-.3,p.z],direction=[Math.sin(aim.yaw),0,-Math.cos(aim.yaw)]
    reaction.queueArea({...authored,version:1,sourceId:reaction.sourceId,eventId:'area:'+g.data.spells,tick:reaction.state.tick+1,positionM,direction,shape:'sphere'},
      {halfAngleRad,heightM,visibility:()=>vegetationAreaVisibility(g,positionM,authored.radiusM)})
  }
  // Independent generic thermal area receiver, same accepted paid edge.
  // It is not a wind packet, combat effect, ignition command or VFX.
  const areaHeat=gifts[id]?.thermalStimulus?.[heavy?'hold':'tap']
  if(!projectile&&!outcome.ritual&&areaHeat?.mode==='thermal-extraction')
    g.materialState?.extractArea(g,areaHeat,g.data.spells)
  giftFeedback(g,id,heavy,presentation,projectile,outcome.missedTarget)
  // Paid cast only; the earned rank release has no camera impulse.
  if(projectile)cameraTravel={x:projectile.vx,y:projectile.vy,z:projectile.vz}
  const heading=g.effectiveAim?.()??p
  const impulse=castCameraImpulse(id,{rank,heavy,yaw:heading.yaw,pitch:heading.pitch,
    travel:cameraTravel,projectile:projectile?.from===p})
  if(impulse)g.queueCameraImpulse(impulse)
  g.send('cast', id)
  if(useful&&(!book.mastery||!outcome.ritual))g.learn(token)
}

function near(g, radius) {
  return g.alive.filter((m) => dist(m, g.p) < radius && g.canSee(g.p, m))
}
function push(g, m, range) {
  g.effects.apply('repel',m,g.time,{},g.p)
  g.effects.apply('impulse',m,g.time,{distance:range},g.p)
}
export function shove(g, m, dt) {
  const v=m.push
  const k=Math.min(dt,v.left)/(v.duration??0.32)
  m.x+=v.x*k
  m.z+=v.z*k
  if ((v.left -= dt) <= 0) m.push = null
}
export function pullStep(g, m, dt) {
  m.pulling -= dt
  const d = dist(m, g.p)
  if (d <= 1.85 || !g.canSee(m, g.p)) {
    m.pulling = 0
    return
  }
  const { x, z } = m,
    t = Math.min(d - 1.85, dt * 75) / d
  m.x+=(g.p.x-x)*t
  m.z+=(g.p.z-z)*t
}
