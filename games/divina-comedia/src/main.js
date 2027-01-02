import {characterFitting} from './character-fitting.js'
import {openBodyEditor} from '@travessia/engine/body-editor'
import {bodyRecipe} from '@travessia/engine/body-factory'
import {production} from './adventure-content.js'
import {DEFAULT_CLOUD_PREFERENCE} from '@travessia/engine/spatial-sky'
import {sweepSolidContact} from '@travessia/engine/character-controller'
import { createHudBindings } from '@travessia/engine/hud-bindings'
import {voxelPersistenceLabel,requestVoxelTerrainDownload} from './voxel-persistence-ui.js'
import { createSessionMenu } from '@travessia/engine/session-menu'
import { createHostSessionLifecycle } from '@travessia/engine/host-session-lifecycle'
import { gameSystems, createControlSession, browserShortcut, validatedPreferences, preferenceRecord, activateViewport, mountTouchController, mergeTouchController, touchAvailable } from '@travessia/engine'
import { gameSpec } from '../game.js'
import { monitor } from '@travessia/engine'
import { prepare, mount, lookInput, controller } from '@travessia/engine'
import { chart } from './carta.js'
import {minerals,sealCost,teacherFor} from './open-world.js'
import {openWorkshop} from './open-workshop.js'
import {interactionCanvas} from './interaction-canvas.js'
import {plantPlacement} from './plant-placement.js'
import {openChart} from './open-chart.js'
import {availableClimateMapLayers,captureClimateMap,climateMapLegend} from './carta-clima.js'
import { newSeed } from './relevo.js'
import {titleArt} from './procedural-title.js'
import {atlas} from './arte.js'
import { icon, crest } from './icons.js'
import { View } from './render.js'
import { unlockChapters, gifts, starters } from './dons.js'
import { tactics } from './sombras.js'
import { Game } from './jogo.js'
import {researchAccess} from './research-access.js'
import {createBrowserPbrWorkerFactory} from '@travessia/engine/pbr-worker'
import pbrWorkerSource from 'pbr-worker-local'
import {voxelMenuEntries,voxelTouchProfile,ordinaryVoxelEntry,ordinaryFarVoxelEntry,voxelVisitMode} from './voxel-suite.js'
import {dizimoPreviewCases,dizimoPreviewData,dizimoOrdinaryData,dizimoVisitProfile,ordinaryDizimoEntry,prepareDizimoPreview} from './dizimo-preview.js'
import { woundOpacity } from './player-impact.js'
import {loadFormation,cacheFormation} from './formation-cache.js'
import {formationId,campaignFormation} from './campaign-genesis.js'
import {presentGenesis} from '@travessia/engine/genesis-view'
import { layoutSteps, custom, campaign, dist, stars, regions, acts, names, clamp, exit } from './mundo.js'
import { fresh, clean, remember, openCampaignSlot, saveOwnedCampaign, saveSettings, memory, count } from './memoria.js'
import { recordings } from './falas.js'
import { AudioDirector } from './audio.js'
import { createRankSequence, rankChange, rankFrame } from './rank-vignette.js'
import { postprocessingPreference, setPostprocessingPreference, opticalPreferences, applyOpticalPreferences, focusDistanceRange, focusIntensities, campaignOpticalProfile } from './settings.js'

const $ = (id) => document.getElementById(id)
const show = (id, on = true) => {
  const el = $(id)
  if (el.hidden === !!on) el.hidden = !on
}
const label = (el, text) => {
  if (el.textContent !== text) el.textContent = text
}
const style = document.documentElement.style
const titleImages = titleArt()
const castPortraits = new Image()
castPortraits.src = titleImages.cast
for (const [k, src] of Object.entries(titleImages))
  style.setProperty('--' + k, 'url("' + src + '")')
$('crest').innerHTML = crest
$('expand').innerHTML = icon('expand')
$('sigil').innerHTML = icon('soul')
const motorTrainingPreview=typeof __MOTOR_TRAINING_PREVIEW__!=='undefined'&&__MOTOR_TRAINING_PREVIEW__
let motorVisit=null
let motorRuntime=null
const dedicatedDizimoMode=typeof __DIZIMO_PREVIEW__!=='undefined'&&__DIZIMO_PREVIEW__
const research=researchAccess(location.search,{testing:__TEST__,preview:typeof __RESEARCH_PREVIEW__!=='undefined'&&__RESEARCH_PREVIEW__})
const dizimoBodyQuery=research.requested('dizimo-body')
let dizimoVisit=dizimoVisitProfile({dedicated:dedicatedDizimoMode,query:dizimoBodyQuery})
let dizimoPreviewMode=dizimoVisit.curated,dizimoBodyRequested=dizimoVisit.body
function configureDizimoVisit(entry=null,voxel=false){
  dizimoVisit=dizimoVisitProfile({dedicated:dedicatedDizimoMode,query:dizimoBodyQuery,entry,voxel})
  dizimoPreviewMode=dizimoVisit.curated
  dizimoBodyRequested=dizimoVisit.body
}
const voxelSuiteMode=typeof __VOXEL_SUITE__!=='undefined'&&__VOXEL_SUITE__
const materialPlaygroundMode=(typeof __MATERIAL_PLAYGROUND__!=='undefined'&&__MATERIAL_PLAYGROUND__)||research.requested('materialPlayground')
const streamedVoxelMode=(typeof __VOXEL_STREAMED_PREVIEW__!=='undefined'&&__VOXEL_STREAMED_PREVIEW__)||research.requested('voxelStreamed')
const selvaBlendVoxelMode=(typeof __VOXEL_SELVA_BLEND_PREVIEW__!=='undefined'&&__VOXEL_SELVA_BLEND_PREVIEW__)||research.requested('voxelSelvaBlend')
const selvaFarVoxelMode=(typeof __VOXEL_SELVA_STREAMED_FAR_PREVIEW__!=='undefined'&&__VOXEL_SELVA_STREAMED_FAR_PREVIEW__)||research.requested('voxelSelvaFar')
const selvaStreamedNaturalVoxelMode=(typeof __VOXEL_SELVA_STREAMED_NATURAL_PREVIEW__!=='undefined'&&__VOXEL_SELVA_STREAMED_NATURAL_PREVIEW__)||research.requested('voxelSelvaStreamedNatural')
const selvaNaturalVoxelMode=(typeof __VOXEL_SELVA_NATURAL_PREVIEW__!=='undefined'&&__VOXEL_SELVA_NATURAL_PREVIEW__)||research.requested('voxelSelvaNatural')
const selvaFineVoxelMode=(typeof __VOXEL_SELVA_FINE_PREVIEW__!=='undefined'&&__VOXEL_SELVA_FINE_PREVIEW__)||research.requested('voxelSelvaFine')
const selvaVoxelMode=(typeof __VOXEL_SELVA_PREVIEW__!=='undefined'&&__VOXEL_SELVA_PREVIEW__)||research.requested('voxelSelva')
const dedicatedVoxelMode=voxelSuiteMode||materialPlaygroundMode||streamedVoxelMode||selvaVoxelMode||selvaFineVoxelMode||selvaNaturalVoxelMode||selvaStreamedNaturalVoxelMode||selvaFarVoxelMode||selvaBlendVoxelMode||(typeof __VOXEL_PREVIEW__!=='undefined'&&__VOXEL_PREVIEW__)||research.requested('voxelWorld')
let voxelMode=dedicatedVoxelMode
const bridgeMode = __TEST__ && new URLSearchParams(location.search).get('bridgePrototype') === '1'
const testChapter = $('travessia-studio-start')?.textContent
const studioChapter = testChapter == null ? -1 : Number(testChapter)
const studioTest = Number.isInteger(studioChapter) && studioChapter >= 0 && studioChapter < regions.length
const geologyStudyAvailable=research.enabled&&!dedicatedVoxelMode&&!dedicatedDizimoMode&&!motorTrainingPreview&&!bridgeMode&&!studioTest&&!custom&&!campaign
// Toggle presentation only. Hiding a bar never removes the underlying
// element, data binding, ability or input (including touch targets).
if(production?.hud){
  const h=production.hud
  const ids={objective:'mission',vitals:'status',direction:'pointer',gifts:'spells',reticle:'cross',interaction:'interact',labels:'handName'}
  for(const [name,id] of Object.entries(ids))if(!h[name])$(id).style.visibility='hidden'
  if(h.customColors)for(const [id,key] of [['hp','life'],['mp','mana'],['ep','energy']]){
    $(id).querySelector('i').style.background=h[key]
  }
}
const storedSettings = production?{...production.presentation,...remember('comedia.settings')}:remember('comedia.settings')
const settings = validatedPreferences(
  {
    vol: 0.78,
    music: 0.55,
    sensitivity: 1,
    fov: gameSpec.camera.fov,
    third: false,
    motion: !matchMedia('(prefers-reduced-motion: reduce)').matches,
    ...opticalPreferences(storedSettings,gameSpec.visuals),
    quality: gameSpec.visuals.quality,
    cloudDetail: DEFAULT_CLOUD_PREFERENCE,
    voices: true,
    hints: true,
    postprocessing: postprocessingPreference(storedSettings,gameSpec.visuals),
  },
  storedSettings,
  {quality:{min:0,max:2,integer:true},cloudDetail:{min:0,max:3,integer:true},fov:{min:58,max:92},sensitivity:{min:.25,max:2.5},vol:{min:0,max:1},music:{min:0,max:1}},
)
applyOpticalPreferences(settings,storedSettings,gameSpec.visuals)
const audio = new AudioDirector(settings),
  images = atlas()
let game = null,
  view = null,
  film = null,
  menu = false,
  previous = null,
  paused = false,
  skipUntil = 0
let connectionIntro=null,connectionRuntime=null
let caption = null,
  notice = 0,
  levelStart = 0,
  saveStatus = 'ok',
  building = false
let left = false,
  right = false
const canvas = $('world'),
  panel = $('panel')
const physicalPad = controller()
const rankSequence = createRankSequence()
const session=createControlSession({doubleTap:gameSpec.input.doubleTap,
 bindings:{KeyA:'left',KeyD:'right',KeyW:'forward',KeyS:'back',KeyZ:'aim',KeyL:'free',KeyT:'walk',
   ShiftLeft:'run',ShiftRight:'run',ArrowRight:'look-right',ArrowLeft:'look-left',ArrowUp:'look-up',ArrowDown:'look-down',KeyE:'use',Space:'jump'},
 padButtons:[0,1,2,4,5,6,7,8,10,11,14,15]})
const dashKeys=Object.keys(gameSpec.input.doubleTap.bindings).map(code=>code.slice(-1))
const dashHelp='2× '+dashKeys.join('/')
const look = lookInput(canvas, canPlay, (dx, dy) => {
  game.view.look(game.p, dx * settings.sensitivity, dy * settings.sensitivity)
})
function touchConfiguration(entry,voxel){
  return {enabled:touchAvailable(),
    voxel,playground:voxel&&entry==='playground',farSpells:voxel&&entry==='selva-natural-streamed-far'}
}
function mountTouch({enabled,voxel,playground,farSpells}){
  return mountTouchController(canvas,{
    enabled,
    canPlay:()=>!!canPlay()&&performance.now()>skipUntil&&!document.querySelector('dialog[open]'),
    rotate:(dx,dy)=>game.view.look(game.p,dx*settings.sensitivity,dy*settings.sensitivity),
    buttons:voxelTouchProfile({voxel,playground,farSpells})
  })
}
let touchConfig=touchConfiguration(materialPlaygroundMode&&!voxelSuiteMode?'playground':null,voxelMode)
let touch=mountTouch(touchConfig),pad=mergeTouchController(physicalPad,touch)
function rebindVoxelTouch(entry){
  const next=touchConfiguration(entry,voxelMode)
  if(next.enabled===touchConfig.enabled&&next.voxel===touchConfig.voxel&&next.playground===touchConfig.playground&&next.farSpells===touchConfig.farSpells)return
  // No remount or pad block on unchanged desktop-only adapters.
  if(!next.enabled&&!touchConfig.enabled){touchConfig=next;return}
  // Same long-lived control session retains physical release latches.
  // The old DOM/profile owns no contacts after disposal; the fresh merged
  // sample must pass the existing neutral gate before accepting any edge.
  session.suspend();touch?.cancel();touch?.dispose()
  touchConfig=next;touch=mountTouch(next)
  pad=mergeTouchController(physicalPad,touch);session.blockPad()
}
function storeSettings() {
  try {
    saveSettings(preferenceRecord(storedSettings,settings))
  } catch {}
  audio.volume()
  $('sound').innerHTML = icon(settings.vol ? 'sound' : 'mute')
}
storeSettings()
$('sound').onclick = () => {
  settings.vol = settings.vol ? 0 : 0.78
  storeSettings()
  audio.start()
}
$('expand').onclick = () =>
  document.fullscreenElement
    ? document.exitFullscreen()
    : document.documentElement.requestFullscreen().catch(() => {})
for (let j = 0; j < 62; j++) {
  const mote = document.createElement('i')
  const size = Math.random() * 2 + 0.62 + 'px'
  Object.assign(mote.style, {
    left: Math.random() * 100 + '%',
    bottom: Math.random() * 26 + '%',
    width: size,
    height: size,
    animationDuration: 6 + Math.random() * 13 + 's',
    animationDelay: -Math.random() * 18 + 's',
  })
  $('embers').append(mote)
}
function button(text, fn, primary = false, parent = panel) {
  const b = document.createElement('button')
  b.className = 'btn' + (primary ? ' primary' : '')
  b.textContent = text
  if (!primary) b.insertAdjacentHTML('beforeend', icon('arrow'))
  b.onclick = fn
  parent.append(b)
  return b
}
function paragraph(text, cls = '') {
  const p = document.createElement('p')
  p.className = cls
  p.textContent = text
  panel.append(p)
  return p
}
const contextLayer = interactionCanvas()
let selectedIntent = null, planting = null
const shelterObject = {}

