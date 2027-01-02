import {embeddedVoice} from '@travessia/engine/neural-voice'
import { scene } from '@travessia/engine/scene'
import { schema as forest } from '../games/divina-comedia/schema.js'
import { schema as sea } from '../games/titanic/schema.js'
import { schema as valley } from '../games/veredas/schema.js'
import { readCampaign } from '../games/divina-comedia/campaign.js'
import { history } from './history.js'
import { laboratory } from './lab.js'
const $ = (id) => document.getElementById(id)
const schemas = [forest, sea, valley],
  sessions = new Map(),
  map = $('map')
const templates = JSON.parse($('chapter-templates').textContent)
const chapters = new Map()
let chapter = 0
let schema,
  edits,
  selected,
  drag,
  previewLoaded=false,
  loadedRevision,
  opening = false
const frame = $('game-frame')
let motorReturn=null
const motorReturnButton=document.createElement('button');motorReturnButton.id='motor-return';motorReturnButton.textContent='Voltar ao treinamento (Esc libera o mouse)';motorReturnButton.hidden=true
$('scene-stage').querySelector('.scene-view-controls').append(motorReturnButton)
motorReturnButton.onclick=()=>{if(motorReturn)tab(false,false,{learn:true},motorReturn.tab,'body')}
const gameTabs=new Map(),gameBaselines=new Map()
let gameTabId,gameDocked=false,channelWanted
if (location.protocol !== 'file:') frame.allow = 'autoplay; fullscreen'
for (const [index, d] of templates.entries())
  $('chapter').add(new Option(index + 1 + ' · ' + d.title, index))
const status = (message = '', error = false) => {
  $('status').textContent = message
  $('status').className = error ? 'error' : ''
}
function safely(action) {
  return async () => {
    try {
      await action()
    } catch (err) {
      status(err.message, true)
      render()
    }
  }
}
function edit(fn, id = selected) {
  try {
    edits.edit(fn)
    selected = id
    status('Cena alterada · salve o JSON para continuar depois.')
  } catch (e) {
    status(e.message, true)
  }
  render()
}
for (const s of schemas) $('game').add(new Option(s.name, s.game))
function open(game, input) {
  const next = schemas.find((s) => s.game === game)
  if (!next) throw Error('Jogo desconhecido')
  const states = next === forest ? chapters : sessions
  const slot = next === forest ? chapter : next
  const initial = next === forest ? templates[chapter] : next.initial()
  const state = input
    ? history(input, scene(next))
    : (states.get(slot) ?? history(initial, scene(next)))
  schema = next
  edits = state
  states.set(slot, state)
  $('chapter-field').hidden = next !== forest
  $('chapter').value = chapter
  $('project-save').hidden = next !== forest
  selected = edits.document.mission.first
  $('game').value = game
  const f = schema.setting
  const control = document.createElement(f.options ? 'select' : 'input')
  control.id = 'mission'
  if (f.options) f.options.forEach((name, i) => control.add(new Option(name, i)))
  else Object.assign(control, { type: 'number', min: f.min, max: f.max })
  control.onchange = () => edit((d) => (d.mission[f.key] = Number(control.value)))
  $('setting').replaceChildren(f.label, control)
  $('hint').textContent = schema.hint
  $('assets').replaceChildren()
  for (const [kind, a] of Object.entries(schema.assets)) {
    if (a.fixed) continue
    const b = document.createElement('button')
    b.textContent = '+  ' + a.name
    b.style.color = a.color
    b.onclick = () => add(kind, a)
    $('assets').append(b)
  }
  status('Arraste os objetos ou edite as coordenadas.')
  render()
}
function add(kind, a) {
  const d = edits.document
  let i = 1
  while (d.entities.some((e) => e.id === 'e' + i)) i++
  const item = { kind, id: 'e' + i, x: 0, z: 0, size: a.min }
  for (let n = 0; n < 128; n++) {
    item.x = ((n % 11) - 5) * 6
    item.z = (Math.floor(n / 11) - 5) * 6
    try {
      scene(schema).validate({ ...d, entities: [...d.entities, item] })
      break
    } catch {}
  }
  edit((doc) => doc.entities.push(item), item.id)
}
const scale = () => 273 / Math.max(schema.x, schema.z)
const locationOf = ({ x, z }) =>
  'translate(' + (300 + x * scale()) + ' ' + (300 + z * scale()) + ')'
