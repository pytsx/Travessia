import {Group,Vector3} from '@travessia/engine/three'
import {compileVfx,createVfx} from '@travessia/engine/vfx'
import authored from './vfx/brasa-flight.json' with {type:'json'}
import {gameSpec} from '../game.js'
import {fixedStep} from '@travessia/engine'

const lifetime=gameSpec.projectiles.friendly.lifetime
if(authored.components.some(c=>Math.abs(c.duration-lifetime-fixedStep)>1e-9))
  throw Error('Brasa visual flight must cover accepted projectile lifetime')
export const brasaFlightRecipe=compileVfx(authored)

// Owns presentation only. Hosts submit existing accepted shot identities and
// resolved world endpoints after posing; there is no simulated projectile,
// collision, damage, cost, cooldown, resolver or command here.
export function brasaFlightPresenter(parent,quality=1){
  const root=new Group();root.name='Brasa · VFX declarativo';parent.add(root)
  const budget={effects:16,particles:[192,384,768][quality],segments:[512,1024,1536][quality],spheres:4,instances:8,near:16,far:100}
  const fx=createVfx(root,budget)
  const active=new Map(),seen=new Set(),retire=[]
  let refused=new WeakSet(),lastTime=null,elapsed=0,closed=false,accepted=0,rejected=0
  function begin(now){
    if(!Number.isFinite(now))throw RangeError('Brasa frame clock')
    seen.clear()
    elapsed=lastTime===null?0:Math.max(0,Math.min(1,now-lastTime))
    lastTime=now
  }
  function sample(shot,launch,tail,level,gain){
    if(closed||refused.has(shot))return false
    seen.add(shot)
    let slot=active.get(shot)
    if(!slot){
      const sockets={launch:new Vector3().copy(launch),tail:new Vector3().copy(tail)}
      const values={level,heavy:Number(!!shot.heavy),gain}
      const id=fx.play(brasaFlightRecipe,{sockets,values})
      if(!id){refused.add(shot);rejected++;return false}
      slot={id,sockets,values};active.set(shot,slot);accepted++
    }else{
      slot.sockets.launch.copy(launch);slot.sockets.tail.copy(tail)
      slot.values.level=level;slot.values.heavy=Number(!!shot.heavy);slot.values.gain=gain
    }
    return true
  }
  function end(observer){
    retire.length=0
    for(const [shot,slot] of active)if(!seen.has(shot)){
      retire.push(slot.id);active.delete(shot)
    }
    if(retire.length)fx.stopMany(retire)
    if(active.size)fx.update(elapsed,observer)
  }
  function reset(){
    fx.reset();active.clear();seen.clear();retire.length=0
    refused=new WeakSet();lastTime=null;elapsed=accepted=rejected=0
  }
  return {
    begin,sample,end,reset,
    rebaseZ(offset){
      for(const slot of active.values()){
        slot.sockets.launch.z+=offset;slot.sockets.tail.z+=offset
      }
      fx.rebase({x:0,y:0,z:offset})
    },
    inspect(shot){
      const slot=active.get(shot)
      if(!slot)return null
      return {id:slot.id,launch:slot.sockets.launch.toArray(),tail:slot.sockets.tail.toArray(),
        time:fx.inspect(slot.id)?.time,level:slot.values.level,heavy:slot.values.heavy}
    },
    get segments(){return fx.stats.segments},
    get dropped(){return fx.stats.droppedSegments+fx.stats.droppedEffects+fx.stats.droppedParticles+fx.stats.droppedCoverage},
    get segmentCapacity(){return budget.segments},
    get stats(){return {...fx.stats,accepted,rejected,active:active.size,capacity:budget.effects}},
    dispose(){if(closed)return;closed=true;reset();fx.dispose();root.removeFromParent()}
  }
}