function clearContext(){
  contextLayer.clear()
  planting?.dispose()
  planting=null
  selectedIntent=null
}
function clearControls() {
  game?.voxelPreview?.clear();touch?.cancel()
  session.suspend()
  left = right = false
  game?.loadout?.reset()
  if (game?.p) game.p.charge = 0
  look.reset()
  canvas.style.cursor = ''
}
function clearRankInput(){
  touch?.cancel();session.suspend();left=right=false;look.reset()
}
function cancelRank(){
  if(rankSequence.blocked)session.blockPad()
  rankSequence.cancel();game?.discardRankReleases();view?.endRankVignette();show('rankup',false)
}
function startRank(now){
  if(!rankSequence.begin(now))return false
  clearRankInput();session.blockPad();audio.suspend(true)
  const frame=rankFrame(rankSequence.sample())
  label($('rankName'),frame.name);label($('rankLevels'),`Nível ${frame.from}  →  Nível ${frame.to}`)
  $('rankup').style.setProperty('--rank-color',frame.color||'var(--gold)')
  $('rankup').style.setProperty('--rank-dark','0')
  $('rankup').style.setProperty('--rank-cut','1')
  show('hud',false);show('sub',false);show('rankup')
  if(rankSequence.takeMarker('lift'))game.beginRankEntry(frame.id,frame.to)
  view.beginRankVignette()
  return true
}
function finishRank(){
  if(!rankSequence.done)return false
  const earned=rankSequence.sample()?.value,land=rankSequence.takeMarker('land'),releaseMarker=rankSequence.takeMarker('release')
  if(!rankSequence.complete())return false
  game?.finishRankEntry()
  if(land&&earned){game?.beginRankEntry(earned.id,earned.to,'land');game?.finishRankEntry()}
  view.endRankVignette();show('rankup',false)
  // Reveal the authoritative world and emit once at this same frame;
  // no black return overlay may hide the actual launch.
  const reveal=game&&!menu&&!building&&!film&&game.mode==='play'
  clearControls();session.blockPad();skipUntil=performance.now()+160
  if(reveal)audio.suspend(false)
  if(releaseMarker&&earned&&reveal)game.releaseRank(earned.id,earned.to)
  if(reveal){
    const speech=audio.speech()
    view.draw(0,null,speech?audio.speaker:-1,speech)
  }
  if(!rankSequence.blocked&&game&&!menu&&!building&&!film&&game.mode==='play'){
    audio.suspend(false);show('hud');if(caption)show('sub')
  }
  return true
}
function interruptRank(){
  if(!rankSequence.blocked)return false
  cancelRank();clearControls()
  if(game&&!menu&&!building)pause()
  return true
}
function release() {
  session.releasePointer()
  clearControls()
  if (document.pointerLockElement === canvas) document.exitPointerLock()
}
function lock(pointerLock=!touch) {
  canvas.style.cursor = 'none'
  look.reset()
  activateViewport(canvas,{pointerLock})
}
async function editPlayer(initial,onApply,profile){
  if(document.querySelector('.tr-body'))return
  const tex=await images
  if(!view){view=new View(canvas,tex,settings);view.pbrWorkerFactory=createBrowserPbrWorkerFactory(pbrWorkerSource)}
  view.resize()
  if(profile){
    // Assemble the actual region for this profile. No gameplay tick, save,
    // visit events or admission to the campaign before the user starts.
    const visit=new Game(structuredClone(profile))
    view.build(visit,true)
  }
  const world=characterFitting(view,!!profile,settings,audio)
  openBodyEditor({library:tex.actors,initial:initial??{model:gameSpec.character.model},onApply,world})
}
const pausePresentation=createSessionMenu({
  body:()=>editPlayer(game.data.bodyRecipe,recipe=>view.applyBody(recipe)),
  resume:()=>resume(),gifts:()=>grimoire(pauseMenu),map:()=>showMap(pauseMenu),backpack:()=>backpack(),
  atlas:()=>atlasMenu(game.data,pauseMenu),controls:()=>controls(pauseMenu),
  settings:()=>options(pauseMenu),diagnostics:()=>monitor.download(),voxelSnapshot:()=>exportVoxelTerrainFromPause(),home:()=>home()
})
function modal(title, overline, back, css = '') {
  clearContext()
  const presentation=typeof title==='object'?pausePresentation.present(title):null
  if(presentation){title=presentation.title;overline=presentation.subtitle}
  else pausePresentation.clear()
  menu = true
  previous = back
  release()
  show('overlay')
  show('hud', false)
  show('sub', false)
  panel.className = css
  panel.innerHTML =
    (back ? '<button class="close" aria-label="Voltar">' + icon('close') + '</button>' : '') +
    '<div class="eyebrow"></div><h2></h2>'
  if (back) panel.querySelector('button').onclick = back
  panel.querySelector('.eyebrow').textContent = overline
  panel.querySelector('h2').textContent = title
  panel.scrollTop = 0
  return presentation
}
function close() {
  clearContext()
  pausePresentation.clear()
  menu = false
  previous = null
  show('overlay', false)
  clearControls()
}
function homePrepare() {
  cancelRank()
  if (game) { game.save(); view?.campaignBridge?.dispose();if(view)view.campaignBridge=null; if(view?.bridgePrototype){view.bridgePrototype.dispose();view.bridgePrototype=null;view.scene=null};game.disposeMotion();game.disposeForestVisit() }
}
function homeCommit() {
  game = null
  film = null
  paused = false
  caption = null
}
function homeRelease() {
  release()
  if(!dedicatedVoxelMode)voxelMode=false
  configureDizimoVisit(null,voxelMode)
  rebindVoxelTouch(null)
  close()
}
function homeAudio() {
  audio.silence()
  audio.resetScene()
  audio.soundtrack(0)
  audio.weather?.(null)
  audio.suspend(false)
}
function homePresent() {
  show('home')
  show('top')
  for (const el of ['movie', 'hud', 'sub', 'loading','materialPlaygroundHud','voxelStreamHud','selvaVoxelHud','dizimoPreviewHud']) show(el, false)
}
// Loading is not an admitted session. A visible game modal is a suspended
// presentation, including dialogue; its story/film state remains in Game.
const sessionPhase=()=>building||!game?'idle':menu?'paused':'active'
const lifecycle=createHostSessionLifecycle({
  readPhase:sessionPhase,
  capabilities:{
    prepare:({action})=>action==='exit'?homePrepare():pausePrepare(),
    neutral:()=>close(),
    release:()=>homeRelease(),
    commit:({action})=>{
      if(action==='exit')homeCommit()
      else if(action==='pause')paused=true
      else if(action==='resume')paused=false
      else building=false
    },
    audio:({action})=>action==='exit'?homeAudio():audio.suspend(action==='pause'),
    present:({action})=>{
      if(action==='exit')homePresent()
      else if(action==='pause')pausePresent()
      else if(action==='resume')resumePresent()
      else admitPresent()
    },
    focus:({action})=>{if(action==='resume'||!film)lock()},
    finish:({action})=>action==='pause'?game.save():resumeFinish()
  },
  transitions:{
    start:{steps:['commit','present','focus'],allow:()=>building&&!!game},
    pause:{steps:['prepare','commit','audio','finish','present'],allow:()=>!!game&&!menu&&!building&&!rankSequence.blocked},
    resume:{steps:['neutral','commit','audio','present','focus','finish'],allow:()=>!!game&&!building},
    exit:{steps:['prepare','commit','release','audio','present'],allow:()=>!!game&&!building}
  }
})
function home() {
  // Title/submenu repaint is not a session transition.
  if(sessionPhase()==='idle'){homePrepare();homeCommit();homeRelease();homeAudio();homePresent();return}
  lifecycle.dispatch('exit')
}
function entry(free,openWorld=false) {
  audio.start()
  modal(
    openWorld?'Mundo aberto':free ? 'Modo livre' : 'Campanha',
    openWorld?'Sobrevivência · Oito dimensões':free ? 'Todos os reinos' : 'Uma jornada em oito capítulos',
    home,
  )
  paragraph(
    openWorld?'Golpeie árvores e rochas com a espada. Use o esquerdo para colher ervas e o direito para preparar uma intenção secundária. Abra a mochila com R e construa com B antes da noite. A carta (Tab) indica o rumo da ponte e da história.':free
      ? 'Viaje entre regiões pelo atlas. As escolhas e o progresso da campanha ficam guardados.'
      : 'O Eco roubou sua voz. Desça ao Inferno, atravesse o Purgatório e recupere seu nome entre as estrelas.',
  )
  const profiles = remember('comedia.names') || []
  panel.insertAdjacentHTML(
    'beforeend',
    '<label for="name">Nome do peregrino</label><input id="name" type="text" maxlength="22" spellcheck="false" autocomplete="off" list="profiles"><datalist id="profiles"></datalist><label for="diff">Dificuldade</label><select id="diff"><option value=".57">Poeta · história</option><option value="1" selected>Peregrino · equilibrado</option><option value="1.55">Exilado · difícil</option></select><div id="choices"></div>',
  )
  if (!free)
    $('choices').insertAdjacentHTML(
      'beforebegin',
      '<label for="origin">Dom inicial da nova campanha</label><select id="origin">' +
        starters
          .map(
            (id) =>
              '<option value="' +
              id +
              '">' +
              gifts[id].name +
              ' · ' +
              { fire: 'projétil de fogo', ice: 'gelo em área', pull: 'puxar um alvo' }[id] +
              '</option>',
          )
          .join('') +
        '</select>',
    )
  if(!custom&&!campaign&&!free&&!openWorld){
    $('choices').insertAdjacentHTML('beforebegin',`
      <label for="worldHistory">Formação do novo mundo</label>
      <select id="worldHistory"><option value="1">Gênese de mundos vivos</option><option value="0">Paisagem clássica</option></select>
      <div id="formationOptions">
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
          <label>Semente<input id="worldSeed" type="number" min="0" max="4294967295" step="1" placeholder="Aleatória" style="width:100%"></label>
          <label>Idade em anos<input id="worldAge" type="number" min="100" max="200000" step="1" placeholder="Por capítulo" style="width:100%"></label>
        </div>
        <button type="button" class="btn" id="genesisProof">Usar semente 234890 · 100 mil anos</button>
      </div>`)
    $('worldHistory').onchange=()=>{$('formationOptions').hidden=$('worldHistory').value!=='1'}
    $('genesisProof').onclick=()=>{$('worldSeed').value='234890';$('worldAge').value='100000'}
  }
  const customize=button('Editar corpo',null)
  $('choices').before(customize)
  const drafts=new Map()
  const field = $('name')
  field.value = profiles[0] || 'Dante'
  for (const name of profiles) $('profiles').append(new Option(name, name))
  function refresh() {
    const name = clean(field.value),
      profile = openCampaignSlot(name, free, openWorld),
      slot = profile.value,
      choices = $('choices')
    choices.replaceChildren()
    let draft=drafts.get(name)??slot?.bodyRecipe
    if(draft)try{draft=bodyRecipe(draft)}catch{draft=undefined}
    function describe(){
      customize.textContent=draft?'Editar corpo · '+draft.body.height.toFixed(2).replace('.',',')+' m':'Editar corpo'
    }
    describe()
    customize.onclick=()=>editPlayer(draft,recipe=>{draft=recipe;drafts.set(name,recipe);describe()},slot&&!slot.done?slot:fresh(name,free,openWorld))
    const start = (data) => {
      profile.admit(data)
      if(draft)data.bodyRecipe=draft
      else delete data.bodyRecipe
      data.difficulty = Number($('diff').value)
      if (free) atlasMenu(data, () => entry(true))
      else begin(data)
    }
    if (slot && !slot.done) {
      button(
        free ? 'Abrir atlas de ' + name : 'Continuar · ' + regions[slot.chapter].name,
        () => start(slot),
        true,
        choices,
      )
    }
    if (!free || !slot) {
      button(
        openWorld?(slot?'Criar outro mundo':'Entrar na Selva'):free ? 'Escolher destino' : slot ? 'Recomeçar a campanha' : 'Iniciar campanha',
        () => {
          const s = fresh(name, free,openWorld)
          if($('worldHistory')?.value==='1'){
            const seed=$('worldSeed'),age=$('worldAge')
            if(!seed.reportValidity()||!age.reportValidity())return
            const root=seed.value===''?newSeed():seed.valueAsNumber
            Object.assign(s,campaignFormation(root,age.value===''?undefined:age.valueAsNumber))
          }
          if (!free) s.origin = $('origin').value
          if(draft)s.bodyRecipe=draft
          s.difficulty = Number($('diff').value)
          if (slot && !slot.done) {
            modal('Recomeçar?', (openWorld?'Mundo de ':'Campanha de ') + name, () => entry(free,openWorld))
            paragraph(openWorld?'O novo mundo substituirá os abrigos, dons e recursos deste perfil.':'O progresso desta campanha será substituído ao entrar na selva.')
            button('Recomeçar', () => begin(profile.admit(s)), true)
          } else start(s)
        },
        !slot || slot.done,
        choices,
      )
    }
    if (slot) $('diff').value = String(slot.difficulty)
  }
  refresh()
  field.oninput = refresh
  field.onfocus = () => field.select()
  field.onkeydown = (e) => {
    if (e.code === 'Enter') $('choices').querySelector('button').click()
  }
  paragraph(
    'A voz dinâmica e os salvamentos funcionam neste dispositivo. Use um nome diferente para criar outro perfil.',
    'muted',
  )
}
function worldMap(back,wide=false){
  const g=game,w=g.open
  modal(g.region.name,wide?'Dimensão · 11,2 × 11,2 km':'Arredores · Recursos e cabanas',back,'wide local-map')
  const grid=document.createElement('div'),aside=document.createElement('div')
  grid.className='map-grid'
  grid.append(openChart(g,wide),aside);panel.append(grid)
  const info=document.createElement('p')
  info.textContent='X '+Math.round(g.p.x)+' · Z '+Math.round(g.p.z)+' · '+(wide?'Todas as bordas se encontram. Atravesse apenas pelas pontes.':'Marrom indica árvores, dourado indica rochas e verde indica arbustos. ✧ Cabana · ⌂ Abrigo')
  aside.append(info)
  button(wide?'Ver arredores':'Ver dimensão',()=>worldMap(back,!wide),false,aside)
  for(const [track,name] of [
    ['story','História'],['bridge',g.i===7?'Santuário ao norte':'Ponte norte'],
    ...(g.i?[['return','Ponte leste · Voltar']]:[]),
    ...(g.field.forest?[['witch','Cabana mais próxima']]:[]),
    ...(w.level.camp?[['shelter','Meu abrigo']]:[]),['none','Explorar sem guia'],
  ]){
    button((track===w.track?'◇ ':'')+name,()=>{
      w.state.track=track;g.save();resume()
    },track===w.track,aside)
  }
}
function startWorkshop(){
  if(!game?.open||view.editor)return
  paused=menu=true
  clearContext()
  release()
  audio.suspend(true)
  for(const id of ['overlay','hud','sub'])show(id,false)
  canvas.style.cursor='crosshair'
  view.editor=openWorkshop(view,canvas,()=>{
    view.editor.dispose()
    view.editor=null
    game.save()
    resume()
  })
}
function suspendForContext(suspendAudio = true){
  pausePrepare()
  paused = menu = true
  pausePresentation.clear()
  release()
  audio.suspend(suspendAudio)
  for(const id of ['overlay','hud','sub'])show(id,false)
}
function runFromContext(action){
  resume()
  action()
}
function startPlanting(pointer){
  if(!game.open.state.saplings)return
  planting=plantPlacement(view,canvas)
  const where=pointer??{clientX:innerWidth/2,clientY:innerHeight*.75}
  // Bring the paused player's current camera up to date before raycasting.
  view.draw(0,null)
  const preview=position=>{
    const proposal=planting.preview(position)
    contextLayer.focus(proposal.reason??'Plantar muda · 1 muda','Esquerdo colocar · Direito ou Esc cancelar',!!proposal.at&&!proposal.reason)
    return proposal
  }
  contextLayer.place({preview,back:backpack,commit:position=>{
    const {at,reason}=preview(position)
    if(at&&!reason&&planting.commit(at))resume()
  }},where)
  preview(where)
}
function backpack(){
  clearContext()
  const g = game, w = g.open, s = w.state
  const tree = g.nearest(w.nodes.filter(o=>o.plant&&w.available(o)))
  const items = [
    {id:'wood', label:'Lenha', count:s.wood, icon:'▨', detail:'Madeira para erguer e editar abrigos.',
      actions:[{label:'Construir', run:startWorkshop}]},
    {id:'sapling', label:'Muda', count:s.saplings, icon:'♧',
      detail:tree ? 'Plantio próximo · '+w.plantStatus(tree.plant) : 'Coloque em solo seco e livre.',
      place:s.saplings?startPlanting:null},
    {id:'herb', label:'Erva', count:s.herb, icon:'❧', detail:'Uma erva rende um bálsamo que recupera 35 de vida.',
      actions:[{label:'Preparar bálsamo', detail:g.p.hp>=g.p.max?'Vida cheia':'1 erva · +35 vida',
        disabled:!s.herb||g.p.hp>=g.p.max, run:()=>runFromContext(()=>w.heal())}]},
    ...minerals.flatMap((name,i)=>{
      if(i!==g.i&&!s.ore[i])return []
      const local=i===g.i, sealed=s.seals.includes(i)
      return [{id:'mineral-'+i,label:name,count:s.ore[i],icon:'◇',
        detail:sealed?'Selo forjado · +6 de vida máxima':local?'O selo ajuda a abrir a passagem da dimensão.':'Minério de outra dimensão.',
        actions:local&&!sealed?[{label:'Forjar selo',detail:sealCost+' '+name,
          disabled:s.ore[i]<sealCost,run:()=>runFromContext(()=>w.forge())}]:[]}]
    }),
  ]
  suspendForContext()
  contextLayer.show({id:'backpack',title:'Mochila',note:g.region.name+' · Dia '+(1+Math.floor(s.time/gameSpec.world.daySeconds)),items,back:resume})
}
function witchMenu(witch){
  const w = game.open, school = witch.home.school
  const items = school.gifts.map(id=>{
    const gift = gifts[id], rank = game.book.rank(id), offer = w.offer(witch,id)
    const cost = offer.reason ?? (w.state.ore[offer.material]+'/'+offer.cost+' '+minerals[offer.material])
    return {id,label:gift.name,icon:'✦',detail:cost,actions:[
      {label:rank?'Evoluir dom':'Aprender dom',detail:cost,disabled:!offer.ready,run:()=>{
        if(w.learn(witch,id))resume()
      }},
    ]}
  })
  if(witch.balm)items.push({id:'gift',label:'Colheita',icon:'❧',detail:'A bruxa separou uma erva para você.',
    actions:[{label:'Receber erva',run:()=>{
      if(!witch.balm)return
      witch.balm=false;w.state.herb++;game.save();resume()
    }}]})
  suspendForContext()
  contextLayer.show({id:'witch',title:school.name,note:'Bruxa '+school.sign+' · '+witch.task,items,back:resume})
}
function mouseTarget(){
  if(voxelMode||dizimoVisit.visit)return null
  const target = game.interact(true)
  if(target&&!target.ritual)return target
  const w = game.open
  if(!target&&w?.sheltered&&w.night&&game.p.pitch<-.25)
    return {o:shelterObject,text:'Abrigo · Dormir até o amanhecer'}
  return null
}
function objectIntent(target){
  if(!target)return null
  const o=target.o,w=game.open
  if(o.plant)return {label:'Ver crescimento',text:w.plantStatus(o.plant)}
  if(o.material==='wood')return {label:'Examinar árvore',text:'A árvore fornece lenha e uma muda ao cair.'}
  if(o.material==='ore')return {label:'Examinar rocha',text:'Mineral desta dimensão · '+minerals[game.i]}
  if(o.material==='herb')return {label:'Examinar erva',text:'Colha a erva para preparar um bálsamo na mochila.'}
  if(o.witch)return {label:'Conhecer a escola',text:o.home.school.gifts.map(id=>gifts[id].name).join(' · ')}
  return null
}
function targetUsesWeapon(target){
  const o=target?.o
  return !!o&&(o.material==='wood'||o.material==='ore')
}
function interactWithTarget(target){
  if(target.o===shelterObject)game.open.rest()
  else game.use(target.o)
}
function showMap(back = resume, initialLayer = 'terrain') {
  if(game.p.swordAction){game.cancelStrike();game.p.swing=0}
  paused = true
  audio.suspend(true)
  game.save()
  if(game.open)return worldMap(back)
  modal(game.region.name, game.connection?.active?'Carta regional de referência · trajeto da ponte':'Carta da região · 112 × 112 m', back, 'wide local-map')
  const available=availableClimateMapLayers(game)
  const grid = document.createElement('div')
  grid.className = 'map-grid'
  const aside = document.createElement('div')
  let snapshot=null,layer=available.some(l=>l.id===initialLayer)?initialLayer:'terrain'
  if(layer!=='terrain')snapshot=captureClimateMap(game)
  let map=chart(game,{layer,snapshot})
  const layerLegend=document.createElement('section');layerLegend.className='map-layer-legend'
  layerLegend.setAttribute('aria-live','polite')
  function showLegend(){
    layerLegend.replaceChildren()
    const l=climateMapLegend(layer,snapshot)
    layerLegend.hidden=!l
    if(!l)return
    const heading=document.createElement('strong')
    heading.textContent=l.label+' · agora ('+l.mode+')'
    const bar=document.createElement('div');bar.className='map-layer-gradient'
    bar.style.background='linear-gradient(to right,'+l.colors.join(',')+')'
    const scales=document.createElement('div');scales.className='map-layer-scales'
    for(const x of [l.low,l.mid,l.high]){const e=document.createElement('span');e.textContent=x;scales.append(e)}
    const local=document.createElement('div');local.className='map-layer-local';local.textContent='Na sua posição: '+l.local
    const desc=document.createElement('p');desc.className='muted';desc.textContent=l.description+' Grade original de '+l.spacing.toLocaleString('pt-BR')+' m. O mapa permanece no instante da pausa.'
    layerLegend.append(heading,bar,scales,local,desc)
  }
  if(available.length){
    const toolbar=document.createElement('div');toolbar.className='map-layer-toolbar'
    const label=document.createElement('label');label.htmlFor='regionalMapLayer';label.textContent='Camada do mapa'
    const select=document.createElement('select');select.id='regionalMapLayer'
    for(const item of [{id:'terrain',label:'Terreno e objetivos'},...available]){
      const option=document.createElement('option');option.value=item.id;option.textContent=item.label;select.append(option)
    }
    select.value=layer
    select.onchange=()=>{
      const nextLayer=select.value
      if(nextLayer!=='terrain'&&!snapshot)snapshot=captureClimateMap(game)
      layer=nextLayer!=='terrain'&&!snapshot?'terrain':nextLayer
      select.value=layer
      const next=chart(game,{layer,snapshot});map.replaceWith(next);map=next;showLegend()
    }
    toolbar.append(label,select);panel.append(toolbar)
  }
  grid.append(map, aside)
  panel.append(grid)
  const info = document.createElement('p')
  info.textContent =
    'Seed ' +
    game.seed +
    '　·　Cota ' +
    game.field.height(game.p.x, game.p.z).toFixed(1).replace('.', ',') +
    ' m'
  aside.append(info,layerLegend);showLegend()
  if(game.connection?.active){const note=document.createElement('p');note.className='muted';note.textContent='A faixa da ponte mostra a geometria conhecida e sua posição durante a travessia. A carta regional é referência, não confirmação de residência.';aside.append(note)}
  if(!available.length){
    const msg=document.createElement('p');msg.className='muted'
    msg.textContent=game.connection?.active?'Climatempo regional disponível ao chegar à próxima região.':'Este modo não possui um campo meteorológico regional.'
    aside.append(msg)
  }
  for (const [color, text] of [
    ['#fff', '▲ Você'],
    ['#88f4d7', '● Aliados'],
    ['#f4cf6a', '● Itens da região'],
    ['#f9f4de', '● Passagem'],
    ['#ffe287', '◯ Objetivo atual'],
    ['#79c7e2', game.field.frozen ? '━ Rio congelado' : '━ Rio e travessia'],
  ]) {
    if (game.data.free && text.includes('Objetivo')) continue
    const line = document.createElement('div')
    line.textContent = text
    line.style.color = color
    aside.append(line)
  }
  button('Retomar', resume, true, aside)
  if (game.data.free&&!dizimoVisit.visit)
    button('Gerar outro terreno', () => seedMenu(game.data, () => showMap(back)), false, aside)
}
function seedMenu(data, back) {
  const i = data.chapter
  modal('Gerar outro terreno', regions[i].name, back)
  paragraph(
    'A nova paisagem substitui a anterior nesta região. A jornada recomeça na entrada e mantém suas conquistas, itens e inimigos já vencidos.',
  )
  const field = document.createElement('input')
  field.type = 'text'
  field.inputMode = 'numeric'
  field.placeholder = 'Em branco para sortear'
  field.setAttribute('aria-label', 'Seed do terreno')
  panel.append(field)
  const warning = paragraph('Use um número de 0 a 4294967295 para reproduzir um mapa.', 'muted')
  button(
    'Gerar e explorar',
    () => {
      const value = field.value.trim()
      if (value && (!/^\d{1,10}$/.test(value) || Number(value) > 4294967295)) {
        warning.textContent = 'Informe um inteiro de 0 a 4294967295 ou deixe em branco.'
        field.focus()
        return
      }
      data.seeds ??= {}
      data.seeds[i] = value ? Number(value) : newSeed()
      begin(data)
    },
    true,
  )
  button('Cancelar', back)
}

