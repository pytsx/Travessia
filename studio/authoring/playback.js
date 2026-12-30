import {bindingTime} from '../sequence.js'
import {createFacialPresentation} from '@travessia/engine/facial'
import {faceScoreSampler} from '../animation-score.js'
import {createVfx} from '@travessia/engine/vfx'
import {Vector3} from '@travessia/engine/three'
import {palmPair,socketBindings} from './library.js'
import {operationVfxRouter} from '../operation-vfx.js'

// Mounted after the native host has posed and positioned all actors. No renderer or physics here.
export function playback(library,{sequence,scene,cam,height,visuals,player,clips,particles,storm}){
  const resolve=target=>target==='player'?player:visuals.get(target)
  const links=library.bindings.filter(l=>l.target!=='player'||player)
  const hands=links.filter(l=>l.kind==='hands').map(l=>({
    ...l,sampler:l.plan.bind(resolve(l.target).poseRig.bones,clips),
  }))
  const faces=links.filter(l=>l.kind==='face').map(l=>({...l,sampler:faceScoreSampler(createFacialPresentation(resolve(l.target).faceFeatures,{autoBlink:false}),l.plan)}))
  const config=player&&library.performance
  const gesture=config?config.hands.plan.bind(player.poseRig.bones,clips):null
  const effects=links.filter(l=>l.kind==='vfx')
  // Event-only links are admitted solely in a player visit; they never
  // autoplay or enter the ordinary link slots in editor simulation.
  const operationLinks=player?library.operationBindings??[]:[]
  const routeOperation=operationVfxRouter(operationLinks)
  const fx=effects.length||config||storm||operationLinks.length?createVfx(scene,{particles,segments:384,spheres:16,effects:12,height}):null
  const seen=new WeakSet(),floor=new Vector3(0,height(0,0)+.04,0)
  const slots=effects.map(l=>{
    const root=resolve(l.target)?.root
    const pair=palmPair(root)
    const follow=l.target==='floor'?floor:l.anchor==='root'?root:
      l.anchor==='focus'?pair.sockets.focus:root.getObjectByName(l.anchor)
    return {...l,pair,options:{follow,sockets:socketBindings(root,l.plan,pair)}}
  })
  const palms=config?palmPair(player.root):null
  const flights=new Map()
  let current,handle,last,focus,applied=0
  function action(frame,sim){
    for(const [shot,entry] of flights){
      if(!sim.shots.includes(shot)||!fx.inspect(entry.handle)){
        fx.stop(entry.handle)
        flights.delete(shot)
      }else{
        palms.update(undefined,shot,shot.age)
        entry.focus.copy(palms.sockets.launch)
      }
    }
    if(frame?.id!==current){
      if(handle)fx.stop(handle)
      handle=undefined
      current=frame?.id
    }
    if(!frame)return
    const {shot}=frame
    if(shot&&flights.has(shot))return
    if(shot&&!sim.shots.includes(shot)){
      if(handle)fx.stop(handle)
      handle=undefined
      return
    }
    palms.update(undefined,shot,shot?.age)
    // The very same effect handle follows the engine's launch bridge into the accepted shot.
    if(!handle)focus=new Vector3()
    focus.copy(shot?palms.sockets.launch:palms.sockets.focus)
    if(!handle){
      const sockets=socketBindings(player.root,config.vfx.plan,palms)
      sockets.focus=focus
      handle=fx.play(config.vfx.plan,{follow:focus,sockets})
    }
    if(shot&&handle){
      flights.set(shot,{handle,focus})
      handle=undefined
    }
  }
  const signal=(key,position,event)=>fx?.play(library.byKey.get(key).plan,{position,...(event?{event}:{})})
  return {
    signal,
    operationCue(receipt){for(const cue of routeOperation(receipt))signal(cue.key,cue.position,cue.event)},
    draw(sim,time,frame,posing){
      applied=0
      for(const l of hands){
        const local=bindingTime(sequence,l,time)
        if(local===null||l.target===posing||l.target==='player'&&frame||!l.loop&&local>=l.plan.duration)continue
        l.sampler.sample(local%l.plan.duration)
        applied++
      }
      for(const l of faces)if(l.target!==posing){
        const local=bindingTime(sequence,l,time)
        if(local===null){if(l.started)l.sampler.reset();l.started=false;continue}
        l.started=true
        l.sampler.sample(l.loop?local%l.plan.duration:Math.min(local,l.plan.duration+1),{reducedMotion:globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches===true})
      }
      if(frame&&gesture){gesture.sample(Math.min(frame.time,config.hands.plan.duration));applied++}
      if(!fx)return
      const dt=last===undefined?0:Math.max(0,Math.min(1,time-last))
      last=time
      for(const l of slots){
        if(bindingTime(sequence,l,time)===null){
          if(l.handle!==undefined)fx.stop(l.handle)
          l.handle=undefined
          continue
        }
        if(l.target==='impact'){
          for(const hit of sim.impacts)if(!seen.has(hit))fx.play(l.plan,{position:hit})
          continue
        }
        l.pair?.update()
        if(l.handle===undefined||(l.loop&&!fx.inspect(l.handle)))l.handle=fx.play(l.plan,l.options)
      }
      for(const hit of sim.impacts)seen.add(hit)
      if(config)action(frame,sim)
      fx.update(dt,cam.position)
    },
    inspect(){return {gestures:applied,faces:faces.length,effects:fx?.stats.effects??0,particles:fx?.stats.particles??0,
      drops:fx?fx.stats.droppedParticles+fx.stats.droppedEffects+fx.stats.droppedSegments+
        fx.stats.droppedSpheres+fx.stats.droppedInstances+fx.stats.droppedCoverage:0,
      segments:fx?.stats.segments??0,missing:fx?.stats.lostAnchors??0,flights:flights.size,handle:handle??flights.values().next().value?.handle??0}},
    dispose(){for(const l of faces)l.sampler.dispose();flights.clear();fx?.dispose()},
  }
}