function render() {
  const d = edits.document
  const item = d.entities.find((e) => e.id === selected) ?? d.entities[0]
  selected = item.id
  const asset = schema.assets[item.kind]
  for (const [id, value] of Object.entries({
    title: d.title,
    ...d.terrain,
    x: item.x,
    z: item.z,
    size: item.size,
    mission: d.mission[schema.setting.key],
  }))
    $(id).value = value
  $('undo').disabled = !edits.canUndo
  $('redo').disabled = !edits.canRedo
  $('remove').disabled = !!asset.fixed
  $('radius').hidden = asset.min === asset.max
  $('radius').style.display = asset.min === asset.max ? 'none' : 'grid'
  $('first').replaceChildren()
  $('selection').replaceChildren()
  $('markers').innerHTML = schema.markers
    .map(
      (m) =>
        '<text transform="' +
        locationOf(m) +
        '" text-anchor="middle" fill="#92aab2" font-size="12">' +
        m.name +
        '</text>',
    )
    .join('')
  const nodes = []
  for (const e of d.entities) {
    const a = schema.assets[e.kind],
      name = (schema.names?.[e.id] ?? a.name) + ' · ' + e.id
    $('selection').add(new Option(name, e.id))
    if (e.kind === schema.objective) $('first').add(new Option(name, e.id))
    const r = Math.max(6, e.size * scale())
    const node = document.createElementNS(map.namespaceURI, 'g')
    node.dataset.id = e.id
    node.setAttribute('transform', locationOf(e))
    node.innerHTML =
      '<circle r="' +
      r +
      '" fill="' +
      a.color +
      '" fill-opacity=".62" stroke="' +
      a.color +
      '"/>' +
      (e === item
        ? '<circle fill="none" r="' + (r + 5) + '" stroke="white" stroke-width="2"/>'
        : '') +
      '<text text-anchor="middle" y="' +
      (-r - 9) +
      '" font-size="12" fill="white"></text>'
    node.lastChild.textContent = e === item ? name : e.id
    nodes.push(node)
  }
  $('objects').replaceChildren(...nodes)
  if(typeof gameTabId!=='undefined'&&gameTabId&&channelWanted==='game')$('hand-panel').animationDock?.change(gameTabId,{dirty:JSON.stringify(edits.document)!==gameBaselines.get(gameTabId)})
  $('apply-preview').hidden = !previewLoaded || frame.hidden || loadedRevision === revision()
  $('first').value = d.mission.first
  $('selection').value = selected
}
map.onpointerdown = (e) => {
  const node = e.target.closest('g[data-id]')
  if (!node || drag) return
  selected = node.dataset.id
  render()
  map.setPointerCapture(e.pointerId)
  drag = { pointer: e.pointerId, node: $('objects').querySelector('[data-id="' + selected + '"]') }
}
map.onpointermove = (e) => {
  if (e.pointerId !== drag?.pointer) return
  const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(map.getScreenCTM().inverse())
  const axis = (n) => Math.round(((n - 300) / scale()) * 2) / 2
  drag.point = { x: axis(p.x), z: axis(p.y) }
  drag.node.setAttribute('transform', locationOf(drag.point))
}
map.onpointerup = (e) => {
  if (e.pointerId !== drag?.pointer) return
  const { point } = drag
  drag = null
  if (point)
    edit((d) =>
      Object.assign(
        d.entities.find((p) => p.id === selected),
        point,
      ),
    )
}
map.onpointercancel = () => {
  drag = null
  render()
}
$('game').onchange = () => {
  showMap()
  const id=$('game').value
  if(gameDocked&&channelWanted==='game')return $('lab-panel').workspaceRoutes.game({game:id,chapter:id===forest.game?chapter:undefined,key:id===forest.game?'divina-'+chapter:id,title:id===forest.game?templates[chapter].title:schemas.find(s=>s.game===id).name})
  open(id)
}
$('chapter').onchange = () => {
  chapter = Number($('chapter').value)
  if(gameDocked&&channelWanted==='game')return $('lab-panel').workspaceRoutes.game({game:forest.game,chapter,key:'divina-'+chapter,title:templates[chapter].title})
  open(forest.game)
}
$('selection').onchange = () => {
  selected = $('selection').value
  render()
}
for (const k of ['undo', 'redo'])
  $(k).onclick = () => {
    edits[k]()
    status()
    render()
  }
for (const k of ['x', 'z', 'size'])
  $(k).onchange = () =>
    edit((d) => (d.entities.find((e) => e.id === selected)[k] = $(k).valueAsNumber))
