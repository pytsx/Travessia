import { actors } from '@travessia/engine/humans'
import { handStage } from '@travessia/engine/hand-stage'
import { presentationControls } from '@travessia/engine/presentation-controls'
import { compileHandSequence } from '@travessia/engine/hand-poses'
import example from '../engine/examples/hand-sequence.json'

async function start() {
  const el = id => document.getElementById(id)
  const assets = await actors()
  let model, stage, world, first, frame
  const draw = () => stage.render(()=>{
    const occupied = el('busy').value.split('').filter(Boolean)
    const options = {occupied,cancelAt:frame.cancelAt}
    world.sample(frame.elapsed,options)
    first.sample(frame.elapsed,options)
  },{lookDown:true,detail:true,angle:.42})
  const controls = presentationControls(el('transport'),{
    render(state){
      frame=state
      draw()
      if(state.cancelled) el('status').textContent='Cancelado'
    },
    onMarker({id}){el('status').textContent='Marco · '+id},
  })
  function open(doc) {
    const plan = compileHandSequence(doc)
    if(!stage || doc.model!==model){
      stage?.dispose()
      model=doc.model
      stage=handStage(el('screen'),{body:assets[model],clips:assets.clips})
    }
    world=plan.bind(stage.world,assets.clips)
    first=plan.bind(stage.first,assets.clips)
    el('title').textContent=doc.id+' · v'+doc.revision
    el('status').textContent=doc.clips.length+' clipes · catálogo '+doc.catalogVersion
    controls.load(plan,plan.duration*.56)
  }
  el('file').onchange=async e=>{
    const [file]=e.target.files
    if(!file) return
    try {
      if(file.size>256*1024) throw RangeError('Arquivo muito grande')
      open(JSON.parse(await file.text()))
    } catch {el('status').textContent='Arquivo incompatível'}
    e.target.value=''
  }
  el('busy').onchange=draw
  open(example)
  window.addEventListener('resize',draw)
}
start()
