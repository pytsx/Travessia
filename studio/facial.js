import * as T from '@travessia/engine/three'
import { Display, dispose } from '@travessia/engine/graphics'
import { actors, humanCharacter, fittedOutfit } from '@travessia/engine/humans'
import { createFacialPresentation, facialCatalog, facialRecipe } from '@travessia/engine/facial'
import { actorSpec } from './world.js'
import { previewVoice } from './facial-speech.js'
import {canvasBackbuffer} from './canvas-size.js'

const $ = id => document.getElementById('face-'+id)
const labels = {neutral:'Neutro',blink:'Piscar',squint:'Semicerrar',raise:'Erguer sobrancelhas',
  doubt:'Dúvida',glanceLeft:'Olhar à esquerda',glanceRight:'Olhar à direita',smile:'Sorriso',
  sadness:'Tristeza',anger:'Raiva',fear:'Medo',surprise:'Surpresa',focus:'Concentração',
  fatigue:'Cansaço',pain:'Dor'}
const channels = {closure:'Fechamento',yaw:'Olhar lateral',pitch:'Olhar vertical',brow:'Elevação',
  tilt:'Inclinação',asymmetry:'Assimetria',jaw:'Mandíbula',smile:'Sorriso',frown:'Cantos baixos',
  cheek:'Bochechas',press:'Compressão',round:'Arredondar',stretch:'Alargar'}
const numeric = ['duration','fadeIn','fadeOut','priority','intensity','attention']
const axes = ['x','y','z']
const makeLayer = emotion => structuredClone(facialRecipe({version:1,layers:[{emotion}]}).layers[0])

export function portrait(display, library, model, whole, angleValue=()=>Number($('angle').value)) {
  const scene = new T.Scene()
  scene.background = new T.Color(0x24313e)
  const light = new T.DirectionalLight(0xffefdb,2.1)
  light.position.set(3,4,5)
  const rim = new T.DirectionalLight(0xccecff,2.8)
  rim.position.set(-3,2,-3)
  scene.add(light,rim,new T.HemisphereLight(0xfffafa,0xc1cee6,1.5))
  const rig = humanCharacter(scene,library,actorSpec,{model})
  const skin = new T.Color(model==='woman'?0xd7a17d:0xc58b66), hair = new T.Color(0x342328)
  fittedOutfit(rig,rig.source,{skin,hair,coat:new T.Color(0x266478),
    trousers:new T.Color(0x243746),shoes:new T.Color(0x211f23),fullHead:whole})
  const features = rig.face({hair,skin:whole ? undefined : skin})
  const face = createFacialPresentation(features,{autoBlink:false})
  const y = rig.source.eyes[0][1]-.012
  const {gl,cam} = display
  const resizeBuffer=canvasBackbuffer(gl)
  return {
    face,
    render() {
      const w = gl.domElement.clientWidth, h = gl.domElement.clientHeight
      if (!w || !h) return
      const resized=resizeBuffer(w,h)
      if(resized||cam.aspect!==w/h){cam.aspect=w/h;cam.updateProjectionMatrix()}
      const angle = angleValue()*Math.PI/180, distance = .69/Math.min(1,cam.aspect)
      cam.position.set(Math.sin(angle)*distance,y+.018,Math.cos(angle)*distance)
      cam.lookAt(0,y,0)
      gl.clear()
      gl.render(scene,cam)
    },
    dispose() { face.dispose(); dispose(scene) },
  }
}

