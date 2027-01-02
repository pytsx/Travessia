import * as T from '@travessia/engine/three'
import {model} from './personagens.js'
import {gameSpec} from '../game.js'
import {createFacialPresentation,speechTrack} from '@travessia/engine/facial'
import {neuralVoice} from '@travessia/engine/neural-voice'
import workerSource from 'voz-local'

const idleExpressions=[
  {emotion:'smile',line:'Ah, ha, ha!'},
  {emotion:'focus'},
  {emotion:'smile',line:'Tudo pronto.'},
  {emotion:'glanceRight'},
]

function fittingVoice(settings,audio){
  let context,source,sample,start
  let client,token=0
  function stop(){
    ++token
    if(client!==audio.neural||!audio.speaking)client?.cancel()
    source?.stop()
    source=null
    sample=null
  }
  function unlock(){
    if(!settings?.voices||!settings.vol||typeof AudioContext==='undefined')return
    context??=new AudioContext()
    client??=audio.neural??neuralVoice(context,{fixture:workerSource})
    if(context.state==='suspended')context.resume().catch(()=>{})
  }
  async function play(line,speaker,onStart){
    stop()
    if(context?.state!=='running'||!settings.voices||!settings.vol)return
    if(!client||client.busy)return
    const id=token
    const result=await client.request(line,speaker).catch(error=>console.warn(error))
    if(!result||id!==token)return
    const {buffer,markers}=result
    const track=speechTrack(buffer,{phonetic:true,markers})
    const gain=context.createGain(),node=context.createBufferSource()
    gain.gain.value=settings.vol*.7
    node.buffer=buffer
    node.connect(gain).connect(context.destination)
    node.onended=()=>{
      node.disconnect()
      gain.disconnect()
      if(source===node){source=null;sample=null}
    }
    source=node
    sample=track
    start=context.currentTime
    node.start(start)
    onStart(buffer.duration)
  }
  return {unlock,play,stop,frame:()=>sample?.(context.currentTime-start),
    dispose(){stop();context?.close().catch(()=>{});if(client!==audio.neural)client?.dispose()}}
}

// The paused visit owns its renderer, scene, lights and actor pool. An
// uncommitted rig uses the same model builder without taking a pool lease.
export function characterFitting(view,beforePlay,settings,audio){
  const {scene,cast,game,art,display}=view
  const actor=game.p,canvas=view.gl.domElement
  const original=cast.hero,hidden=[]
  const placeholder=document.createComment('Divina')
  const light=new T.PointLight(0xfff5ee,9.1,5,2)
  const fill=new T.HemisphereLight(0xfff5ee,0xd2d9eb,1.12)
  const rim=new T.PointLight(0xffeee0,5.4,3,2)
  const bounce=new T.PointLight(0xe3edff,2.8,3.2,2)
  const origin=new T.Vector3()
  // At a chapter entrance the player faces inwards. Frame them against
  // the region instead of looking out of the playable bounds.
  const heading=!game.open&&Math.abs(actor.z)>32?(actor.z>0?0:Math.PI):Math.PI-actor.yaw
  const defaults={fabric:gameSpec.assets[gameSpec.character.outfit].robe}
  let started=false
  const voice=fittingVoice(settings,audio)
  const previous=new T.Matrix4(),projection=new T.Matrix4()
  function hide(object){
    if(object.visible){object.visible=false;hidden.push(object)}
  }
  function enter(stage){
    canvas.before(placeholder)
    stage.before(canvas)
    started=true
    voice.unlock()
    hide(original.group)
    for(const batch of cast.batches.values())if(batch.hero)hide(batch.mesh)
    scene.add(light,fill,rim,bounce)
    display.post?.reset()
  }
  function build(recipe,layer){
    const inspect=layer!=='final'&&layer!=='clothes'
    const group=new T.Group()
    const pose={...actor,yaw:Math.PI-heading,travel:null,swordFrame:null,bodyRecipe:recipe,fitting:true,inspect}
    const run=model(group,art,pose,{i:game.field.i,height:(x,z)=>game.field.height(x,z)})
    run(.016,0,false,true)
    const {rig,surface:mesh,features:face}=run.articulated
    const facial=createFacialPresentation(face,{brows:false})
    let elapsed=0,next=1,index=0
    function idleFace(dt,time){
      elapsed+=dt
      if(elapsed>=next){
        const {emotion,line}=idleExpressions[index++%idleExpressions.length]
        if(line&&settings?.voices&&settings.vol){
          voice.play(line,recipe.model==='woman'?1:0,duration=>{
            facial.express(emotion,undefined,duration+.35)
            next=elapsed+duration+2
          })
        }else facial.express(emotion,undefined,1.15)
        next=elapsed+(line?5:3.5)
      }
      facial.step(dt,{time,speech:voice.frame()})
    }
    function resetIdleFace(){
      voice.stop()
      if(elapsed)facial.neutralize(true)
      elapsed=0
      next=1
    }
    const sword=group.getObjectByName('Espada do peregrino')
    if(sword)sword.visible=actor.equipped==='sword'
    if(inspect){
      const keep=new Set([mesh,face.oral?.interior])
      face.detail.traverse(o=>keep.add(o))
      group.traverse(o=>{
        if((o.isMesh||o.isSprite||o.isLine||o.isPoints)&&!keep.has(o))o.visible=false
      })
    }
    group.updateMatrixWorld(true)
    rig.root.getWorldPosition(origin)
    group.name='Peregrino · edição'
    scene.add(group)
    const dispose=()=>{
      group.removeFromParent()
      resetIdleFace()
      facial.dispose()
      run.dispose?.()
      const shared=new Set([...cast.shared,...art.mats.values()])
      const local=new Set()
      group.traverse(o=>{
        for(const resource of [o.geometry,o.material,o.skeleton]){
          if(resource&&!shared.has(resource))local.add(resource)
        }
      })
      for(const resource of local)resource.dispose?.()
    }
    mesh.receiveShadow=false
    return {rig,mesh,face,dispose,idleFace,resetIdleFace}
  }
  function present(camera){
    camera.updateMatrixWorld()
    // Re-evaluate camera culling when orbiting, without advancing time.
    if(!previous.equals(camera.matrixWorld)||!projection.equals(camera.projectionMatrix)){
      view.animateLevel(view.age,0,camera,false)
      previous.copy(camera.matrixWorld)
      projection.copy(camera.projectionMatrix)
    }
    const target=origin.clone().add(new T.Vector3(0,1.31,0))
    light.position.set(-.92,.96,1.54).applyQuaternion(camera.quaternion).add(target)
    bounce.position.set(.79,-.77,1.32).applyQuaternion(camera.quaternion).add(target)
    rim.position.set(1.04,.78,-.87).applyQuaternion(camera.quaternion).add(target)
    display.resizeBackbuffer(innerWidth,innerHeight,Math.min(Math.max(1.15,devicePixelRatio),Math.sqrt(2400000/(innerWidth*innerHeight))))
    display.presentEditor(scene,camera)
  }
  function leave(){
    if(!started)return
    started=false
    voice.dispose()
    placeholder.replaceWith(canvas)
    view.resize()
    scene.remove(light,fill,rim,bounce)
    for(const object of hidden)object.visible=true
    display.post?.reset()
    if(beforePlay){
      game.disposeMotion()
      game.disposeForestVisit()
    }else view.draw(0,null)
  }
  return {scene,defaults,enter,build,origin,heading,present,leave,
    interruptIdle:voice.stop,unlockIdleAudio:voice.unlock}
}
