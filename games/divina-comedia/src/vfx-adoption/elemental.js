import {compileVfx} from '@travessia/engine/vfx'
import {Vector3} from '@travessia/engine/three'
import {fixedStep} from '@travessia/engine'
import {gifts,masteryVisualScale} from '../gifts.js'
import ice from './ice.json' with {type:'json'}
import bolt from './bolt.json' with {type:'json'}
import ward from './ward.json' with {type:'json'}

const sets={ice:ice.recipes,bolt:bolt.recipes,ward:ward.recipes}
const kinds=new Set(Object.keys(sets))
export const elementalKind=kind=>kinds.has(kind)
const clamp=v=>Math.min(1,Math.max(0,v))
const copy=value=>new Vector3(value.x,value.y,value.z)
const finite=p=>p&&[p.x,p.y,p.z].every(Number.isFinite)
// Production emits frozen metadata at the authority boundary. Older event
// fixtures remain consumable, but a present malformed/mismatched tag never
// falls through to classification by color/count.
const metadata=(event,kind)=>{
  const m=event?.presentation
  if(m===undefined)return null
  if(!m||m.kind!==kind||!['paid','earned'].includes(m.source)||typeof m.heavy!=='boolean'||
    !Number.isInteger(m.rank)||m.rank<1||m.rank>3||!Number.isInteger(m.sublevel)||m.sublevel<1||m.sublevel>3)return false
  return {level:masteryVisualScale(m.rank,m.sublevel),heavy:Number(m.heavy)}
}
const handPlans=Object.fromEntries(Object.entries(sets).map(([kind,set])=>[kind,compileVfx(set.charge)]))
// Idle used a legacy palette too. Keep only C's subdued palm cores while
// equipping; active geometric/particle layers begin on charge/cast.
const idlePlans=Object.fromEntries(Object.entries(sets).map(([kind,set])=>[kind,compileVfx({
  ...set.charge,components:set.charge.components.filter(c=>kind==='ice'?/^(mist|point)-/.test(c.id):['glow','seed'].includes(c.id))
})]))
// Hand recipes are mutually exclusive in the native host. Derive the
// maximum live instanced facets + fragments from the actual compiled plans,
// rather than increasing every world pool after a dropped frame. Rounded to
// an 8-slot allocation unit; keep a fail-closed authored recipe ceiling.
function handInstances(plan){return plan.components.reduce((n,c)=>{
  if(['shard','decal','sprite'].includes(c.op))return n+1
  if(c.op!=='fragments')return n
  const rate=c.rate*c.bind.filter(b=>b.field==='rate').reduce((k,b)=>k*Math.max(...b.curve),1)
  return n+Math.min(c.limit,(c.burst||0)+Math.ceil(rate*c.life))
},0)}
export const elementalHandInstanceBudget=Math.max(8,8*Math.ceil(Math.max(...Object.values(handPlans).map(handInstances),...Object.values(idlePlans).map(handInstances))/8))
if(elementalHandInstanceBudget>128)throw RangeError('Elemental authored hand instances')
const burstPlans=Object.fromEntries(Object.entries(sets).map(([kind,set])=>[kind,compileVfx(set.burst)]))
const impactPlans={ice:compileVfx(sets.ice.impact),ward:compileVfx(sets.ward.impact)}
const linkPlan=compileVfx(sets.bolt.link)
const wavePlans=new Map()
for(const {radius} of gifts.ice.ranks)for(const heavy of [false,true]){
  const range=radius+(heavy?4:0)
  // C's 11m front was the heavy rank-I sample, not a gameplay constant.
  if(!wavePlans.has(range))wavePlans.set(range,compileVfx({
    ...sets.ice.wave,components:sets.ice.wave.components.map(c=>c.type==='wave'?{...c,size:range}:c)
  }))
}
const wardLifetime=Math.max(...gifts.ward.ranks.map(r=>r.seconds))+2+fixedStep
const wardPlan=compileVfx({
  ...sets.ward.shield,
  channels:{...sets.ward.shield.channels,remaining:{min:0,max:1,default:1}},
  components:sets.ward.shield.components.map(c=>({...c,duration:wardLifetime,
    bind:[...(c.bind??[]),{field:'opacity',input:'remaining',curve:[0,1]}]}))
})

