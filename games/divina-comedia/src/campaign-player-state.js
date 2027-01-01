import {gifts} from './dons.js'
// A bridge's live checkpoint already conserves paid mana and cooldowns.
// Preserve the remaining accepted persistent-on-actor effect as well, not
// its gesture, original duration, input, practice token or release event.
function readWard(value){
  const spec=Number.isInteger(value?.rank)&&gifts.ward.ranks[value.rank-1]
  // Heavy Ward follows the existing +2 s cast rule.
  const duration=spec&&(spec.seconds+(value.mirror===true?2:0))
  return spec&&Number.isFinite(value.left)&&value.left>0&&value.left<=duration+1e-8&&typeof value.mirror==='boolean'
    ?{rank:value.rank,left:Math.min(value.left,duration),mirror:value.mirror}:null
}
export function captureCampaignPlayer(g){
  const p=g.p
  const snapshot={hp:p.hp,mana:p.mana,energy:p.energy,yaw:p.yaw,pitch:p.pitch,equipped:p.equipped,cooldowns:[...g.book.cooldowns].map(([id,at])=>[id,Math.max(0,at-g.time)]).filter(([,left])=>left>0)}
  const ward=readWard({rank:p.wardRank,left:(p.wardUntil??0)-g.time,mirror:p.mirror})
  if(p.hp>0&&ward&&g.book.rank('ward')>=ward.rank)snapshot.ward=ward
  return snapshot
}
export function restoreCampaignPlayer(g,v,equip=id=>g.equip(id)){
  // Death preserves the established canonical restart; old v1 saves retain
  // exactly the existing HP, mana, energy, equipment and cooldown semantics.
  if(!v||!(v.hp>0))return false
  Object.assign(g.p,{hp:Math.min(g.p.max,v.hp),mana:v.mana,energy:v.energy,yaw:v.yaw,pitch:v.pitch})
  equip(v.equipped)
  for(const [id,left] of v.cooldowns)if(g.book.rank(id))g.book.cooldowns.set(id,g.time+left)
  const ward=readWard(v.ward)
  if(ward&&g.book.rank('ward')>=ward.rank)
    // Render and combat query the same authoritative deadline. No synthetic
    // ability use, particle burst, refund, mastery credit, or replayed token.
    Object.assign(g.p,{wardUntil:g.time+ward.left,wardRank:ward.rank,mirror:ward.mirror,wardPractice:null,wardBonus:false})
  return true
}
export function readCampaignPlayer(v){
  const player=v&&[v.hp,v.mana,v.energy,v.yaw,v.pitch].every(Number.isFinite)&&v.hp>=0&&v.hp<=200&&v.mana>=0&&v.mana<=100&&v.energy>=0&&v.energy<=100&&Math.abs(v.pitch)<=1.49&&typeof v.equipped==='string'&&Array.isArray(v.cooldowns)&&v.cooldowns.length<=9&&v.cooldowns.every(e=>Array.isArray(e)&&e.length===2&&typeof e[0]==='string'&&Number.isFinite(e[1])&&e[1]>=0&&e[1]<=60)?v:null
  // Invalid optional effect data cannot retire an otherwise valid v1
  // checkpoint. Legacy profiles simply have no accepted protection to restore.
  let normalized=player
  if(player&&Object.hasOwn(player,'ward')){
    normalized={...player};delete normalized.ward
    const ward=readWard(player.ward)
    if(ward&&player.hp>0)normalized.ward=ward
  }
  return normalized
}

// A crossing has one exclusive owner of origin changes and recovery.
// Outside it, a save may only anchor on a stable, unoccupied dry surface.
// No locomotion inputs, transient impulses or attack tokens are replayed.
function stable(g,p){
  return Number.isFinite(p?.x)&&Number.isFinite(p?.z)&&Math.max(Math.abs(p.x),Math.abs(p.z))<51&&
    g.field.submerged(p,g.time,g.climate.state.swell)<=.03&&!g.obstructed(p,p,g.p.r)
}
export function saveVisit(g){
  const {data:s,p}=g
  if(s.free||s.connection||g.connection?.active||g.mode==='dead'||s.done||p.hp<=0){
    delete s.visit
    return
  }
  if(g.mode!=='play')return
  const previous=s.visit?.region===g.i?s.visit.at:null
  const at=p.y<=.02&&Math.abs(p.vy)<.2&&stable(g,p)?{x:p.x,z:p.z}:previous
  s.visit={region:g.i,seed:g.seed,at,player:captureCampaignPlayer(g)}
}
export function resumeVisit(g,equip){
  const {data:s}=g,v=s.visit
  if(!v||s.free||s.connection||s.done||v.region!==g.i||v.seed!==g.seed)return
  const player=readCampaignPlayer(v.player)
  if(!player||!(player.hp>0)||!['sword',...g.order].includes(player.equipped))return
  if(stable(g,v.at)){g.p.x=v.at.x;g.p.z=v.at.z}
  restoreCampaignPlayer(g,player,equip)
}