$('title').onchange = () => edit((d) => (d.title = $('title').value))
$('seed').onchange = () => edit((d) => (d.terrain.seed = $('seed').valueAsNumber))
$('weather').onchange = () => edit((d) => (d.terrain.weather = $('weather').value))
$('first').onchange = () => edit((d) => (d.mission.first = $('first').value))
$('remove').onclick = () => edit((d) => (d.entities = d.entities.filter((e) => e.id !== selected)))
$('open').onclick = () => $('file').click()
$('file').onchange = safely(async () => {
  const file = $('file').files[0]
  $('file').value = ''
  if (!file) return
  if (file.size > 1024 * 1024) throw Error('Arquivo maior que 1 MiB')
  const doc = JSON.parse(await file.text())
  showMap()
  if (doc.type === 'campaign') {
    const project = readCampaign(doc)
    chapters.clear()
    project.chapters.forEach((d, i) => {
      if (d) chapters.set(i, history(d, scene(forest)))
    })
    chapter = Math.max(0, project.chapters.findIndex(Boolean))
    open(forest.game)
  } else {
    if (doc.game === forest.game) chapter = 0
    open(doc.game, doc)
  }
})
function download(blob, filename) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
$('save').onclick = () => {
  download(new Blob([scene(schema).export(edits.document)],{type:'application/json'}),schema.game+'.json')
  if(gameTabId&&channelWanted==='game'){gameBaselines.set(gameTabId,JSON.stringify(edits.document));$('hand-panel').animationDock?.change(gameTabId,{dirty:false})}
}
function project(preview = false) {
  return readCampaign({
    type: 'campaign',
    version: 1,
    game: forest.game,
    chapters: templates.map((base, index) => {
      const d = chapters.get(index)?.document ?? base
      return (preview && index === chapter) || JSON.stringify(d) !== JSON.stringify(base) ? d : null
    }),
  })
}
$('project-save').onclick = () => {
  download(new Blob([JSON.stringify(project(),null,2)],{type:'application/json'}),'divina-comedia-projeto.json')
  const dock=$('hand-panel').animationDock;for(const [id,target] of gameTabs)if(target.game===forest.game){gameBaselines.set(id,JSON.stringify(chapters.get(target.chapter)?.document??templates[target.chapter]));dock?.change(id,{dirty:false})}
}
const payloads = new Map()
function builtGame(id) {
  if (!payloads.has(id)) {
    const binary = atob($(id).textContent)
    const bytes = new Uint8Array(binary.length)
    for(let i=0;i<bytes.length;i++)bytes[i]=binary.charCodeAt(i)
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
    const decoded=new Response(stream).text()
    const pending=id==='motor-training-game'?Promise.all([builtGame('divina-comedia'),decoded]).then(async ([base,delta])=>{
      const meta=JSON.parse($('motor-training-game-meta').textContent)
      if(!['prefix','suffix','baseLength','deltaLength','resultLength'].every(key=>Number.isSafeInteger(meta[key])&&meta[key]>=0)||
        base.length!==meta.baseLength||delta.length!==meta.deltaLength||meta.prefix+meta.suffix>base.length)throw Error('Pacote experimental incompatível')
      const result=base.slice(0,meta.prefix)+delta+(meta.suffix?base.slice(-meta.suffix):'')
      if(result.length!==meta.resultLength)throw Error('Pacote experimental incompleto')
      if(globalThis.crypto?.subtle){
        const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(result)))
        const digest=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('')
        if(digest!==meta.sha256)throw Error('Pacote experimental divergente')
      }
      return result
    }):decoded
    payloads.set(id,pending.catch(error=>{payloads.delete(id);throw error}))
  }
  return payloads.get(id)
}
$('lab-panel').embeddedVoice=async()=>embeddedVoice(await builtGame('divina-comedia'))
async function playMotorSession(session,downloadOnly=false){
  const activeTab=()=>document.querySelector('#ws-documents [aria-selected="true"]')?.closest('.ws-doc-tab')?.dataset.document
  const prior={tab:activeTab(),chapter,game:schema.game,selected}
  const {domains}=await import('./training/domains.js')
  const valid=domains.get('motor').readPreview(session)
  const source=await builtGame('motor-training-game')
  const asset='<script type="application/json" id="travessia-motor-session">'+JSON.stringify(valid).replaceAll('<','\\u003c')+'</script>'
  const html=source.replace('<head>','<head>'+asset)
  if(downloadOnly){download(new Blob([html],{type:'text/html;charset=utf-8'}),'Divina-teste-neural-v'+valid.policy.generation+'-'+valid.fingerprint+'.html');return}
  if(prior.tab!==activeTab())throw Error('Teste cancelado: volte à aba de treinamento.')
  tab(false,false,{game:forest.game,chapter:1,key:'motor-training-game',title:'Divina · teste neural',experimental:true},undefined,'game')
  motorReturn={...prior,gameTab:gameTabId};motorReturnButton.hidden=false
  $('ws').setAttribute('data-motor-training-visit','')
  frame.srcdoc=html
  previewLoaded=true;loadedRevision=null;$('scene-game').disabled=false;showGame()
  status('Teste neural v'+valid.policy.generation+' · '+valid.fingerprint+' · sessão descartável; nenhum save será alterado. Esc libera o mouse para voltar.')
}
function revision() {
  return JSON.stringify([schema.game, chapter, schema === forest ? project(true) : edits.document])
}
async function playable(game, document, start) {
  const html = await builtGame(game)
  const asset = (key, data) =>
    '<script type="application/json" id="' +
    key +
    '">' +
    JSON.stringify(data).replaceAll('<', '\\u003c') +
    '</script>'
  const config = asset(
    document.type === 'campaign' ? 'travessia-campaign' : 'travessia-scene',
    document,
  )
  const quickPlay = start == null ? '' : asset('travessia-studio-start', start)
  return new Blob([html.replace('<head>', () => '<head>' + config + quickPlay)], {
    type: 'text/html;charset=utf-8',
  })
}
$('export').onclick = safely(async () => {
  const game = schema.game
  download(await playable(game, schema === forest ? project() : edits.document), game + '.html')
})
function showMap() {
  frame.hidden = true
  map.toggleAttribute('hidden',false)
  $('apply-preview').hidden = true
}
function retirePreview(){
  // Keep the retired sandbox a secure but empty document. In Chromium
  // an explicitly navigated opaque about:blank loses secure context.
  frame.srcdoc='<!doctype html>'
  previewLoaded=false
  loadedRevision=null
  $('scene-game').disabled=true
  showMap()
  const previous=motorReturn;motorReturn=null;motorReturnButton.hidden=true
  $('ws')?.removeAttribute('data-motor-training-visit')
  if(previous){
    if(channelWanted!=='game'){chapter=previous.chapter;open(previous.game);if(edits.document.entities.some(e=>e.id===previous.selected)){selected=previous.selected;render()}}
    $('hand-panel').animationDock?.dismissExperimental(previous.gameTab)
  }
}
function showGame() {
  frame.hidden = false
  map.toggleAttribute('hidden',true)
  $('apply-preview').hidden = loadedRevision === revision()
}
const launch = safely(async () => {
  if (opening) return
  if (previewLoaded && loadedRevision === revision()) return showGame()
  opening = true
  try {
    const expected = revision()
    const file = await playable(
      schema.game,
      schema === forest ? project(true) : edits.document,
      schema === forest ? chapter : undefined,
    )
    const html=await file.text()
    if (expected !== revision()) return
    // A file-origin Blob produces blob:null, an insecure native audio
    // context. Sandboxed srcdoc instead inherits secure-context capability
    // without same-origin access to the authoring document.
    frame.srcdoc=html
    previewLoaded=true
    loadedRevision = expected
    $('scene-game').disabled = false
    showGame()
    status('Jogo carregado com esta revisão.')
  } finally {
    opening = false
  }
})
$('preview').onclick = $('apply-preview').onclick = launch
$('scene-map').onclick = showMap
$('scene-game').onclick = showGame
open(forest.game)

