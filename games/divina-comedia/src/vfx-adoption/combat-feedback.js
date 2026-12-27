// Native presentation only. No hit query, player state update, gameplay clock,
// damage or action logic. The host supplies sealed accepted contact events
// and the actual mounted blade pose after the rig is sampled.
import {Group,Vector3} from '@travessia/engine/three'
import {compileVfx,createVfx} from '@travessia/engine/vfx'
import trailDoc from '../vfx/sword-trail.json' with {type:'json'}
import bloodDoc from '../vfx/contact-blood.json' with {type:'json'}
import contactDoc from '../vfx/sword-contact.json' with {type:'json'}

export const swordTrailRecipe=compileVfx(trailDoc)
export const swordContactRecipe=compileVfx(contactDoc)
const bloodRecipes=Array.from({length:10},(_,i)=>compileVfx(bloodDoc,{count:i+1}))
const finite=p=>p&&[p.x,p.y,p.z].every(Number.isFinite)
const makeRoot=(parent,name)=>{const root=new Group();root.name=name;parent.add(root);return root}
const vec=()=>new Vector3()

export function combatFeedbackPresenter(worldParent,overlayParent,quality=1){
  if(![0,1,2].includes(quality))throw RangeError('Combat feedback quality')
  const root=makeRoot(worldParent,'Contato e rastro · VFX'),bloodRoot=makeRoot(worldParent,'Gotas de impacto · VFX')
  const eyeRoot=overlayParent?makeRoot(overlayParent,'Rastro de espada 1P · VFX'):null
  const budget={effects:12,particles:[144,192,256][quality],segments:[192,256,384][quality],spheres:1,instances:1,near:18,far:70}
  const eyeBudget={effects:2,particles:80,segments:96,spheres:1,instances:1,near:8,far:16}
  const bloodBudget={effects:4,particles:40,segments:48,spheres:1,instances:1,near:16,far:50}
  const world=createVfx(root,budget),blood=createVfx(bloodRoot,bloodBudget),
    eye=eyeRoot?createVfx(eyeRoot,eyeBudget):null
  world.prepare([swordTrailRecipe,swordContactRecipe]);blood.prepare(bloodRecipes);eye?.prepare([swordTrailRecipe])
  const trailSockets={outer:vec(),inner:vec()},previous=vec(),values={active:0}
  let lastTime=null,elapsed=0,first=false,motion=true,closed=false,token=0,owner=null,
    strike=null,lastPoint=false,serial=0,accepted=0,rejected=0,highestAction=0
  const seen=new Map();let bloodSeen=new WeakSet()

  function stopTrail(){
    if(token&&owner)owner.stop(token)
    token=0;owner=null;strike=null;values.active=0;lastPoint=false
  }
  function begin(now,firstPerson,allowMotion=true){
    if(!Number.isFinite(now))throw RangeError('Combat feedback clock')
    if(lastTime!==null&&now<lastTime-1e-9)reset()
    elapsed=lastTime===null?0:Math.min(1,Math.max(0,now-lastTime));lastTime=now
    if(first!==!!firstPerson){stopTrail();first=!!firstPerson}
    if(motion&&!allowMotion)blood.reset()
    motion=!!allowMotion
  }
  function sampleBlade(player,blade){
    if(closed)return
    const pool=first?eye:world
    const phase=player?.swordAction&&player.equipped==='sword'&&player.swing>0&&player.swingDuration>0
      ? 1-player.swing/player.swingDuration:0
    const active=phase>.22&&phase<.75
    if(!player?.hp||player.equipped!=='sword'||!blade||!pool){stopTrail();return}
    if(strike&&strike!==player.swordAction&&player.swordAction)stopTrail()
    if(active){
      trailSockets.outer.set(0,1.04,0).applyMatrix4(blade.matrixWorld)
      trailSockets.inner.set(0,.5,0).applyMatrix4(blade.matrixWorld)
      if(!finite(trailSockets.outer)||!finite(trailSockets.inner)){stopTrail();return}
      // Preserve the old jump/camera discontinuity guard. Do not paint a
      // line between unrelated rig poses after a scene switch or teleport.
      if(lastPoint&&previous.distanceToSquared(trailSockets.outer)>2.5)stopTrail()
      if(!token){
        strike=player.swordAction;owner=pool;values.active=1
        token=pool.play(swordTrailRecipe,{sockets:trailSockets,values,event:'blade-'+(++serial)})
        if(!token){owner=null;strike=null;values.active=0;rejected++;return}
      }
      previous.copy(trailSockets.outer);lastPoint=true;values.active=1
    }else values.active=0
  }
  function accept(data,allowMotion=motion){
    if(closed||!data)return false
    if(data.kind==='blood'){
      // playerBlood already filters accepted loss. Suppressing this visual
      // never changes the owner's wound/camera/damage path.
      if(!allowMotion||!finite(data.at)||!Number.isFinite(data.strength)||data.strength<=0||
        !Number.isInteger(data.n)||data.n<1||data.n>10)return true
      if(bloodSeen.has(data))return true
      bloodSeen.add(data)
      const direction=finite(data.direction)?data.direction:{}
      const outward=vec().set(-(direction.x||0),Math.max(.2,.5-(direction.y||0)*.3),-(direction.z||0)).normalize()
      const token=blood.play(bloodRecipes[data.n-1],{position:data.at,sockets:{outward},values:{strength:Math.min(1,data.strength)},
        event:'blood-'+(++serial),seed:serial>>>0})
      if(token)accepted++;else rejected++
      return true
    }
    const contact=data.contact
    if(contact?.action!=='sword'||!finite(contact.point)||contact.pointKind!=='sweep-center'||
      !Number.isSafeInteger(contact.actionId)||contact.actionId<1||!Number.isSafeInteger(contact.target?.id))return false
    // Monotonic effect action ID from the existing executor. Keep a bounded
    // recent identity window; the authoritative executor already forbids
    // repeated hits. Duplicate copies are consumed without legacy fallback.
    const id=contact.actionId,target=contact.target.id
    if(id<highestAction-64)return true
    if(id>highestAction){
      highestAction=id
      for(const key of seen.keys())if(key<id-64)seen.delete(key)
    }
    let targets=seen.get(id);if(!targets)seen.set(id,targets=new Set())
    if(targets.has(target)||targets.size>=120)return true
    targets.add(target)
    const token=world.play(swordContactRecipe,{position:contact.point,event:'contact-'+id+'-'+target,seed:((id*65537)^target)>>>0})
    if(token)accepted++;else rejected++
    return true
  }
  function end(observer,overlayObserver){
    if(closed)return
    if(world.stats.effects)world.update(elapsed,observer)
    if(blood.stats.effects)blood.update(elapsed,observer)
    if(eye?.stats.effects)eye.update(elapsed,overlayObserver)
    if(token&&!owner.inspect(token)){token=0;owner=null;strike=null;lastPoint=false;values.active=0}
  }
  function reset(){
    world.reset();blood.reset();eye?.reset();token=0;owner=null;strike=null;values.active=0;lastPoint=false
    seen.clear();bloodSeen=new WeakSet();highestAction=0;lastTime=null;elapsed=0;serial=0;accepted=rejected=0
  }
  const losses=fx=>fx?fx.stats.droppedSegments+fx.stats.droppedEffects+fx.stats.droppedParticles+fx.stats.droppedCoverage:0
  return {
    begin,sampleBlade,accept,end,reset,
    rebaseZ(offset){
      if(!Number.isFinite(offset))throw RangeError('Combat feedback rebase')
      if(!first){trailSockets.outer.z+=offset;trailSockets.inner.z+=offset;previous.z+=offset}
      world.rebase({x:0,y:0,z:offset});blood.rebase({x:0,y:0,z:offset})
    },
    get bloodStats(){return {count:blood.stats.particles,capacity:bloodBudget.particles}},
    get segments(){return world.stats.segments+blood.stats.segments+(eye?.stats.segments??0)},
    get capacity(){return budget.segments+bloodBudget.segments+(eye?eyeBudget.segments:0)},
    get dropped(){return losses(world)+losses(blood)+losses(eye)},
    get stats(){return {world:{...world.stats},blood:{...blood.stats},eye:eye?{...eye.stats}:null,accepted,rejected,
      trail:token?{first,active:!!values.active,time:owner.inspect(token)?.time,outer:trailSockets.outer.toArray(),inner:trailSockets.inner.toArray()}:null}},
    dispose(){if(closed)return;reset();closed=true;world.dispose();blood.dispose();eye?.dispose();root.removeFromParent();bloodRoot.removeFromParent();eyeRoot?.removeFromParent()}
  }
}
