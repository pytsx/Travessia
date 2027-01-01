import {sequenceTransport} from './sequence.js'
import {campaignData,campaignWorld,campaignVisit,sceneDoc,checkCampaign} from './campaign.js'
import {encounter} from './encounter.js'
import {createNpcPatrolSession} from './authoring/moving-npc.js'
import {stormSession} from './authoring/storm.js'
import {observers} from './authoring/behavior.js'
import {checkModels,saveRecipe} from './authoring/library.js'
import {playerActions,commitPerformanceToolPush} from './authoring/performance.js'
import {writeStudioInteractionHint} from './interaction-hint.js'
import {terrainEntityLimit,terrainDocumentBounds} from './terrain-profile.js'
import {studioPublicationPresentation} from './publication-profile.js'
import {publishedSessionMenu} from './session-menu-runtime.js'
import {studioHudRuntime} from './hud-runtime.js'
import {studioAudioBindings} from './audio-panel.js'
import {studioAudioHost} from './audio-host.js'
import {mountOperationsTrace} from './operations-trace.js'
import {operationActionLabels} from './operations-authoring.js'
import {createOperationAssetResolver,requireOperationModelBindings} from './operation-model-capabilities.js'
import {dispose as disposeScene} from '@travessia/engine/graphics'
import {studioAssetAdmission} from './asset-admission.js'
import { navigationPanel, navigationReportText, navigationMemoryText } from './navigation-panel.js'
import {createStudioNavigationPorts} from './navigation.js'
import { publishedGameHtml } from './published-game-shell.js'
import { defaultStudioSessionMenu } from './session-menu-profile.js'
import { actorOutfit, studioActorOutfits } from './wardrobe-catalog.js'
import { environmentValues,studioSurfaceWeather } from './environment.js'
import { createReleaseLatch, checkpointChecksum, fixedStep, consumeFixedStep } from '@travessia/engine'
import { createPosePreview, previewPoseProgress } from './pose-preview.js'
import {livingSession} from './living-session.js'
import {vegetationCatalogue} from '@travessia/engine/vegetation-catalogue'
import { prepareCharacters } from '@travessia/engine/character-controller'
import { studioPlayer } from './player.js'
import { studioTransition } from './scene-transition.js'
import { studioPreviewCheckpoint } from './session-checkpoint.js'
import { actorSpec, studioSpec, blank, kinds, makeWorld, simulate, validate, defaultMovementProfile, movementProfile, defaultBasin, worldExtent, isSectorWorld, legacyTerrainProfile } from './world.js'
import { loadModel, viewport } from './viewport.js'

const $ = (id) => document.getElementById('lab-' + id)
const limit = 12 * 1024 * 1024
const dt = fixedStep
const transforms = ['x', 'y', 'z', 'yaw', 'scale', 'solid', 'dynamic']