function atlasMenu(data, back) {
  modal('Atlas da travessia', data.openWorld?'Mundo aberto':data.free ? 'Modo livre' : 'Campanha', back, 'wide')
  paragraph(
    data.free
      ? 'Escolha uma região para viajar. Ao retornar, os inimigos já vencidos continuam ausentes.'
      : regions[data.chapter].lore,
  )
  const grid = document.createElement('div')
  grid.className = 'cards'
  if(data.openWorld){
    const progress=Object.values(data.levels).filter(l=>l.storyComplete).length
    paragraph('História · '+progress+'/8 capítulos　·　'+data.journey.seals.length+'/8 selos. A ponte norte leva à próxima dimensão e a do leste faz o caminho de volta.','muted')
    if(data.journey.epilogue)button('Ler o desfecho',()=>dispatch('ending'),true)
  }
  panel.append(grid)
  regions.forEach((r, i) => {
    const el = document.createElement('button')
    el.className = 'card' + (i === data.chapter ? ' active' : '')
    el.innerHTML =
      '<div class="vista" style="background-position:' +
      (i % 3) * 50 +
      '% ' +
      (r.sky * 100) / 3 +
      '%"></div><small>' +
      acts[i] +
      ' · ' +
      r.cantica +
      '</small><b>' +
      r.name +
      '</b>'
    if (data.stars?.includes(i)) el.querySelector('small').textContent += '  ✦'
    el.disabled = !data.free
    if(data.openWorld)el.querySelector('small').textContent=minerals[i]+(data.journey.seals.includes(i)?' · Selo':'')
    el.onclick = () => {
      data.chapter = i
      begin(data)
    }
    grid.append(el)
  })
  if (game && data === game.data){
    button('Carta da região · Seed ' + game.seed, () => showMap(() => atlasMenu(data, back)))
    if(availableClimateMapLayers(game).length)
      button('Climatempo · Mapas regionais',()=>showMap(()=>atlasMenu(data,back),'rain'))
  }
  if (data.free)
    button('Escolher seed · ' + regions[data.chapter].name, () =>
      seedMenu(data, () => atlasMenu(data, back)),
    )
  const collected = data.stars || []
  paragraph(
    'Estrelas perdidas  ·  ' +
      collected.length +
      '/8  ·  Cada estrela concede 4 pontos de vida máxima. ' +
      (collected.includes(data.chapter)
        ? 'Você já encontrou a estrela desta região.'
        : stars[data.chapter][3]),
    'muted',
  )
  if (data.free)
    button('Repovoar a região atual · ' + regions[data.chapter].name, () => {
      delete data.levels[data.chapter]
      begin(data)
    })
  else button('Voltar à campanha', resume, true)
}
function controls(back) {
  modal('Controles', 'Primeira pessoa', back, 'wide')
  const grid = document.createElement('div')
  grid.className = 'controls'
  panel.append(grid)
  const list = [
    ['Mover', 'W A S D'],
    ['Olhar', 'Mouse ou setas'],
    ['Correr / andar devagar', 'Shift / T'],
    ['Olhar livre', 'Segurar L'],
    ['Mirar / trocar ombro', 'Z / X'],
    ['Ajustar controle', 'F2'],
    ['Alternar câmera', 'V'],
    ['Pular', 'Espaço'],
    ['Equipar', 'Roda ou 1–9'],
    ['Golpe ou magia', 'Esquerdo'],
    ['Defender e congelar', '1 + direito'],
    ['Carregar magia', 'Segurar direito'],
    ['Livro dos dons', 'U'],
    ['Esquiva', 'Duplo toque '+dashKeys.join(' / ')],
    ['Interagir', 'E'],
    ['Atlas', 'M'],
    ['Carta da região', 'Tab'],
    ...(game?.open?[['Construção','B'],['Pós-processamento','Shift + B']]:[['Pós-processamento', 'B']]),
    ...(game?.open?[['Mochila e construção','R']]:[['Alternar clima', 'G'],['Avançar 6 horas', 'H']]),
    ['Pausar', 'Esc ou P'],
    ['Pular cena', 'Espaço'],
  ]
  for (const [a, b] of list)
    grid.insertAdjacentHTML('beforeend', '<div class="row">' + a + '<kbd>' + b + '</kbd></div>')
  paragraph(
    'Equipe a espada para congelar quem atacar pela frente. Aparar no instante do golpe restaura mana. Com magia, segure o direito por 0,85 s. Soltar antes cancela. No controle, direcional horizontal troca o slot, RT ataca e LB defende ou carrega.',
    'muted',
  )
  button('Voltar', back, true)
}
function options(back) {
  modal('Opções', 'Imagem e som', back)
  let cloudPending
  const focusRows=[]
  const updateFocusRows=()=>{for(const row of focusRows)row.hidden=!settings.depthOfField}
  const updateCloudPending=()=>{
    if(!cloudPending)return
    const pending=!!(game?.connection?.active&&view?.builtCloudDetail!==settings.cloudDetail)
    cloudPending.hidden=!pending
    cloudPending.textContent=pending?'Mudança salva. Será aplicada na primeira pausa fora da travessia.':''
  }
  for (const [id, name, min, max, step] of [
    ['quality', 'Gráficos'],
    ['cloudDetail', 'Detalhe das nuvens'],
    ['postprocessing', 'Pós-processamento HDR (quando disponível)'],
    ['depthOfField', 'Profundidade de campo (HDR)'],
    ['focusDistance', 'Distância nítida', focusDistanceRange.min, focusDistanceRange.max, focusDistanceRange.step],
    ['focusIntensity', 'Intensidade do desfoque'],
    ['motionBlur', 'Desfoque de movimento da câmera (HDR)'],
    ['fov', 'Campo de visão', 58, 92, 1],
    ['sensitivity', 'Sensibilidade', 0.25, 2.5, 0.05],
    ['vol', 'Volume geral', 0, 1, 0.05],
    ['music', 'Trilha', 0, 1, 0.05],
    ['third', 'Câmera em terceira pessoa'],
    ['motion', 'Balanço da câmera'],
    ['voices', 'Vozes locais'],
    ['hints', 'Dicas iniciais'],
  ]) {
    const row = document.createElement('label')
    row.className = 'row'
    row.textContent = name
    const input = document.createElement(['quality','depthOfField','focusIntensity','cloudDetail'].includes(id) ? 'select' : 'input')
    if (id === 'quality') {
      ;['Leve', 'Equilibrado', 'Alto · sombras'].forEach((name, i) =>
        input.add(new Option(name, String(i))),
      )
      input.value = settings[id]
    } else if(id==='cloudDetail'){
      ;['Céu anterior · desligado','Econômico','Automático · qualidade gráfica','Detalhado · volume'].forEach((name,i)=>input.add(new Option(name,String(i))))
      input.value=settings.cloudDetail
    } else if(id==='depthOfField'){
      input.add(new Option('Fixo','fixed'))
      input.add(new Option('Desligado','off'))
      input.value=settings.depthOfField?'fixed':'off'
    } else if(id==='focusIntensity'){
      focusIntensities.forEach(({label},i)=>input.add(new Option(label,String(i))))
      input.value=settings.focusIntensity
    } else if (max) {
      Object.assign(input, { type: 'range', min, max, step, value: settings[id] })
    } else {
      input.type = 'checkbox'
      input.checked = settings[id]
    }
    let focusDistanceLabel
    if(id==='focusDistance'){
      input.setAttribute('aria-label',name)
      focusDistanceLabel=document.createElement('output')
      focusDistanceLabel.textContent=settings.focusDistance+'\u00a0m'
    }
    if(id==='focusDistance'||id==='focusIntensity'){focusRows.push(row);updateFocusRows()}
    input.oninput = () => {
      if (id === 'postprocessing') {
        setPostprocessingPreference(settings, input.checked, view?.display)
        storeSettings()
        return
      }
      settings[id] = input.type === 'checkbox' ? input.checked : id==='depthOfField'?input.value==='fixed':Number(input.value)
      storeSettings()
      if(id==='depthOfField')updateFocusRows()
      if(id==='focusDistance')focusDistanceLabel.textContent=settings.focusDistance+'\u00a0m'
      if(id==='focusDistance'||id==='focusIntensity')view?.display.optics.setProfile(campaignOpticalProfile(gameSpec.visuals,settings))
      if (['motion','depthOfField','motionBlur'].includes(id)) view?.display.setOpticalPreferences({depthOfField:settings.depthOfField,focusMode:'fixed',motionBlur:settings.motionBlur,reducedMotion:!settings.motion||matchMedia('(prefers-reduced-motion: reduce)').matches})
      if(id==='cloudDetail'&&view&&game){
        if(view.applyCloudPreference())view.draw(0.016,film)
        updateCloudPending()
      }
      if (id==='quality' && view && game) {
        view.resize()
        // The active bridge owns its streamed scenes. Apply render quality
        // to the display now; defer scene reconstruction to a safe visit.
        if(!game.connection?.active){game.prepareForestVisit();view.build(game);view.draw(0.016, film)}
      }
      if (id === 'voices' && !settings.voices) audio.silence()
    }
    if(focusDistanceLabel)row.append(focusDistanceLabel)
    row.append(input)
    panel.append(row)
    if(id==='cloudDetail'){cloudPending=paragraph('','muted');cloudPending.setAttribute('role','status');updateCloudPending()}
  }
  if(geologyStudyAvailable&&back===home)button('Afloramentos · estudo',geologyStudyMenu)
  button('Controles', () => controls(() => options(back)))
  button('Voltar', back, true)
}
function credits() {
  modal(production?.title??'Divina Comédia', production?.menu.subtitle??'O nome que voltou', home)
  paragraph(
    'Adaptação livre da obra de Dante Alighieri. Os confrontos e o Eco foram criados para esta jornada. O texto das falas é original.',
  )
  paragraph(
    'Travessia · Three.js e Rapier. O jogo gera os cenários, corpos, materiais, ilustrações e movimentos por código. A trilha, os efeitos e as falas usam síntese local.',
    'muted',
  )
  button('Obra e capítulos', () => {
    modal('Os oito capítulos', 'Cantos de referência', credits, 'wide')
    for (const r of regions) {
      panel.insertAdjacentHTML(
        'beforeend',
        '<h3>' + r.name + '</h3><span class="eyebrow">' + r.cantica + ' · ' + r.verse + '</span>',
      )
      paragraph(r.lore)
    }
  })
  button('Licenças', () => {
    modal('Licenças', 'Componentes', credits, 'wide')
    const pre = document.createElement('pre')
    pre.textContent = $('licenses').content.textContent
    panel.append(pre)
  })
  button('Voltar', home, true)
}
const items = [
  [production?.menu.play??'Campanha', 'sword', () => entry(false)],
  ['Modo livre', 'compass', () => entry(true)],
  ['Opções', 'tune', () => options(home)],
  ['Créditos', 'book', credits],
]
if(dedicatedVoxelMode)items.splice(0,2,...voxelMenuEntries({suite:voxelSuiteMode,playground:materialPlaygroundMode,streamed:streamedVoxelMode,selva:selvaVoxelMode,fineSelva:selvaFineVoxelMode,naturalSelva:selvaNaturalVoxelMode,streamedNaturalSelva:selvaStreamedNaturalVoxelMode,farSelva:selvaFarVoxelMode,blendSelva:selvaBlendVoxelMode,voxel:voxelMode}).map(({entry,label})=>[label,'compass',()=>begin(fresh('Dante · '+(entry==='playground'?'materiais':'voxel'),true),entry)]))
if(dedicatedDizimoMode)items.splice(0,2,...Object.entries(dizimoPreviewCases).reverse().map(([id,recipe])=>[recipe.label,'sword',()=>begin(dizimoPreviewData(id),'surface',id)]))
if (research.enabled&&!dedicatedVoxelMode&&!dedicatedDizimoMode&&!bridgeMode&&!studioTest&&!custom&&!campaign)items.splice(2,0,
  [ordinaryVoxelEntry.label,'compass',()=>begin(fresh('Dante · voxel',true),ordinaryVoxelEntry.entry)],
  [ordinaryFarVoxelEntry.label,'compass',()=>begin(fresh('Dante · voxel',true),ordinaryFarVoxelEntry.entry)],
  [ordinaryDizimoEntry,'sword',dizimoMenu])