let showLab, openingLab, labWanted = false
let showHands, loadingHands
let requestedHands,requestedTab
const channelEditors=new Map()

function tab(lab, hands = false, item, tabId, kind=hands?'hands':null) {
  const dock=$('hand-panel').animationDock
  if(hands){requestedHands=item;requestedTab=dock?.enter('hands',item,tabId)}
  else if(lab)dock?.scene()
  else if(kind&&dock)tabId=dock.enter(kind,item,tabId)
  if(channelWanted==='vfx'&&kind!=='vfx')$('lab-panel').animationProject?.vfx.leave()
  channelWanted=kind
  if(dock&&kind==='vfx')$('lab-panel').animationProject.vfx.tab(tabId,item,dock)
  if(dock&&kind==='game'){
    if(!gameDocked){dock.mountGame($('scene-editor'));gameDocked=true;dock.closed('game',id=>{const target=gameTabs.get(id),baseline=gameBaselines.get(id);if(target&&baseline&&!target.experimental){const next=schemas.find(s=>s.game===target.game),states=next===forest?chapters:sessions,slot=next===forest?target.chapter:next;states.set(slot,history(JSON.parse(baseline),scene(next)))}gameTabs.delete(id);gameBaselines.delete(id)})}
    if(gameTabId&&gameTabs.has(gameTabId))gameTabs.get(gameTabId).selected=selected
    if(gameTabId!==tabId&&previewLoaded)retirePreview()
    const target=item??gameTabs.get(tabId)??{game:forest.game,chapter:0};gameTabs.set(tabId,target);gameTabId=tabId
    if(target.game===forest.game)chapter=target.chapter
    open(target.game);if(target.selected){selected=target.selected;render()}if(!gameBaselines.has(tabId))gameBaselines.set(tabId,JSON.stringify(edits.document))
    dock.change(tabId,{dirty:JSON.stringify(edits.document)!==gameBaselines.get(tabId)})
  }
  for(const [name,editor] of channelEditors)if(name!==kind)editor.hide()
  if(dock&&['body','face','behavior'].includes(kind)){
    const show=editor=>{if(channelWanted===kind)editor.show(item,tabId).catch(console.error)}
    if(channelEditors.has(kind))show(channelEditors.get(kind))
    else (kind==='behavior'?import('./authoring/behavior-editor.js').then(({behaviorEditor})=>()=>behaviorEditor(dock,$('lab-panel').animationProject)):import('./animation-editor.js').then(({animationEditor})=>()=>animationEditor(kind,dock,$('lab-panel').animationProject,builtGame,playMotorSession))).then(create=>{
      if(!channelEditors.has(kind)){const editor=create();channelEditors.set(kind,editor);dock.closed(kind,id=>editor.close(id))}
      show(channelEditors.get(kind))
    }).catch(console.error)
  }
  const panel = $('hand-panel')
  panel.hidden = !hands
  if (hands && !showHands && !loadingHands) {
    panel.inert = true
    loadingHands = import('./hands.js').then(({handEditor})=>handEditor(panel)).then(show=>{
      showHands = show
      panel.inert = false
      show(!panel.hidden,requestedHands,requestedTab)
    }).catch(error=>{
      $('hand-status').textContent = 'Prévia indisponível. Confira o suporte a WebGL 2.'
      console.error(error)
    }).finally(()=>{loadingHands=undefined})
  }
  showHands?.(hands,requestedHands,requestedTab)
  labWanted = lab
  $('scene-editor').hidden = lab || !!kind
  $('lab-panel').hidden = !lab && !(kind&&dock)
  if (lab && !showLab && !openingLab) {
    $('lab-panel').inert = true
    $('lab-status').textContent = 'Preparando o Studio e a física…'
    openingLab = laboratory().then(show => {
      showLab = show
      $('lab-panel').inert = false
      showLab(labWanted)
    }).catch(() => {
      $('lab-status').textContent = 'Studio indisponível. Confira a aceleração WebGL 2 e tente novamente.'
    }).finally(() => { openingLab = undefined })
  }
  showLab?.(lab||kind==='vfx')
  $('lab-menu').hidden = !lab
  if ((lab || kind&&kind!=='game') && previewLoaded)retirePreview()
}
Object.defineProperty($('lab-panel'),'workspaceRoutes',{value:Object.freeze({
  version:1,scene:()=>tab(true),gameDocuments:()=>[...templates.map((d,chapter)=>({game:forest.game,chapter,key:'divina-'+chapter,title:d.title})),...[sea,valley].map(s=>({game:s.game,key:s.game,title:s.name}))],hands:(item,id)=>tab(false,true,item,id),
  body:(item,id)=>tab(false,false,item,id,'body'),face:(item,id)=>tab(false,false,item,id,'face'),
  vfx:(item,id)=>tab(false,false,item,id,'vfx'),behavior:(item,id)=>tab(false,false,item,id,'behavior'),game:(item,id)=>tab(false,false,item??(id?undefined:{game:forest.game,chapter:0,key:'divina-0',title:templates[0].title}),id,'game')
})})
const viewMode = new URLSearchParams(location.search).get('view')
if(['scenes','hands','body','face','vfx','behavior'].includes(viewMode))$('hand-panel').addEventListener('studio-documents-ready',()=>{const routes=$('lab-panel').workspaceRoutes;routes[viewMode==='scenes'?'game':viewMode]()},{once:true})
tab(true)
