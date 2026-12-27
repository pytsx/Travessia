import {Group, Vector3} from '@travessia/engine/three'
import {compileVfx,createVfx} from '@travessia/engine/vfx'
import {masteryVisualScale} from '../gifts.js'
import {pullLinkEndpoint} from '../spell-hand-effects.js'
import authored from './contextual-recipes.json' with {type:'json'}

export const contextualRecipes=Object.freeze(Object.fromEntries(Object.entries(authored).map(([key,value])=>[key,compileVfx(value)])))
export const contextualKinds=Object.freeze(['pull','heal','gust','drain'])
const valid=p=>[p?.x,p?.y,p?.z].every(Number.isFinite)
const clamp=v=>Math.max(0,Math.min(1,Number.isFinite(v)?v:0))
const vector=p=>new Vector3(p.x,p.y,p.z)
function metadata(values,details={}){
  // These are opt-in visual channels only. Consume accepted rank/sublevel
  // supplied by the host, never infer from a stale pre-release actor snapshot.
  const {rank=1,sublevel=1,heavy=false,charge=0,gain=1}=details
  values.level=clamp((masteryVisualScale(rank,sublevel)-1)/(1.9-1))
  values.heavy=Number(heavy===true);values.charge=clamp(charge);values.gain=clamp(gain)
  return values
}