function geologyStudyMenu(){
  modal('Afloramentos da Selva','Estudo experimental de formação nativa · sem salvamento',home)
  paragraph('A mesma semente 234890, história de 630 anos e percurso real. Compare a formação original, folhelho e tufo. O ombro rochoso forma no próprio leito antes da erosão, das árvores e dos obstáculos; não é uma rocha separada. A exposição mineral é uma aproximação óptica conservadora.')
  paragraph('Região de estudo na encosta oeste da Selva, aproximadamente X −40,5 e Z −24. A cobertura histórica é uma aproximação óptica; a espécie exposta e o revestimento vivo ainda não estão homologados.')
  for(const [arm,label] of [['reference','A · Selva original'],['shale','B · Folhelho'],['tuff','C · Tufo poroso']])
    button(label,()=>startGeologyStudy(arm),arm==='reference')
  button('Voltar',home,true)
}
function startGeologyStudy(arm){
  if(!geologyStudyAvailable||!['reference','shale','tuff'].includes(arm))throw Error('Estudo geológico indisponível')
  const seed=234890,data={...fresh('Dante · estudo',false),...campaignFormation(seed,630),oakProfileVersion:0,origin:'fire'}
  const shale={version:4,key:'selva-630-common-shoulder/4/234890/shale',center:[-40.5,-24],strike:Math.PI/2,halfLength:10.5,halfWidth:7.5,incisionM:1.05,soilM:.12,soilVariationM:.04,weatheredM:.1,jointSpacingM:3.75,foldWavelengthM:9,phase:.5,family:'shale',material:{key:'split-shale',seed:17113,version:1,morphologyVersion:2,porosity:.34,fissility:.71,strata:.89},historyDetail:'transport-cover-v1',formationKind:'bedrock-shoulder-common-grid-v1',upliftM:2.6}
  const formation=arm==='reference'?undefined:arm==='shale'?shale:{...shale,key:'selva-630-common-shoulder/4/234890/tuff',family:'tuff',upliftM:3.2,material:{key:'porous-tuff',seed:49337,version:1,morphologyVersion:2,porosity:.92,fissility:.26,strata:.16}}
  return begin(data,'surface',null,{formation})
}
function dizimoMenu(){
  modal('Guardas Dízimos · Max','Visita experimental sem salvamento',home)
  paragraph('Jogue Aqueronte inteira com todos os Dízimos elegíveis ao controlador corporal. A recuperação em água ainda não foi validada.')
  button('Aqueronte · exploração livre',()=>begin(dizimoOrdinaryData(),'surface','ordinary'),true)
  for(const [id,recipe] of Object.entries(dizimoPreviewCases).reverse())button(recipe.label,()=>begin(dizimoPreviewData(id),'surface',id))
  button('Voltar',home)
}
function restartDizimoVisit(){
  if(dizimoVisit.entry==='ordinary')return begin(dizimoOrdinaryData(game.seed),'surface','ordinary')
  return begin(dizimoPreviewData(game.data.dizimoCase),'surface',game.data.dizimoCase)
}
if(typeof __MOTOR_TRAINING_PREVIEW__!=='undefined'&&__MOTOR_TRAINING_PREVIEW__){
  const launchMotorVisit=async entry=>{
    try{
      motorRuntime=await import('./motor-training-runtime.js')
      const raw=$('travessia-motor-session')?.textContent
      if(!raw||raw.length>32768)throw Error('Sessão ou política ausente')
      motorVisit=motorRuntime.motorTrainingDomain.readPreview(JSON.parse(raw))
      await begin(entry==='ordinary'?dizimoOrdinaryData():dizimoPreviewData(entry),'surface',entry)
    }catch(error){motorVisit=null;loadError(error)}
  }
  items.splice(0,items.length,
    ['Teste neural · Aqueronte','sword',()=>launchMotorVisit('ordinary')],
    ['Ensaio seco · Dízimos','sword',()=>launchMotorVisit('base')],
    ['Ensaio terreno irregular · Dízimos','sword',()=>launchMotorVisit('head')],
    ['Créditos','book',credits])
}
if (bridgeMode) items.splice(0,2,['Prévia · ponte contínua','compass',()=>begin(fresh('Dante · piloto',true))])
if (studioTest) items.unshift(['Jogar capítulo', 'sword', () => {
  const data = fresh('Dante')
  data.chapter = studioChapter
  begin(data)
}])
if (custom) items.splice(0, 2, ['Jogar cena', 'sword', () => begin(fresh('Dante', false))])
if(!custom&&!campaign&&!studioTest&&!bridgeMode&&!dedicatedVoxelMode&&!dedicatedDizimoMode&&!motorTrainingPreview)
  items.splice(0,0,['Mundo aberto','compass',()=>entry(false,true)])