// Presentation-only consumer of already accepted events and visible pose sockets.
// The integrator owns world/overlay factories, height service and update/freezing.
// A returned true means this family is exclusively adopted (no legacy redraw).
export function elementalPresenter({world,overlay=world,height}){
  if(typeof height!=='function')throw Error('Elemental VFX: missing terrain height')
  let charge,shield,lastTime=null,serial=0
  let refused=new WeakSet(),seenEvents=new WeakSet(),wardReturns=new WeakSet()
  const links=new Map(),seenLinks=new Set(),transients=new Set(),transientGrounds=new Map()
  const counts={waves:0,bursts:0,links:0,wards:0,charges:0,idles:0,contacts:0,rejected:0}
  const stop=(fx,id)=>{if(id)fx.stop(id)}
  const play=(fx,plan,bindings)=>{
    const id=fx.play(plan,bindings)
    if(!id)counts.rejected++
    return id
  }
  function stopCharge(){if(charge)stop(charge.fx,charge.id);charge=null}
  function stopShield(){if(shield)stop(world,shield.id);shield=null}
  function begin(now){
    if(!Number.isFinite(now))throw Error('Elemental VFX: invalid host clock')
    if(lastTime!==null&&now<lastTime)reset()
    lastTime=now;seenLinks.clear()
    for(const id of transients)if(!world.inspect(id)){transients.delete(id);transientGrounds.delete(id)}
  }
  // Host calls after the actual rig pose. Sockets are native vfxHands outputs.
  // On camera change dispose the previous space; never keep two hand effects.
  function sampleHands(actor,{state,sockets,first=false,kind,level,heavy}={}){
    if(!elementalKind(kind)){stopCharge();return false}
    if(!actor.hp||!sockets?.l||!sockets?.r){
      stopCharge();return true
    }
    const fx=first?overlay:world
    const active=!!(actor.charge>0||actor.cast>0)
    if(charge&&(charge.kind!==kind||charge.fx!==fx||charge.active!==active||(charge.id&&!fx.inspect(charge.id))))stopCharge()
    // Bolt and Ward have no custom palm choreography: read the existing
    // accepted cast/charge clock, not a fabricated effect timeline.
    const phase=clamp(state?.phase??(actor.charge>0?actor.charge:actor.cast>0?1-actor.cast/actor.castDuration:0))
    const gain=active?clamp(state?.gain??(actor.charge>0?actor.charge:Math.sin(Math.PI*phase))):.45
    const values={charge:clamp(actor.charge||Math.sin(Math.PI*phase)),gain,
      phase,heavy:Number(!!heavy),
      level:level??masteryVisualScale(actor.cast>0?actor.castRank:actor.equippedRank,actor.cast>0?actor.castSublevel:actor.equippedSublevel)}
    if(!charge){
      const id=play(fx,active?handPlans[kind]:idlePlans[kind],{sockets,values})
      charge={kind,fx,id,values,active};if(id)counts[active?'charges':'idles']++
    }else Object.assign(charge.values,values)
    return true
  }
  // A nova receipt is authoritative; this does not query enemies or alter range.
  function nova(event){
    if(event?.kind&&event.kind!=='ice')return false
    if(!event||!wavePlans.has(event.radius)||![event.x,event.z].every(Number.isFinite))return false
    const values=metadata(event,'ice')
    if(values===false)return false
    if(seenEvents.has(event))return true
    seenEvents.add(event)
    const position={x:event.x,y:height(event.x,event.z),z:event.z}
    const id=play(world,wavePlans.get(event.radius),{position,values:values??undefined,event:'ice-wave-'+(++serial)})
    if(id){transients.add(id);counts.waves++}
    return true
  }
  // Only explicitly accepted player release receipts. Other ice/ward sparks
  // (parry, reflected shot, enemy, dash, environment) remain other families.
  function release(event,player,seed){
    if(!elementalKind(event?.kind)||event.at!==player)return false
    const accepted=event.n===46||(['ice','ward'].includes(event.kind)&&event.n===36)
    if(!accepted)return false
    const values=metadata(event,event.kind)
    if(values===false)return false
    if(seenEvents.has(event))return true
    seenEvents.add(event)
    const point={x:player.x,y:height(player.x,player.z)+(player.y||0)+1,z:player.z}
    const id=play(world,burstPlans[event.kind],{position:point,values:values??undefined,event:'release-'+(++serial),...(seed===undefined?{}:{seed})})
    if(id){transients.add(id);counts.bursts++}
    return true
  }
  // Ward absorption and return are actual native projectile contact
  // receipts. Ordinary sword parry/Geada+Brasa rupture and environment ice
  // remain distinct owners: never infer a power solely from its color.
  function contact(event,player,now,seed){
    const shot=event?.at
    if(!shot||!finite(shot)||!Number.isFinite(shot.vy)||!shot.from)return false
    const receipt=event.receipt,explicit=receipt!==undefined
    const absorbed=explicit?receipt.kind==='ward-absorbed'&&receipt.projectile===shot&&finite(receipt.point):event.kind==='ward'&&event.n===20&&shot.from!==player&&player.wardUntil>now
    const reflected=explicit?receipt.kind==='ward-reflected'&&receipt.terminal?.type==='reflected'&&receipt.terminal.projectile===shot&&receipt.terminal.owner===player:event.kind==='ice'&&event.n===28&&shot.from===player&&player.wardUntil>now
    const terminal=event.kind==='ice'&&shot.from===player&&wardReturns.has(shot)&&[7,13].includes(event.n)&&(!explicit||receipt.kind==='terminal'&&receipt.terminal?.projectile===shot)
    if(!absorbed&&!reflected&&!terminal)return false
    if(seenEvents.has(event))return true
    seenEvents.add(event)
    if(reflected)wardReturns.add(shot)
    if(terminal)wardReturns.delete(shot)
    const position=copy(receipt?.point??receipt?.terminal?.point??shot),ground={x:shot.x,y:height(shot.x,shot.z)+.018,z:shot.z}
    const id=play(world,impactPlans[absorbed?'ward':'ice'],{position,sockets:{ground},event:'ward-contact-'+(++serial),...(seed===undefined?{}:{seed})})
    if(id){transients.add(id);transientGrounds.set(id,ground);counts.contacts++}
    return true
  }
  // Link identity is the native bounded g.links record. targetId stays attached
  // to the accepted hit, including chain order; never retarget or reapply damage.
  function sampleLink(link,projected,now){
    if(link?.kind!=='bolt'||metadata(link,'bolt')===false)return false
    if(!Number.isFinite(link.until)||link.until<=now||!finite(link)||!finite(link.origin??projected))return true
    seenLinks.add(link)
    if(refused.has(link))return true
    if(!links.has(link)){
      const sockets={projected:copy(link.origin??projected),target:copy(link)}
      const id=play(world,linkPlan,{sockets,values:metadata(link,'bolt')??undefined,event:'bolt-'+(++serial)})
      if(id){links.set(link,{id,sockets,targetId:link.targetId,until:link.until});counts.links++}
      else refused.add(link)
    }else{
      const entry=links.get(link)
      entry.sockets.projected.copy(link.origin??projected)
      entry.sockets.target.copy(link)
    }
    return true
  }
  function sampleWard(player,eye,now){
    const remaining=(player.wardUntil??0)-now
    if(!(remaining>0)||!player.hp){stopShield();return true}
    const point={x:player.x,y:eye-1.01,z:player.z}
    if(!finite(point))return true
    // Recast/extension is a new actual protection interval. The ward follows
    // the player in world space and its valid lifetime is host-owned.
    if(shield&&shield.until!==player.wardUntil){stopShield()}
    if(!shield){
      const follow=copy(point),values={remaining:clamp(remaining*2)}
      const id=play(world,wardPlan,{follow,values,event:'ward-'+(++serial)})
      shield={id,follow,values,until:player.wardUntil};if(id)counts.wards++
    }else{
      shield.follow.copy(point);shield.values.remaining=clamp(remaining*2)
    }
    return true
  }
  function end(){
    for(const [link,entry] of links)if(!seenLinks.has(link)){
      stop(world,entry.id);links.delete(link)
    }
  }
  function reset(){
    stopCharge();stopShield()
    for(const {id} of links.values())stop(world,id)
    for(const id of transients)stop(world,id)
    links.clear();seenLinks.clear();transients.clear();transientGrounds.clear();refused=new WeakSet();seenEvents=new WeakSet()
    wardReturns=new WeakSet();serial=0;lastTime=null
    for(const key of Object.keys(counts))counts[key]=0
  }
  return Object.freeze({begin,sampleHands,nova,release,contact,sampleLink,sampleWard,end,reset,dispose:reset,hideHand(){if(charge)charge.values.gain=0},
    // Shared factory itself is rebased once by integrator; only move this
    // adapter's own external link/ward points here (no double history shift).
    rebaseZ(offset){
      if(!Number.isFinite(offset))throw Error('Elemental VFX rebase')
      for(const {sockets} of links.values()){sockets.projected.z+=offset;sockets.target.z+=offset}
      if(shield)shield.follow.z+=offset
      for(const ground of transientGrounds.values())ground.z+=offset
    },
    inspect(){return {counts:{...counts},charge:charge?.id??0,ward:shield?.id??0,
      links:[...links.values()].map(e=>({id:e.id,targetId:e.targetId,until:e.until,
        from:e.sockets.projected.toArray(),to:e.sockets.target.toArray()})),transients:transients.size,contactGrounds:[...transientGrounds.values()].map(p=>({...p}))}}
  })
}
export const elementalRecipes=Object.freeze({hands:handPlans,idle:idlePlans,burst:burstPlans,impact:impactPlans,link:linkPlan,ward:wardPlan,wave:radius=>wavePlans.get(radius)})
