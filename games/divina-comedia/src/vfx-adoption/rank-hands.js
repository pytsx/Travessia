// Presentation-only ceremony hand sampler. New independent overlay root:
// never use live projectile, event, sound, contact, game clock or hand slots.
import {Group,Vector3} from '@travessia/engine/three'
import {createVfx,compileVfx,vfxHands} from '@travessia/engine/vfx'
import {handInteractionPhase} from '@travessia/engine/spell-hands'
import {spellPresentation,spellActionHands} from '../spell-presentation.js'
import {spellState} from '../spell-state.js'
import {masteryVisualScale} from '../gifts.js'
import {brasaFlightPresenter} from '../brasa-flight.js'
import {elementalKind,elementalPresenter,elementalRecipes,elementalHandInstanceBudget} from './elemental.js'
import {contextualKinds,contextualPresenter} from './contextual.js'

const idleFire=compileVfx({version:2,id:'ceremony-ember-idle',seed:741,
  components:[{id:'seed',type:'core',socket:'focus',size:.012,color:'#ffb349',opacity:.30,duration:60}]})
const finite=p=>p&&[p.x,p.y,p.z].every(Number.isFinite)
export function rankHandsPresenter(parent,quality,{l,r,primary=spellActionHands().magic}){
  if(!parent?.isObject3D||!l?.isObject3D||!r?.isObject3D||![0,1,2].includes(quality))throw TypeError('rank hands ports')
  const root=new Group();root.name='Vinheta · formação VFX independente';parent.add(root)
  const fx=createVfx(root,{effects:4,particles:128,segments:320,spheres:4,instances:elementalHandInstanceBudget,near:3,far:12})
  fx.prepare([...Object.values(elementalRecipes.hands),...Object.values(elementalRecipes.idle)])
  const elemental=elementalPresenter({world:fx,overlay:fx,height(){throw Error('rank hand terrain is not a capability')}})
  const context=contextualPresenter(root,quality,{handOnly:true})
  const fire=brasaFlightPresenter(root,quality,{formationOnly:true})
  const ports=vfxHands({l,r,primary}),tip=new Vector3(),tip2=new Vector3(),left=new Vector3(),right=new Vector3(),palms={l:left,r:right}
  let time=null,active=null,idle=0,closed=false
  function reset(){elemental.reset();context.reset();fire.reset();fx.reset();time=null;active=null;idle=0}
  function sample(actor,sourceTime,camera){
    if(closed)return {adopted:false,count:0}
    if(!Number.isFinite(sourceTime)||sourceTime<0||!camera?.isCamera)throw RangeError('rank hands source clock')
    const kind=spellState(actor)[0]
    if(!actor.hp||(!elementalKind(kind)&&!contextualKinds.includes(kind)&&kind!=='fire')){reset();return {adopted:false,count:0}}
    if(time!==null&&(sourceTime<time||active!==kind))reset()
    const dt=time===null?0:Math.min(1,sourceTime-time)
    active=kind;time=sourceTime
    const state=handInteractionPhase({handInteraction:spellPresentation(...spellState(actor)),
      magic:true,armed:false,charge:actor.charge||0,castPhase:0,casting:false,heavy:!!actor.heavy})
    if(!ports.update(state)||!finite(ports.sockets.focus)){reset();return {adopted:false,count:0}}
    l.getWorldPosition(left);r.getWorldPosition(right)
    const sockets=ports.sockets,level=masteryVisualScale(actor.equippedRank,actor.equippedSublevel)
    elemental.begin(sourceTime);context.begin(sourceTime);fire.begin(sourceTime)
    let accepted=false
    if(kind==='fire'){
      if(actor.charge>0&&state?.charging){
        if(idle){fx.stop(idle);idle=0}
        tip.copy(sockets.focus).add(new Vector3(.008,.102,0));tip2.copy(sockets.focus).add(new Vector3(-.036,.065,.009))
        accepted=fire.charge({focus:sockets.focus,l:left,r:right,tip,tip2,level,gain:state.gain,
          phase:state.phase/state.profile.markers.prepared,projection:1})
      }else{
        // Preserve legacy single warm palm seed before charge begins.
        if(!idle)idle=fx.play(idleFire,{sockets:{focus:sockets[primary]}})
        accepted=!!idle
      }
    }else{
      accepted=elemental.sampleHands(actor,{state,sockets,first:true,kind,level,heavy:!!actor.heavy})
      if(!accepted&&contextualKinds.includes(kind))accepted=context.sampleHand(kind,{source:palms[primary],support:palms[primary==='r'?'l':'r'],
        details:{rank:actor.equippedRank,sublevel:actor.equippedSublevel,heavy:!!actor.heavy,charge:actor.charge??0,gain:state?.gain??.35}})
    }
    elemental.end();context.end(camera.position);fire.end(camera.position)
    if(fx.stats.effects||fx.stats.particles)fx.update(dt,camera.position)
    const count=fx.stats.segments+fx.stats.spheres+fx.stats.instances+context.stats.segments+context.stats.spheres+context.stats.instances+fire.stats.segments+fire.stats.spheres+fire.stats.instances
    const dropped=[fx.stats,context.stats,fire.stats].reduce((n,s)=>n+(s.droppedEffects??0)+(s.droppedParticles??0)+(s.droppedSegments??0)+(s.droppedCoverage??0)+(s.droppedInstances??0)+(s.droppedSpheres??0)+(s.droppedHalos??0),0)
    return {adopted:accepted&&count>0,count,sourceTime,dropped}
  }
  return {sample,reset,get stats(){return {elemental:elemental.inspect(),shared:{...fx.stats},context:context.stats,fire:fire.stats}},
    dispose(){if(closed)return;reset();closed=true;elemental.dispose();context.dispose();fire.dispose();fx.dispose();root.removeFromParent()}}
}
