// Shared Lab/standalone playable host. Context creation is confined to an
// explicit trusted UI action. One spatial mixer per currently authored scene.
import {createStudioAudioScene,studioAudioBuffers} from './audio-scene.js'

export function studioAudioHost({blocked=()=>false,listener}){
  if(typeof listener!=='function')throw TypeError('Ouvinte de áudio inválido.')
  let context,bus,buffers,scene,samples,generation=0,muted=false,enabled=false,suspended=false,peak=0
  function stop(){
    generation++;scene?.dispose();scene=undefined;enabled=false;peak=0
  }
  async function activate({recipe,emitter}){
    stop()
    const token=generation
    if(!recipe?.emitters.length)return {status:'stopped'}
    context??=new AudioContext()
    if(!bus){
      bus=context.createAnalyser();bus.fftSize=512
      bus.connect(context.destination);samples=new Float32Array(bus.fftSize)
      buffers=studioAudioBuffers(context)
    }
    // Call resume before first await, in the user activation turn.
    await context.resume()
    if(token!==generation)return {status:'stopped'}
    if(context.state!=='running')return {status:'suspended'}
    scene=createStudioAudioScene(bus,recipe,{buffers,blocked,limit:8})
    enabled=true;suspended=false
    scene.mute(muted)
    const {pose,time}=listener()
    scene.update(pose,time)
    return emitter?scene.preview(emitter,time):{status:'ready'}
  }
  function update(pose,time){
    if(!scene)return
    scene.update(pose,time)
    if(!suspended&&scene.stats().active&&context.state==='running'){
      bus.getFloatTimeDomainData(samples)
      let square=0
      for(const value of samples)square+=value*value
      peak=Math.max(peak,Math.sqrt(square/samples.length))
    }
  }
  function suspend(value){suspended=!!value;if(suspended&&!scene)generation++;scene?.suspend(suspended)}
  function diagnostics(){
    return {...scene?.stats(),isMuted:muted,enabled,suspended,contextState:context?.state??'inactive',peak}
  }
  return {activate,stop,update,accepted:fact=>scene?.accepted(fact)??[],suspend,
    mute(value){muted=!!value;scene?.mute(muted)},diagnostics,
    dispose(){stop();bus?.disconnect();context?.close().catch(()=>{});context=bus=buffers=samples=undefined}}
}
