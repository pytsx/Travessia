import {Group,Vector3} from '@travessia/engine/three'
import {compileVfx,createVfx} from '@travessia/engine/vfx'
import authored from './vfx/brasa-flight.json' with {type:'json'}
import {gameSpec} from '../game.js'
import {fixedStep} from '@travessia/engine'

const lifetime=gameSpec.projectiles.friendly.lifetime
// Native Loadout.hold auto-releases at .85 s; a cancelled hold is retired.
const holdDuration=.85
if(authored.components.some(c=>c.duration<lifetime+holdDuration+fixedStep))
  throw Error('Brasa graph must cover preparation and accepted projectile lifetime')
export const brasaFlightRecipe=compileVfx(authored)
const v=()=>new Vector3(), clamp=x=>Math.max(0,Math.min(1,x)), mix=(a,b,k)=>a+(b-a)*k
const smooth=x=>x*x*(3-2*x)
export function brasaFlightPresenter(parent,quality=1,{formationOnly=false}={}){
  const root=new Group();root.name='Brasa · VFX declarativo';parent.add(root)
  const budget=formationOnly?{effects:1,particles:128,segments:512,spheres:2,instances:1,near:3,far:12}:{effects:16,particles:[192,384,768][quality],segments:[512,1024,1536][quality],spheres:4,instances:8,near:16,far:100}
  const fx=createVfx(root,budget)
  const active=new Map(),seen=new Set(),retire=[]
  let refused=new WeakSet(),lastTime=null,elapsed=0,closed=false,accepted=0,rejected=0,held=null,charging=false,chargeRejected=false,handoffs=0,releasePalms=null
  function begin(now){
    if(!Number.isFinite(now))throw RangeError('Brasa frame clock')
    seen.clear();charging=false;releasePalms=null
    elapsed=lastTime===null?0:Math.max(0,Math.min(1,now-lastTime));lastTime=now
  }
  function start(at,level,gain,heavy){
    const sockets=Object.fromEntries(['launch','tail','l','r','tip','tip2'].map(k=>[k,v().copy(at)]))
    const values={level,heavy:Number(!!heavy),gain,flight:1,charge:1,projection:1,headScale:1,whiteScale:1,cinderScale:1,coreGain:1}
    const id=fx.play(brasaFlightRecipe,{sockets,values})
    if(!id){rejected++;return null}
    return {id,sockets,values}
  }
  // The visible palm points are already in the live world camera basis. This
  // is a rendering sample, not a request to execute a spell or consume mana.
  function charge({focus,l,r,tip,tip2,level,gain,phase,projection,externalCore=false}){
    if(closed)return false
    charging=true
    if(chargeRejected)return false
    if(!held){held=start(focus,level,gain,true);if(!held){chargeRejected=true;return false}}
    const {sockets,values}=held
    sockets.launch.copy(focus);sockets.tail.copy(focus)
    sockets.l.copy(l);sockets.r.copy(r);sockets.tip.copy(tip);sockets.tip2.copy(tip2)
    projection=Math.max(.05,Math.min(8,projection))
    Object.assign(values,{level,gain,charge:clamp(phase),flight:0,projection,
      headScale:externalCore?0:(.119/1.16)*projection*mix(.608,1,clamp(phase)),
      whiteScale:externalCore?0:(.022/.145)*projection*mix(.608,1,clamp(phase)),cinderScale:.22*projection,coreGain:externalCore?0:1})
    held.lastChargeTime=lastTime
    return true
  }
  function sample(shot,launch,tail,level,gain,{externalCore=false}={}){
    if(closed||formationOnly||refused.has(shot))return false
    seen.add(shot)
    let slot=active.get(shot)
    const age=Math.max(0,lifetime-(shot.life??lifetime))
    if(!slot){
      // The exact accepted paid heavy projectile is a host fact, unlike a
      // rank grant, tap, ritual with no shot, input-up cancellation or swap.
      // Only a newly observed shot born since the last hold sample can adopt.
      if(held&&!charging&&shot.heavy&&shot.practiceToken&&!shot.rankBonus&&age<=elapsed+fixedStep+1e-8&&lastTime-held.lastChargeTime<=elapsed+fixedStep+1e-8){
        slot=held;held=null;slot.from=slot.sockets.launch.clone();slot.initial={...slot.values};handoffs++
      }else slot=start(launch,level,gain,shot.heavy)
      if(!slot){refused.add(shot);return false}
      active.set(shot,slot);accepted++
    }
    const {sockets,values}=slot
    const blend=slot.from?smooth(clamp(age/.15)):1
    sockets.launch.copy(launch)
    if(slot.from&&blend<1)sockets.launch.lerp(slot.from,1-blend)
    sockets.tail.copy(tail)
    if(slot.from&&blend<1)sockets.tail.lerp(slot.from,1-blend)
    for(const k of ['l','r','tip','tip2']){
      if(!slot.from||blend>=1)sockets[k].copy(sockets.launch)
      else if(releasePalms)sockets[k].copy(releasePalms[k])
    }
    const initial=slot.initial??{gain,headScale:1,whiteScale:1,cinderScale:1,coreGain:1,projection:1,charge:1}
    Object.assign(values,{level,heavy:Number(!!shot.heavy),gain:mix(initial.gain,gain,blend),charge:mix(initial.charge,1,blend),
      flight:blend,headScale:externalCore?0:mix(initial.headScale,1,blend),whiteScale:externalCore?0:mix(initial.whiteScale,1,blend),
      cinderScale:mix(initial.cinderScale,1,blend),coreGain:externalCore?0:1,projection:mix(initial.projection,1,blend)})
    if(blend===1){slot.from=null;slot.initial=null}
    return true
  }
  function end(observer){
    retire.length=0
    if(!charging){if(held){retire.push(held.id);held=null}chargeRejected=false}
    for(const [shot,slot] of active)if(!seen.has(shot)){retire.push(slot.id);active.delete(shot)}
    if(retire.length)fx.stopMany(retire)
    if(active.size||held)fx.update(elapsed,observer)
  }
  function reset(){
    fx.reset();active.clear();seen.clear();retire.length=0;held=null;releasePalms=null;charging=chargeRejected=false
    refused=new WeakSet();lastTime=null;elapsed=accepted=rejected=handoffs=0
  }
  function inspectSlot(slot){
    if(!slot)return null
    return {id:slot.id,launch:slot.sockets.launch.toArray(),tail:slot.sockets.tail.toArray(),time:fx.inspect(slot.id)?.time,
      level:slot.values.level,heavy:slot.values.heavy,flight:slot.values.flight,projection:slot.values.projection,headScale:slot.values.headScale,palms:{l:slot.sockets.l.toArray(),r:slot.sockets.r.toArray()}}
  }
  return {begin,charge,release(points){releasePalms=points},sample,end,reset,hideCharge(){if(held){charging=true;held.values.gain=0}},
    rebaseZ(offset){
      for(const slot of [...active.values(),...(held?[held]:[])]){
        for(const pos of Object.values(slot.sockets))pos.z+=offset
        if(slot.from)slot.from.z+=offset
      }
      fx.rebase({x:0,y:0,z:offset})
    },
    inspect(shot){return inspectSlot(active.get(shot))},inspectCharge(){return inspectSlot(held)},
    get segments(){return fx.stats.segments},
    get dropped(){return fx.stats.droppedSegments+fx.stats.droppedEffects+fx.stats.droppedParticles+fx.stats.droppedCoverage},
    get segmentCapacity(){return budget.segments},
    get stats(){return {...fx.stats,accepted,rejected,active:active.size,charging:Number(!!held),handoffs,capacity:budget.effects}},
    dispose(){if(closed)return;closed=true;reset();fx.dispose();root.removeFromParent()}
  }
}
