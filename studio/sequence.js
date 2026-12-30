// A binding window changes the sampling time of an existing recipe. No
// alternate rigs, particles, animation clock or executable document fields.
export const sequenceKinds={camera:'Câmera',light:'Luz',marker:'Legenda',voice:'Voz',music:'Música',binding:'Receita'}
export function validateSequence(world){
  const seq=world.sequence
  if(seq===undefined)return
  if(seq?.version!==1||!Array.isArray(seq.cues)||!seq.cues.length||seq.cues.length>48)throw Error('Use de 1 a 48 faixas na sequência.')
  const bindings=new Set()
  for(const c of seq.cues){
    if(!c||!Object.hasOwn(sequenceKinds,c.kind)||!Number.isFinite(c.at)||!Number.isFinite(c.duration)||
       c.at<0||c.duration<.1||c.at+c.duration>120||typeof c.label!=='string'||!c.label.trim()||c.label.length>120)
      throw Error('Revise nome e duração. A sequência deve caber em 120 s.')
    if(['voice','music'].includes(c.kind)&&
       (typeof c.data!=='string'||c.data.length>1350000||!/^data:audio\/(mpeg|ogg|wav|x-wav|mp4|webm);base64,[A-Za-z0-9+/]+=*$/.test(c.data)))
      throw Error('Use áudio incorporado de até 1 MB.')
    if(['camera','light'].includes(c.kind)&&(!Number.isFinite(c.strength)||c.strength<0||c.strength>100))
      throw Error('Use intensidade de 0 a 100%.')
    if(c.kind==='binding'){
      const link=world.studioRecipes?.links.find(l=>l.target===c.target&&l.key===c.key)
      const kind=world.studioRecipes?.items.find(i=>i.key===c.key)?.kind
      const key=c.key+':'+c.target
      if(!link||!['hands','body','face','vfx'].includes(kind)||!Number.isInteger(c.target)||bindings.has(key))
        throw Error('Selecione uma receita vinculada a um objeto, uma faixa por vínculo.')
      bindings.add(key)
    }
  }
}
export function bindingTime(sequence,link,time){
  const cue=sequence?.cues.find(c=>c.kind==='binding'&&c.target===link.target&&c.key===link.key)
  return cue?time>=cue.at&&time<cue.at+cue.duration?time-cue.at:null:time
}
export function sequenceFrame(seq,time){
  const out={zoom:1,light:0,caption:'',sounds:[]}
  for(const c of seq?.cues??[]){
    const t=time-c.at
    if(t<0||t>=c.duration)continue
    const weight=Math.sin(Math.PI*t/c.duration)
    if(c.kind==='camera')out.zoom=Math.max(out.zoom,1+.55*c.strength/100*weight)
    if(c.kind==='light')out.light=Math.max(out.light,c.strength/50*weight)
    if(c.kind==='marker')out.caption=c.label
    if(c.kind==='music'||c.kind==='voice')out.sounds.push(c)
  }
  return out
}
export function sequenceTransport(canvas){
  let caption
  const audio=new Map()
  function clear(){
    for(const sound of audio.values())sound.pause()
    audio.clear()
    if(caption)caption.hidden=true
  }
  function update(seq,time,playing){
    if(!seq)return
    const frame=sequenceFrame(seq,time)
    if(!caption){
      caption=document.createElement('div')
      caption.id='sequence-caption'
      caption.style.cssText='position:absolute;left:50%;transform:translateX(-50%);bottom:19%;padding:8px 14px;background:#0c1016d9;color:#fff;pointer-events:none;white-space:pre-line;text-align:center;z-index:2;font:500 17px/1.45 system-ui'
      canvas.parentNode.append(caption)
    }
    caption.hidden=!frame.caption
    if(frame.caption&&caption.textContent!==frame.caption)caption.textContent=frame.caption
    for(const [cue,sound] of audio)if(!playing||!frame.sounds.includes(cue)){sound.pause();audio.delete(cue)}
    if(playing)for(const cue of frame.sounds)if(!audio.has(cue)){
      const sound=new Audio(cue.data)
      audio.set(cue,sound)
      sound.currentTime=time-cue.at
      sound.volume=cue.kind==='music'?.35:1
      sound.play().catch(()=>{if(audio.has(cue)){caption.hidden=false;caption.textContent='Áudio indisponível · '+cue.label}})
    }
  }
  return {update,clear}
}
