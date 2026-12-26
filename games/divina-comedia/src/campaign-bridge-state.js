import {indexObstacles} from '@travessia/engine'
import {Game} from './jogo.js'
import {campaignBridgeLayout,FIRST_LINK} from './campaign-bridge-layout.js'
import {newSeed} from './relevo.js'
import {progression} from './dons.js'
import {custom,campaign} from './mundo.js'
const IDS=FIRST_LINK.encounter.map(e=>e.id)
export function readFirstLink(data) {
  const c=data.connection
  if(c?.id!==FIRST_LINK.id || data.chapter!==0 || c.version!==1 ||
    !Array.isArray(c.seeds)||c.seeds.length!==2||c.seeds[0]!==data.seeds?.[0]||c.seeds?.[1]!==data.seeds?.[1]||
    !Array.isArray(c.defeated)||c.defeated.some(x=>!IDS.includes(x))||
    !['entry','cleared'].includes(c.checkpoint))return null
  if(c.checkpoint==='cleared'&&IDS.some(id=>!c.defeated.includes(id)))return null
  const v=c.player, player=v&&[v.hp,v.mana,v.energy,v.yaw,v.pitch].every(Number.isFinite)&&v.hp>=0&&v.hp<=200&&v.mana>=0&&v.mana<=100&&v.energy>=0&&v.energy<=100&&Math.abs(v.pitch)<=1.49&&typeof v.equipped==='string'&&Array.isArray(v.cooldowns)&&v.cooldowns.length<=9&&v.cooldowns.every(e=>Array.isArray(e)&&e.length===2&&typeof e[0]==='string'&&Number.isFinite(e[1])&&e[1]>=0&&e[1]<=60)?v:null
  return {id:c.id,version:1,seeds:[...c.seeds],checkpoint:c.checkpoint,defeated:[...new Set(c.defeated)],player}
}
function adaptMouth(g,field,side){
  g.field=field
  g.connectionMouth=side
  const inCut=o=>Math.abs(o.x)<5 && side*o.z>49
  // No floating scenery in the carved pass. Remain in original seeded
  // coordinates elsewhere, adjusting only terrain contacts touched by cut.
  g.scenery=g.scenery.filter(o=>!inCut(o)).map(o=>side*o.z>45?{...o,y:field.height(o.x,o.z)}:o)
  g.obstacles=g.obstacles.filter(o=>!inCut(o))
  indexObstacles(g.obstacles)
}
export function firstLinkEntranceSolids(){
  return Array.from({length:9},(_,i)=>({x:(i-4)*.46,z:FIRST_LINK.entry,r:.32,h:3.3}))
}
export function firstLinkEntryAllowed(g){
  const p=g.p
  return g.i===FIRST_LINK.from && !g.data.free && g.mode==='play' && g.mission.finished &&
    Math.abs(p.x)<=2.05 && p.z<=FIRST_LINK.entry && p.z>=FIRST_LINK.entry-7
}
export function prepareFirstLink(game){
  if(game.i!==0||game.data.free||custom||campaign) return null
  game.data.seeds[1]??=newSeed()
  const data=structuredClone(game.data)
  data.chapter=1
  delete data.connection
  const next=new Game(data,()=>{},{physicalBrasa:game.physicalBrasa})
  const layout=campaignBridgeLayout(game.field,next.field)
  adaptMouth(game,layout.source,-1)
  adaptMouth(next,layout.destination,1)
  return {next,layout}
}
// Atomic gameplay adoption of the already prepared actual chapter. No scene,
// camera, motion, actor or resource reset belongs in this operation.
export function adoptFirstLink(g,next){
  if(g.i!==0||next.i!==1||!g.mission.finished||g.data.free)throw new Error('Unfinished first campaign link')
  const p=g.p,guide=g.guide,book=g.book,loadout=g.loadout,viewState=g.view
    // Adopt the prepared real chapter's mission/boat/terrain/game resources;
    // keep identity, resources, camera and ability clock of the live actor.
    for(const key of ['region','seed','items','star','spawns','stranger','scenery','environment','crate','footfall','level','mission','trial','waves','mount','arrival','quiet','entered'])g[key]=next[key]
    g.data.chapter=g.i=1;g.data.levels[1]=g.level
    g.data.seeds[1]=next.seed
    g.mission.game=g;g.trial.g=g;g.mission.refresh()
    // The continuous journey is the same visit: preserve the actual book's
    // private practice-token registry as well as cooldowns and profile.
    const prog=progression(g.data,null);g.book=book;g.order=prog.order
    loadout.available=id=>id==='sword'||!!g.book.rank(id);g.loadout=loadout;g.p=p;g.guide=guide;g.view=viewState
    g.friends=[guide,...next.friends.slice(1)]
    g.mobs=[]
    g.arrival=g.time;g.entered=0;g.quiet=0;g.mode='play'

}