// A single bounded factory per world or viewmodel presentation root. No
// simulation, targeting, spell cost, collision, damage, status or audio.
// World callers forward accepted Game links and feedback events; hand callers
// supply already-posed sockets and measured interaction/charge samples.
export function contextualPresenter(parent,quality=1,{height,handOnly=false}={}){
  if(![0,1,2].includes(quality)||(!handOnly&&typeof height!=='function'))throw new RangeError('Contextual VFX presentation')
  const root=new Group();root.name=handOnly?'Dons · formação declarativa':'Dons · efeitos contextuais';parent.add(root)
  const budget=handOnly?{effects:2,particles:4,segments:160,spheres:2,instances:2,near:3,far:12}:
    {effects:16,particles:[240,480,720][quality],segments:[512,1024,1536][quality],spheres:4,instances:8,near:16,far:100,height}
  const fx=createVfx(root,budget)
  fx.prepare(Object.entries(contextualRecipes).filter(([k])=>!handOnly||k.endsWith('-hand')).map(([,plan])=>plan))
  const links=new Map(),seen=new Set(),retire=[],eventSlots=new Map()
  let handledEvents=new WeakSet(),handledLinks=new WeakSet(),hand=null,handSeen=false,closed=false,serial=0,lastTime=null,elapsed=0,now=0,accepted=0,rejected=0
  function begin(time){
    if(!Number.isFinite(time)||lastTime!==null&&time<lastTime)throw new RangeError('Contextual VFX clock')
    now=time;elapsed=lastTime===null?0:Math.min(1,time-lastTime);lastTime=time
    seen.clear();handSeen=false
  }
  function launch(key,sockets,values,event,seed){
    const id=fx.play(contextualRecipes[key],{sockets,values,event:`context:${++serial}`,...(seed===undefined?{}:{seed})})
    if(id){accepted++;return {id,sockets,values,key,event}}
    rejected++;return null
  }
  // Returns true for a recognized legacy path EVEN when the bounded factory
  // drops it: caller must not draw a second legacy effect as an overflow fallback.
  function sampleLink(link,{source,mobs,eye,details}={}){
    if(handOnly||closed||!link||!['pull','drain'].includes(link.kind)||link.origin)return false
    if(!(link.until>now)||!valid(source)||!valid(link))return true
    const target=new Vector3()
    if(link.kind==='pull'){
      if(!Array.isArray(mobs)||typeof eye!=='function'||!pullLinkEndpoint(link,mobs,eye,target))return true
    }else target.copy(link) // Eclipse's accepted hit point was fixed in the original renderer.
    seen.add(link)
    let slot=links.get(link)
    const values={...details,gain:clamp((link.until-now)/.36)}
    if(slot){slot.sockets.source.copy(source);slot.sockets.target.copy(target);metadata(slot.values,values)}
    else if(!handledLinks.has(link)){
      handledLinks.add(link)
      slot=launch(`${link.kind}-link`,{source:vector(source),target},metadata({},values),link)
      if(slot)links.set(link,slot)
    }
    return true
  }
  function acceptedEvent(payload,key,origin,details,seed){
    if(handledEvents.has(payload))return true
    handledEvents.add(payload)
    const slot=launch(key,{origin:vector(origin)},metadata({},details),payload,seed)
    if(slot)eventSlots.set(payload,slot)
    return true
  }
  function acceptNova(payload,details){
    if(handOnly||closed||payload?.kind!=='gust'||payload.radius!==10||![payload.x,payload.z].every(Number.isFinite))return false
    const y=height(payload.x,payload.z)
    if(!Number.isFinite(y))return true
    return acceptedEvent(payload,'gust-wave',{x:payload.x,y,z:payload.z},details)
  }
  function acceptSpark(payload,player,details,seed){
    // Existing accepted applyGift and giftFeedback events only. Other holy
    // feedback (guide, objectives, damage, NPCs) and pull combo sparks stay
    // with their owners; a magic color alone is not an acceptance signal.
    if(handOnly||closed||!payload||payload.at!==player)return false
    const key=payload.kind==='holy'?(payload.n===40?'heal-burst':payload.n===46?'heal-heavy':null):
      payload.n===46&&['pull','gust','drain'].includes(payload.kind)?`${payload.kind}-heavy`:null
    if(!key||payload.presentation&&details?.kind!==(payload.kind==='holy'?'heal':payload.kind))return false
    const {x,z}=payload.at,y=height(x,z)+(payload.at.y||0)+1
    if(![x,y,z].every(Number.isFinite))return true
    return acceptedEvent(payload,key,{x,y,z},{...details,heavy:payload.n===46||details?.heavy===true},seed)
  }
  // Explicit late metadata binding for hosts whose existing synchronous
  // nova/sparks dispatch precedes the accepted cast snapshot. Never infer
  // rank from p.cast before acceptance. Event identity must be the same object.
  function setEventDetails(payload,details){
    const slot=eventSlots.get(payload)
    if(!slot)return false
    metadata(slot.values,details);return true
  }
  function sampleHand(kind,{source,support,details={}}={}){
    if(closed||!contextualKinds.includes(kind))return false
    if(!valid(source)||!valid(support))return true
    handSeen=true
    if(hand&&(hand.key!==`${kind}-hand`||!fx.inspect(hand.id))){fx.stop(hand.id);hand=null}
    if(!hand)hand=launch(`${kind}-hand`,{source:vector(source),support:vector(support)},metadata({},details))
    else{hand.sockets.source.copy(source);hand.sockets.support.copy(support);metadata(hand.values,details)}
    return true
  }
  function end(observer){
    if(closed)return
    retire.length=0
    for(const [link,slot] of links)if(!seen.has(link)||!(link.until>now)){retire.push(slot.id);links.delete(link)}
    if(hand&&!handSeen){retire.push(hand.id);hand=null}
    if(retire.length)fx.stopMany(retire)
    if(fx.stats.effects||fx.stats.particles)fx.update(elapsed,observer)
    for(const [event,slot] of eventSlots)if(!fx.inspect(slot.id))eventSlots.delete(event)
  }
  function clearHand(){if(hand){fx.stop(hand.id);hand=null}}
  function reset(){
    fx.reset();links.clear();seen.clear();eventSlots.clear();retire.length=0;hand=null;handSeen=false
    handledEvents=new WeakSet();handledLinks=new WeakSet();lastTime=null;serial=accepted=rejected=0
  }
  function inspect(slot){return slot&&{id:slot.id,key:slot.key,time:fx.inspect(slot.id)?.time,sockets:Object.fromEntries(Object.entries(slot.sockets).map(([k,p])=>[k,p.toArray()])),values:{...slot.values}}}
  return {
    begin,sampleLink,acceptNova,acceptSpark,setEventDetails,sampleHand,end,clearHand,reset,hideHand(){if(hand){handSeen=true;hand.values.gain=0}},
    inspectLink:link=>inspect(links.get(link)),inspectEvent:event=>inspect(eventSlots.get(event)),inspectHand:()=>inspect(hand),
    rebaseZ(offset){
      for(const slot of [...links.values(),...eventSlots.values(),...(hand?[hand]:[])])for(const p of Object.values(slot.sockets))p.z+=offset
      fx.rebase({x:0,y:0,z:offset})
    },
    get stats(){return {...fx.stats,accepted,rejected,links:links.size,events:eventSlots.size,hand:!!hand,capacity:budget.effects,segmentCapacity:budget.segments}},
    dispose(){if(closed)return;reset();closed=true;fx.dispose();root.removeFromParent()}
  }
}