const highlight = (b) => {
  for (const item of $('menu').children) item.classList.toggle('active', item === b)
}
items.forEach(([text, id, fn], i) => {
  const b = document.createElement('button')
  b.innerHTML = icon(id) + text
  b.onclick = fn
  b.onmouseenter = b.onfocus = () => highlight(b)
  $('menu').append(b)
  if (!i) highlight(b)
})
function grimoire(back = resume) {
  paused = true
  audio.suspend(true)
  const book = game.book
  modal(
    'Livro dos dons',
    game.open?'Prática e escola das bruxas':'Os dons evoluem durante a travessia',
    back,
    'wide grimoire',
  )
  paragraph(
    game.open?'Usos com efeito reduzem o custo de mana. Ao atingir o terceiro grau, leve o material pedido à bruxa que conhece seu dom. Procure as cabanas na Selva ou no Éden.':game.data.free
      ? 'Experimente todos os dons e evolua com derrotas reais. Este perfil é independente da campanha.'
      : game.defeatMastery?'Derrotas conquistadas com um dom útil no combate aprimoram sua proficiência. As memórias antigas continuam guardadas.':'A prática bem-sucedida faz cada dom evoluir naturalmente. As memórias conquistadas continuam guardadas.',
  )
  const list = document.createElement('div')
  panel.append(list)
  for (const [i, id] of game.order.entries()) {
    const gift = gifts[id],
      rank = book.rank(id),
      next = gift.ranks[rank]
    const row = document.createElement('div')
    row.className = 'gift-row' + (rank ? '' : ' sealed')
    row.style.setProperty('--tint', gift.color)
    row.innerHTML =
      '<div class="glyph">' +
      icon(id) +
      '</div><div><b>' +
      gift.name +
      '　' +
      (rank ? acts[rank - 1] + (game.defeatMastery?'.'+book.sublevel(id):'') + ' · ' + gift.key : '') +
      '</b><div></div><small></small></div>'
    const desc = row.lastElementChild
    desc.children[1].textContent = rank
      ? gift.desc + (game.open&&rank===1?' Nível II · ':' Direito · ') + gift.alt
      : game.open?'Aprenda com '+teacherFor(id).name+' · 1 '+minerals[Math.max(0,i-2)]:'Desbloqueio · ' + regions[unlockChapters[i]].name
    if (rank) {
      const r = book.current(id)
      desc.lastElementChild.textContent =
        r.tip + ' · ' + r.cost + ' de mana · ' + r.cooldown.toLocaleString('pt-BR') + ' s'
      if (next||game.defeatMastery&&book.progress(id).need) {
        const hint = document.createElement('small')
        const practice = book.progress(id)
        hint.textContent = game.open?'Prática · '+practice.earned+'/'+practice.need+(next?' · '+teacherFor(id).name+' · '+(rank+1)+' '+minerals[i]:' · Última forma'):game.defeatMastery?'Proficiência · '+practice.earned+'/'+practice.need+' · '+practice.defeats+' derrotas'+(practice.legacyCredit?' + '+practice.legacyCredit+' práticas anteriores':''):'Prática · ' + practice.earned + '/' + practice.need + ' · Próximo nível · ' + next.tip
        desc.append(hint)
      }
    }
    list.append(row)
  }
  paragraph(
    (game.open?'A partir do nível II, segure o botão direito por 0,85 s para ampliar o poder. ':'Use qualquer dom desbloqueado mesmo sem um alvo. Mana e recarga são consumidas normalmente. Segure o direito por 0,85 s para ampliar o poder. ')+
    'Custo e recarga aumentam em 60%. Laço + Raio encadeia descargas. Geada + Vendaval estilhaça. Geada + Brasa causa ruptura. Laço + espada fortalece o próximo corte. Aparar no instante do impacto restaura mana.',
    'muted',
  )
  button('Voltar', back, true)
}
const abilities = [
  ['sword', '1', '#ffe4aa', 'Espada'],
  ...Object.entries(gifts).map(([id, g]) => [id, g.key, g.color, g.name]),
]
for (const [id, k, color, title] of abilities)
  $('spells').insertAdjacentHTML(
    'beforeend',
    '<div class="ability" title="' +
      title +
      '"><div style="color:' +
      color +
      '">' +
      icon(id) +
      '<strong hidden></strong></div><span>' +
      k +
      '</span></div>',
  )