function downloadWorld(parts, type, extension, name='mundo-studio') {
  const url = URL.createObjectURL(new Blob(parts, { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = name + '.' + extension
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
const encode = (bytes) => {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 8192)
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return btoa(binary)
}

export async function laboratory(published) {
  const editor = typeof __PUBLISHED_RUNTIME__==='undefined'||!__PUBLISHED_RUNTIME__
  if(editor !== (published==null))throw Error('Entrada de mundo incompatível.')
  const authorPorts=(typeof __PUBLISHED_RUNTIME__==='undefined'||!__PUBLISHED_RUNTIME__)?await import('./lab-editor-ports.js'):{}
  const {mountSceneCollectionPanel,sceneCollectionRegistry,preflightStudioCollectionLink,mountSegmentPanel,authoringPanels,workspacePort,studioMaterialAssets,materialAsset,materialThumbnails,mountRiverCrossingPanel,mountBoundaryPanel,commitVoxelAuthorEdit,mountVoxelTerrainPanel,mountTerrainProfilePanel,mountPlayerSpawnPanel,mountLocalLightPanel,mountRigidPropertyPanel,mountNpcPatrolPanel,mountPlayProfilePanel,mountStudioSessionMenuPanel,mountStudioPublicationPanel,mountStudioHudPanel,mountStudioAudioPanel,mountNavigationPanel,history,mountOperationsPanel}=authorPorts
  await prepareCharacters()
  const assets = new Map()
  const operationAssets=createOperationAssetResolver(id=>assets.get(id))
  const canvas = $('canvas')
  const group=new Set()
  const view = viewport(canvas, assets, {
    group,
    canGrab:()=>editAllowed()&&time===0,
    pick:id=>select(id),
    editor,authorPorts,
    get actionFrame(){return actions?.presentation},
    get intents(){return agents?.intents},
    ...(editor?{start() { transforming = true; status('Arraste o eixo para editar. Esc cancela.') },
    preview(next) { for (const key of ['x','y','z','yaw','scale']) $(key).value = next[key] },
    commit(id, next) {
      transforming = false
      safely(()=>transformSelection(id,next))
    },
    cancel() { transforming = false; inspect(); status('Transformação cancelada.') }}:{})
  })
  let project,actions,agents,storm,patrols,combat
  let edits = editor ? history(blank(), { load: validate, validate: draft=>validate(draft,assets) }) : null
  let ecosystemSave
  let publishedDocument,journey,trip,journeyHud,travelTo
  let crossing=false,warm,playSession,saveButton,savePending=false
  // A play session owns the live world, never the authoring cursor. Async
  // preparations must still belong to this session when they resolve.
  function cancelPreparation(event){
    if(event.code==='Escape'&&busy&&playSession&&!player.body){
      event.preventDefault()
      leavePlayer()
    }
  }
  window.addEventListener('keydown',cancelPreparation)
  function prepareSuccessor(){
    const id=trip?.next
    // Start decoding only the next scene's packs, keeping a single live world.
    warm=id?{id,ready:prepareScene(sceneDoc(journey.document,id).world).then(()=>null,e=>e)}:null
  }
  function saveGame(automatic=false){
    if(editor||!trip||trip.done||!player.body||crossing||travelTo)return
    const pose=!sim.shots.length&&!actions?.inspect().active&&!player.interaction?.active?player.campaignCheckpoint():null
    if(!pose){
      if(!automatic)trip.warn('Para salvar, procure apoio seguro e termine a ação.')
      return
    }
    savePending=false
    try{
      trip.save({time,...(climate?{sky:climate.checkpoint()}:{}),...(field.ecology?{ecology:field.ecology.checkpoint(),elapsed:climate.elapsed}:{}),player:pose,objects:sim.saveObjects(),
        combat:combat?.checkpoint(),actions:actions?.checkpoint(),operations:player.saveOperations(),
        observers:agents?.checkpoint()??{},patrol:patrols?.checkpoint()??{}})
    }catch(e){trip.warn('Falha ao salvar · '+e.message)}
    paintJourney()
  }
  function paintJourney(){
    if(!trip)return
    if(!journeyHud){
      journeyHud=document.createElement('div')
      journeyHud.id='journey-hud'
      journeyHud.style.cssText='position:absolute;left:50%;top:16px;transform:translateX(-50%);background:#0f171be6;color:#f8ead3;border:1px solid #ffffff23;padding:12px 20px;border-radius:8px;font:500 14px/1.55 system-ui;white-space:pre-line;text-align:center;pointer-events:none;z-index:2;max-width:80%'
      canvas.parentNode.append(journeyHud)
    }
    if(!editor){
      if(!saveButton){
        saveButton=document.createElement('button')
        saveButton.id='journey-save'
        saveButton.textContent='Salvar partida'
        saveButton.title='Guardar neste navegador · Ctrl + S'
        saveButton.onclick=()=>{saveGame();canvas.focus()}
        $('exit-player').before(saveButton)
      }
      saveButton.hidden=trip.done
      saveButton.disabled=busy||crossing
    }
    journeyHud.hidden=false
    journeyHud.dataset.chapter=trip.id
    journeyHud.dataset.objective=trip.stage??'complete'
    journeyHud.dataset.region=trip.region
    journeyHud.dataset.complete=String(trip.done)
    const energy=actions?.inspect().resource
    const label=trip.message+(combat?'\n'+combat.status:'')+(energy!==undefined?' · Mana '+energy:'')
    if(journeyHud.textContent!==label)journeyHud.textContent=label
  }
  async function prepareScene(scene){
    if(['forest','rocky'].includes(scene.environment?.surface))await view.prepareTerrain()
    if(scene.ecology||scene.entities.some(e=>e.kind==='vegetation'))await view.prepareVegetation()
    if(scene.entities.some(e=>e.kind==='actor'))await view.prepareActor()
  }
  async function travel(id){
    const visit=trip
    if(!visit||busy||!player.body||crossing)return
    crossing=true
    setRunning(false)
    try{
      setBusy(true)
      try{
        const next=sceneDoc(journey.document,id).world
        const failure=warm?.id===id?await warm.ready:await prepareScene(next)
        if(failure)throw failure
        if(!active||trip!==visit||!player.body)return
        releaseLiveWorld()
        refresh(true,next)
      }finally{setBusy(false)}
      if(visit!==trip)return
      await enterPlayer()
      if(visit!==trip)return
      if(!player.body)throw Error(message.text)
      visit.enter(id)
      prepareSuccessor()
      paintJourney()
      canvas.focus()
    }catch(e){
      if(visit!==trip)return
      leavePlayer()
      if(!editor)showPublishedMenu(true,e.message)
      status(e.message,true)
    }finally{crossing=false;publishWorkspace()}
  }
  window.addEventListener('keydown',event=>{
    if(!editor&&trip&&player.body&&running&&event.code==='KeyS'&&(event.ctrlKey||event.metaKey)){
      event.preventDefault()
      if(!event.repeat)saveGame()
      return
    }
    if(trip&&player.body&&running&&!event.repeat&&!event.ctrlKey&&!event.metaKey)trip.choose(event.key)
  })
  let revision=0, message={text:"",error:false,sequence:0}, publishWorkspace=()=>{}
  let doc,
    sim,
    field,
    climate,
    time,
    frame,
    last,
    accumulator = 0,
    metricAt = 0
  const posePreview=editor?createPosePreview():null,previewHeld=editor?createReleaseLatch():null
  let previewWasRunning=false,previewMarkers=0
  let assetId = 0,
    assetBytes = 0
  const assetBatch=()=>studioAssetAdmission({assets,assetId,assetBytes,limit,loadModel,disposeModel:disposeScene})
  const commitAssets=batch=>{
    const committed=batch.commit()
    assetId=committed.assetId;assetBytes=committed.assetBytes
  }
  let selected,
    pending,
    pointer,
    running = false,
    active = false,
    busy = false,
    transforming = false,voxelPlayReady=false
  if(typeof __TEST__!=='undefined'&&__TEST__)Object.defineProperty(canvas,'__studioRigidResidenceTest',{value:()=>({bodies:sim?.sectorBodies,states:doc?.entities.filter(e=>e.kind==='ball'||e.dynamic===true).map(e=>({id:e.id,...sim.sectorBodyState(e.id)})),terrain:view.sectorTerrain?.stats,rigidTerrain:sim?.sectorPort?.terrainCount})})
  const player = studioPlayer(canvas, {
    fire: () => safely(fire),
    leave: leavePlayer,
    camera: () => view.turnCamera(),
    operationPresentation: receipt => view.operationCue(receipt),
    ecologyPresentation: presentEcologyContact,
  })
  const playProfilePanel=editor?mountPlayProfilePanel($('play-profile-mount'),{
    document:()=>edits.document,edit:fn=>change(fn),hardware:()=>({...player.hardware,hdrActive:view.opticalAvailable}),
    canEdit:()=>active&&!busy&&!running&&!posePreview.blocked&&!player.body&&!transforming&&!pending
  }):null
  const editAllowed=()=>active&&!busy&&!running&&!posePreview.blocked&&!player.body&&!transforming&&!pending
  const cuePlayer=sequenceTransport(canvas)
  const score=editor?authorPorts.sequencePanel({read:()=>doc,edit:fn=>{
    if(!editAllowed())throw Error('Conclua a edição atual.')
    change(fn)
  }}):null
  if(score)$('tools').append(score.panel)
  const story=editor?authorPorts.chapterPanel({
    crossing:()=>field.crossing,
    prepare:()=>collectionOperation(()=>Promise.all([view.prepareTerrain(),view.prepareVegetation()])),
    commit(fn,keepSelection){
      if(!editAllowed())throw Error('Conclua a edição atual.')
      change(fn,keepSelection?selected:null)
      if(doc.riverCrossing)view.overlook(field.crossing)
    },
    point(fn){
      if(!editAllowed())throw Error('Conclua a edição atual.')
      pending={point:fn};syncTransform();status('Clique no terreno para definir a saída da missão.')
    }
  }):null
  if(story)$('tools').append(story.panel,story.tree)
  const cast=editor?authorPorts.encounterPanel(fn=>{
    if(!editAllowed())throw Error('Conclua a edição atual.')
    change(d=>fn(d,selected))
  },authorPorts.castHands):null
  if(cast)$('tools').append(cast.panel)
  const land=editor?authorPorts.landscapePanel({
    async run(tool,options){
      if(!editAllowed())throw Error('Conclua a edição atual ou pressione Esc.')
      setBusy(true)
      try{
        if(['terrain','river'].includes(tool))await view.prepareTerrain()
        if(['brush','grove'].includes(tool))await view.prepareVegetation()
        if(!active)return
        if(['path','spawn','arch','brush'].includes(tool)){
          pending={tool,options}
          status(tool==='path'?'Clique no início da trilha livre de vegetação.':'Clique no terreno. Esc cancela.')
        }else{
          change(d=>authorPorts.landscape(d,tool,options))
          if(tool==='grove'||tool==='river')view.overlook(field.crossing??0)
        }
      }finally{setBusy(false)}
    },
    replace(asset,radius){
      if(!editAllowed())throw Error('Conclua a edição atual.')
      change(d=>{
        const e=d.entities.find(e=>e.id===selected)
        if(e?.kind!=='vegetation')throw Error('Selecione a planta.')
        e.asset=asset
        e.solid=!!vegetationCatalogue[asset]?.procedural&&radius!==0
        if(e.solid)e.trunk=radius
        else delete e.trunk
      })
    }
  }):null
  if(land)$('tools').append(land.panel)
  const npcPatrolPanel=editor?mountNpcPatrolPanel($('actor-fields'),{document:()=>edits.document,selection:()=>selected,extent:worldExtent,edit:fn=>change(fn),canEdit:editAllowed}):null
  const rigidPropertyPanel=editor?mountRigidPropertyPanel($('rigid-properties-mount'),{document:()=>edits.document,selection:()=>selected,edit:fn=>change(fn),canEdit:editAllowed}):null
  const localLightPanel=editor?mountLocalLightPanel($('local-lights-mount'),{document:()=>edits.document,extent:()=>worldExtent(edits.document),edit:fn=>change(fn),canEdit:editAllowed}):null
  const authoredHud=studioHudRuntime($('authored-hud'))
  let authoredSessionMenu=null,publishedStarted=false,publicationPolicy
  const sessionMenuPanel=editor?mountStudioSessionMenuPanel($('session-menu-mount'),{document:()=>edits.document,edit:fn=>change(fn),canEdit:editAllowed}):null
  const publicationPanel=editor?mountStudioPublicationPanel($('publication-mount'),{document:()=>edits.document,edit:fn=>change(fn),canEdit:editAllowed}):null
  const hudPanel=editor?mountStudioHudPanel($('hud-mount'),{document:()=>edits.document,edit:fn=>change(fn),canEdit:editAllowed}):null
  const ecologyPanel=editor?authorPorts.mountEcologyPanel({
    assets:()=>assets,doc:()=>edits.document,terrain:()=>field,extent:worldExtent,allowed:editAllowed,
    prepare:()=>view.prepareVegetation(),edit:fn=>change(fn),frame:mode=>view.ecologicalView(mode),stats:()=>view.environmentalStats()
  }):null
  const terrainPanel=editor?mountTerrainProfilePanel($('terrain-profile-mount'),{document:()=>edits.document,edit:fn=>change(fn),legacyProfile:legacyTerrainProfile,canEdit:()=>editAllowed()&&!edits.document.voxelTerrain,canDiagnose:()=>editAllowed()&&!edits.document.voxelTerrain}):null
  const voxelPanel=editor?mountVoxelTerrainPanel($('terrain-profile-mount'),{document:()=>edits.document,edit:fn=>change(fn),canEdit:editAllowed,diagnostics:()=>view.voxelPreview?.stats,editVolume:applyVoxelEdit}):null
  const riverPanel=editor?mountRiverCrossingPanel($('river-crossing-mount'),{document:()=>edits.document,edit:fn=>change(fn),canEdit:editAllowed}):null
  const boundaryPanel=editor?mountBoundaryPanel($('boundary-mount'),{document:()=>edits.document,edit:fn=>change(fn),canEdit:editAllowed,
    context:()=>({extent:worldExtent(edits.document),sector:isSectorWorld(edits.document),outdoor:environmentValues(edits.document).mode==='outdoor',radius:studioSpec.character.radius}),
    preview:items=>view.previewBoundaryGates(items),clear:()=>view.clearBoundaryGates()
  }):null
  const segmentPanel=editor?mountSegmentPanel($('segment-mount'),{document:()=>edits.document,edit:fn=>change(fn),canEdit:editAllowed}):null
  async function collectionOperation(operation){
    if(!editAllowed())throw Error('Pause antes de editar ou verificar a coleção.')
    setBusy(true)
    try{return await operation()}finally{setBusy(false)}
  }
  const collections=editor?sceneCollectionRegistry():null
  const collectionPanel=editor?mountSceneCollectionPanel($('collection-mount'),{
    read:()=>collections.document,revision:()=>collections.revision,commit:document=>collections.commit(document),currentWorld:()=>edits.document,
    canEdit:()=>published==null&&editAllowed(),canUndo:()=>collections.canUndo,canRedo:()=>collections.canRedo,
    undo:()=>collections.undo(),redo:()=>collections.redo(),
    preflight:(document,id)=>collectionOperation(()=>preflightStudioCollectionLink(document,id)),
    saveJson:json=>downloadWorld([json],'application/json','json','colecao-studio'),
    openWorld:world=>collectionOperation(async()=>{await loadWorld(JSON.stringify(world));status('Cena da coleção aberta no editor.')})
  }):null
  const spawnPanel=editor?mountPlayerSpawnPanel($('player-spawn-mount'),{document:()=>edits.document,edit:fn=>change(fn),canEdit:editAllowed}):null
  if(editor)globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.addEventListener?.('change',playProfilePanel.syncHardware)
  const audio=studioAudioHost({
    listener:()=>({pose:view.audioListener(),time:time??0}),
    blocked:(a,b)=>sim&&!sim.clearSegment(a,b)
  })
  const audioPanel=editor?mountStudioAudioPanel($('audio-mount'),{
    document:()=>edits.document,edit:fn=>change(fn),
    bindings:()=>studioAudioBindings(edits.document),
    position:()=>{
      const p=view.audioListener().position
      const limit=worldExtent(edits.document)
      return {...p,x:Math.max(-limit,Math.min(limit,p.x)),z:Math.max(-limit,Math.min(limit,p.z))}
    },
    listen:request=>audio.activate(request),preview:request=>audio.activate(request),stop:()=>audio.stop(),
    mute:value=>audio.mute(value),diagnostics:audio.diagnostics,
    canEdit:()=>active&&!busy&&!running&&!posePreview.blocked&&!player.body&&!transforming&&!pending
  }):null
  function audioStatus(){
    const d=audio.diagnostics(),output=$('audio-runtime')
    const present=!!doc?.audio?.emitters.length
    $('audio-enable').hidden=output.hidden=!present
    $('audio-enable').textContent=d.enabled?(d.isMuted?'Restaurar sons':'Silenciar sons'):'Ativar sons'
    output.value=d.enabled?'Áudio '+(d.isMuted?'silenciado':d.suspended?'suspenso':'ativo')+' · '+(d.active??0)+' vozes':'Áudio não iniciado'
    Object.assign(output.dataset,{state:d.contextState,enabled:String(d.enabled),muted:String(d.isMuted),suspended:String(d.suspended),
      active:String(d.active??0),emitted:String(d.emitted??0),peak:String(d.peak)})
    audioPanel?.diagnostics()
  }
  $('audio-enable').onclick=async event=>{
    if(!event.isTrusted||!doc?.audio?.emitters.length)return
    try{
      const d=audio.diagnostics()
      if(d.enabled)audio.mute(!d.isMuted)
      else {audio.mute(false);await audio.activate({recipe:doc.audio})}
    }catch(error){status(error.message,true)}
    audioStatus()
  }
  const operationsPanel=editor?mountOperationsPanel({mount:$('operations-mount'),readDocument:()=>edits.document,resolveAsset:operationAssets,
    commit:recipe=>{
      if(!active||busy||posePreview.blocked||player.body||transforming||pending)throw Error('Conclua a edição ou prévia atual.')
      change(world=>{if(recipe===undefined)delete world.operations;else world.operations=recipe})
    }}):null
  const operationsTrace=mountOperationsTrace($('operations-trace-mount'))
  let operationMarkerId=null
  function clearOperations(){
    operationsTrace.clear()
    if(operationMarkerId!==null)view.clearAreaMarker()
    operationMarkerId=null
  }
  function updateOperations(operations){
    if(!operations){clearOperations();return}
    operationsTrace.update(operations.authoring,operations.state,operations.accepted,{diagnostics:publicationPolicy?.allows('diagnostics')!==false})
    const marker=operations.state.marker,id=marker?.id??null
    if(id!==operationMarkerId){
      if(marker)view.previewAreaMarker({x:marker.x,z:marker.z,radius:marker.radius,color:0x59cdd0},1)
      else view.clearAreaMarker()
      operationMarkerId=id
    }
  }
  const navigation=editor?mountNavigationPanel($('nav-mount'),{
    document:()=>edits.document,
    edit:fn=>change(fn),
    ports:()=>createStudioNavigationPorts({field,entities:doc.entities,sim,extent:worldExtent(doc)}),
    observe:()=>({time,self:doc.navigation.start,target:doc.navigation.end}),
    show:view.navigation.show,clear:view.navigation.clear,
    canEdit:()=>active&&!busy&&!posePreview.blocked&&!player.body&&!transforming&&!pending,
    canCalculate:()=>active&&!busy&&!running&&!posePreview.blocked&&!player.body&&!transforming,
    onReport:(route,memory,state)=>{
      const output=$('player-navigation')
      output.value=route+' · '+memory
      output.dataset.state=state
    }
  }):publishedNavigation()
  function publishedNavigation(){
    const output=$('player-navigation');let routeText=''
    const panel=navigationPanel({read:()=>({config:doc?.navigation,ports:createStudioNavigationPorts({field,entities:doc.entities,sim,extent:worldExtent(doc)})}),
      show:route=>{if(publicationPolicy?.allows('diagnostics')!==false)view.navigation.show(route)},clear:view.navigation.clear,report(r){
        output.dataset.state=r.state
        routeText=navigationReportText(r);output.value=routeText+' · Sem observação.'
      }})
    return {calculate:panel.calculate,invalidate(){panel.invalidate();output.dataset.state=doc?.navigation?'invalidated':'disabled';output.value=navigationReportText({state:output.dataset.state})+' · Sem observação.'},get ready(){return panel.ready},observe(){
      const r=panel.sample(time,doc.navigation.start,doc.navigation.end)
      if(r)output.value=routeText+' · '+navigationMemoryText(r)
      return r
    }}
  }
  let nextNavObservation=0
  function releaseLiveWorld() {
    cuePlayer.clear()
    authoredHud.setActive(false)
    combat?.dispose();combat=undefined
    storm?.dispose();storm=undefined
    agents?.dispose();agents=undefined
    patrols?.dispose();patrols=undefined
    actions?.dispose();actions=undefined
    $('performance').hidden=true
    if(audioPanel)audioPanel.invalidate();else audio.stop();audioStatus()
    clearOperations()
    navigation.invalidate();$('player-navigation').hidden=true
    transition?.dispose();transition=undefined
    $('player-transition').hidden=true
    delete $('player-transition').dataset.state
    player.exit()
    sim?.endVoxelPlay?.();view.endPlayer()
    $('exit-player').hidden = true
    $('player-position').hidden = true
    $('player-motion').hidden=true
    $('player-interaction').hidden=true
    setRunning(false)
  }
  function leavePlayer(){
    const session=playSession
    playSession=undefined
    crossing=false
    journey=trip=travelTo=warm=undefined
    if(journeyHud)journeyHud.hidden=true
    if(saveButton)saveButton.hidden=true
    savePending=false
    try{releaseLiveWorld()}finally{
      if(editor&&session){
        selected=session.selection
        // Even cancellation between two world activations returns here.
        // Never push a history entry or reuse the visiting world's view.
        refresh(session.campaign)
      }
    }
    if(editor){
      $('tools').hidden=false;$('command').hidden=false;$('menu').hidden=false
      $('menu').setAttribute('aria-expanded','true');$('controls').textContent=editControls
      syncTransform();status('Modo de edição.')
    }else if(authoredSessionMenu&&publishedStarted&&!authoredSessionMenu.visible){
      status('Visita encerrada.');showPublishedMenu(true)
    }
  }
  function showPublishedMenu(replay,message=''){
    // Published authored menus are not an editing surface. Keep the
    // ordinary native editor and its keyboard commands inaccessible.
    $('controls').hidden=true
    $('panel').dataset.session=replay?'replay':'menu'
    canvas.inert=true
    $('status').closest('.studio-bottom').inert=true
    authoredSessionMenu.show(replay,message)
  }
  const editControls = $('controls').textContent
  $('exit-player').onclick = leavePlayer
  const enterPlayer=async (rehearsal) => {
    if (busy||(editor&&posePreview.blocked)) return
    if(doc?.voxelTerrain&&!voxelPlayReady){status('Ponto inicial volumétrico sem apoio nativo; revise a posição.',true);return}
    if(!crossing)playSession={selection:selected,campaign:!!doc.campaign}
    const owner=playSession
    const current=()=>active&&owner===playSession
    setBusy(true)
    try {
      if(!crossing&&doc.campaign){
        journey=campaignData(doc)
        checkCampaign(journey)
        let storage
        if(!editor)try{storage=localStorage}catch{}
        const models=[...new Set(journey.document.documents.flatMap(d=>d.world.entities.filter(e=>e.kind==='glb').map(e=>e.asset)))].sort()
        trip=campaignVisit(journey,{storage,restore:!editor,preview:editor?rehearsal:undefined,models:models.map(k=>[k,checkpointChecksum(assets.get(k).bytes)])})
        if(trip.id!==journey.active||trip.resume){
          await prepareScene(trip.world)
          if(!current())return
          refresh(true,trip.world,trip.resume)
        }
      }
      await Promise.all([view.prepareActor(), player.prepare()])
      if (!current()) return
      requireOperationModelBindings(doc,operationAssets)
      if(doc.riverCrossing&&!view.riverActive)throw Error('Travessia física e visual indisponível.')
      pending = undefined
      const profileId=doc.movementProfile??defaultMovementProfile
      const voxel=doc.voxelTerrain?view.voxelPreview:null
      const voxelSpawn=voxel?.beginPlay(doc.playerSpawn)
      if(voxel)sim.beginVoxelPlay()
      view.beginPlayer(field, doc.model??studioSpec.character.model,doc.playProfile,movementProfile(profileId).walk)
      const preview=!voxel&&(doc.bridgeCourse||doc.sceneSegments!==undefined||editor&&doc.terrainProfile===undefined&&!isSectorWorld(doc)&&$('transition-preview').checked)
      const sandbox=editor&&preview?studioPreviewCheckpoint(doc,assets,{campaign:!!trip,requested:$('transition-checkpoint').checked}):null
      const resume=crossing?null:trip?.resume
      const saved=resume?{...resume.player,campaign:true,operations:resume.operations}:sandbox?.entry.status==='ok'?sandbox.entry.value:null
      combat=encounter(doc,resume?.combat)
      if(resume&&combat)for(const e of doc.entities)if(combat.defeated(e.id))sim.retireActor(e.id)
      const restored=player.enter(sim,field,profileId,saved,voxel?{physics:voxel.physics,voxelSpawn}:view.sectorTerrain?{physics:view.sectorPhysics,residency:view.sectorTerrain}:view.riverPhysics?{physics:view.riverPhysics}:null,doc)
      if(resume&&!restored)throw Error('Posição da partida indisponível.')
      if(saved&&!restored)sandbox.denyRestore()
      agents=observers(view.recipes,doc,sim,field,actorSpec.actions,resume?.observers)
      if(doc.npcPatrols){
        const visit=player.body
        const next=await createNpcPatrolSession(doc,{sim,field,physics:player.patrolPhysics,extent:worldExtent(doc),saved:resume?.patrol})
        if(!current()||player.body!==visit){next?.dispose();return}
        patrols=next
      }
      if(view.performance)actions=playerActions(view.performance,{
        canFire:()=>sim.shots.length<100,
        fire(speed){
          const {point,direction}=view.aim()
          sim.fire(point,direction,speed,0,(id,distance)=>{
            if(!trip?.dormant(id)&&combat?.hit(id,distance)&&trip&&combat.defeated(id))sim.retireActor(id)
          })
          fired++
          return sim.shots.at(-1)
        },
        push:id=>commitPerformanceToolPush(sim,field,player.body,id),
        targetPresent:id=>sim.interactionSocket(id)!==null,
      },resume?.actions)
      storm=stormSession(doc,{field,sim,signal:view.signal,actions})
      if (preview) {
        transition=studioTransition(doc,view,sandbox,doc.sceneSegments)
        await transition.start(player.body.z,player.body)
        if(!current()||!player.body)return
        $('player-transition').hidden=false
      }
      if(doc.navigation){
        await navigation.calculate()
        if(!current()||!player.body)return
        $('player-navigation').hidden=false
        nextNavObservation=time
      }
      setRunning(true)
      authoredHud.setActive(true)
      if(editor)$('tools').hidden = true
      $('exit-player').hidden = false
      $('player-position').hidden = false
      $('player-motion').hidden=false
      $('player-interaction').hidden=false
      if(editor){$('command').hidden=true;$('menu').hidden=true}
      $('controls').textContent = voxel?'WASD move · Shift corre · Espaço pula · Mouse olha · Esc edita · exploração em primeira pessoa':
        'WASD move · Shift corre · '+(movementProfile(profileId).dash?'Toque duplo WASD esquiva · ':'')+'Espaço pula · E interage · V troca a câmera · Shift + arrastar mira · Clique captura o mouse · Esc edita'
      if(!editor){$('panel').dataset.session='playing';$('controls').textContent=$('controls').textContent.replace('Esc edita','Esc menu')}
      if(!crossing){paintJourney();prepareSuccessor()}
      status('Controle o jogador da Travessia dentro deste mundo.')
    } catch (error) {
      if(owner!==playSession)return
      if(crossing)throw error
      leavePlayer()
      status(error.message, true)
    } finally {
      setBusy(false)
    }
  }
  if(editor)$('play').onclick=()=>enterPlayer()
  let transition
  let fired = 0,
    fps = 0, frameTime=0, frameCount=0
  function status(text, error = false) {
    $('status').textContent = text
    $('status').toggleAttribute('data-error', error)
    message={text,error,sequence:message.sequence+1};publishWorkspace()
  }
  function safely(fn) {
    try {
      return fn()
    } catch (error) {
      status(error.message, true)
      inspect()
    }
  }
  function syncTransform() {
    if(!editor)return
    if(!pending?.type||!active||player.body||running){
      view.tools.remove()
      if(canvas.style.cursor==='crosshair'||canvas.style.cursor==='not-allowed')canvas.style.cursor=''
    }
    const enabled = active && !running && !posePreview.blocked && time === 0 && !player.body && !pending && !busy && !!selected
    view.transform($('gizmo-mode').value, $('gizmo-snap').checked, enabled)
    $('gizmo-hint').textContent = time > 0 || running ? 'Reinicie a simulação para editar pelos eixos.' : 'W mover · E girar · R escalar'
    ecologyPanel.sync();playProfilePanel.sync();terrainPanel.sync();voxelPanel.sync();riverPanel.sync();boundaryPanel.sync();segmentPanel.sync();collectionPanel.sync();spawnPanel.sync();hudPanel.sync();rigidPropertyPanel.sync();npcPatrolPanel?.sync();sessionMenuPanel?.sync();publicationPanel?.sync();localLightPanel.sync();publishWorkspace()
  }
  // Every async operation enters the same edit interlock before its first
  // await. Cancel a live preview, hide the gizmo and restore it only when the
  // operation ends and the current document is again eligible.
  function setBusy(value) {
    busy = value
    if (busy) view.cancelTransform()
    syncTransform()
    if (busy) navigation.invalidate()
    if(editor&&busy&&posePreview.blocked)endPosePreview(true)
  }
  function inspect() {
    if(!editor){
      voxelPlayReady=false
      if(doc.voxelTerrain&&view.voxelPreview)try{view.voxelPreview.resolveSpawn(doc.playerSpawn);voxelPlayReady=true}catch{}
      return
    }
    $('selection').replaceChildren(new Option('Nenhum objeto', ''))
    for (const e of doc.entities) $('selection').add(new Option((e.kind==='vegetation'?vegetationCatalogue[e.asset].label:kinds[e.kind]) + ' #' + e.id, e.id))
    const entity = doc.entities.find((e) => e.id === selected)
    if (!entity){selected=undefined;group.clear()}
    for(const id of group)if(!doc.entities.some(e=>e.id===id))group.delete(id)
    $('selection').value = selected ?? ''
    $('transform').disabled = !entity
    for (const key of transforms) {
      if (key === 'solid' || key === 'dynamic') $(key).checked = !!entity?.[key]
      else $(key).value = entity?.[key] ?? ''
    }
    $('mannequin').value = doc.model ?? studioSpec.character.model
    $('movement-profile').value=doc.movementProfile??defaultMovementProfile
    score.sync(doc,revision)
    cast.sync(entity,doc,revision)
    land.sync(entity,doc)
    story.sync(edits.document,revision)
    $('actor-fields').hidden = entity?.kind !== 'actor'
    if (entity?.kind === 'actor') {
      $('actor-model').value = entity.model ?? (entity.id % 2 ? 'man' : 'woman')
      $('actor-action').value = entity.action ?? 'idle'
      $('actor-outfit').value = actorOutfit(entity)
    }
    $('yaw').disabled = entity?.kind === 'platform'
    $('solid').disabled=entity?.kind==='vegetation'
    $('vegetation-info').hidden=entity?.kind!=='vegetation'
    $('dynamic-field').hidden = entity?.kind !== 'block'
    $('dynamic').disabled = entity?.kind !== 'block'
    $('wind-field').hidden=entity?.kind!=='glb'
    $('wind').disabled=entity?.kind!=='glb'
    $('wind').checked=!!entity?.wind
    $('wind-status').hidden=!entity?.wind||entity.kind!=='glb'
    if(entity?.kind==='vegetation')$('vegetation-info').textContent=entity.solid?'Tronco físico · raio ajustado à escala':'Decoração sem colisão · vento e detalhe automáticos.'
    const weighted=view.vegetationMeshes(entity?.id)
    $('wind-status').textContent=weighted?weighted+' malha(s) com peso de vento.':'Sem pesos _BEND válidos: modelo permanece estático.'
    $('undo').disabled = !edits.canUndo
    $('redo').disabled = !edits.canRedo
    $('world-size').value=String(doc.worldSize??64)
    $('transition-preview').disabled=doc.sceneSegments!==undefined||isSectorWorld(doc)||doc.terrainProfile!==undefined||doc.voxelTerrain!==undefined
    $('transition-checkpoint').disabled=!!doc.campaign
    $('transition-checkpoint').parentElement.title=doc.campaign?'A campanha começa uma nova visita no Studio. A partida completa é retomada no jogo publicado.':''
    $('world-size').disabled=$('relief').disabled=$('seed').disabled=doc.terrainProfile!==undefined||doc.voxelTerrain!==undefined
    for(const button of document.querySelectorAll('[data-add]'))button.disabled=!!doc.voxelTerrain
    $('add-vegetation').disabled=$('import').disabled=!!doc.voxelTerrain
    voxelPlayReady=false
    if(doc.voxelTerrain&&view.voxelPreview)try{view.voxelPreview.resolveSpawn(doc.playerSpawn);voxelPlayReady=true}catch{}
    $('play').disabled=$('publish').disabled=!!doc.voxelTerrain&&!voxelPlayReady
    for(const key of ['x','z']){$('water-'+key).min=String(8-worldExtent(doc));$('water-'+key).max=String(worldExtent(doc)-8)}
    for(const key of ['x','z']){$(key).min=String(-terrainEntityLimit(doc,entity));$(key).max=String(terrainEntityLimit(doc,entity))}
    $('relief').value = doc.relief
    $('seed').value = doc.seed
    $('amplitude').value = doc.amplitude
    $('amplitude').disabled = doc.terrainProfile!==undefined||doc.voxelTerrain!==undefined||doc.relief === 'flat'
    const environment=environmentValues(doc)
    $('env-mode').value=environment.mode
    $('env-mode').disabled=$('env-surface').disabled=!!doc.voxelTerrain
    $('env-fields').disabled=environment.mode==='lab'
    $('env-weather').value=environment.weather
    $('env-hour').value=environment.hour
    $('env-ground').value='#'+environment.ground.toString(16).padStart(6,'0')
    $('env-hdr').checked=environment.hdr
    $('env-materialResponse').checked=environment.materialResponse===true
    $('env-surface').value=environment.surface
    $('env-surfaceFinish').value=environment.surfaceFinish
    $('env-surfaceScale').value=environment.surfaceScale
    $('env-surfaceBump').value=environment.surfaceBump
    $('env-surfaceFinish').disabled=!['forest','rocky'].includes(environment.surface)
    $('env-surfaceScale').disabled=$('env-surfaceBump').disabled=environment.surface==='plain'
    $('water-enabled').checked=!!doc.water
    $('water-enabled').disabled=!!doc.terrainProfile?.valley||!!doc.voxelTerrain
    $('water-fields').disabled=!doc.water
    for(const key of Object.keys(defaultBasin))$('water-'+key).value=(doc.water??defaultBasin)[key]
    view.select(selected)
    project?.sync()
    if(view.vfx&&document.getElementById('fx-panel').open)view.vfx.panel.refresh()
    navigation.sync()
    operationsPanel?.refresh()
    audioPanel?.sync();audioStatus()
    syncTransform()
  }
  function metrics() {
    const { hits, contacts, lastHit } = sim.stats
    if(!editor)return
    ecologyPanel?.metrics()
    $('metrics').textContent =
      doc.entities.length +
      ' objetos · ' +
      Math.round(fps) +
      ' FPS · ' +
      sim.shots.length +
      ' em voo · ' +
      hits +
      '/' +
      fired +
      ' impactos · ' +
      contacts +
      ' contatos' +
      (lastHit ? ' · Último impacto em ' + lastHit : '')
    publishWorkspace()
  }
  function setRunning(run) {
    if(run&&doc?.voxelTerrain&&!player.body)throw Error('Inicie Jogar para explorar o terreno volumétrico.')
    if(run&&doc?.riverCrossing&&!view.riverActive)throw Error('Travessia física e visual indisponível.')
    running = run
    if(!run)actions?.cancel()
    player.setRunning(run)
    audio.suspend(!run)
    accumulator = 0
    if(!editor)return
    $('run').textContent = running ? 'Pausar' : 'Executar'
    $('step').disabled = running||posePreview.blocked||!!doc?.voxelTerrain
    $('run').disabled=posePreview.blocked||!!doc?.voxelTerrain
    $('kick').disabled=posePreview.blocked||!!doc?.voxelTerrain
    $('fire').disabled=posePreview.blocked||!!doc?.voxelTerrain
    syncTransform()
  }
  let warnings=[]
  function refresh(rebuild = true,scene,saved) {
    if(editor&&posePreview.blocked)endPosePreview(true)
    view.cancelTransform()
    if (player.body) leavePlayer()
    view.vfx?.stop()
    navigation.invalidate()
    doc = scene??(editor?edits.document:publishedDocument)
    authoredHud.setDocument(doc.hud)
    ecosystemSave=!editor&&doc.ecology&&!doc.campaign&&!trip?livingSession(doc):null
    const previous=saved??ecosystemSave?.initial
    let terrain
    try{terrain=makeWorld(doc,previous?.ecology,previous,{assets,collection:journey?.document})}
    catch(error){
      if(!ecosystemSave||!previous)throw error
      ecosystemSave.reject()
      terrain=makeWorld(doc,null,null,{assets})
    }
    field = terrain.field
    climate=terrain.climate=studioSurfaceWeather(terrain.climate,doc.environment?.materialResponse)
    sim?.releaseSectorBodies?.()
    view.releaseTerrain()
    sim?.dispose?.()
    sim = simulate(doc, terrain, assets,saved)
    if(editor&&!scene){
      try{warnings=authorPorts.approachWarnings(doc,sim,field)}
      catch{warnings=[{label:'Verificação física indisponível'}]}
    }
    time = saved?.time??0;fired = 0
    setRunning(false)
    if(audioPanel)audioPanel.invalidate();else audio.stop()
    if (rebuild||doc.ecology||isSectorWorld(doc)||doc.riverCrossing||doc.voxelTerrain) view.rebuild(doc, terrain,sim)
    else view.resetEnvironment(terrain)
    view.resetPlayback()
    if(!scene||!editor)inspect()
    metrics()
  }
  function applyVoxelEdit(request){
    const native=view.voxelPreview
    if(!native)throw Error('Monte a prévia volumétrica primeiro.')
    const result=commitVoxelAuthorEdit({document:()=>edits.document,edit:fn=>edits.edit(fn),nativeEdit:r=>native.editAuthor(r),restore:()=>refresh(),canEdit:editAllowed},request)
    if(result?.status==='committed'){doc=edits.document;revision++;if(doc.ecology)refresh();else{inspect();metrics()}status('Volume autorado editado; desfazer restaura a revisão anterior.')}
    return result
  }
  const change = editor ? (fn, id = selected) => {
    if(editor&&posePreview.blocked)endPosePreview(true)
    if (transforming) throw Error('Conclua ou cancele a transformação primeiro.')
    edits.edit(draft=>{
      fn(draft)
      requireOperationModelBindings(draft,operationAssets)
      if(draft.studioRecipes&&draft.entities.some(e=>e.kind==='glb')){
        validate(draft,assets)
        checkModels(draft,id=>assets.get(id)?.model)
      }
    })
    revision++
    if(selected!==id)group.clear()
    selected = id
    refresh()
    status('Mundo editado. Simulação pronta para repetir o teste.')
  }:undefined
  function transformSelection(id,next){
    change(world=>{
      const anchor=world.entities.find(e=>e.id===id)
      for(const member of world.entities)if(group.has(member.id))
        Object.assign(member,authorPorts.groupTransform(anchor,next,member))
      Object.assign(anchor,next)
    },id)
  }
  function select(id,extend=false) {
    if(!extend||!id)group.clear()
    else if(selected===id){
      id=[...group].at(-1)
      group.delete(id)
    }else if(group.has(id)){
      group.delete(id)
      id=selected
    }else if(selected)group.add(selected)
    if(posePreview.blocked&&id!==selected)endPosePreview(true)
    selected = id
    inspect()
  }
  function place(kind, x, z, asset, yaw=0, scale=1) {
    if(kind==='player'){
      change(d=>authorPorts.landscape(d,'spawn',{at:{x,z}}),null)
      status('Entrada do jogador definida. Use Jogador para ajustar corpo e movimento.')
      return
    }
    const role=Object.hasOwn(authorPorts.roles,kind)?kind:null
    if(role)kind='actor'
    const used = new Set(doc.entities.map((e) => e.id))
    let id = 1
    while (used.has(id)) id++
    change(
      (world) => {
        world.entities.push({
          id,
          kind,
          x,
          y: 0,
          z,
          yaw,
          scale,
          solid: kind!=='vegetation',
          ...(asset ? { asset } : {}),
        })
        if(role)authorPorts.characterPreset(world,world.entities.at(-1),role)
      },
      id,
    )
  }
  function groundPoint(event){
    const point=view.pick(event,'ground')
    if(!point)return
    const snap=v=>Math.max(4-worldExtent(doc),Math.min(worldExtent(doc)-4,$('gizmo-snap').checked?Math.round(4*v)/4:Math.round(1000*v)/1000))
    return {x:snap(point.x),z:snap(point.z)}
  }
  async function drop(type,clientX,clientY){
    if(!editAllowed()||doc.voxelTerrain)return false
    const point=groundPoint({clientX,clientY})
    if(!point){status('Solte o objeto sobre o terreno.',true);return false}
    const species=Object.hasOwn(vegetationCatalogue,type)
    setBusy(true)
    try{
      if(species)await view.prepareVegetation()
      if(type==='actor'||Object.hasOwn(authorPorts.roles,type))await view.prepareActor()
      if(!active)return false
      place(species?'vegetation':type,point.x,point.z,species?type:undefined)
      return true
    }catch(error){status(error.message,true);return false}
    finally{setBusy(false)}
  }
  function showPlacement(point){
    if(!pending?.type)return
    pending.at=point
    view.tools.preview(pending.type,point,pending.yaw,pending.scale)
    canvas.style.cursor=point?'crosshair':'not-allowed'
  }
  function confirmPlacement(){
    if(!pending?.type||!pending.at||busy||running||player.body||!active)return
    const {kind,asset,yaw,scale,at:{x,z}}=pending
    place(kind,x,z,asset,yaw,scale)
    pending=undefined
    syncTransform()
  }
  async function armPlacement(kind, asset, at) {
    if(doc?.voxelTerrain){status('Objetos volumétricos ainda indisponíveis.',true);return}
    if (busy) return
    setBusy(true)
    try {
      if (kind==='player'||kind === 'actor'||Object.hasOwn(authorPorts.roles,kind)) await view.prepareActor()
      if(kind==='vegetation')await view.prepareVegetation()
      if(!active||player.body)return
      pending={kind,asset,type:asset??kind,anchored:!!at,yaw:0,scale:1}
      showPlacement(at)
      syncTransform()
      status('Clique no terreno para inserir ' + (kind==='player'?'o jogador':kinds[kind]??authorPorts.roles[kind]).toLowerCase() + '. Esc cancela.')
    } catch (error) {
      status(error.message, true)
    } finally {
      setBusy(false)
    }
  }
  function fire() {
    if(doc?.voxelTerrain)return
    if(editor&&posePreview.blocked)return
    const speed = editor?$('speed').valueAsNumber:55
    if (!(speed >= 1 && speed <= 250)) throw Error('A velocidade precisa estar entre 1 e 250 m/s.')
    const { point, direction } = view.aim()
    sim.fire(point, direction, speed, editor?Number($('arc').value):0)
    fired++
    setRunning(true)
    metrics()
  }
  let lastEcologyDay=0,ecoHint='',hintUntil=0
  if(!editor)window.addEventListener('pagehide',()=>{if(ecosystemSave&&player.body)ecosystemSave.save(field.ecology,climate)})
  function presentEcologyContact(action,changed){
    const take=action==='take'
    let saved=true
    if(changed){
      // Only a committed physical ecology mutation retires the old route;
      // the climate scheduler's moisture/tint revisions do not.
      if(doc.navigation){navigation.invalidate();void navigation.calculate()}
      if(ecosystemSave)saved=ecosystemSave.save(field.ecology,climate)
    }
    ecoHint=take?(changed?'Pedra recolhida':'Aproxime-se de uma pedra sem obstáculos'):(changed?'Pedra depositada':'Recolha uma pedra e procure espaço livre')
    if(changed&&!saved)ecoHint+=' · alteração ainda não salva'
    hintUntil=time+3
  }
  function step() {
    if(doc?.voxelTerrain&&!player.body)throw Error('Inicie Jogar para explorar o terreno volumétrico.')
    if(editor&&posePreview.blocked)return
    const next=time+dt
    climate?.advance(next)
    if(field.ecology?.step(climate?.sampleAt)&&ecosystemSave&&field.ecology.day!==lastEcologyDay){
      lastEcologyDay=field.ecology.day
      ecosystemSave.save(field.ecology,climate)
    }
    view.prepareSectors(sim,player.body)
    player.step(dt, sim, field, (field.shallowWater||field.riverWater)?{time:next,swell:climate.state.swell}:undefined)
    if(transition&&player.body)transition.update(player.body.z,player.body)
    storm?.step(player.body,climate?.state.storm??0)
    agents?.step(player.body)
    patrols?.step(player.body,id=>combat?.defeated(id)||trip?.dormant(id))
    if(player.body)combat?.step(player.body,agents?.intents,sim,field,patrols,trip?.dormant)
    if(trip&&combat?.health('player')===0){
      const visit=trip
      setRunning(false)
      queueMicrotask(()=>{
        if(visit!==trip)return
        leavePlayer()
        if(editor)status('Fim da partida · vida esgotada.')
        else showPublishedMenu(true,'Vida esgotada. Jogue novamente para retomar a partida salva.')
      })
      return
    }
    actions?.step()
    // The outer host already advances one fixed step at a time during
    // catch-up. Pass that same weather/phase, never one sample per frame.
    if(sim.rigidFluidEnabled)sim.step(dt,{time:next,swell:climate?climate.state.swell:1})
    else sim.step(dt)
    if(trip&&player.body&&!crossing&&!travelTo){
      const chapter=trip.id
      travelTo=trip.step(player.body,combat,player.interaction?.operations,transition,field,sim.interactionPosition)
      if(!editor&&trip.id!==chapter)savePending=true
      if(travelTo)queueMicrotask(()=>{const id=travelTo;travelTo=undefined;if(id)void travel(id)})
    }
    for(const fact of sim.drainAudioFacts())audio.accepted(fact)
    time=next
    if(savePending)saveGame(true)
    if(player.body&&navigation.ready&&time>=nextNavObservation){
      nextNavObservation=time+.125
      navigation.observe()
    }
  }
  function tick(now) {
    if(editor&&$('panel').hasAttribute('data-adventure')){last=now;frame=requestAnimationFrame(tick);return}
    const wall = (now - (last ?? now)) / 1000
    const elapsed = Math.min(0.1,wall)
    view.vfx?.elapsed(elapsed)
    last = now
    if(wall>0){
      frameTime+=wall;frameCount++
      if(frameTime>=1){fps=frameCount/frameTime;frameTime=frameCount=0}
    }
    let finishAfterDraw=false
    if(editor&&posePreview.blocked){
      accumulator=0
      const sample=posePreview.frame(now,{visible:!document.hidden})
      if(sample){
        const delta=view.samplePosePreview(previewPoseProgress(sample.elapsed)),output=$('pose-status')
        if(posePreview.takeMarker('event'))previewMarkers++
        output.value=previewMarkers?'Marcador da ação atingido · prévia sem execução':'Prévia da pose'
        Object.assign(output.dataset,{state:'active',progress:String(sample.progress),markers:String(previewMarkers),tick:String(Math.round(time/dt)),poseDelta:String(delta)})
        finishAfterDraw=sample.done
      }
    }else if (running) {
      accumulator += elapsed
      let next
      while ((next = consumeFixedStep(accumulator)) !== null) {
        accumulator = next
        step()
      }
    }
    if (now >= metricAt) {
      metrics()
      if (player.body) {
        const { x, y, z } = player.body
        $('player-position').value =
          'X ' + x.toFixed(2) + ' · Altura ' + y.toFixed(2) + ' · Z ' + z.toFixed(2) + (view.sectorTerrain?' · '+view.sectorTerrain.stats.render+' setores residentes'+(sim.sectorBodies?' · '+sim.sectorBodies.active+' corpos ativos / '+sim.sectorBodies.suspended+' suspensos':''):'')
      }
      if(transition&&player.body){
        const diagnostic=typeof __TEST__!=='undefined'&&__TEST__,state=transition.state(diagnostic),output=$('player-transition')
        output.value=state.failed?'Prévia interrompida · Mundo restaurado':'Segmento '+(state.current==='negative'?'Norte':state.current==='positive'?'Sul':state.current?.startsWith('segment-')?Number(state.current.slice(8))+1:'Preparando')+' · '+state.active.length+' ativos · '+state.shared+' compartilhados · '+state.visited+' visitas'+(state.checkpointStatus?' · Checkpoint '+({ok:'salvo',missing:'novo',blocked:'bloqueado',corrupt:'ilegível',unsupported:'incompatível',unavailable:'indisponível',conflict:'conflito',invalid:'inválido'}[state.checkpointStatus]??state.checkpointStatus):'')
        // Read-only resource identity and existing render membership, not
        // expected positions or a mock transition counter.
        if(diagnostic)output.dataset.state=JSON.stringify(state)
      }
      audioStatus()
      metricAt = now + 250
    }
    if(player.body){
      const {mode,dashCount,lastDash}=player.stats,body=player.body,output=$('player-motion')
      const names={idle:'Parado',walk:'Andando',run:'Correndo',dash:'Esquivando',air:'No ar'}
      const waterDepth=(field.shallowWater??field.riverWater)?.submerged(body,time,climate.state.swell)??0
      output.value=names[mode]+' · '+body.moving.toFixed(1)+' m/s'+(waterDepth>.01?(field.riverWater?' · Rio':' · Água rasa'):'')
      if(field.ecology){
        const env=field.ecology
        output.value+=' · Dia '+env.day+' · '+env.carried+' na mochila · '+
          (ecosystemSave&&!['ok','missing'].includes(ecosystemSave.status)?'Progresso local indisponível':time<hintUntil?ecoHint:'H recolher pedra · J depositar')
        Object.assign(output.dataset,{day:env.day,carried:env.carried,removed:env.removed,ecoSave:ecosystemSave?.status??'session'})
      }
      output.dataset.waterDepth=String(waterDepth)
      // Diagnostics are measured native capsule state, not desired velocity.
      Object.assign(output.dataset,{mode,speed:String(body.moving),tick:String(Math.round(time/dt)),x:String(body.x),z:String(body.z),grounded:String(!!body.grounded),groundHeight:String(field.height(body.x,body.z)),feetHeight:String(field.height(body.x,body.z)+body.y),dashCount:String(dashCount),dashX:String(lastDash?.x??0),dashZ:String(lastDash?.z??0),dashSteps:String(lastDash?.steps??0)})
      const interaction=player.interaction, hint=$('player-interaction')
      // Clean publication retains native interaction intent/acceptance; only
      // the raw internal entity ID is omitted from player-facing text.
      const diagnosticIds=publicationPolicy?.allows('diagnostics')!==false
      cuePlayer.update(doc.sequence,time,running)
      paintJourney()
      authoredHud.update({body,operations:interaction?.operations})
      // Voxel exploration has no interaction host; clean publication suppresses IDs.
      writeStudioInteractionHint(hint,interaction,updateOperations,operationActionLabels,diagnosticIds)
      if(!diagnosticIds&&field.ecology&&!interaction?.active&&interaction?.target==null){
        const prompt=time<hintUntil?ecoHint:field.ecology.carried?'J · Depositar pedra':'H · Recolher pedra próxima'
        hint.value='Dia '+field.ecology.day+' · '+(ecosystemSave&&!['ok','missing'].includes(ecosystemSave.status)?'Progresso local indisponível':prompt)
      }
    }
    // The opaque story map covers the inert viewport. Do not submit a
    // hidden world pass while editing the campaign on software GL.
    if(!editor||(!canvas.inert&&!ecologyPanel.coversWorld)||player.body||running)
      view.draw(sim, time, player.body,player.cameraImpact,player.hardware,player.cameraSupport,player.boundary)
    if(editor)story.project(canvas,player.body?null:view)
    audio.update(view.audioListener(),time)
    const sectors=view.sectorTerrain
    if(sectors){const st=sectors.stats,bodies=sim.sectorBodies;$('world-sectors').value=`${st.render} setores visuais · ${st.physics} colisores de terreno · ${sectors.backlog} pendentes`+(bodies?` · ${bodies.active} corpos ativos / ${bodies.suspended} suspensos`:'');if(sectors.failed)status(sectors.failed.error.message,true)}else $('world-sectors').value=doc.terrainProfile!==undefined?('Perfil autorado · '+terrainDocumentBounds(doc).width+' m físicos · '+worldExtent(doc)*2+' m jogáveis · '+(view.riverActive?'rio e ponte ativos':'terreno sem ponte/água de vale')):''
    const riverState=view.riverDiagnostics();const riverOutput=$('river-crossing-runtime');riverOutput.hidden=!doc.riverCrossing;riverOutput.value=riverState?`Rio + ponte nativos · ${riverState.depthVertices} vértices de água · corrente ${riverState.current.join(', ')} m/s · reflexo ${riverState.reflection?'ativo':'fora da vista'}`:doc.riverCrossing?'Travessia não ativada.':'';if(riverState)Object.assign(riverOutput.dataset,Object.fromEntries(Object.entries(riverState).map(([k,v])=>[k,String(v)])));else for(const k of Object.keys(riverOutput.dataset))delete riverOutput.dataset[k]
    if(finishAfterDraw)endPosePreview(false)
    if(player.body&&doc.studioRecipes){
      const stats=view.presentationStats(),a=actions?.inspect()
      const output=$('performance')
      output.hidden=false
      const text=(combat?combat.status+' · ':'')+stats.gestures+(stats.gestures===1?' gesto':' gestos')+' · '+stats.effects+' VFX · '+
        stats.particles+' partículas · '+(stats.faces?stats.faces+(stats.faces===1?' expressão · ':' expressões · '):'')+stats.materials+(stats.materials===1?' material':' materiais')+
        (stats.flights?' · VFX em voo '+stats.flights:'')+
        (stats.drops?' · '+stats.drops+' descartes':'')+
        (storm?.status?' · '+storm.status:'')+
        (agents?' · '+agents.describe():'')+(patrols?' · '+patrols.describe():'')+
        (stats.missing?' · '+stats.missing+' vínculos ausentes':'')+
        (a?' · Q carregar / F ferramenta · '+a.phase+' · saldo '+a.resource+' · '+a.speed+' m/s · recarga '+a.remaining:'')+
        (a?.target?' · alvo #'+a.target.id+' · '+a.target.attribute+' '+a.target.current+' '+a.target.unit:a?.targetUnavailable?' · alvo #'+a.targetUnavailable+' indisponível':'')
      if(output.value!==text)output.value=text
    }else if(player.body&&patrols){
      const output=$('performance');output.hidden=false
      const text='Patrulhas · '+patrols.describe();if(output.value!==text)output.value=text
    }
    frame = requestAnimationFrame(tick)
  }
  function takeHistory(key) {
    if(!active||busy||player.body||posePreview.blocked)return
    view.cancelTransform()
    const available = key === 'undo' ? edits.canUndo : edits.canRedo
    if (!available) return
    pending = undefined
    group.clear()
    edits[key]()
    revision++
    refresh()
    status(key === 'undo' ? 'Edição desfeita.' : 'Edição refeita.')
  }
  if(editor){
  for (const button of document.querySelectorAll('[data-add]'))
    button.onclick = () => armPlacement(button.dataset.add)
  for(const [id,entry] of Object.entries(vegetationCatalogue))$('vegetation-species').add(new Option(entry.label,id))
  $('add-vegetation').onclick=()=>armPlacement('vegetation',$('vegetation-species').value)
  const labels = { idle: 'Repouso', talk: 'Conversar', interact: 'Interagir', pickup: 'Pegar',
    push: 'Empurrar', 'sit-idle': 'Sentar', dance: 'Dançar' }
  for (const key of actorSpec.actions) $('actor-action').add(new Option(labels[key], key))
  for(const key of actorSpec.actions)$('preview-action').add(new Option(labels[key],key))
  $('preview-action').value='interact'
  }
  function startPosePreview(){
    if(busy||player.body||pending||transforming)return
    const id=selected,action=$('preview-action').value
    if(!view.startPosePreview(id,action))return
    previewWasRunning=running;previewMarkers=0;view.cancelTransform()
    posePreview.enqueue(Object.freeze({id,action}));posePreview.begin(performance.now());posePreview.takeMarker('pose')
    setRunning(false);$('pose-preview').textContent='Cancelar prévia'
    $('pose-status').value='Prévia da pose';Object.assign($('pose-status').dataset,{state:'active',progress:'0',markers:'0',tick:String(Math.round(time/dt)),poseDelta:'0',restoreError:''})
  }
  function endPosePreview(cancelled){
    if(!posePreview.blocked)return
    if(cancelled)posePreview.cancel()
    else {posePreview.takeMarker('restore');posePreview.complete()}
    const error=view.endPosePreview();$('pose-preview').textContent='Prévia cinematográfica'
    const output=$('pose-status');output.value=cancelled?'Prévia cancelada.':'Prévia concluída; documento inalterado.'
    Object.assign(output.dataset,{state:cancelled?'cancelled':'done',tick:String(Math.round(time/dt)),restoreError:String(error)})
    setRunning(previewWasRunning)
  }
  if(editor){$('pose-preview').onclick=()=>safely(()=>posePreview.blocked?endPosePreview(true):startPosePreview());window.addEventListener('keyup',e=>previewHeld.release(e.code))}
  window.addEventListener('blur',()=>{audio.suspend(true);if(editor){if(active&&posePreview.blocked)endPosePreview(true);previewHeld.clear()}})
  window.addEventListener('focus',()=>{if(active&&running&&!document.hidden)audio.suspend(false)})
  document.addEventListener('visibilitychange',()=>{if(document.hidden)audio.suspend(true);else if(active&&running)audio.suspend(false);if(editor&&document.hidden&&posePreview.blocked){endPosePreview(true);previewHeld.clear()}})
  let remove,resetSimulation
  if(editor){
  for(const [id,label] of Object.entries(studioActorOutfits))$('actor-outfit').add(new Option(label,id))
  for (const key of ['model', 'action', 'outfit']) {
    const input = $('actor-' + key)
    input.onchange = () => safely(() => change(world => {
      world.entities.find(e => e.id === selected)[key] = input.value
    }))
  }
  $('mannequin').onchange = () => safely(() => change(world => { world.model = $('mannequin').value }))
  $('movement-profile').onchange=()=>safely(()=>change(world=>{world.movementProfile=$('movement-profile').value}))
  $('world-size').onchange=()=>{safely(()=>change(world=>{if(world.terrainProfile!==undefined)throw Error('Restaure o terreno legado primeiro.');if($('world-size').value==='256')world.worldSize=256;else delete world.worldSize}));inspect()}
  for (const key of ['relief', 'seed', 'amplitude'])
    $(key).onchange = () =>
      safely(() =>
        change((world) => {
          if(world.terrainProfile!==undefined)throw Error('Restaure o terreno legado primeiro.')
          world[key] = key === 'relief' ? $(key).value : $(key).valueAsNumber
        }),
      )
  for(const key of ['mode','weather','hour','ground','hdr','materialResponse','surface','surfaceFinish','surfaceScale','surfaceBump']){
    const element=$('env-'+key)
    element.onchange=async()=>{
      if(busy){inspect();return}
      const before=doc, value=['hour','surfaceScale','surfaceBump'].includes(key)?element.valueAsNumber:
        key==='ground'?parseInt(element.value.slice(1),16):['hdr','materialResponse'].includes(key)?element.checked:element.value
      const environment={...environmentValues(doc),[key]:value}
      try{
        if(['forest','rocky'].includes(environment.surface)){setBusy(true);try{await view.prepareTerrain()}finally{setBusy(false)}}
        if(doc!==before){inspect();return}
        safely(()=>change(world=>{world.environment=environment}))
      }catch(error){inspect();status(error.message,true)}
    }
  }
  $('water-enabled').onchange=()=>safely(()=>change(world=>{
    if($('water-enabled').checked)world.water={...defaultBasin}
    else delete world.water
  }))
  for(const key of Object.keys(defaultBasin))$('water-'+key).onchange=()=>safely(()=>change(world=>{
    if(world.water)world.water[key]=$('water-'+key).valueAsNumber
  }))
  for (const key of transforms)
    $(key).onchange = () =>
      safely(() =>
        change((world) => {
          world.entities.find((e) => e.id === selected)[key] =
            (key === 'solid' || key === 'dynamic') ? $(key).checked : $(key).valueAsNumber
        }),
      )
  $('wind').onchange=()=>safely(()=>change(world=>{const entity=world.entities.find(e=>e.id===selected);if(entity?.kind==='glb')entity.wind=$('wind').checked}))
  for (const key of ['undo', 'redo']) $(key).onclick = () => takeHistory(key)

  $('gizmo-mode').onchange = () => { view.cancelTransform(); syncTransform() }
  $('gizmo-snap').onchange = () => { view.cancelTransform(); syncTransform() }
  $('selection').onchange = () => select(Number($('selection').value) || undefined)
  $('selection').ondblclick = () => view.focus(selected)
  remove = () => safely(() => {
    if (selected != null)
      change((world) => {
        const ids=new Set([...group,selected])
        for(const actor of world.entities)if(ids.has(actor.id)&&actor.character)authorPorts.releaseCharacter(world,actor.id)
        world.entities=world.entities.filter(e=>!ids.has(e.id))
      })
    pending = undefined
    syncTransform()
  })
  $('remove').onclick = remove
  $('move').onclick = () => {
    if(editor&&posePreview.blocked)return
    pending = { move: selected }
    syncTransform()
    status('Clique no terreno para mover o objeto. Esc cancela.')
  }
  $('run').onclick = () => {if(!posePreview.blocked)safely(()=>setRunning(!running))}
  $('step').onclick = () => {
    if(editor&&posePreview.blocked)return
    safely(()=>{step();syncTransform();metrics()})
  }
  resetSimulation=() => {
    refresh(false)
    status('Simulação reiniciada.')
  }
  $('reset').onclick=resetSimulation
  $('fire').onclick = () => safely(fire)
  $('kick').onclick = () =>
    safely(() => {
      if(editor&&posePreview.blocked)return
      sim.impulse(selected)
      setRunning(true)
    })
  if(editor){
    canvas.addEventListener('pointermove',e=>{
      if(pending?.type&&!pending.anchored&&active&&!busy&&!player.body&&!running&&!e.buttons)showPlacement(groundPoint(e))
    })
    canvas.addEventListener('pointerleave',()=>{if(pending?.type)canvas.style.cursor=''})
  }
  canvas.addEventListener('pointerdown', (event) => {
    if (player.body || posePreview.blocked || view.transformGesture()) { pointer = null; return }
    pointer = event.button === 0 ? { x: event.clientX, y: event.clientY } : null
  })
  canvas.addEventListener('pointercancel', () => (pointer = null))
  canvas.addEventListener('pointerup', (event) =>
    safely(() => {
      if (player.body || posePreview.blocked || view.transformGesture()) { pointer = null; return }
      const click = pointer && Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) < 5
      pointer = null
      if (!click || event.button !== 0) return
      if (!pending) return select(view.pick(event, 'object'),event.shiftKey)
      if(pending.type){showPlacement(groundPoint(event));return confirmPlacement()}
      const point=groundPoint(event)
      if(!point)return
      const {x,z}=point
      if(pending.point){
        pending.point({x,z})
        status('Saída marcada. Aplique a missão para guardar.')
      }else if(pending.tool){
        const {tool,options}=pending
        if(tool==='path'&&!options.from){
          options.from={x,z};status('Clique no fim da trilha. Esc cancela.');return
        }
        pending=undefined
        change(d=>authorPorts.landscape(d,tool,{...options,at:{x,z}}))
      }else if (pending.move != null) {
        const id = pending.move
        const found = doc.entities.find((e) => e.id === id)
        if(found)transformSelection(id,{...found,x,z})
      } else place(pending.kind, x, z, pending.asset)
      pending = undefined
      syncTransform()
    }),
  )
  canvas.addEventListener('dblclick', () => {
    if (!player.body) view.focus(selected)
  })
  const toggleMenu = () => {
    $('tools').hidden = !$('tools').hidden
    $('menu').setAttribute('aria-expanded', String(!$('tools').hidden))
  }
  $('menu').onclick = toggleMenu
  window.addEventListener('keydown', (event) => {
    if(authoredSessionMenu?.visible)return
    if(active&&posePreview.blocked){previewHeld.hold(event.code);if(event.code==='Escape')endPosePreview(true);event.preventDefault();return}
    if(active&&previewHeld.held(event.code)){event.preventDefault();return}
    if (
      !active ||
      busy ||
      player.body ||
      event.defaultPrevented ||
      event.repeat ||
      event.target.matches('input, select, textarea')
    )
      return
    const key = event.key.toLowerCase()
    if ((event.ctrlKey || event.metaKey) && key === 'z') {
      event.preventDefault()
      takeHistory(event.shiftKey ? 'redo' : 'undo')
      return
    }
    if (key === 'escape') {
      if (view.cancelTransform()) return
      pending = undefined
      syncTransform()
      status('Posicionamento cancelado.')
    }
    if (transforming) return
    if (['w','e','r'].includes(key) && !event.ctrlKey && !event.metaKey && !event.altKey) {
      $('gizmo-mode').value = { w:'translate', e:'rotate', r:'scale' }[key]
      syncTransform()
    }
    if (key === 'm') toggleMenu()
    if (key === 'f') view.focus(selected)
    if (key === 'delete') remove()
    if (key === ' ' && !event.target.matches('button')) {
      event.preventDefault()
      if(doc?.voxelTerrain)return
      setRunning(!running)
    }
  })

  $('open').onclick = () => $('file').click()
  $('import').onclick = () => {if(doc?.voxelTerrain){status('Importação de objetos volumétricos ainda indisponível.',true);return}$('glb').click()}
  $('glb').onchange = async () => {
    const file = $('glb').files[0]
    $('glb').value = ''
    if (!file || busy) return
    if(doc?.voxelTerrain){status('Importação de objetos volumétricos ainda indisponível.',true);return}
    setBusy(true)
    const batch=assetBatch()
    try {
      if (file.size > limit)throw Error('Limite de 12 MiB por GLB.')
      const bytes=new Uint8Array(await file.arrayBuffer())
      const {id:asset}=await batch.admit(bytes)
      commitAssets(batch)
      pending = { kind: 'glb', asset }
      syncTransform()
      status('Clique no terreno para inserir o modelo. Esc cancela.')
    } catch (error) {
      batch.discard()
      status(error.message, true)
    } finally {
      setBusy(false)
    }
  }
  }
  function serializeWorld(publish=false) {
    const doc=edits.document
    requireOperationModelBindings(doc,operationAssets)
    const data=campaignData(doc)
    if(publish)checkCampaign(data)
    const output=publish&&data?campaignWorld(data,data.document.entry):doc
    const used = new Set(doc.entities.filter(e => e.kind === 'glb').map(e => e.asset))
    return JSON.stringify({
      ...validate(output,assets),
      models: Object.fromEntries(Array.from(used, id => [id, encode(assets.get(id).bytes)])),
    })
  }
  const saveWorld = () => safely(() => {
    downloadWorld([serializeWorld()], 'application/json', 'json')
    status('Mundo salvo em JSON.')
  })
  const publishWorld = () => safely(() => {
    if(doc.voxelTerrain&&!voxelPlayReady)throw Error('Exportação volumétrica requer ponto inicial nativo válido.')
    const packageData=JSON.parse(document.getElementById('studio-game-package').textContent)
    downloadWorld([publishedGameHtml({document:serializeWorld(true),style:packageData.style,runtime:packageData.runtime,
      licenses:document.getElementById('studio-dependency-licenses').textContent})], 'text/html;charset=utf-8', 'html')
    status('HTML exportado. Abra o arquivo para jogar offline.')
  })
  if(editor){$('save').onclick=saveWorld;$('publish').onclick=publishWorld}
  async function loadWorld(text) {
    const incoming = new Map(),batch=assetBatch()
    let admitted=false
    try {
    const { models, ...world } = JSON.parse(text)
    validate(world)
    const projectData=campaignData(world)
    if(projectData&&editor)for(const scene of projectData.document.documents)await prepareScene(scene.world)
    if(['forest','rocky'].includes(environmentValues(world).surface))await view.prepareTerrain()
    for (const e of world.entities) {
      if (e.kind !== 'glb' || incoming.has(e.asset)) continue
      const source = models?.[e.asset]
      if (typeof source !== 'string' || source.length > (limit * 4) / 3 + 4)
        throw Error('Modelo GLB ausente ou inválido.')
      const bytes = Uint8Array.from(atob(source), (letter) => letter.charCodeAt(0))
      incoming.set(e.asset, await batch.admit(bytes,e.asset))
    }
    checkModels(world,id=>incoming.get(id)?.model)
    requireOperationModelBindings(world,createOperationAssetResolver(id=>incoming.get(id)))
    const remappedAssets=new Map([...incoming.values()].map(entry=>[entry.id,entry]))
    const remappedOperations=createOperationAssetResolver(id=>remappedAssets.get(id))
    if (world.entities.some((e) => e.kind === 'actor')) await view.prepareActor()
    if (world.ecology||world.entities.some(e=>e.kind==='vegetation'))await view.prepareVegetation()
    for(const e of world.entities)if(e.kind==='glb')e.asset=incoming.get(e.asset).id
    requireOperationModelBindings(world,remappedOperations)
    // A staged GLB is not in the live registry until commit. Validate the
    // exact remapped collider footprint before admitting history or assets.
    validate(world,remappedAssets)
    if(editor)edits.edit((draft) => {
      // Import replaces the entire admitted author document. A growing
      // allowlist of deletions leaks previous-project extension metadata.
      for(const key of Object.keys(draft))delete draft[key]
      // JSON keys are data, not inherited properties or prototype setters.
      for(const key of Object.keys(world))Object.defineProperty(draft,key,{
        value:world[key],writable:true,enumerable:true,configurable:true
      })
    });else publishedDocument=validate(world,remappedAssets)
    commitAssets(batch)
    admitted=true
    revision++
    group.clear()
    pending = selected = undefined
    refresh()
    if(editor&&world.riverCrossing&&world.campaign)view.overlook(field.crossing)
    } catch(error) {
      if(!admitted){
        // Only new staged resources belong to this rejected transaction.
        // Reused models are still owned by the existing history and scene.
        batch.discard()
      }
      throw error
    }
  }
  async function importWorld(file) {
    if (!file || busy) return
    setBusy(true)
    try {
      if (file.size > limit * 4 + 100000)
        throw Error('Arquivo de mundo acima do limite de tamanho.')
      await loadWorld(await file.text())
      status('Mundo carregado.')
    } catch (error) {
      status(error.message, true)
    } finally {
      setBusy(false)
    }
  }

  if(editor){
  $('file').onchange = async () => {
    const file=$('file').files[0];$('file').value=''
    if(file&&!await $('panel').openAdventure?.(file))return importWorld(file)
  }
  $('command').onsubmit = (event) => {
    event.preventDefault()
    safely(() => {
      if(posePreview.blocked)throw Error('Conclua ou cancele a prévia.')
      if (busy) throw Error('Aguarde o carregamento do asset.')
      const [name, ...args] = $('command-line').value.trim().toLowerCase().split(/\s+/)
      const n = args.map(Number)
      switch (name) {
        case '':
        case 'help':
          status(
            'add block|ball|target|platform|actor X Z · remove · flat · hills SEED · run · pause · step · reset · fire · impulse X Z · marker X Z R [carga] · marker-clear',
          )
          break
        case 'add':
          if (
            !Object.hasOwn(kinds, args[0]) ||
            ['glb','vegetation'].includes(args[0]) ||
            args.length !== 3 ||
            !Number.isFinite(n[1]) ||
            !Number.isFinite(n[2])
          )
            throw Error('Use add ball X Z.')
          if (args[0] === 'actor') {
            setBusy(true)
            view
              .prepareActor()
              .then(() => safely(() => place('actor', n[1], n[2])))
              .catch((error) => status(error.message, true))
              .finally(() => {
                setBusy(false)
              })
          } else place(args[0], n[1], n[2])
          break
        case 'remove':
          remove()
          break
        case 'flat':
          change((world) => {
            world.relief = 'flat'
          })
          break
        case 'hills':
          change((world) => {
            if (args.length !== 1) throw Error('Use hills SEED.')
            world.relief = 'hills'
            world.seed = n[0]
          })
          break
        case 'run':
          setRunning(true)
          break
        case 'pause':
          setRunning(false)
          break
        case 'step':
          if (!running) {
            step()
            syncTransform()
            metrics()
          }
          break
        case 'reset':
          $('reset').click()
          break
        case 'fire':
          fire()
          break
        case 'marker': {
          if(![3,4].includes(n.length)||!n.every(Number.isFinite)||Math.abs(n[0])>worldExtent(doc)-4||Math.abs(n[1])>worldExtent(doc)-4||n[2]<.1||n[2]>12||(n[3]!=null&&(n[3]<0||n[3]>1)))
            throw Error('Use marker X Z R [carga 0–1].')
          const [x,z,radius,progress=.5]=n
          view.previewAreaMarker({x,z,radius,color:0x59cdd0},progress)
          status('Prévia visual · círculo projetado · '+Math.round(progress*100)+'% · sem efeito físico.')
          break
        }
        case 'marker-clear':
          view.clearAreaMarker()
          status('Prévia visual removida.')
          break
        case 'impulse':
          if (args.length !== 2 || !n.every((v) => Math.abs(v) <= 100))
            throw Error('Use impulse X Z, com componentes entre -100 e 100.')
          sim.impulse(selected, ...n)
          setRunning(true)
          break
        default:
          throw Error('Comando desconhecido. Digite help.')
      }
      $('command-line').value = ''
    })
  }
  }
  const cancelAction=()=>actions?.cancel()
  window.addEventListener('blur',cancelAction)
  canvas.addEventListener('blur',cancelAction)
  document.addEventListener('visibilitychange',()=>{if(document.hidden)cancelAction()})
  window.addEventListener('keydown',event=>{
    if(!actions||!player.body||!running||event.repeat||event.ctrlKey||event.altKey||event.metaKey||
      !active||document.hidden||!document.hasFocus()||
      (document.activeElement!==canvas&&document.pointerLockElement!==canvas))return
    if(event.code==='KeyQ'||event.code==='KeyF'){
      event.preventDefault()
      actions.start(event.code==='KeyQ'?'cast':'tool')
    }
  })
  window.addEventListener('keyup',event=>{if(event.code==='KeyQ')actions?.release()})
  let startPublished
  if (!editor) {
    await loadWorld(published)
    publicationPolicy=studioPublicationPresentation(doc.publicationProfile)
    if(publicationPolicy){
      // Titles are assigned as literal text, never markup. The published
      // browser tab/header and menu headline may be independently authored.
      const title=publicationPolicy.profile.title
      document.title=title
      document.querySelector('#studio-bar strong').textContent=title
      $('panel').dataset.publicationMode=publicationPolicy.profile.mode
      $('panel').dataset.publicationControls=publicationPolicy.allows('controls')?'show':'hide'
    }
    {
      const profile=doc.sessionMenu??{...defaultStudioSessionMenu,title:publicationPolicy?.profile.title??'Travessia'}
      if(doc.sessionMenu&&!publicationPolicy)document.title=doc.sessionMenu.title
      const start=async()=>{
        canvas.inert=false
        $('status').closest('.studio-bottom').inert=false
        try{
          // Rebuild the published document and read only the matching visit.
          // A first start may already have activated a checkpoint's detached
          // scene before failing. Retry from the complete published project.
          if(publishedStarted||doc!==publishedDocument)refresh()
          await enterPlayer()
          if(!player.body||!running)throw Error($('status').value||$('status').textContent||'Falha ao iniciar o mundo.')
          publishedStarted=true
          $('controls').hidden=false
          return true
        }catch(error){
          canvas.inert=true
          $('status').closest('.studio-bottom').inert=true
          $('controls').hidden=true
          throw error
        }
      }
      authoredSessionMenu=publishedSessionMenu($('authored-session-menu'),{profile,start})
      startPublished=doc.sessionMenu?()=>showPublishedMenu(false):async()=>{try{await start()}catch(error){status(error.message,true);showPublishedMenu(false,error.message)}}
    }
  } else {
    refresh()
    status('Plano de 64 × 64 m. Abra o catálogo ou escolha um terreno.')
  }
  if(editor){
    const root=document.createElement('div')
    root.id='lab-recipes'
    $('tools').append(root)
    const body=async item=>{
      if(editAllowed())$('panel').workspaceRoutes.body(item)
      else status('Pare a simulação antes de abrir Corpo inteiro.',true)
    }
    const hands=Object.freeze({
      open(item){$('panel').workspaceRoutes.hands(structuredClone(item))},
      save(key,data){
        if(active||busy||player.body||transforming||pending)throw Error('Conclua a edição da cena.')
        change(d=>saveRecipe(d,'hands',key,data))
      },
    })
    const animationProject=Object.freeze({vfx:view.vfx.panel,capabilities:Object.freeze([...actorSpec.actions]),save(kind,key,data){if(!['body','face','behavior'].includes(kind)||active||busy||player.body||transforming||pending)throw Error('Conclua a edição da cena.');change(d=>saveRecipe(d,kind,key,data))}})
    Object.defineProperty($('panel'),'animationProject',{value:animationProject})
    Object.defineProperty($('panel'),'handProject',{value:hands})
    project=authoringPanels(root,{world:()=>doc,selected:()=>selected,fx:view.vfx.panel,hands,body,face:item=>$('panel').workspaceRoutes.face(item),openEffect:item=>$('panel').workspaceRoutes.vfx(item),openBehavior:item=>$('panel').workspaceRoutes.behavior(item),capabilities:actorSpec.actions,
      commit:fn=>{if(!editAllowed())throw Error('Pare a simulação e conclua a edição.');change(fn)},
    })
    project.sync()
    const catalogue=[
      ...Object.entries(kinds).filter(([kind])=>!['vegetation','glb'].includes(kind)).map(([type,name])=>({type,name,source:'Nativo'})),
      {type:'player',name:'Jogador · ponto de entrada',source:'Protagonista controlável · reposiciona a entrada'},
      ...Object.entries(authorPorts.roles).map(([type,name])=>({type,name,source:'Personagem com comportamento'})),
      ...Object.entries(vegetationCatalogue).map(([type,entry])=>({type,name:entry.label,source:entry.procedural?'Procedural · atlas CC0':'Poly Haven · CC0'})),
      {type:'import',name:'Importar GLB',source:'glTF / GLB · até 12 MiB'},
      ...studioMaterialAssets
    ]
    const thumbnailFor=materialThumbnails()
    const available=()=>active&&!busy&&!player.body&&!posePreview.blocked&&!transforming
    const guard=fn=>(...args)=>{if(available())return fn(...args)}
    const placeable=type=>catalogue.some(entry=>entry.type===type&&type!=='import'&&!entry.material)
    const point=p=>p&&[p.x,p.z].every(n=>Number.isFinite(n)&&Math.abs(n)<=worldExtent(doc)-4)
    const prepareType=async type=>{
      if(Object.hasOwn(vegetationCatalogue,type))await view.prepareVegetation()
      if(type==='player'||type==='actor'||Object.hasOwn(authorPorts.roles,type))await view.prepareActor()
    }
    const preview=async type=>{
      await prepareType(type)
      return view.tools.thumbnail(type)
    }
    // Drag feedback is a disposable projection. A late decode cannot
    // recreate a ghost after drop, cancellation, a new document or Play.
    let dragTicket=0
    const dragOver=async(type,clientX,clientY)=>{
      const ticket=++dragTicket,stamp=revision
      if(!type){if(!pending)view.tools.remove();return}
      if(!editAllowed()||doc.voxelTerrain)return
      const at=groundPoint({clientX,clientY})
      if(!at){view.tools.remove();return}
      try{
        await prepareType(type)
        if(ticket===dragTicket&&revision===stamp&&editAllowed())view.tools.preview(type,at)
      }catch(error){if(ticket===dragTicket)status(error.message,true)}
    }
    // Imported material authoring is explicit per instance and native slot.
    // This code runs in the editor host, never in the workspace shell.
    const modelFor=id=>assets.get(id)?.model
    const surfaceRecord=(entity,slot)=>{
      const lib=doc.studioRecipes
      const bound=!!lib?.links.some(l=>l.target===entity.id&&l.anchor===slot.id&&lib.items.find(i=>i.key===l.key)?.kind==='surface')
      return {...slot,bound}
    }
    function editImportedSurface(stamp,action,id){
      if(!editAllowed()||stamp!==revision||id!==selected||group.size)return false
      const keys=action.type==='material'?['type','target','asset','slot','key']:['type','target','asset','slot']
      if(!Number.isSafeInteger(id)||Object.getPrototypeOf(action)!==Object.prototype||
         keys.length!==Object.keys(action).length||!keys.every(k=>Object.hasOwn(action,k)))
        throw Error('Escolha uma superfície importada explícita da seleção atual.')
      const request=structuredClone(action)
      if(request.target!==id)throw Error('Escolha uma superfície importada explícita da seleção atual.')
      const current=()=>editAllowed()&&stamp===revision&&id===selected&&!group.size&&
        doc.entities.some(e=>e.id===id&&e.kind==='glb'&&e.asset===request.asset)
      if(!current())return false
      const draft=edits.document
      // A no-op or invalid candidate must not create Undo history.
      if(!authorPorts.sceneAction(draft,request,id,operationAssets,modelFor))return false
      validate(draft,assets)
      checkModels(draft,modelFor)
      requireOperationModelBindings(draft,operationAssets)
      let release,committed=false,failure
      try{
        if(request.type==='material'){
          const lib=draft.studioRecipes,link=lib.links.find(l=>l.target===id&&l.anchor===request.slot&&lib.items.find(i=>i.key===l.key)?.kind==='surface')
          const item=lib.items.find(i=>i.key===link?.key&&i.kind==='surface')
          if(!item)throw Error('Material importado indisponível.')
          release=view.prepareImportedSurfaceMaterial(item.data)
          if(typeof release!=='function')throw Error('Reserva de material indisponível.')
        }
        // Borrowing the actual pool is conservative: no known budget
        // rejection can happen after history due to this new recipe alone.
        if(!current())return false
        try{change(d=>{d.studioRecipes=structuredClone(draft.studioRecipes)},id);committed=true}
        catch(error){
          if(revision!==stamp){
            committed=true
            const text='Material gravado; prévia falhou. Desfaça se necessário. · '+error.message
            status(text,true);throw Error(text,{cause:error})
          }
          throw error
        }
        return true
      }catch(error){failure=error;throw error}
      finally{
        if(typeof release==='function')try{release()}catch(error){
          const text=(committed?'Material gravado; ':'')+'Falha ao liberar a reserva de material. · '+error.message
          status(text,true)
          if(failure)throw new AggregateError([failure,error],text+' · '+failure.message)
          throw Error(text,{cause:error})
        }
      }
    }
    const {port,notify}=workspacePort(()=>({
      group:[...group].map(String),placing:pending?.type?{type:pending.type,yaw:pending.yaw,scale:pending.scale}:null,
      revision,selected:selected==null?'':String(selected),
      objects:doc.entities.map(e=>({id:String(e.id),type:e.kind==='vegetation'?e.asset:e.kind,
        name:e.kind==='vegetation'?vegetationCatalogue[e.asset].label:e.character?.name??kinds[e.kind],
        model:e.model??(e.id%2?"man":"woman"),character:!!e.character,role:e.character?.role,line:e.character?.line,asset:e.asset??null,kind:e.kind,x:e.x,y:e.y,z:e.z,yaw:e.yaw,scale:e.scale,solid:e.solid,dynamic:e.dynamic===true})),
      catalogue,documents:(doc.studioRecipes?.items??[]).map(({kind,key})=>({kind,key})),playing:!!player.body||crossing,running,posing:posePreview.blocked,busy,active,behaviorIds:[...(agents?.actorIds()??[]),...(patrols?.actorIds()??[])],
      elapsed:time,canEdit:available()&&!running&&!pending,
      canUndo:edits.canUndo,canRedo:edits.canRedo,
      profile:doc.terrainProfile!==undefined||doc.voxelTerrain!==undefined,voxelAuthoringOnly:!!doc.voxelTerrain&&!voxelPlayReady,voxelWorld:!!doc.voxelTerrain,extent:worldExtent(doc)*2,
      transform:{mode:$('gizmo-mode').value,snap:$('gizmo-snap').checked,selected:!!selected,rotate:doc.entities.find(e=>e.id===selected)?.kind!=='platform'},
      fps:fps<10?Number(fps.toFixed(1)):Math.round(fps),message
    }),{
      outline:()=>story.outline(),dragOver,
      sceneInfo:()=>structuredClone({...authorPorts.sceneInfo(doc),warnings}),
      sceneAction:guard(async(stamp,action)=>{
        const id=selected
        if(!editAllowed()||stamp!==revision)return false
        if(action.type==='append'&&action.location||action.type==='open')
          await collectionOperation(()=>Promise.all([view.prepareTerrain(),view.prepareVegetation(),view.prepareActor()]))
        if(!editAllowed()||stamp!==revision||id!==selected)throw Error('A cena mudou. Selecione novamente.')
        const entity=doc.entities.find(e=>e.id===id)
        if(action.type==='restore-imported-material'||action.type==='material'&&(entity?.kind==='glb'||['target','asset','slot'].some(k=>Object.hasOwn(action,k))))
          return editImportedSurface(stamp,action,id)
        change(d=>authorPorts.sceneAction(d,structuredClone(action),id,operationAssets),['append','open'].includes(action.type)?null:id)
        return true
      }),
      placeAt:guard(async(kind,at)=>{
        if(!editAllowed()||doc.voxelTerrain)return
        const stamp=revision
        if(Object.hasOwn(authorPorts.roles,kind))await collectionOperation(()=>prepareType(kind))
        if(stamp===revision&&editAllowed())place(kind,at.x,at.z)
      }),
      measure:guard((key,value)=>{
        if(!editAllowed()||!selected)return
        const entity=doc.entities.find(e=>e.id===selected)
        if(entity&&entity[key]!==value)transformSelection(selected,{...entity,[key]:value})
      }),
      approaches:()=>authorPorts.approaches(story.outline(),doc.campaign?.active),
      locateBeat:guard(id=>{
        if(!editAllowed())return
        const beat=doc.mission?.beats?.find(b=>b.id===id)
        if(!beat)return
        select(beat.actor)
        view.focus(beat.actor,beat.kind==='visit'?beat:null)
        canvas.focus()
      }),
      reviseBeat:guard((stamp,scene,operation,beat)=>{
        if(!editAllowed()||stamp!==revision||scene!==doc.campaign?.active)throw Error('A cena mudou. Abra o acontecimento novamente.')
        change(d=>authorPorts.editBeat(d.mission,operation,beat))
        return true
      }),
      rehearse:guard((stamp,key)=>{
        if(!editAllowed()||stamp!==revision||!doc.campaign)throw Error('Atualize o mapa da campanha.')
        const chapters=story.outline(),scene=doc.campaign.active
        if(key==='start')return enterPlayer({scene:chapters[0].id,items:[]})
        const route=authorPorts.approaches(chapters,scene).find(r=>r.key===key)
        if(!route)throw Error('Este caminho não chega à cena ativa.')
        return enterPlayer({scene,items:route.items})
      }),
      preview,
      hover:guard((clientX,clientY)=>{
        if(!editAllowed())return
        return view.overHandle()?'move':view.pick({clientX,clientY},'object')?'pointer':'grab'
      }),
      hit:guard((clientX,clientY)=>{
        if(!editAllowed())return
        const event={clientX,clientY},detail=view.pick(event,'detail'),id=detail?.id
        const at=groundPoint(event),m=doc.mission,entity=doc.entities.find(e=>e.id===id)
        const exit=at&&m&&Math.hypot(at.x-m.x,at.z-m.z)<=m.radius
        // Explicit null distinguishes an unmapped imported ray from a
        // keyboard/dock request to choose a native surface deliberately.
        const surface=entity?.kind==='glb'?{surface:detail.asset===entity.asset&&detail.slot?surfaceRecord(entity,detail.slot):null}:{}
        return {id:id?String(id):'',at,handle:view.overHandle(),exit:exit?m.title:null,
          campaign:!!doc.campaign,mission:!!doc.mission,canMark:!!doc.campaign&&doc.bridgeCourse?.from!==doc.campaign.active,...surface}
      }),
      surfaceSlots:guard(id=>{
        if(!editAllowed()||group.size||String(selected)!==id)return null
        const entity=doc.entities.find(e=>e.id===selected&&e.kind==='glb')
        if(!entity)return null
        return {target:entity.id,asset:entity.asset,slots:view.surfaceSlots(entity.id,entity.asset).map(slot=>surfaceRecord(entity,slot))}
      }),
      insertAt:guard((type,p)=>{
        if(!editAllowed()||doc.voxelTerrain)return
        const at={x:p.x,z:p.z}
        return Object.hasOwn(vegetationCatalogue,type)?armPlacement('vegetation',type,at):armPlacement(type,undefined,at)
      }),
      adjust:guard(action=>safely(()=>{
        if(!pending?.type||running)return
        if(action==='cancel'){pending=undefined;syncTransform();status('Posicionamento cancelado.');return}
        if(action==='confirm')return confirmPlacement()
        if(action==='turn'&&pending.kind!=='platform')pending.yaw=(pending.yaw+15)%360
        if(action==='larger'||action==='smaller')pending.scale=Math.max(.25,Math.min(3,pending.scale+(action==='larger'?.25:-.25)))
        showPlacement(pending.at);notify()
      })),
      landscapeAt:guard(async(tool,p,asset)=>{
        if(!editAllowed())return
        const at={x:p.x,z:p.z}
        if(tool==='path'){
          if(!doc.terrainProfile){status('Crie um terreno antes de traçar a trilha.',true);return}
          pending={tool,options:{from:at,width:3}};syncTransform();status('Clique no fim da trilha. Esc cancela.');return
        }
        setBusy(true)
        try{
          if(tool==='brush')await view.prepareVegetation()
          if(active)change(d=>authorPorts.landscape(d,tool,{at,radius:6,count:7,asset}),null)
        }catch(e){status(e.message,true)}finally{setBusy(false)}
      }),
      select:guard(id=>{const n=Number(id);if(id===''||doc.entities.some(e=>e.id===n))select(id===''?undefined:n)}),
      focus:guard(()=>view.focus(selected)),
      mode:guard(value=>{if(['translate','rotate','scale'].includes(value)){ $('gizmo-mode').value=value;view.cancelTransform();syncTransform() }}),
      snap:guard(()=>{$('gizmo-snap').checked=!$('gizmo-snap').checked;view.cancelTransform();syncTransform()}),
      drop:guard(drop),
      insert:guard(type=>{if(doc.voxelTerrain){status('Objetos volumétricos ainda indisponíveis.',true);return}if(type==='import')$('glb').click();else if(Object.hasOwn(vegetationCatalogue,type))return armPlacement('vegetation',type);else if(catalogue.some(e=>e.type===type&&!e.material))return armPlacement(type)}),
      material:key=>safely(()=>{if(!editAllowed())throw Error('Pare a simulação e conclua a edição.');const entry=materialAsset(key);project.openMaterial(entry,thumbnailFor(key))}),
      materialThumbnail:thumbnailFor,
      body:guard(body),
      openDocument:key=>{const item=doc.studioRecipes?.items.find(r=>r.key===key);if(item&&!busy&&!player.body&&!transforming&&!pending){if(item.kind==='hands')hands.open(item);else if(['body','face','vfx','behavior'].includes(item.kind))$('panel').workspaceRoutes[item.kind](structuredClone(item))}},
      load:guard(importWorld),remove:guard(remove),undo:guard(()=>takeHistory('undo')),redo:guard(()=>takeHistory('redo')),
      save:guard(saveWorld),publish:guard(publishWorld),play:guard(enterPlayer),
      pause:()=>{if(active&&!busy&&!posePreview.blocked)safely(()=>setRunning(!running))},
      stop:()=>{if(!active)return;if(playSession||player.body){leavePlayer();return}if(busy)return;if(editor&&posePreview.blocked)endPosePreview(true);else resetSimulation()},
      restore:guard(resetSimulation),
      inspectBehavior:id=>player.body&&!running&&!busy?(agents?.inspect(id)??patrols?.inspectActor(id)??null):null
    },{
      sceneAction:[Number.isSafeInteger,a=>a&&typeof a.type==='string'],
      placeAt:[k=>['target','block','guide','enemy','ally'].includes(k),point],
      measure:[k=>['yaw','scale'].includes(k),Number.isFinite],
      locateBeat:[id=>typeof id==='string'&&id.length<=48],
      rehearse:[Number.isSafeInteger,k=>typeof k==='string'&&k.length<=1024],
      reviseBeat:[Number.isSafeInteger,id=>typeof id==='string',op=>['save','remove','up','down'].includes(op),b=>b&&typeof b.id==='string'&&b.id.length<=48],
      inspectBehavior:[id=>Number.isSafeInteger(id)&&id>0],
      dragOver:[t=>t===''||placeable(t),Number.isFinite,Number.isFinite],
      preview:[placeable],hover:[Number.isFinite,Number.isFinite],hit:[Number.isFinite,Number.isFinite],insertAt:[placeable,point],
      adjust:[a=>['turn','smaller','larger','confirm','cancel'].includes(a)],
      landscapeAt:[t=>['brush','path','spawn','arch'].includes(t),point,k=>k==='mixed'||Object.hasOwn(vegetationCatalogue,k)],
      select:[id=>typeof id==='string'&&(id===''||/^[1-9]\d*$/.test(id))],
      surfaceSlots:[id=>typeof id==='string'&&/^[1-9]\d*$/.test(id)&&Number.isSafeInteger(Number(id))],
      mode:[mode=>['translate','rotate','scale'].includes(mode)],
      drop:[type=>catalogue.some(entry=>entry.type===type&&type!=='import'&&!entry.material),Number.isFinite,Number.isFinite],
      insert:[type=>catalogue.some(entry=>entry.type===type&&!entry.material)],
      material:[key=>typeof key==='string'&&!!materialAsset(key)],
      materialThumbnail:[key=>typeof key==='string'&&!!materialAsset(key)],
      openDocument:[key=>typeof key==='string'&&/^[a-zA-Z][a-zA-Z0-9_-]{0,47}$/.test(key)],
      load:[file=>file instanceof File]
    })
    publishWorkspace=notify
    Object.defineProperty($('panel'),'ecologyPanel',{value:ecologyPanel})
    Object.defineProperty($('panel'),'workspacePort',{value:port})
    $('panel').dispatchEvent(new Event('workspace-ready'))
  }
  const show=(visible) => {
    if (active === visible) return
    active = visible
    if (active) {
      view.resize()
      syncTransform()
      last = undefined
      frame = requestAnimationFrame(tick)
    } else {
      if(editor&&posePreview.blocked)endPosePreview(true)
      view.cancelTransform()
      view.tools?.remove()
      navigation.invalidate()
      if (playSession||player.body) leavePlayer()
      view.vfx?.stop()
      audio.dispose();audioStatus()
      cancelAnimationFrame(frame)
      setRunning(false)
    }
  }
  if(startPublished)Object.defineProperty(show,'startPublished',{value:startPublished})
  return show
}
