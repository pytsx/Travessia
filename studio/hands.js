import { actors } from '@travessia/engine/humans'
import { createHandPerformance, handChannels } from '@travessia/engine/hand-poses'
import { handStage } from './hand-stage.js'
import { score, codec, library, compatible, initial } from './hand-score.js'
import { history } from './history.js'

const names = {
  relaxed:'Repouso',palm:'Palma',grasp:'Segurar',point:'Apontar',fist:'Punho cerrado',
  close:'Fechar',open:'Abrir',grab:'Agarrar',release:'Soltar',pinch:'Pinçar',
  present:'Apresentar a mão',turn:'Girar o punho','palm-up':'Palma para cima','palm-down':'Palma para baixo',
  'palms-apart':'Palmas afastadas','palms-approach':'Palmas próximas','raise-indices':'Estender indicadores',
  'bring-together':'Aproximar','move-apart':'Afastar','join-palms':'Unir palmas',
  'separate-palms':'Separar palmas','touch-indices':'Tocar pontas dos indicadores',
  'cross-indices':'Cruzar indicadores',interlace:'Entrelaçar dedos',disentangle:'Soltar entrelaçamento',
  'lift-woven-indices':'Elevar indicadores entrelaçados',
}
const digits={index:'indicador',middle:'médio',ring:'anelar',pinky:'mínimo',thumb:'polegar'}
function label(id){
  const stem=id.replace(/-[lr]$/,'')
  const [verb,digit]=stem.split('-')
  return (names[stem]??((verb==='extend'?'Esticar ':'Curvar ')+digits[digit]))+
    (stem===id?'':id.endsWith('-l')?' · E':' · D')
}
function choices(el,ids,empty,format=label){
  el.replaceChildren()
  if(empty)el.add(new Option(empty,''))
  for(const id of ids)el.add(new Option(format(id),id))
}
export async function handEditor(panel){
  const ui=Object.fromEntries([...panel.querySelectorAll('[id]')].map(el=>[el.id.slice(5),el]))
  const data=await actors()
  const edits=history(initial,codec)
  let stage,model,plans,anchor,reference=false,playing=false,raf,time=0,last,cancelAt=null
  let restart=true
  const all=Object.keys(library.gestures).sort((a,b)=>label(a).localeCompare(label(b),'pt-BR'))
  choices(ui.primary,all)
  choices(ui.layer,all,'Nenhuma')
  const pause=()=>{
    playing=false
    ui.play.textContent='Reproduzir'
    cancelAnimationFrame(raf)
  }
  function draw(){
    if(!stage||panel.hidden)return
    const {world,first,focus}=plans
    stage.render(()=>{
      world.sample(time,{cancelAt})
      first.sample(time,{cancelAt})
    },{focus,detail:ui.detail.checked,angle:Number(ui.angle.value),lookDown:ui.tilt.checked})
    ui.phase.value=String(Math.min(1,time/world.duration))
    ui.clock.textContent=time.toFixed(2)+' / '+world.duration.toFixed(2)+' s'
    ui.status.textContent=cancelAt!==null?'Cancelado':(reference?'Referência A':'Edição B')+
      '  ·  '+label(plans.doc.primary)+'  ·  '+Math.round(Number(ui.phase.value)*100)+'%'
  }
  function refresh(){
    pause()
    cancelAt=null
    restart=true
    const doc=reference?anchor:edits.document
    const {catalog,config,focus}=score(doc)
    if(model!==doc.model||!stage){
      stage?.dispose()
      model=doc.model
      stage=handStage(ui.screen,{body:data[model],clips:data.clips})
    }
    const compile=bones=>createHandPerformance(bones,data.clips,catalog,config)
    plans={world:compile(stage.world),first:compile(stage.first),focus,doc,config}
    choices(ui.next,compatible(doc.primary),'Fim da sequência')
    const layer=catalog.gestures[doc.layer]
    const channels=handChannels.digits.filter(ch=>layer?.hands.every(s=>layer.mask[s].includes(ch)))
    choices(ui.joint,channels,'Máscara do gesto',id=>digits[id.split('-')[0]]+' · '+id.at(-1))
    for(const key of Object.keys(initial))ui[key].value=String(doc[key])
    ui.transition.disabled=!doc.next
    ui.joint.disabled=!channels.length
    ui.start.disabled=ui.priority.disabled=!layer
    ui.fields.disabled=reference
    ui.undo.disabled=!edits.canUndo||reference
    ui.redo.disabled=!edits.canRedo||reference
    ui.pin.disabled=reference
    ui.compare.disabled=!anchor
    ui.compare.textContent=reference?'Ver edição B':'Ver referência A'
    ui.compare.setAttribute('aria-pressed',String(reference))
    ui.info.textContent=Object.keys(catalog.gestures).length+' gestos  ·  v'+catalog.version
    ui.marks.replaceChildren()
    for(const m of plans.world.markers.filter(m=>['base','detail'].includes(m.track))){
      const button=document.createElement('button')
      button.textContent=(m.track==='base'?'Base':'Camada')+' · '+m.time.toFixed(2)+' s'
      button.onclick=()=>{pause();cancelAt=null;restart=false;time=m.time;draw()}
      ui.marks.append(button)
    }
    time=Number(ui.phase.value)*plans.world.duration
    draw()
  }
  function frame(now){
    if(!playing)return
    const end=cancelAt===null?plans.world.duration:cancelAt+.18
    time=Math.min(end,time+Math.max(0,Math.min(.1,(now-last)/1000)))
    last=now
    draw()
    if(time>=end)pause()
    else raf=requestAnimationFrame(frame)
  }
  function play(){
    last=performance.now()
    playing=true
    ui.play.textContent='Pausar'
    raf=requestAnimationFrame(frame)
  }
  ui.play.onclick=()=>{
    if(playing)return pause()
    if(restart||time>=plans.world.duration||cancelAt!==null)time=0
    restart=false
    cancelAt=null
    play()
  }
  ui.cancel.onclick=()=>{pause();cancelAt=time;play()}
  ui.phase.oninput=()=>{pause();cancelAt=null;restart=false;time=Number(ui.phase.value)*plans.world.duration;draw()}
  ui.detail.onchange=draw
  ui.tilt.onchange=draw
  ui.angle.oninput=draw
  ui.undo.onclick=()=>{edits.undo();refresh()}
  ui.redo.onclick=()=>{edits.redo();refresh()}
  ui.pin.onclick=()=>{anchor=edits.document;ui.compare.disabled=false;ui.status.textContent='Referência A guardada'}
  ui.compare.onclick=()=>{reference=!reference;refresh()}
  for(const key of Object.keys(initial))ui[key].onchange=()=>{
    if(!ui[key].checkValidity()){refresh();return}
    edits.edit(doc=>{
      doc[key]=typeof initial[key]==='number'?Number(ui[key].value):ui[key].value
      if(key==='primary'&&!compatible(doc.primary).includes(doc.next))doc.next=''
      if(key==='layer')doc.joint=''
    })
    refresh()
  }
  ui.save.onclick=()=>{
    const json=JSON.stringify({version:library.version,editor:plans.doc,performance:plans.config},null,2)
    const a=document.createElement('a')
    a.href=URL.createObjectURL(new Blob([json],{type:'application/json'}))
    a.download='travessia-gestos.json'
    a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),1000)
  }
  ui.open.onclick=()=>ui.file.click()
  ui.file.onchange=async()=>{
    const file=ui.file.files[0]
    ui.file.value=''
    if(!file)return
    try{
      if(file.size>65536)throw Error()
      const payload=JSON.parse(await file.text())
      if(payload.version!==library.version)throw Error()
      const doc=codec.load(payload.editor)
      edits.edit(state=>Object.assign(state,doc))
      reference=false
      if(!panel.hidden)refresh()
    }catch{ui.status.textContent='Arquivo incompatível. A edição foi preservada.'}
  }
  window.addEventListener('resize',draw)
  window.addEventListener('blur',pause)
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()})
  panel.onkeydown=e=>{if(e.key==='Escape')pause()}
  return visible=>{
    pause()
    if(visible)refresh()
    else {stage?.dispose();stage=null}
  }
}