function stats(s) {
  paragraph(
    s.name +
      ' · ' +
      count(s.kills, 'sombra vencida', 'sombras vencidas') +
      ' · ' +
      count(s.spells, 'feitiço', 'feitiços') +
      ' · ' +
      count(s.deaths, 'morte', 'mortes'),
    'muted',
  )
}
function exportVoxelTerrainFromPause(){
  if(!paused||!menu||!game?.voxelSelvaBlend||!game.voxelPreview?.voxel)return
  const status=$('voxelSnapshotExportStatus')
  if(!status)return
  try{const receipt=requestVoxelTerrainDownload({persistence:game.voxelPersistence,snapshot:game.voxelPreview.voxel.snapshot()});label(status,`Download solicitado · edição ${receipt.revision}. A cópia JSON é separada do salvamento local.`)}
  catch{label(status,'Não foi possível iniciar o download do terreno.')}
}
function pause() { lifecycle.dispatch('pause') }
function pausePrepare() {
  if(game.p.swordAction){game.cancelStrike();game.p.swing=0}
}
function pausePresent() {
  // A pending cloud request is applied exactly once at this real safe pause;
  // no automatic world reconstruction or rendering work at bridge arrival.
  if(view?.applyCloudPreference())view.draw(0.016,film)
  const actions=[['resume','Continuar',true],...(!film&&!voxelMode&&!dizimoPreviewMode?[
    ...(game.open?[['backpack','Mochila e construção',false]]:[]),
    ['gifts','Livro dos dons',false],['map','Carta da região',false],['body','Editar corpo',false]
  ]:[]),...(!voxelMode&&!dizimoVisit.visit?[['atlas','Atlas',false]]:[]),['controls','Controles',false],['settings','Opções',false],
    ['diagnostics','Exportar diagnóstico',false],...(game.voxelSelvaBlend?[['voxelSnapshot','Exportar terreno JSON',false]]:[]),['home','Voltar ao menu',false]]
  const presentation=modal({version:1,id:'pause',title:'Pausa',
    subtitle:game.region.cantica+' · '+game.region.name,
    actions:actions.map(([id,label,primary])=>({id,label,capability:id,primary}))},null,resume)
  stats(game.data)
  for(const action of presentation.actions)button(action.label,action.activate,action.primary)
  if(dizimoVisit.visit)button(dizimoPreviewMode?'Reiniciar encontro seco':'Reiniciar visita experimental',restartDizimoVisit)
  if(game.voxelSelvaBlend){paragraph(voxelPersistenceLabel(game.voxelPersistenceStatus),'muted');const status=paragraph('O JSON é uma cópia validada, separada do salvamento local. Importação ainda não disponível nesta prévia.','muted');status.id='voxelSnapshotExportStatus';status.setAttribute('role','status')}
  paragraph(
    (voxelMode||dizimoBodyRequested)?'Prévia descartável · sem salvamento da campanha.':custom || studioTest
      ? 'Cena do Studio · sem salvamento automático.'
      : saveStatus === 'ok'
        ? 'Progresso salvo neste dispositivo.'
        : campaignSaveNotice(),
    'muted',
  )
}
function campaignSaveNotice() {
  return saveStatus === 'conflict'
    ? 'Outra sessão salvou este perfil. Reabra a partida para preservar o progresso.'
    : 'O salvamento local não foi confirmado. Reabra a última partida salva.'
}
function pauseMenu() {
  close()
  pause()
}
function resume() { lifecycle.dispatch('resume') }
function resumePresent() {
  if (!film) game.mode = 'play'
  else film.last = performance.now()
  show('hud', !film)
  show('movie', !!film)
}
function resumeFinish() {
  if (caption) show('sub')
  skipUntil = performance.now() + 160
}
function openAtlas() {
  if(dizimoVisit.visit||game?.geologyStudy)return
  if (game.mode !== 'play' || menu) return
  if(game.p.swordAction){game.cancelStrike();game.p.swing=0}
  paused = true
  audio.suspend(true)
  game.save()
  atlasMenu(game.data, resume)
}
function say(line, face) {
  const rec = recordings[line],
    text = rec ? rec[3] : line
  caption = { face, left: rec ? rec[2] : Math.max(3, text.length / 13) }
  $('sub').firstElementChild.textContent = names[face]
  $('sub').lastElementChild.textContent = text
  show('sub')
  audio.say(production?.spoken.includes(line)?text:line, face)
}
function dialogue(d) {
  caption = null
  audio.silence()
  suspendForContext(false)
  function present(message, answers) {
    const items = answers.map((answer,i) => ({id:'answer-'+i,label:answer.label,icon:'‹›',detail:answer.label,
      actions:[{label:'Responder',run:()=>{
        game.answer(answer.choice)
        present(answer.result,answer.choice?[]:answers)
        audio.say(answer.result, d.speaker)
      }}]}))
    items.push({id:'farewell',label:d.who,icon:'◇',detail:'Conversa',actions:[{label:'Despedir-se',run:finishTalk}]})
    contextLayer.show({id:'dialogue',title:d.who,note:'Conversa',message,items,back:finishTalk,
      portrait:{image:castPortraits,index:d.speaker}})
  }
  present(d.line,d.answers)
  audio.say(d.line, d.speaker)
}
function finishTalk() {
  audio.silence()
  game.quiet = 2.6
  resume()
}
function toast(text, seconds = 2.6) {
  label($('toast'), text)
  notice = seconds
  show('toast')
}
function dispatch(type, data) {
  if(type==='witch')return witchMenu(data)
  if(type==='save'&&game?.geologyStudy)return
  if(type==='voxel-error'){modal('Prévia interrompida','Terreno volumétrico',null);paragraph(data);button('Voltar ao menu',home,true);return}
  if(type==='abilitySublevelChanged'){
    const gift=gifts[data.id]
    if(gift){
      toast(gift.name+' · '+acts[data.rank-1]+'.'+data.sublevel+' — Proficiência aumentou')
      const slot=$('spells').children[abilities.findIndex(a=>a[0]===data.id)]
      if(settings.motion&&slot)slot.animate([{filter:'brightness(1.65)'},{filter:'none'}],{duration:420})
      audio.uiBell(game?.time??0)
    }
    return
  }
  if(type==='abilityRankChanged'){const change=rankChange(data,gifts);if(change)rankSequence.enqueue(change);return}
  if(type==='sound')audio.effect(data)
  if(type==='audio-rebase')audio.rebase(data)
  if(type==='audio-stop-emitter')audio.stopEmitter(data)
  if (type === 'sparks') view.sparks(data)
  if (type === 'cast') {
    const slot = $('spells').children[abilities.findIndex((a) => a[0] === data)]
    slot.animate(
      [
        { filter: 'brightness(2.4)', transform: 'translateY(-5px)' },
        { filter: 'none', transform: 'none' },
      ],
      { duration: 280 },
    )
  }
  if (type === 'nova') view.burst(data)
  if(type==='save'&&data.genesis===1&&game?.data===data&&game.formation&&game.field.genesis){
    ;(data.formed??={})[game.i]=game.formation
    cacheFormation(game.formation,game.field.genesis)
  }
  if (type === 'save') saveStatus = motorTrainingPreview || custom || studioTest || bridgeMode || voxelMode || dizimoBodyRequested ? 'ok' : saveOwnedCampaign(data)
  if (type === 'toast') toast(data)
  if (type === 'say') say(data.line, data.face)
  if (type === 'dialog') dialogue(data)
  if (type === 'atlas') openAtlas()
  if(type==='connection-start'){audio.silence();caption=null;show('sub',false);toast('Atravesse a ponte · vença as sombras');return}
  if(type==='connection-farewell'){cinema(true,'bridge-farewell');return}
  if(type==='connection-arrival'){
    toast(game.region.name+' · '+game.region.objective)
    audio.soundtrack(game.i>=4?2:0)
    const [line,following]=game.region.scene
    // Preserve each original narrator and title dialogue in the live world.
    say(line,line[0]==='v'?0:1)
    connectionIntro={chapter:game.i,line:following,at:game.time+recordings[line][2]}
    // Prepare the following link on the actual resident destination world.
    // The dual mouth already exists in this terrain; no view.build/reset.
    const previousBridge=view.campaignBridge,owner=game,ownerView=view
    if(previousBridge?.committed&&connectionRuntime){
      previousBridge.lifecycle.add('next-link',(function*(){
        if(game!==owner||view!==ownerView)return
        const prepared=yield* connectionRuntime.prepareCampaignLinkSteps(owner,previousBridge.upcoming)
        if(!prepared)return
        prepared.progressive=true
        yield
        const next=yield* connectionRuntime.attachCampaignLinkSteps(ownerView,owner,prepared)
        if(game===owner&&view===ownerView&&ownerView.campaignBridge===previousBridge)ownerView.campaignBridge=next
        else next.dispose()
      })(),{after:['prepare-upcoming','release-source']})
    }
    return
  }
  if (type === 'finish') {
    cancelRank()
    if (game.i === 4 || game.i === 7) cinema(true)
    else game.advance()
  }
  if(type==='level'){audio.resetScene();if(game)buildLevel().catch(loadError)}
  if (type === 'dead') {
    cancelRank()
    audio.silence()
    caption = null
    modal('Você caiu', game.region.name, null)
    paragraph(
      game.geologyStudy?'Estudo experimental sem salvamento. Retome a Selva para continuar.':dizimoBodyRequested?'Encontro experimental sem salvamento. Reinicie para repetir.':saveStatus==='ok'?'As marcas e vitórias desta travessia foram guardadas. O que restou do Eco ainda espera por você.':campaignSaveNotice(),
    )
    stats(game.data)
    button(
      game.open?'Voltar ao mundo':'Retomar o capítulo',
      () => {
        if(dizimoVisit.visit){restartDizimoVisit();return}
        if(bridgeMode) {view.bridgePrototype.restore().then(()=>{close();show('hud');lock()}).catch(loadError)}
        else {view?.campaignBridge?.dispose();if(view)view.campaignBridge=null;game.load(game.i);game.save()}
      },
      true,
    )
    button('Exportar diagnóstico', monitor.download)
    button('Menu principal', home)
  }
  if (type === 'ending') {
    modal('De volta às estrelas', game.open?'Desfecho da história':'Fim da campanha', game.open?resume:null)
    const s = game.data
    paragraph(
      s.name +
        ', você voltou com a sua voz. ' +
        (s.choices[7] === 1
          ? 'A primeira história que conta é a de um poeta que soube se despedir.'
          : 'O primeiro nome que pronuncia é o de Francesca. Desta vez, o vento deixa que termine.'),
    )
    paragraph(
      (s.choices[1] === 1
        ? 'Caronte chama seu nome uma última vez. Só você responde.'
        : 'Caronte espera em silêncio. Pela primeira vez, o Eco também se cala.') +
        ' ' +
        (s.choices[2] === 1
          ? 'Entre as folhas do livro, três passageiros assinaram seus nomes.'
          : 'Três passageiros acenam da água. A página em branco é sua.'),
    )
    stats(s)
    audio.say(memory(s, 'end'), 4)
    if(game.open){
      button('Continuar explorando',resume,true)
      return
    }
    button(
      'Explorar em modo livre',
      () => {
        const profile=openCampaignSlot(s.name, true)
        atlasMenu(profile.admit(profile.value || fresh(s.name, true)), home)
      },
      true,
    )
    button('Exportar diagnóstico', monitor.download)
    button('Menu principal', home)
  }
}
async function begin(data,voxelEntry='surface',dizimoEntry=null,geologyVisit=null) {
  if (building) return
  if(geologyVisit!==null&&(!geologyStudyAvailable||voxelEntry!=='surface'||dizimoEntry!==null))throw Error('Estudo geológico indisponível')
  cancelRank()
  building = true
  close()
  clearControls()
  voxelMode=voxelVisitMode(dedicatedVoxelMode,voxelEntry)
  configureDizimoVisit(dizimoEntry,voxelMode)
  rebindVoxelTouch(voxelEntry)
  lock()
  audio.start()
  show('home', false)
  show('top', false)
  show('loading')
  try {
    if (!view) {view = new View(canvas, await images, settings);view.pbrWorkerFactory=createBrowserPbrWorkerFactory(pbrWorkerSource)}
    view.resize()
    game?.disposeForestVisit()
    game?.disposeMotion()
    game = null
    // Browser-only research ownership is acquired on an admitted visit.
    // The literal build fence eliminates this dependency (including its
    // top-level recipe construction and worker payload) in the release.
    const researchRuntime=motorTrainingPreview&&motorVisit?motorRuntime:(__TEST__||(typeof __RESEARCH_PREVIEW__!=='undefined'&&__RESEARCH_PREVIEW__))&&(voxelMode||dizimoBodyRequested)?await import('./research-runtime.js'):null
    if((voxelMode||dizimoBodyRequested)&&!researchRuntime)throw Error('Visita experimental requer o HTML de pesquisa.')
    if(data.genesis===1){
      const i=data.chapter
      data.seeds??={}
      const seed=data.seeds[i]??=newSeed()
      const id=formationId(i,seed,data.genesisAge,data.genesisWindSeed,geologyVisit?.formation,data.oakProfileVersion??0)
      const returning=geologyVisit===null&&data.formed?.[i]===id
      const saved=returning?await loadFormation(id):null
      const steps=layoutSteps(i,seed,1,data.genesisAge,data.genesisWindSeed,saved,geologyVisit?.formation,data.oakProfileVersion??0)
      if(returning){
        // Restore a completed history. A cache miss rederives the immutable
        // grid, while clocks, positions and edits still come from the save.
        let start=performance.now()
        for(const _ of steps)if(performance.now()-start>10){
          await new Promise(requestAnimationFrame);start=performance.now()
        }
      }else await presentGenesis(steps,$('loading'),regions[i].name,seed)
    }
    monitor.reset('divina-comedia')
    game = new Game(data, dispatch, { geologyStudy:geologyVisit!==null,geologyFormation:geologyVisit?.formation,heightfieldImpact:!voxelMode&&!bridgeMode&&!studioTest&&research.requested('heightfield-impact'), heightfieldMutationAllowed:research.enabled, physicalBrasa:research.requested('brasa-impact'),dizimoPreview:dizimoPreviewMode,dizimoBodyEnabled:dizimoBodyRequested&&!voxelMode,motorSession:motorTrainingPreview&&motorVisit?motorVisit:null,posedWoodContact:!(__TEST__&&new URLSearchParams(location.search).get('posed-wood')==='0'),forestOwnership:!voxelMode&&!bridgeMode&&!studioTest&&!dizimoPreviewMode&&!dizimoBodyRequested&&!(__TEST__&&(new URLSearchParams(location.search).has('proceduralTree')||new URLSearchParams(location.search).has('proceduralWood'))) })
    game.researchRuntime=researchRuntime
    if(dizimoPreviewMode)prepareDizimoPreview(game)
    if(voxelMode){researchRuntime.prepareVoxelGame(game,voxelEntry);if(game.voxelSelvaFar)game.voxelFarWorkerFactory=researchRuntime.createBrowserVoxelFarFactory(researchRuntime.voxelFarWorkerSource)}
    game.save()
    await buildLevel()
  } catch (e) {
    loadError(e)
  }
}
function clearHistory(){ $('loading').querySelector('[data-genesis]')?.remove() }
function loadError(e) {
  clearHistory()
  console.error(e)
  building = false
  show('loading', false)
  modal('Não foi possível iniciar', 'Renderização', home)
  paragraph('Verifique se o navegador está com WebGL 2 e aceleração gráfica ativos. ' + e.message)
  button('Voltar', home, true)
}
async function buildLevel() {
  cancelRank()
  building = true
  connectionIntro=null
  show('loading')
  paused = false
  close()
  clearControls()
  lock()
  audio.start()
  audio.silence()
  caption = null
  notice = 0
  film = null
  show('sub', false)
  show('hud', false)
  show('movie', false)
  audio.soundtrack(game.region.music??(game.i >= 4 ? 2 : 0))
  if(bridgeMode) await (await import('./bridge-prototype.js')).buildBridgePrototype(view,game)
  else {
    view.campaignBridge?.dispose();view.campaignBridge=null
    connectionRuntime = !game.open && !game.geologyStudy && !custom && !campaign && !studioTest && game.i<7 && !game.data.free ? await import('./campaign-bridge.js') : null
    const prepared = connectionRuntime?.prepareCampaignLink(game)
    await game.prepareMotion()
    game.prepareForestVisit()
    const jobs = view.build(game, true)
    if (jobs) await prepare(jobs)
    if(prepared){view.campaignBridge=connectionRuntime.attachCampaignLink(view,game,prepared); const saved=connectionRuntime.readCampaignLink(game.data); if(saved&&view.campaignBridge.begin(saved)){show('hud');game.mode='play'}}
    if (game.geologyStudy||studioTest&&!production) game.mode = 'play'
    else if(game.open)game.save()
    else if (!game.data.free && !view.campaignBridge?.active) cinema()
  }
  view.draw(0.016, film)
  if (view.display.probesEnabled) await view.display.loadProbes()
  requestAnimationFrame(() => lifecycle.dispatch('start'))
}
function admitPresent() {
  clearHistory()
  show('loading', false)
  levelStart = performance.now()
  if (!film) show('hud')
}
function cinema(exit = false,purpose=null) {
  clearControls()
  lock()
  const lines = exit ? [game.i === 4 ? 'v10' : 'b6'] : game.region.scene
  film = { lines, exit, purpose, part: 0, progress: 0, elapsed: 0, last: performance.now() }
  show('hud', false)
  show('movie')
  show('filmTitle', !exit)
  $('filmTitle').firstElementChild.textContent = game.region.cantica + '  ·  ' + acts[game.i]
  $('filmTitle').lastElementChild.textContent = game.region.name
  say(lines[0], lines[0][0] === 'v' ? 0 : 1)
}
function endFilm() {
  if (!film) return
  const out = film.exit, purpose=film.purpose
  film = null
  audio.silence()
  caption = null
  show('sub', false)
  show('movie', false)
  if(purpose==='bridge-farewell'){
    connectionRuntime?.completeCampaignFarewell(game);game.mode='play';view.follow.reset();show('hud');lock()
  }else if (out) game.advance()
  else {
    game.mode = 'play'
    levelStart = performance.now()
    show('hud')
    lock()
  }
}
function updateFilm(dt) {
  film.last = performance.now()
  film.elapsed += dt
  const time = recordings[film.lines[film.part]][2]
  film.progress = clamp(film.elapsed / time, 0, 1)
  if (film.progress === 1 && !audio.speaking) {
    if (film.part + 1 >= film.lines.length) {
      endFilm()
      return
    }
    film.part++
    film.elapsed = film.progress = 0
    show('filmTitle', false)
    const line = film.lines[film.part]
    say(line, line[0] === 'v' ? 0 : 1)
  }
}
$('skip').onclick = endFilm
// Stable HUD elements are owned by the game's existing accessible markup.
const statusHud=createHudBindings($('hud'),{version:1,bindings:[
  {id:'place',selector:'#place',kind:'text'},
  {id:'task',selector:'#task',kind:'text'},
  {id:'poison',selector:'#poisoned',kind:'visible'},
  {id:'hit',selector:'#cross',kind:'class',className:'hit'},
  {id:'precision',selector:'#cross',kind:'class',className:'precision'},
  {id:'health',selector:'#hp > i',kind:'percent'},
  {id:'mana',selector:'#mp > i',kind:'percent'},
  {id:'energy',selector:'#ep > i',kind:'percent'}
]})
function hud(dt, now) {
  const p = game.p,
    g = game
  const receipt=statusHud.apply({
    place:acts[g.i]+'  ·  '+g.region.name,task:dizimoPreviewMode?'Prévia experimental · derrube um guarda com Brasa e observe a recuperação':g.goal,
    poison:!!g.creaturePoison?.active(p,'poison'),
    hit:p.hit>0,precision:!!g.view.aim,health:p.hp/p.max*100,mana:p.mana/100*100,energy:p.energy/100*100
  })
  const pressure = g.open?.pressure??g.mission.pressure
  show('threat', !g.data.free && pressure)
  if (!g.data.free && pressure) {
    const next =
      g.mobs.length >= pressure.cap
        ? 'Limite de sombras no campo'
        : 'Reforços em ' + Math.ceil(g.waves.delay) + ' s'
    label($('threat'), g.open?(g.open.sheltered?'Sob abrigo':g.open.night?'Noite':'Dia')+' · '+Math.floor(g.climate.state.hour)+'h · '+g.open.state.wood+' lenha · '+g.open.state.ore[g.i]+' '+minerals[g.i]+' · R mochila':next + '　·　' + pressure.wave + ' por onda')
  }
  $('wound').style.opacity = woundOpacity(p.hurt, g.playerWound, settings.motion)
  $('cross').style.visibility = g.view.free || g.mount?.rider ? 'hidden' : ''
  const aimProjection=view.follow.presentationAim
  $('cross').style.left=aimProjection?`${50+aimProjection.x*50}%`:''
  $('cross').style.top=aimProjection?`${50-aimProjection.y*50}%`:''
  const target = g.target
  show('pointer', !!target)
  if (target) {
    const d = dist(p, target),
      point = view.project(
        target,
        target === exit ? 3.65 : target.boss ? 4.6 : target.beast ? 2.04 : 2.45,
      )
    const marker = $('pointer')
    marker.style.left = (point.visible ? point.x : point.side < 0 ? 42 : innerWidth - 42) + 'px'
    marker.style.top =
      (point.visible ? Math.max(innerHeight * 0.165, point.y - 40) : innerHeight * 0.45) + 'px'
    label(marker.firstElementChild, point.visible ? '◇' : point.side < 0 ? '‹' : '›')
    label(marker.lastElementChild, Math.round(d) + ' m')
    marker.style.opacity = d < 2.6 ? '0' : '1'
  }
  const aimed = mouseTarget()
  if(selectedIntent?.object!==aimed?.o)selectedIntent=null
  const it = aimed ? null : g.interact()
  const secondary = objectIntent(aimed)
  const defaultLabel=targetUsesWeapon(aimed)?(p.equipped==='sword'?'Esquerdo golpear':'Esquerdo lançar feitiço'):'Esquerdo interagir'
  show('interact', false)
  contextLayer.focus(aimed?.text ?? it?.text,
    selectedIntent?'Esquerdo · '+selectedIntent.label:
      aimed?defaultLabel+(secondary?' · Direito escolher intenção':''):it&&!it.ritual?'E interagir':'',!!selectedIntent)
  const fraction = p.charge || g.trial?.fraction || 0
  show('channel', fraction > 0)
  if (fraction) $('channel').firstElementChild.style.width = fraction * 100 + '%'
  label($('giftCount'), '')
  const b = g.boss
  audio.soundtrack(b?.awake ? 1 : g.i >= 4 ? 2 : 0)
  show('boss', !!b)
  if (b) {
    label(
      $('boss').firstElementChild,
      b.duel.spec ? b.kind : b.kind === 'Eco' ? 'O Eco de ' + g.data.name : 'Carcereiro do gelo',
    )
    $('boss').children[1].firstElementChild.style.width = (b.hp / b.max) * 100 + '%'
    const bar = $('boss')
    bar.classList.toggle('frost', b.duel.frost)
    if (bar.dataset.tint !== b.tint) bar.dataset.tint = b.tint
    bar.classList.toggle('exposed', b.duel.exposed > g.time)
    label(bar.children[2], 'FASE ' + acts[b.phase - 1] + ' · ' + b.duel.stages[b.phase - 1][0])
    label(bar.lastElementChild, b.duel.hint(g, b))
  }
  const m = g.aim(20, 0.051, true)
  show('enemy', !!m && !m.boss)
  if (m && !m.boss) {
    label(
      $('enemy').firstElementChild,
      m.kind +
        (m.special ? ' · ' + tactics[g.i].name : m.aegis > g.time ? ' · Quebre com espada' : ''),
    )
    $('enemy').lastElementChild.firstElementChild.style.width = (m.hp / m.max) * 100 + '%'
  }
  for (let j = 0; j < abilities.length; j++) {
    const [id, k] = abilities[j],
      el = $('spells').children[j]
    const sword = id === 'sword',
      rank = sword ? 1 : g.book.rank(id)
    el.hidden = !rank
    if (!rank) continue
    el.classList.toggle('selected', id === p.equipped)
    const [pic, val] = el.firstElementChild.children
    const time = sword ? 0 : g.book.remaining(id, g.time)
    const cooling = time > 0.01
    pic.style.display = cooling ? 'none' : ''
    val.hidden = !cooling
    if (cooling) label(val, String(Math.ceil(time)))
    el.style.opacity = !sword && p.mana < g.book.current(id).cost ? '.5' : '1'
    label(el.lastElementChild, sword ? k : k + ' · ' + acts[rank - 1] + (g.defeatMastery?'.'+g.book.sublevel(id):''))
  }
  show('dizimoPreviewHud',dizimoBodyRequested&&g.i===1&&!voxelMode)
  if(dizimoBodyRequested&&g.i===1&&!voxelMode){
    const guards=g.mobs.filter(a=>a.kind==='guarda'&&!a.boss),native=g.dizimoPilot?.receipts??[],stats=g.dizimoPilot?.stats
    const rows=guards.map(a=>{const r=native.find(r=>r.id===a.id);return {id:a.id,hp:a.hp,x:a.x,z:a.z,depth:g.field.depth(a.x,a.z),moving:a.moving,
      body:r?{owner:r.owner,phase:r.phase,recovery:r.recovery,event:r.event,joints:r.joints,impacts:r.impacts,returns:r.returns,
        headRiseTicks:r.headRiseTicks,peakRecoveryPenetration:r.peakRecoveryPenetration,...(motorVisit?{motor:r.motor?{generation:r.motor.generation,steps:r.motor.steps,active:r.motor.active,fallback:r.motor.fallback,axes:r.motor.axes?.length??0}:null,cadence:r.cadence?{target:r.cadence.target,delta:r.cadence.delta}:null,policy:r.policy}:{}),stage:r.control?.stage,load:r.control?.load}:null}})
    const focus=rows.find(r=>r.id===0)??rows[0],dynamic=rows.filter(r=>r.body?.owner==='rapier')
    const wet=dynamic.some(r=>r.depth>.08)
    const status=wet?'Água · recuperação ainda não validada':dynamic.length?'Corpos físicos · queda / recuperação':rows.some(r=>r.body?.returns)?'Apoio retomado · locomoção nativa':'Controlador ativo · observe a reação'
    label($('dizimoPreviewState'),motorVisit?'Neural v'+motorVisit.policy.generation+' · '+motorVisit.fingerprint+' · R'+motorVisit.policy.contract.schema.split('/').at(-1)+' · '+status:status)
    label($('dizimoPreviewCounts'),rows.length+' Dízimos · '+(stats?.resident??0)+' residentes · '+(stats?.worlds??0)+' mundo físico · '+(stats?.joints??0)+' juntas'+(motorVisit?' · rede '+rows.filter(r=>r.body?.motor?.active).length+' ativa · cadência '+rows.filter(r=>r.body?.cadence).length:''))
    label($('dizimoPreviewDetail'),stats?.blocked.length?'Admissão pendente: '+stats.blocked.map(b=>b.id+' '+b.reason).join(' · '):'Brasa: clique / Atacar · aguarde a recuperação · Esc / Pausa reinicia. Água não validada.')
    Object.assign($('dizimoPreviewHud').dataset,{rows:JSON.stringify(rows),stats:JSON.stringify(stats??{}),mana:String(g.p.mana),playerX:String(g.p.x),playerZ:String(g.p.z),tick:String(Math.round(g.time*60)),guardHp:String(focus?.hp??0),owner:String(focus?.body?.owner??'ordinary'),impacts:String(focus?.body?.impacts??0),returns:String(focus?.body?.returns??0),joints:String(focus?.body?.joints??0),depth:String(focus?.depth??0),moving:String(focus?.moving??0)})
  }
  show('materialPlaygroundHud',!!g.materialPlayground)
  show('voxelStreamHud',!!g.voxelStreamed&&!g.voxelSelvaNaturalStreamed)
  show('selvaVoxelHud',!!g.voxelSelva)
  if(g.materialPlayground){
    const report=g.voxelPreview?.inspect()
    show('spells',false);show('tip',false)
    const state=report?.phase==='ready'?'Pressione E ou clique · mesmo impulso 4 N·s':report?.phase==='running'?'Comparação nativa em andamento':report?.phase==='finished'?'Resultado · reinicie para repetir':'Aguardando apoio físico'
    show('materialPlaygroundHud',true);label($('materialPlaygroundState'),state)
    label($('materialPlaygroundRows'),(report?.rows??[]).map(row=>row.name+'  '+row.displacement.toFixed(2)+' m  ·  μ '+row.friction.toFixed(2)).join('   |   '))
    label($('materialPlaygroundHardness'),'Escavação (perfil calibrado): '+(report?.rows??[]).map(row=>row.name+' '+(row.excavationJPerM3/1000).toFixed(1)+' kJ/m³').join(' · '))
    label($('handName'),'Atrito · comparação de materiais')
    show('toast',(notice-=dt)>0);show('help',!touch);label($('help'),'WASD mover · Espaço pular · E ou clique inicia uma única prova · pistas protegidas')
    return receipt
  }
  if(g.voxelSelva){
    const props=g.voxelPreview?.selvaProps?.()??[],spell=g.voxelSelvaFar&&g.voxelPreview?.tool.spell
    show('spells',!!spell);show('tip',false)
    if(spell)for(let j=0;j<abilities.length;j++)$('spells').children[j].hidden=abilities[j][0]!==spell
    label($('selvaVoxelStatus'),g.voxelSelvaBlend?'Selva Escura · escavação natural · materiais integrados · 12 × 12 m':g.voxelSelvaFar?'Selva Escura · 24 × 24 m · cobertura distante':g.voxelSelvaNaturalStreamed?'Selva Escura · escavação natural · 24 × 24 m · LOD0':g.voxelSelvaNatural?'Selva Escura · escavação natural · 12 × 12 m · esfera 1 m':g.voxelSelvaFine?'Selva Escura · escavação refinada · 12 × 12 m · célula 0,5 m':'Selva Escura · terreno volumétrico · margem seca 24 × 24 m')
    const residency=g.voxelSelvaNaturalStreamed?g.voxelPreview?.residency():null,far=g.voxelSelvaFar?g.voxelPreview?.voxel.stats.farVisual:null
    const visualProps=far?.workerStatus==='ready'?g.voxelPreview?.selvaVisualProps?.().length??props.length:props.length
    label($('selvaVoxelCounts'),(residency?residency.attached+'/72 regiões carregadas · '+(residency.status==='ready'?'apoio pronto':'aguardando apoio')+' · ':'')+(far?props.length+' sólidos próximos · '+visualProps+' objetos de cena':props.length+' objetos sólidos originais')+' · Edição '+(g.voxelPreview?.voxel.revision??0)+' · trilha livre para editar'+(far?' · visual distante '+far.coveredAbsent+'/'+(far.worldChunks-(residency?.attached??0))+(far.workerStatus==='unavailable'||far.workerStatus==='failed'?' indisponível':''):''))
    show('selvaVoxelSaveStatus',!!g.voxelSelvaBlend);if(g.voxelSelvaBlend)label($('selvaVoxelSaveStatus'),voxelPersistenceLabel(g.voxelPersistenceStatus))
    const stats=$('selvaVoxelHud').dataset
    Object.assign(stats,{x:g.p.x.toFixed(4),z:g.p.z.toFixed(4),feet:(g.p.y+(g.p.support||0)).toFixed(4),grounded:String(!!g.p.grounded),yaw:g.p.yaw.toFixed(4),pitch:g.p.pitch.toFixed(4),props:String(props.length),...(far?{visualProps:String(visualProps)}:{}),...(residency?{resident:String(residency.attached),world:String(residency.worldChunks),ready:String(residency.status==='ready'),toolReady:String(residency.toolReady),retired:String(residency.retires),loaded:String(residency.loads)}:{}),revision:String(g.voxelPreview?.voxel.revision??0),...(far?{farStatus:far.workerStatus,farCovered:String(far.coveredAbsent),farPending:String(far.pending),farInFlight:String(far.workerInFlight),farRequests:String(far.workerRequests),farBytes:String(far.geometryBytes),farTriangles:String(far.cacheTriangles),farVisible:String(far.visibleMeshes),farDuplicate:String(far.duplicateVisible),farStale:String(far.staleVisible),farDiscarded:String(far.workerStale),farSnapshots:String(far.snapshotSends)}:{})})
    if(g.voxelSelvaFar){
      const magic=g.voxelPreview?.lastMagic
      Object.assign(stats,{magicReceipt:JSON.stringify(magic??null),magicMana:String(p.mana),magicCharge:String(p.charge),magicCasts:String(g.data.spells),magicMode:spell??''})
      if(touch){
        const primary=document.querySelector('.travessia-touch button[data-pad="7"]')
        const name=spell?'Brasa':'Escavar'
        if(primary&&primary.textContent!==name){primary.textContent=name;primary.setAttribute('aria-label',name)}
      }
    }
    label($('handName'),spell?'Brasa · Meteoro '+Math.ceil(g.book.current(spell).cost*1.6)+' MP':(g.voxelPreview?.tool.label??'Ferramenta leve')+' · '+Math.round((g.voxelPreview?.tool.workBudget??30000)/1000)+' kJ')
    show('toast',(notice-=dt)>0);show('help',!touch);label($('help'),spell?'WASD mover · Mouse olhar · Clique Brasa · Direito segurar Meteoro · R ferramenta':'WASD mover · Mouse olhar · Clique escavar na trilha livre · E preencher · R trocar ferramenta'+(g.voxelSelvaFar?' · 2 Brasa':''));return receipt
  }
  if(g.voxelStreamed){
    const info=g.voxelPreview?.residency?.(),progress=info?info.ready+'/'+info.worldChunks+' regiões · '+info.attached+' residentes · limite '+info.maxResident:'Preparando'
    show('spells',false);show('tip',false);show('voxelStreamHud',true)
    const viewStatus=info?.status==='ready'?'Explore · terreno LOD0':info?.status==='bounds'?'Limite protegido · reabra a prévia':'Carregando apoio físico'
    label($('voxelStreamStatus'),viewStatus+' · '+progress)
    label($('voxelStreamCounts'),'Entraram '+(info?.loads??0)+' · Saíram '+(info?.retires??0)+' · Edição '+(g.voxelPreview?.voxel.revision??0))
    label($('voxelStreamPose'),'X '+g.p.x.toFixed(1)+' · Z '+g.p.z.toFixed(1)+' · Alt '+(g.p.y+(g.p.support||0)).toFixed(1)+(g.p.grounded?' · apoio físico':' · no ar'))
    const stats=$('voxelStreamHud').dataset
    Object.assign(stats,{x:g.p.x.toFixed(4),z:g.p.z.toFixed(4),feet:(g.p.y+(g.p.support||0)).toFixed(4),grounded:String(!!g.p.grounded),
      ready:String(info?.ready??0),resident:String(info?.attached??0),world:String(info?.worldChunks??48),retired:String(info?.retires??0),loaded:String(info?.loads??0),revision:String(g.voxelPreview?.voxel.revision??0)})
    label($('handName'),(g.voxelPreview?.tool.label??'Ferramenta leve')+' · '+Math.round((g.voxelPreview?.tool.workBudget??30000)/1000)+' kJ')
    show('toast',(notice-=dt)>0);show('help',!touch);label($('help'),'WASD mover · Mouse olhar · Espaço pular · E preencher · R trocar ferramenta');return receipt
  }
  if(voxelMode){show('spells',false);show('tip',false);label($('handName'),(g.voxelPreview?.tool.label??'Ferramenta leve')+' · '+Math.round((g.voxelPreview?.tool.workBudget??30000)/1000)+' kJ'+(touch?'':' | R trocar'));show('toast',(notice-=dt)>0);show('help',!touch);label($('help'),'WASD mover · Mouse olhar · Clique escavar · E preencher · R trocar ferramenta');return receipt}
  const equipped = gifts[p.equipped]
  label(
    $('handName'),
    equipped&&g.open&&g.book.rank(p.equipped)===1
      ? equipped.name+' · '+g.book.current(p.equipped).cost+' MP · Carga no nível II'
      : equipped
      ? equipped.name +
          '  ·  ' +
          equipped.alt.split(' · ')[0] +
          '  ' +
          Math.ceil(g.book.current(p.equipped).cost * 1.6) +
          ' MP'
      : 'Espada  ·  Guarda glacial',
  )
  show('toast', (notice -= dt) > 0)
  const elapsed = (now - levelStart) * 0.001
  const text =
    !g.data.free && elapsed < 6
      ? 'Roda ou 1–9 para equipar · U para consultar os dons'
      : elapsed < 8
        ? 'WASD  mover　·　Mouse  olhar　·　E  interagir　·　Shift  correr'
        : elapsed < 17
          ? 'Roda ou 1–9  equipar　·　Esquerdo  usar　·　Direito  segurar'
          : elapsed < 24
            ? dashHelp+'  esquivar　·　Espaço  pular　·　M  atlas　·　Tab  mapa　·　V  câmera'
            : ''
  show('help', !!text && settings.hints && (g.i === 0 || g.data.free))
  label($('help'), g.open&&elapsed<17?'Esquerdo usar · Direito intenção · B construir · R mochila · Tab carta':text)
  return receipt
}
const actions = {
  KeyE: 'use',
  Space: 'jump',
}
function selectSlot(number, delta = 0) {
  const bar = game.loadout
  const previous = bar.active
  const id = delta ? bar.cycle(delta) : bar.slots[number - 1]
  if (!game.equip(id)) {
    toast(gifts[id].name + ' ainda não despertou', 1)
    return
  }
  if (id !== previous) {
    left = right = false
    toast(
      id === 'sword'
        ? 'Espada · direito para defender e congelar'
        : gifts[id].name + ' · ' + (game.open&&game.book.rank(id)===1?'Carga no nível II':gifts[id].alt),
      1.6,
    )
  }
}
canvas.addEventListener(
  'wheel',
  (e) => {
    if (!canPlay() || !e.deltaY || e.ctrlKey) return
    e.preventDefault()
    selectSlot(0, e.deltaY)
  },
  { passive: false },
)
function canPlay() {
  return game && !building && !menu && !film && !rankSequence.blocked && game.mode === 'play'
}
addEventListener('keydown', (e) => {
  const k = e.code
  if(view?.editor){view.editor.keydown(e);return}
  if(!browserShortcut(e)&&contextLayer.keydown(e)){e.preventDefault();session.blockKey(e,true);return}
  // Ctrl/Meta/Alt chords belong to the browser, including Ctrl+W. Do not
  // consume their keydown or arm a gesture from them.
  if (browserShortcut(e) || document.querySelector('dialog[open]')) { session.resetGestures();if(!browserShortcut(e))session.blockKey(e,true);return }
  if(rankSequence.blocked&&!menu){
    e.preventDefault()
    if(k==='Escape'&&!e.repeat){interruptRank();return}
    session.blockKey(e)
    clearRankInput();return
  }
  // A key physically held through the cinematic cannot re-arm a movement
  // or directional double tap from OS repeats. Release it first.
  if(session.keyLatched(k)){e.preventDefault();return}
  if (k === 'F2' && !e.repeat) {
    e.preventDefault()
    if (game && !menu && !building) pause()
    pad.settings()
    return
  }
  if (menu) {
    session.blockKey(e,true)
    if (k === 'Escape' && !e.repeat) {
      e.preventDefault()
      previous?.()
    }
    return
  }
  if (!game) {
    session.blockKey(e,true)
    if (k === 'ArrowDown' || k === 'ArrowUp') {
      const now = $('menu').querySelector('.active')
      ;(k === 'ArrowUp'
        ? now.previousElementSibling || $('menu').lastElementChild
        : now.nextElementSibling || $('menu').firstElementChild
      ).focus()
    } else if (k === 'Enter' && document.activeElement === document.body)
      $('menu').querySelector('.active').click()
    return
  }
  if (building) {session.blockKey(e,true);return}
  if ((k === 'Escape' || k === 'KeyP') && !e.repeat) {
    pause()
    return
  }
  if (film) {
    session.blockKey(e,true)
    if (k === 'Space' || k === 'Enter') {
      e.preventDefault()
      if (!e.repeat) endFilm()
    }
    return
  }
  if (!canPlay()) { session.resetGestures();session.blockKey(e,true);return }
  if(game.open&&k==='KeyR'){if(!e.repeat)backpack();return}
  if(game.open&&k==='KeyB'&&!e.shiftKey){if(!e.repeat)startWorkshop();return}
  if(game.open&&(k==='KeyG'||k==='KeyH'))return
  if (/^(Digit|Numpad)[1-9]$/.test(k)) {
    if(voxelMode){
      if(game.voxelSelvaFar&&!e.repeat&&k.at(-1)==='2'&&game.voxelPreview?.selectSpell())left=right=false
      return
    }
    if (!e.repeat) selectSlot(Number(k.at(-1)))
    return
  }
  if(voxelMode&&k==='KeyR'){e.preventDefault();if(!e.repeat&&!game.materialPlayground&&game.voxelPreview?.selectTool())left=right=false;return}
  if (voxelMode && ['KeyU','KeyM','Tab','KeyV','KeyL'].includes(k)){e.preventDefault();return}
  if (k === 'KeyU') {
    if (!e.repeat) grimoire()
    return
  }
  if (k === 'KeyG' || k === 'KeyH') {
    if (!e.repeat)
      toast(
        k === 'KeyG'
          ? {
              rain: 'Chuva',
              storm: 'Tempestade',
              fog: 'Neblina',
              clear: 'Céu limpo',
              auto: 'Clima automático',
            }[game.climate.next()]
          : 'Avançando 6 horas · ' + Math.floor(game.climate.advance()) + 'h',
        2,
      )
    return
  }
  if (k === 'KeyB') {
    if (!e.repeat) {
      const enable = !settings.postprocessing
      const active = setPostprocessingPreference(settings, enable, view.display)
      storeSettings()
      toast(
        active
          ? 'Pós-processamento ligado'
          : enable
            ? 'HDR indisponível neste dispositivo'
            : 'Pós-processamento desligado',
        1.8,
      )
    }
    return
  }
  if (k === 'KeyX' && !e.repeat) game.view.side *= -1
  if (k === 'KeyV') {
    if (!e.repeat) {
      settings.third = !settings.third
      storeSettings()
      toast(settings.third ? 'Terceira pessoa' : 'Primeira pessoa', 1.3)
    }
    return
  }
  if((dizimoPreviewMode&&k==='Tab'||dizimoVisit.visit&&k==='KeyM')){e.preventDefault();return}
  if (k === 'Tab') {
    e.preventDefault()
    if (!e.repeat) showMap()
    return
  }
  if (k === 'KeyM') {
    if (!e.repeat) openAtlas()
    return
  }
  if (k.startsWith('Arrow') || actions[k]) e.preventDefault()
  session.setActive(true)
  const skipping=performance.now()<=skipUntil,control=session.keyDown(e,{gestures:!skipping})
  if(skipping)return
  if(control.gesture)game.action(control.gesture.action,control.gesture.direction)
  else if(control.first&&actions[k])game.action(actions[k])
})
addEventListener('keyup', (e) => {
  session.keyUp(e)
})
canvas.oncontextmenu = (e) => e.preventDefault()
addEventListener('keyup',e=>view?.editor?.keyup(e))
canvas.onmousedown = (e) => {
  if(view?.editor)return
  if(touch&&canPlay()&&e.sourceCapabilities?.firesTouchEvents)return
  if(rankSequence.blocked){clearRankInput();session.blockPointer(e.button);e.preventDefault();return}
  if(session.pointerLatched(e.button))return
  if (film && !menu && !building && e.button === 0) {
    endFilm()
    return
  }
  if (!canPlay()){session.blockPointer(e.button);return}
  const target = (e.button===0||e.button===2) && mouseTarget()
  if(e.button===2&&target){
    const intent=objectIntent(target)
    if(intent){
      left=false
      selectedIntent=selectedIntent?.object===target.o?null:{...intent,object:target.o}
      if(selectedIntent)contextLayer.focus(target.text,'Esquerdo · '+intent.label,true)
      return
    }
  }
  if(e.button===0&&!right){
    if(selectedIntent?.object===target?.o&&selectedIntent){
      toast(selectedIntent.text)
      selectedIntent=null
      return
    }
    selectedIntent=null
    if(target&&!targetUsesWeapon(target)){
      if(document.pointerLockElement!==canvas)lock(true)
      interactWithTarget(target)
      return
    }
  }
  session.setActive(true);if(!session.pointerDown(e.button))return
  if (document.pointerLockElement !== canvas) lock(true)
  if (e.button === 0 && !right) {
    left = true
    game.action('primary')
  }
  if (e.button === 2) {
    left = false
    right = true
    const spec = game.book.current(game.p.equipped)
    if (spec && game.p.mana < Math.ceil(spec.cost * 1.6))
      toast('Mana insuficiente para carregar', 1)
  }
}
addEventListener('mouseup', (e) => {
  session.pointerUp(e.button)
  if (!e.button) left = false
  if (e.button === 2) {
    right = false
    if (game&&!rankSequence.blocked) {
      game.loadout.reset()
      game.p.charge = 0
    }
  }
})
document.onpointerlockchange = () => {
  const change=session.pointerLock(document.pointerLockElement===canvas,!menu&&!!(game||building))
  if(change==='reject'){release();return}
  if(change==='acquired')look.reset()
  else if(change==='lost'&&rankSequence.blocked)interruptRank()
  else if(change==='lost'&&canPlay())pause()
}
addEventListener('blur', () => {
  session.focusLost()
  if(interruptRank())return
  clearControls()
  if (game && !menu && !building) pause()
})
document.addEventListener('visibilitychange',()=>{audio.setHidden(document.hidden);if(document.hidden){session.focusLost();if(game?.p.swordAction){game.cancelStrike();game.p.swing=0}if(!interruptRank())clearControls()}})
addEventListener('pagehide', () => game?.save())
let input, visible
const application = {
  apiVersion: gameSpec.apiVersion,
  monitor,
  diagnosticContext:()=>({
    mode:rankSequence.blocked?'rank-vignette':film?'cinematic':game?.mode??(menu?'menu':'idle'),
    map:game?.i??null,camera:rankSequence.blocked?'1p':settings.third?'3p':'1p',
    quality:settings.quality,post:view?.display.postprocessing??null,
    depthOfField:settings.depthOfField,motionBlur:settings.motionBlur,
    weather:game?.climate.state.mode??null,rain:(game?.climate.state.rain??0)>.005,
    recordPresentation:!!(visible&&game&&!building&&!document.hidden&&!paused),
  }),
  sampleFrame: (now, playing) => view?.display.panel?.sample(now, playing),
  resize: () => view?.resize(),
  prepare(dt, now) {
    touch?.sync();pad.sample()
    if(document.hidden){session.setActive(false);if(rankSequence.blocked)rankSequence.frame(now,{visible:false});visible=false;return false}
    if (document.querySelector('dialog[open]')) {
      session.setActive(false)
      visible = false
      return false
    }
    session.setActive(canPlay())
    if(!canPlay()&&!menu)contextLayer.focus()
    const playPad=session.gamepad(pad)
    if(rankSequence.blocked&&game&&!building&&!menu&&!film&&game.mode==='play'){
      if(document.hidden){rankSequence.frame(now,{visible:false});visible=false;return false}
      visible=true
      if(!rankSequence.active)startRank(now)
      else if(pad.pressed(9)){interruptRank();visible=false}
      else rankSequence.frame(now)
      return false
    }
    if(view?.editor){visible=false;return false}
    if(contextLayer.active){
      for(const [index,code] of [[1,'Escape'],[9,'Escape'],[0,'Enter'],[12,'ArrowUp'],[13,'ArrowDown'],[14,'ArrowLeft'],[15,'ArrowRight']]){
        if(pad.pressed(index)){contextLayer.keydown({code});break}
      }
      visible=false
      return false
    }
    if ((menu || !game) && !building) pad.menu()
    else if (!building) {
      if (pad.pressed(9)) pause()
      else if (film && pad.pressed(0)) endFilm()
      else if (canPlay()) {
        if (playPad.pressed(8)) {
          settings.third = !settings.third
          storeSettings()
        }
        if(voxelMode&&!game.materialPlayground&&playPad.pressed(15))game.voxelPreview?.selectTool()
        if (!voxelMode&&(playPad.pressed(14) || playPad.pressed(15))) selectSlot(0, playPad.pressed(14) ? -1 : 1)
        if (playPad.pressed(7) && !playPad.down(4)) game.action('primary')
        if (playPad.pressed(5)) game.view.side *= -1
        for (const [i, cmd] of [
          [0, 'jump'],
          [1, 'dash'],
          [2, 'use'],
        ]) {
          if (playPad.pressed(i) && canPlay()) game.action(cmd)
        }
      }
    }
    visible = game && !paused && !building && (!menu || game.mode === 'talk')
    if (!visible) { session.resetGestures(); return false }
    if (caption && (caption.left -= dt) <= 0 && !audio.speaking) {
      caption = null
      show('sub', false)
    }
    if (film) { session.resetGestures(); updateFilm(Math.min(0.35, Math.max(dt, (now - film.last) * 0.001))) }
    else if (canPlay()) {
      input = {
        aim: session.down('aim') || playPad.down(6),
        free: !voxelMode&&(session.down('free') || playPad.down(11)) && !left && !playPad.down(7),
        walk: session.down('walk'),
        x: playPad.x + Number(session.down('right')) - Number(session.down('left')),
        z: playPad.z + Number(session.down('forward')) - Number(session.down('back')),
        run: playPad.down(10) || session.down('run'),
        primary: !voxelMode && game.p.equipped === 'sword' && (playPad.down(7) || left),
        secondary: (!voxelMode||game.voxelSelvaFar&&game.voxelPreview?.tool.spell==='fire')&&(playPad.down(4) || right),
        secondaryHeld: playPad.down(4) || right,
        look: playPad.look + Number(session.down('look-right')) - Number(session.down('look-left')),
        tilt: playPad.tilt + Number(session.down('look-up')) - Number(session.down('look-down')),
      }
      return true
    }
    session.resetGestures()
    return false
  },
  systems: gameSystems(gameSpec, {
    adventure: {
      apiVersion: 1,
      step(dt) {
        const hp = game.p.hp,
          hit = game.p.hit
        view.bridgePrototype?.update()
        view.campaignBridge?.update(canPlay())
        game.tick(dt, input)
        if(connectionIntro&&game.i===connectionIntro.chapter&&game.time>=connectionIntro.at&&!audio.speaking){const line=connectionIntro.line;say(line,line[0]==='v'?0:1);connectionIntro=null}
        view.bridgePrototype?.update()
        view.campaignBridge?.update(canPlay())
        if (game.p.hp < hp) pad.pulse(0.8, 175)
        else if (game.p.hit > hit) pad.pulse(0.35)
        return canPlay()
      },
    },
  }),
  render(dt, now) {
    view?.display.setOpticalPreferences({paused:paused||building||document.hidden,reducedMotion:!settings.motion||matchMedia('(prefers-reduced-motion: reduce)').matches})
    if(rankSequence.blocked&&!menu){
      if(visible&&rankSequence.active&&!document.hidden){
        const frame=rankFrame(rankSequence.sample())
        $('rankup').style.setProperty('--rank-dark',String(frame.darkness))
        $('rankup').style.setProperty('--rank-cut',String(frame.fade))
        if(frame.landElapsed>0){
          if(rankSequence.takeMarker('land'))game.beginRankEntry(frame.id,frame.to,'land')
          game.advanceRankEntry(frame.landElapsed)
        }else game.advanceRankEntry(frame.elapsed)
        view.drawRankVignette(frame)
        if(frame.done)finishRank()
      }
      return
    }
    if((view?.editor||planting)&&!document.hidden){view.draw(planting?0:dt,null);return}
    if (paused && !building) view?.display.prepareProbe()
    if (visible && game && !building) {
      audio.weather?.(game.climate.state)
      monitor.mark('áudio')
      const speech=audio.speech()
      view.draw(dt, film, speech ? audio.speaker : -1, speech)
      audio.listen(game, view.cam)
      monitor.mark('áudio')
      if (canPlay()) hud(dt, now)
      monitor.mark('HUD')
    }
  },
}
if (__TEST__)
  window.lab = {
    monitor,
    get game() {
      return game
    },
    get view() {
      return view
    },
    get film() {
      return film
    },
    get rankVignette(){return rankFrame(rankSequence.sample())},
    get rankQueued(){return rankSequence.blocked},
    audio,
    begin,
    settings,
    dispatch,
    endFilm,
    hudBindingProbe:()=>hud(0,performance.now()),
    legacyWoodSweep:(from,to,obstacle,radius)=>sweepSolidContact(from,to,[obstacle],radius,o=>game.motionSolid(o)),
  }
if (new URLSearchParams(location.search).get('profile') === '1')
  window.travessiaStats = () => view?.display.profile?.snapshot()
mount(application)
