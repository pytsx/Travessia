import {facialRecipe} from '@travessia/engine/facial'
import {fixedStep} from '@travessia/engine'

// A score schedules the native face recipes. It owns no pose math or clock.
export function facialScore(doc){
  if(doc?.version!==1||Object.keys(doc).some(k=>!['version','cues'].includes(k))||!Array.isArray(doc.cues)||!doc.cues.length||doc.cues.length>32)throw Error('Sequência facial inválida.')
  const cues=doc.cues.map(c=>{
    if(Object.keys(c).some(k=>!['at','layer'].includes(k))||!Number.isFinite(c.at)||c.at<0||c.at>60)throw Error('Marco facial inválido.')
    const layer=facialRecipe({version:1,layers:[c.layer]}).layers[0]
    if(c.at+layer.duration>60)throw Error('Sequência facial excede 60 s.')
    return {at:c.at,layer}
  }).sort((a,b)=>a.at-b.at)
  // Validate maximum concurrent layers before playback (half-open intervals).
  for(const cue of cues)if(cues.filter(c=>c.at<=cue.at&&c.at+c.layer.duration>cue.at).length>8)throw Error('Até oito camadas faciais simultâneas.')
  return {version:1,cues,duration:Math.max(...cues.map(c=>c.at+c.layer.duration))}
}
export function faceScoreSampler(face,score){
  let tick=-1,next=0
  function reset(){face.neutralize(true);tick=-1;next=0}
  return {sample(time,{speech,reducedMotion}={}){
    const target=Math.floor(Math.max(0,time)/fixedStep+1e-8)
    if(target<tick)reset()
    while(tick<target){
      tick++;const t=tick*fixedStep
      face.step(tick===0?0:fixedStep,{time:t,speech,reducedMotion})
      while(score.cues[next]?.at<=t+1e-8){face.play({version:1,layers:[score.cues[next++].layer]})}
    }
    return face.step(0,{time:target*fixedStep,speech,reducedMotion})
  },reset,dispose(){face.dispose()}}
}
