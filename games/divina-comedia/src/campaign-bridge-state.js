import {indexObstacles,finishSteps,climate,spatialClimate} from '@travessia/engine'
import {Game} from './jogo.js'
import {campaignBridgeLayoutSteps,FIRST_LINK,campaignLinkFor} from './campaign-bridge-layout.js'
import {newSeed} from './relevo.js'
import {progression,gifts} from './dons.js'
import {custom,campaign,layoutSteps} from './mundo.js'
import {gameRiverLoop} from './river-loop.js'
export function readCampaignLink(data) {
  const link=campaignLinkFor(data.chapter),c=data.connection
  if(!link||data.free)return null
  const ids=link.encounter.map(e=>e.id)
  if(c?.id!==link.id||c.version!==1||
    !Array.isArray(c.seeds)||c.seeds.length!==2||c.seeds[0]!==data.seeds?.[link.from]||c.seeds[1]!==data.seeds?.[link.to]||
    !Array.isArray(c.defeated)||c.defeated.some(x=>!ids.includes(x))||
    !['entry','cleared'].includes(c.checkpoint)||
    (link.farewell&&data.levels?.[link.from]?.farewell!==true))return null
  if(c.checkpoint==='cleared'&&ids.some(id=>!c.defeated.includes(id)))return null
  const v=c.player, player=v&&[v.hp,v.mana,v.energy,v.yaw,v.pitch].every(Number.isFinite)&&v.hp>=0&&v.hp<=200&&v.mana>=0&&v.mana<=100&&v.energy>=0&&v.energy<=100&&Math.abs(v.pitch)<=1.49&&typeof v.equipped==='string'&&Array.isArray(v.cooldowns)&&v.cooldowns.length<=9&&v.cooldowns.every(e=>Array.isArray(e)&&e.length===2&&typeof e[0]==='string'&&Number.isFinite(e[1])&&e[1]>=0&&e[1]<=60)?v:null
  // Invalid optional effect data cannot retire an otherwise valid v1
  // checkpoint. Legacy profiles simply have no accepted protection to restore.
  let normalized=player
  if(player&&Object.hasOwn(player,'ward')){
    normalized={...player};delete normalized.ward
    const ward=readWard(player.ward)
    if(ward&&player.hp>0)normalized.ward=ward
  }
  const destinationWeather=normalized?.hp>0?readDestinationWeather(data,link,c.destinationWeather):null
  return {id:c.id,version:1,seeds:[...c.seeds],checkpoint:c.checkpoint,defeated:[...new Set(c.defeated)],player:normalized,...(destinationWeather?{destinationWeather}:{})}
}
// The two regional clocks intentionally retain their distinct authored
// solar profiles. While travelling, G/H explicitly affect both; a living
// checkpoint must not restore just the source and silently reset the
// destination. Keep only the existing bounded clock receipt, never grids.
const sameClock=(a,b)=>{
  if(a===b)return true
  if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false
  const keys=Object.keys(a)
  return keys.length===Object.keys(b).length&&keys.every(k=>Object.hasOwn(b,k)&&sameClock(a[k],b[k]))
}
function readDestinationWeather(data,link,record){
  if(record?.version!==1||record.linkId!==link.id||record.chapter!==link.to||
    !Number.isSafeInteger(record.seed)||record.seed!==data.seeds?.[link.to]||
    !Number.isSafeInteger(record.weatherSeed)||record.weatherSeed!==data.seeds?.[0]||
    !Number.isFinite(record.fieldTime)||record.fieldTime<0||record.fieldTime>1e9||
    !Number.isFinite(data.weatherFieldTime)||Math.abs(record.fieldTime-data.weatherFieldTime)>1e-7||
    !Number.isFinite(record.value?.base?.time)||record.value.base.time<0||record.value.base.time>record.fieldTime+1e-7)return null
  // Reuse the engine's clock/checkpoint validation. A tiny temporary field
  // is only a canonical validation probe; it is not installed in the game
  // and no regional state or time is advanced. Reject partial fallback
  // (valid base but malformed spatial envelope, or vice versa).
  try{
    const base=climate({checkpoint:record.value.base})
    const canonical=spatialClimate(base,{seed:record.weatherSeed,size:4,cell:1,phaseTime:record.fieldTime,checkpoint:record.value}).checkpoint()
    if(!sameClock(canonical,record.value))return null
    return {version:1,linkId:record.linkId,chapter:record.chapter,seed:record.seed,weatherSeed:record.weatherSeed,fieldTime:record.fieldTime,value:canonical}
  }catch{return null}
}
export function recordCampaignDestinationWeather(g,next,checkpoint,link=campaignLinkFor(g.i)){
  if(!link||!(g.p.hp>0)){
    delete checkpoint.destinationWeather
    return
  }
  // Game.save has already recorded the global time. A prepared field from
  // an earlier tick cannot be relabelled as a current observation.
  const observation=next.climate?.state.spatial?readDestinationWeather(g.data,link,{
    version:1,linkId:link.id,chapter:next.i,seed:next.seed,weatherSeed:g.data.seeds[0],fieldTime:next.climate.fieldTime,value:next.climate.checkpoint(),
  }):null
  if(observation)checkpoint.destinationWeather=observation
  else if(!readDestinationWeather(g.data,link,checkpoint.destinationWeather))delete checkpoint.destinationWeather
}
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
export function restoreCampaignPlayer(g,v){
  // Death preserves the established canonical restart; old v1 saves retain
  // exactly the existing HP, mana, energy, equipment and cooldown semantics.
  if(!v||!(v.hp>0))return false
  Object.assign(g.p,{hp:Math.min(g.p.max,v.hp),mana:v.mana,energy:v.energy,yaw:v.yaw,pitch:v.pitch})
  g.equip(v.equipped)
  for(const [id,left] of v.cooldowns)if(g.book.rank(id))g.book.cooldowns.set(id,g.time+left)
  const ward=readWard(v.ward)
  if(ward&&g.book.rank('ward')>=ward.rank)
    // Render and combat query the same authoritative deadline. No synthetic
    // ability use, particle burst, refund, mastery credit, or replayed token.
    Object.assign(g.p,{wardUntil:g.time+ward.left,wardRank:ward.rank,mirror:ward.mirror,wardPractice:null,wardBonus:false})
  return true
}
function adaptMouth(g,field){
  // The authored mouth changes field/scenery identity and source IDs. An
  // already prepared but unstarted forest can be rebuilt; an active visit
  // cannot be silently reauthored or have its reaction clock reset.
  if(g.forestVisit){
    if(g.field===field&&g.connectionMouth!==null)return
    if(g.forestVisit.reaction.state.tick!==0)throw Error('Cannot reauthor active forest mouth')
    g.disposeForestVisit()
  }
  const changed=g.field!==field
  g.field=field
  g.bindEnvironmentSurface(field)
  if(changed||!g.riverLoop)g.riverLoop=gameRiverLoop(g)
  g.connectionMouth=campaignLinkFor(g.i)?-1:1
  const sides=[...(g.i>0?[1]:[]),...(campaignLinkFor(g.i)?[-1]:[])]
  const inCut=o=>Math.abs(o.x)<5 && sides.some(side=>side*o.z>49)
  g.scenery=g.scenery.filter(o=>!inCut(o)).map(o=>sides.some(side=>side*o.z>45)?{...o,y:field.height(o.x,o.z)}:o)
  g.obstacles=g.obstacles.filter(o=>!inCut(o))
  indexObstacles(g.obstacles)
}
export function campaignEntranceSolids(link=FIRST_LINK){
  return Array.from({length:9},(_,i)=>({x:(i-4)*.46,z:link.entry,r:.32,h:3.3}))
}
export function campaignApproachAllowed(g,link=campaignLinkFor(g.i)){
  const p=g.p
  return !!link && g.i===link.from && !g.data.free && g.mode==='play' && g.mission.finished &&
    !g.mount?.rider && !p.deck && Math.abs(p.x)<=2.05 && p.z<=link.entry && p.z>=link.entry-7
}
export function campaignFarewellPending(g,link=campaignLinkFor(g.i)){
  return !!link?.farewell && g.level.farewell!==true
}
export function campaignFarewellApproach(g,link=campaignLinkFor(g.i)){
  return campaignFarewellPending(g,link)&&g.mode==='play'&&g.mission.finished&&!g.mount?.rider&&!g.p.deck&&Math.abs(g.p.x)<=2.05&&g.p.z<=link.entry+2&&g.p.z>=link.entry-7
}
export function completeCampaignFarewell(g,link=campaignLinkFor(g.i)){
  if(!campaignFarewellPending(g,link)||g.mode!=='outro'||!g.mission.finished)return false
  g.level.farewell=true;g.mode='play';g.save();return true
}
export function campaignEntryAllowed(g,link=campaignLinkFor(g.i)){
  return campaignApproachAllowed(g,link)&&!campaignFarewellPending(g,link)
}
// Plan from the already prepared destination without mutating its live
// scenery/field or the current visit's save. Adoption validates the seeds.
export function planCampaignLink(game,from=game.i){return finishSteps(planCampaignLinkSteps(game,from))}
export function* planCampaignLinkSteps(game, from=game.i){
  const link=campaignLinkFor(from)
  if(!link||game.data.free||custom||campaign)return null
  const destinationWeather=from===game.i?readCampaignLink(game.data)?.destinationWeather:null
  const data=structuredClone(game.data)
  data.chapter=link.to;delete data.connection
  // The prepared Game's ordinary climate restore gate expects its own
  // chapter and the shared weather seed; keep the actual destination's
  // terrain/solar recipe and restore only the saved local clock.
  if(destinationWeather?.linkId===link.id)
    data.weatherFieldCheckpoint={chapter:link.to,seed:destinationWeather.weatherSeed,value:destinationWeather.value}
  data.seeds[link.to]??=newSeed()
  const source=yield* layoutSteps(link.from,data.seeds[link.from],data.genesis,data.genesisAge,data.genesisWindSeed),destination=yield* layoutSteps(link.to,data.seeds[link.to],data.genesis,data.genesisAge,data.genesisWindSeed)
  const next=new Game(data,()=>{},{physicalBrasa:game.physicalBrasa,defeatMastery:game.defeatMastery,mossEvolutionEnabled:game.mossEvolutionEnabled});yield
  const connectionLayout=yield* campaignBridgeLayoutSteps(source.field,destination.field,link,{adaptSource:from===game.i?base=>game.prepareHeightfieldVisit(base)?.field:null})
  adaptMouth(next,connectionLayout.destination)
  next.prepareMossHabitat()
  return {next,layout:connectionLayout,link,sourceSeed:data.seeds[link.from]}
}
export function prepareCampaignLink(game,plan=null){return finishSteps(prepareCampaignLinkSteps(game,plan))}
export function* prepareCampaignLinkSteps(game,plan=null){
  const link=campaignLinkFor(game.i)
  if(!link||game.data.free||custom||campaign)return null
  if(!plan||plan.link!==link||plan.sourceSeed!==game.seed||plan.next.data.genesis!==game.data.genesis||plan.next.data.genesisAge!==game.data.genesisAge||plan.next.data.genesisWindSeed!==game.data.genesisWindSeed||(game.data.seeds[link.to]!=null&&game.data.seeds[link.to]!==plan.next.seed))plan=yield* planCampaignLinkSteps(game)
  game.data.seeds[link.to]=plan.next.seed
  adaptMouth(game,plan.layout.source)
  return plan
}
// Atomic gameplay adoption of the prepared actual next chapter. Preserve the
// living pilgrim, camera, and private ability token registry across all links.
export function adoptCampaignLink(g,next,link=campaignLinkFor(g.i)){
  if(!link||g.i!==link.from||next.i!==link.to||next.data.genesis!==g.data.genesis||next.data.genesisAge!==g.data.genesisAge||next.data.genesisWindSeed!==g.data.genesisWindSeed||!g.mission.finished||g.data.free||g.mount?.rider||g.p.deck||campaignFarewellPending(g,link))throw new Error('Unfinished campaign link')
  g.saveMossEvolution?.()
  const previousForest=g.forestVisit
  const p=g.p,oldGuide=g.guide,book=g.book,loadout=g.loadout,viewState=g.view
  const guide=oldGuide.face===next.guide.face?oldGuide:next.guide
  if(guide!==oldGuide)Object.assign(guide,{x:oldGuide.x,z:oldGuide.z,y:oldGuide.y,yaw:oldGuide.yaw,vy:oldGuide.vy,support:oldGuide.support,grounded:oldGuide.grounded})
  // The step/contact clock follows the living pilgrim across regions, just
  // like the ability book and camera. The height callback reads the current
  // field each tick; importing the prepared world's zero phase would snap
  // first-person gait and footstep cadence at the seamless arrival.
  for(const key of ['region','seed','formation','items','star','spawns','stranger','scenery','crate','level','mission','trial','waves','mount','arrival','quiet','entered','riverLoop','vegetationResponse'])g[key]=next[key]
  g.adoptEnvironmentFrom(next)
  g.data.chapter=g.i=link.to;g.data.levels[link.to]=g.level
  g.data.seeds[link.to]=next.seed
  g.mission.game=g;g.trial.g=g;g.mission.refresh()
  const prog=progression(g.data,null,g.defeatMastery);g.book=book;if(g.book.mastery){g.book.mastery.resetVisit();g.book.practices=new WeakMap()}g.order=prog.order
  loadout.available=id=>id==='sword'||!!g.book.rank(id);g.loadout=loadout;g.p=p;g.guide=guide;g.view=viewState
  for(const a of [...g.mobs,...g.friends.filter(a=>a!==guide)])g.send('audio-stop-emitter',a.id!=null?`actor:${a.id}`:`friend:${a.face}`)
  g.friends=[guide,...next.friends.slice(1)]
  g.mobs=next.mobs;g.arrival=g.time;g.entered=0;g.quiet=0;g.mode='play'
  g.heightfieldVisit=null
  g.forestVisit=next.forestVisit??null;next.forestVisit=null
  g.mossHabitat=next.mossHabitat??null;next.mossHabitat=null
  g.mossHabitat?.pause(Math.round((g.weatherEpoch+g.time)*60))
  if(previousForest!==g.forestVisit)previousForest?.dispose()
}
// Preserve the first-link validation imports as narrow compatibility aliases.
export const readFirstLink=data=>data.chapter===0?readCampaignLink(data):null,prepareFirstLink=g=>g.i===0?prepareCampaignLink(g):null,adoptFirstLink=(g,next)=>adoptCampaignLink(g,next,FIRST_LINK)
export const firstLinkEntryAllowed=g=>campaignEntryAllowed(g,FIRST_LINK),firstLinkEntranceSolids=()=>campaignEntranceSolids(FIRST_LINK)