export function facialPanel(builtGame) {
  const panel = $('panel'), voice = previewVoice(builtGame)
  const clips = JSON.parse(document.getElementById('studio-speech').textContent)
  const preference = matchMedia('(prefers-reduced-motion: reduce)')
  const masks = {}
  for (const key of Object.keys(facialCatalog.poses)) $('emotion').add(new Option(labels[key],key))
  for (const [key,title] of Object.entries(channels)) {
    const input = document.createElement('input'), label = document.createElement('label')
    masks[key] = input
    input.type = 'checkbox'
    label.className = 'face-check'
    label.append(input,title)
    $('channels').append(label)
  }
  for (const [i,clip] of clips.entries()) $('clip').add(new Option(clip.caption,i))
  let dirty = true, settling = 0
  const invalidate = () => { dirty = true }
  new ResizeObserver(invalidate).observe($('canvas'))
  $('angle').oninput = invalidate
  $('canvas').addEventListener('webglcontextrestored', invalidate)
  let layers = [makeLayer('surprise')], index = 0, library, display, view, last, frame, revision = 0
  layers[0].target = {x:.72,y:1.8,z:3}
  function status(text,error=false) {
    $('status').textContent = text
    $('status').toggleAttribute('data-error',error)
  }
  function read() {
    const next = {emotion:$('emotion').value,blend:$('blend').value}
    for (const key of numeric) next[key] = $(key).valueAsNumber
    next.mask = Object.keys(masks).filter(key=>masks[key].checked)
    if ($('focus').checked) next.target = Object.fromEntries(axes.map(key=>[key,$(key).valueAsNumber]))
    layers[index] = next
    return facialRecipe({version:1,layers})
  }
  function fill() {
    const spec = layers[index]
    $('layer').replaceChildren(...layers.map(({emotion},i)=>new Option((i+1)+' · '+labels[emotion],i)))
    $('layer').value = index
    $('add').disabled = layers.length >= 8
    $('remove').disabled = layers.length === 1
    for (const key of [...numeric,'emotion','blend']) $(key).value = spec[key]
    $('value').value = Math.round(spec.intensity*100)+'%'
    $('focus').checked = !!spec.target
    $('point').disabled = !spec.target
    for (const key of axes) $(key).value = (spec.target ?? {x:0,y:1.7,z:3})[key]
    for (const key in masks) masks[key].checked = spec.mask.includes(key)
  }
  function stop(immediate=false) {
    voice.stop()
    view?.face.neutralize(immediate)
    invalidate()
    $('caption').textContent = ''
  }
  function guarded(fn) {
    return async () => {
      try { await fn() }
      catch (error) {
        status(error instanceof RangeError ? 'Confira valores, duração, transições e máscara.' : error.message,true)
      }
    }
  }
  function replay(recipe) {
    if (!view) return
    view.face.neutralize(true)
    view.face.play(recipe)
    last = performance.now()
    status($('reduce').checked ? 'Movimento reduzido. Rosto em repouso.' :
      'Prévia de '+recipe.layers.length+(recipe.layers.length===1?' camada.':' camadas.'))
  }
  function update() {
    if (!display) return
    stop(true)
    view?.dispose()
    view = portrait(display,library,$('model').value,$('profile').value==='whole')
    const c = view.face.capabilities
    $('support').textContent = 'Olhos · piscar por escala'+(c.brows?' · sobrancelhas rígidas':'')+
      (c.jaw?' · mandíbula aproximada.':' · sem mandíbula móvel.')+' Sem articulação de lábios ou bochechas.'
    view.render()
    status('Pronto para pré-visualizar.')
  }
  function tick(now) {
    const dt = Math.max(0,(now-last)/1000)
    last = now
    frame = requestAnimationFrame(tick)
    const speech = voice.sample()
    if (speech || view.face.active) settling = .7
    else if (!dirty && settling <= 0) return
    settling -= Math.min(dt,.1)
    dirty = false
    const pose = view.face.step(dt,{speech,reducedMotion:$('reduce').checked})
    $('phoneme').textContent = speech ? 'Visema marcado · '+(speech.viseme ?? '—') : 'Repouso da fala'
    $('meter').value = view.face.capabilities.jaw && pose ? pose.jaw : 0
    view.render()
  }
  function reduce() {
    $('reduce').checked = preference.matches
    $('reduce').disabled = preference.matches
    if (preference.matches) view?.face.neutralize(true)
    invalidate()
  }
  reduce()
  preference.addEventListener('change',reduce)
  panel.onkeydown = event => event.stopPropagation()
  panel.onclose = () => {
    ++revision
    cancelAnimationFrame(frame)
    stop(true)
    view?.dispose()
    display?.dispose()
    voice.dispose()
    view = display = null
  }
  document.addEventListener('visibilitychange',()=>{ if(document.hidden && panel.open) stop(true) })
  $('close').onclick = () => panel.close()
  const openPanel = guarded(async()=>{
    const current = ++revision
    panel.showModal()
    status('Carregando os dois modelos…')
    library ??= await actors()
    if (!panel.open || current !== revision) return
    display = new Display($('canvas'),{fov:27,near:.01,far:4})
    update()
    last = performance.now()
    frame = requestAnimationFrame(tick)
  })
  document.getElementById('studio-facial').onclick=openPanel
  $('model').onchange = $('profile').onchange = guarded(update)
  $('center').onclick = () => { $('angle').value = 0; invalidate() }
  $('layer').onchange = guarded(()=>{
    const selected = Number($('layer').value)
    $('layer').value = index
    read()
    index = selected
    fill()
  })
  $('add').onclick = guarded(()=>{
    read()
    index = layers.push(makeLayer('doubt'))-1
    fill()
  })
  $('remove').onclick = () => {
    layers.splice(index,1)
    index = Math.max(0,index-1)
    fill()
  }
  $('focus').onchange = () => { $('point').disabled = !$('focus').checked }
  $('intensity').oninput = () => { $('value').value = Math.round($('intensity').valueAsNumber*100)+'%' }
  $('emotion').onchange = () => {
    const emotion = $('emotion').value
    if (emotion==='blink' || layers[index].emotion==='blink') {
      const spec = makeLayer(emotion)
      for (const key of ['duration','fadeIn','fadeOut']) $(key).value = spec[key]
    }
    layers[index].emotion = emotion
    $('layer').selectedOptions[0].textContent = (index+1)+' · '+labels[emotion]
  }
  $('play').onclick = guarded(()=>{ const recipe = read(); stop(true); replay(recipe) })
  $('stop').onclick = () => { stop(); status('Retorno ao repouso.') }
  $('mute').onchange = () => { voice.stop(); $('speak').disabled = $('mute').checked; invalidate() }
  $('clip').onchange = () => stop()
  $('speak').onclick = guarded(async()=>{
    if (!view || $('mute').checked) return
    const recipe = read(), clip = clips[$('clip').selectedIndex]
    $('caption').textContent = ''
    status('Preparando a gravação…')
    if (await voice.play(clip)) {
      $('caption').textContent = clip.caption
      replay(recipe)
    }
  })
  $('save').onclick = guarded(()=>{
    const blob = new Blob([JSON.stringify(read(),null,2)],{type:'application/json'})
    const a = document.createElement('a')
    a.download = 'expressao-v1.json'
    a.href = URL.createObjectURL(blob)
    a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),1000)
    status('Receita exportada.')
  })
  $('open').onclick = () => $('file').click()
  $('file').onchange = guarded(async()=>{
    const file = $('file').files[0]
    $('file').value = ''
    if (!file) return
    if (file.size>65536) throw Error('Arquivo maior que 64 KiB.')
    const next = facialRecipe(JSON.parse(await file.text()))
    stop(true)
    layers = structuredClone(next.layers)
    index = 0
    fill()
    status('Receita aberta.')
  })
  fill()
  return openPanel
}
