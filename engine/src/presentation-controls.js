// Optional DOM adapter shared by authoring and read-only hosts. Elapsed
// time and marker consumption belong exclusively to PresentationDirector.
import { PresentationDirector } from './timed-sequence.js'

export function presentationControls(root, {render,onMarker=()=>{},prefix='preview'}) {
  root.innerHTML = `
    <button data-action="reset" title="Voltar ao início" aria-label="Voltar ao início">↤</button>
    <button data-action="play" class="primary">Reproduzir</button>
    <button data-action="cancel">Cancelar</button>
    <label><input type="checkbox" data-action="loop"> Repetir</label>
    <input data-action="phase" type="range" min="0" max="1" step="any" value="0" aria-label="Posição na sequência">
    <output data-action="clock"></output>`
  const ui = {}
  for (const node of root.querySelectorAll('[data-action]')) {
    ui[node.dataset.action]=node
    node.id=prefix+'-'+node.dataset.action
  }
  let spec, director, release, request, last
  function paint(frame, cancelled=false) {
    last=frame
    ui.phase.value=frame.progress
    ui.clock.textContent=frame.elapsed.toFixed(2)+' / '+frame.duration.toFixed(2)+' s'
    ui.play.textContent=director.paused || cancelled ? 'Reproduzir' : 'Pausar'
    ui.cancel.disabled=!!release || cancelled
    render({elapsed:cancelled ? frame.elapsed+(spec.release??0) : frame.elapsed,
      progress:frame.progress,cancelAt:cancelled ? frame.elapsed : null,cancelled})
  }
  function stop() {
    cancelAnimationFrame(request)
    release?.cancel()
    release=null
    director?.cancel()
  }
  function begin() {
    director.enqueue(true)
    director.begin()
  }
  function seek(t) {
    cancelAnimationFrame(request)
    release?.cancel()
    release=null
    if(!director.active) begin()
    director.pause()
    paint(director.seek(Math.max(0,Math.min(t,spec.duration))))
  }
  function load(plan, time=0) {
    const next=new PresentationDirector({duration:plan.duration,markers:plan.markers,capacity:1})
    stop()
    spec=plan
    director=next
    begin()
    seek(time)
  }
  function tick(now) {
    const visibility={visible:!document.hidden}
    if(release) {
      const f=release.frame(now,visibility)
      if(f.done) {
        release.complete()
        release=null
        paint(last,true)
      } else {
        render({elapsed:last.elapsed+f.elapsed,progress:last.progress,cancelAt:last.elapsed,cancelled:false})
        request=requestAnimationFrame(tick)
      }
      return
    }
    const f=director.frame(now,visibility)
    for(const {id} of spec.markers ?? []) {
      const event=director.takeMarker(id)
      if(event) onMarker(event)
    }
    if(f.done && !ui.loop.checked) director.pause()
    paint(f)
    if(f.done && ui.loop.checked) {
      director.complete()
      begin()
    }
    if(!director.paused) request=requestAnimationFrame(tick)
  }
  function pause() {
    if(release) return
    cancelAnimationFrame(request)
    if(director.active) paint(director.pause())
  }
  function play() {
    if(release) return
    if(!director.active || director.done || last.elapsed===0) {
      director.cancel()
      begin()
    }
    director.resume()
    paint(director.sample())
    cancelAnimationFrame(request)
    request=requestAnimationFrame(tick)
  }
  function cancel() {
    if(!director.active) return
    cancelAnimationFrame(request)
    director.cancel()
    if(!spec.release) return paint(last,true)
    release=new PresentationDirector({duration:spec.release})
    release.enqueue(true)
    release.begin()
    ui.cancel.disabled=true
    ui.play.textContent='Liberando…'
    request=requestAnimationFrame(tick)
  }
  function visibility() {
    if(document.hidden) (release??director)?.frame(0,{visible:false})
  }
  document.addEventListener('visibilitychange',visibility)
  ui.play.onclick=()=>director.active && !director.paused ? pause() : play()
  ui.phase.oninput=()=>seek(ui.phase.valueAsNumber*spec.duration)
  ui.reset.onclick=()=>seek(0)
  ui.cancel.onclick=cancel
  return {load,seek,play,pause,cancel,stop,get playing(){return !!director?.active&&!director.paused},get elapsed(){return last?.elapsed??0},
    dispose(){stop();document.removeEventListener('visibilitychange',visibility);root.replaceChildren()}}
}
