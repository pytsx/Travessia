import {createBrowserPbrWorkerFactory} from '@travessia/engine/pbr-worker'
import pbrWorkerSource from 'pbr-worker-local'
import {presentGenesis} from '@travessia/engine/genesis-view'
import { fixedStep, consumeFixedStep } from '@travessia/engine'
import { gameSpec } from '../game.js'
import { farm } from './farming.js'
import { generate } from './world.js'
import { landscapeView } from './view.js'
import { controls } from './ui.js'
import { edition } from './edition.js'
import {selectWorldSlot,createWorldSlotWriter} from './world-slot.js'
import { groundToolAuthority } from './ground-tool-action.js'
import { pickupAuthority } from './pickup-action.js'
import {veredasWoodContact} from './tree-wood-contact.js'

const loading=document.getElementById('loading')
async function boot() {
  const query=new URLSearchParams(location.search)
  const genesis=query.get('genesis')==='1'
  const seed=Number(query.get('seed')??edition?.terrain.seed??gameSpec.world.seed)
  const waterCultivation=typeof __WATER_CULTIVATION__!=='undefined'&&__WATER_CULTIVATION__
  const waterNetwork=typeof __WATER_NETWORK__!=='undefined'&&__WATER_NETWORK__
  const wading=waterNetwork&&typeof __WATER_PREVIEW__!=='undefined'&&__WATER_PREVIEW__&&query.get('wading')==='1'
  const basinMode=__TEST__&&(typeof __WATER_PREVIEW__==='undefined'||!__WATER_PREVIEW__)&&query.get('surfaceBasin')==='1'
  if(((typeof __WATER_PREVIEW__!=='undefined'&&__WATER_PREVIEW__)||__TEST__&&basinMode)&&(edition||!waterNetwork&&seed!==4172||query.has('import')||query.has('climatology')))throw Error('Bacia de pesquisa exige mapa normal seed 4172')
  const {slot:worldSlot,raw,climatologyKey,accessible,importLegacy}=selectWorldSlot({seed,edition,genesis,
    requestedClimatology:query.get('climatology'),importMode:query.get('import'),allowDiagnostics:__TEST__,
    readSlot:key=>localStorage.getItem(typeof __WATER_PREVIEW__!=='undefined'&&__WATER_PREVIEW__?(typeof __WATER_NETWORK__!=='undefined'&&__WATER_NETWORK__?'research:water-network:v1:':typeof __WATER_CULTIVATION__!=='undefined'&&__WATER_CULTIVATION__?'research:water-cultivation:v1:':'research:water-vessel:v1:')+key:__TEST__&&basinMode?'research:water-basin:v1:'+key:key)})
  const slot=typeof __WATER_PREVIEW__!=='undefined'&&__WATER_PREVIEW__?(typeof __WATER_NETWORK__!=='undefined'&&__WATER_NETWORK__?'research:water-network:v1:':typeof __WATER_CULTIVATION__!=='undefined'&&__WATER_CULTIVATION__?'research:water-cultivation:v1:':'research:water-vessel:v1:')+worldSlot:__TEST__&&basinMode?'research:water-basin:v1:'+worldSlot:worldSlot
  if(typeof __WATER_PREVIEW__!=='undefined'&&__WATER_PREVIEW__){if(!accessible)throw Error('A prévia de água exige armazenamento local');document.title=waterNetwork?'Veredas · Rede de bacias · Prévia':waterCultivation?'Veredas · Água e cultivo · Prévia':'Veredas · Prévia de água'}
  if(edition)document.title=edition.title
  let dataIn=raw===null?generate(seed,{climatologyKey,genesis}):JSON.parse(raw)
  // Only a known original seed + authored slot can opt into v1 import.
  // Never guess the source of a detached v1 snapshot or overwrite it.
  if(importLegacy){
    const legacy=JSON.parse(localStorage.getItem(slot.replace(':2:',':1:')))
    if(legacy?.seed!==seed || legacy.version!==1 || legacy.generator!==1 || legacy.matter?.version!==1)
      throw Error('Save antigo incompatível')
    const empty=await farm(generate(seed))
    try{
      dataIn={...legacy,version:2,recipe:generate(seed).recipe,
        matter:{...legacy.matter,version:2,recipeKey:empty.world.pages.snapshot().recipeKey}}
    }finally{empty.world.dispose()}
  }
  if((dataIn.version===4)!==genesis)throw Error('Gênese do slot incompatível')
  if((dataIn.climatologyKey??null)!==climatologyKey)throw Error('Climatologia do slot incompatível')
  let basinPilot,mountVesselUI
  const permitWaterPlacement=((typeof __WATER_PREVIEW__!=='undefined'&&__WATER_PREVIEW__)||(__TEST__&&basinMode))?(await import('./conserved-basin-placement.js')).createConservedPlacementAuthority(()=>basinPilot):null
  const work=groundToolAuthority(),pickup=pickupAuthority()
  const game=await farm(dataIn,{presentGenesis:steps=>presentGenesis(steps,loading,'Veredas',seed),mesher:query.get('mesher')??'dual',...((typeof __WATER_PREVIEW__!=='undefined'&&__WATER_PREVIEW__)||__TEST__&&basinMode?{afterTerrainEdit:tx=>basinPilot?.edited(tx)}:{}),...(waterCultivation||waterNetwork?{soilHydrationAt:(b,tick,mode)=>basinPilot?.hydrationAt(b,tick,mode)??0}:{}),...(permitWaterPlacement?{permitWaterPlacement}:{}),posedWoodContact:true,environmentalSchedule:__TEST__&&query.get('environmentalSchedule')==='1',authorizePickup:pickup.authorize,authorizeToolFor:(tool,selection)=>tool==='axe'||selection&&work.supports(tool,selection)?work.authorizeTool:undefined})
  const {world}=game,{data,player}=world
  if(data.seed!==seed)throw Error('O save pertence a outra seed')
  const structural=query.get('matter')==='2',adaptiveDetail=query.get('finishDetail')==='1'
  if(typeof __WATER_NETWORK__!=='undefined'&&__WATER_NETWORK__){
    const {createWaterNetworkPilot}=await import('./conserved-basin-network.js')
    const {mountVesselUI:mount}=await import('./conserved-basin-vessel-ui.js')
    mountVesselUI=mount
    basinPilot=createWaterNetworkPilot(game,data.waterNetwork??null)
  }else if(typeof __WATER_PREVIEW__!=='undefined'&&__WATER_PREVIEW__){
    const {createVesselPilot}=await import('./conserved-basin-vessel.js')
    const {mountVesselUI:mount}=await import('./conserved-basin-vessel-ui.js')
    mountVesselUI=mount
    basinPilot=createVesselPilot(game,data.surfaceBasinPilot??null,{cultivation:typeof __WATER_CULTIVATION__!=='undefined'&&__WATER_CULTIVATION__})
  }else if(__TEST__&&(typeof __WATER_PREVIEW__==='undefined'||!__WATER_PREVIEW__)&&basinMode){
    const {createBasinPilot}=await import('./conserved-basin-pilot.js')
    basinPilot=createBasinPilot(world,data.surfaceBasinPilot??null)
  }
  if(typeof __WATER_NETWORK__!=='undefined'&&__WATER_NETWORK__){const nativeSnapshot=world.snapshot;world.snapshot=()=>({...nativeSnapshot(),waterNetwork:basinPilot.snapshot()})}
  else if((typeof __WATER_PREVIEW__!=='undefined'&&__WATER_PREVIEW__)||__TEST__&&basinMode){const nativeSnapshot=world.snapshot;world.snapshot=()=>({...nativeSnapshot(),surfaceBasinPilot:basinPilot.snapshot()})}
  const viewPromise=landscapeView(document.getElementById('world'),game,{structural,adaptiveDetail,...((typeof __WATER_PREVIEW__!=='undefined'&&__WATER_PREVIEW__)||__TEST__&&basinMode?{basinPilot}:{}),
    workerFactory:structural||adaptiveDetail?createBrowserPbrWorkerFactory(pbrWorkerSource):null})
  await game.settle()
  if(__TEST__||(typeof __WATER_PREVIEW__!=='undefined'&&__WATER_PREVIEW__))basinPilot?.tick()
  const view=await viewPromise
  const writer=accessible?createWorldSlotWriter({slot,raw,readSlot:key=>localStorage.getItem(key),
    writeSlot:(key,value)=>localStorage.setItem(key,value)}):null
  let ui
  function save(){
    if(!writer)throw Error('Armazenamento local indisponível')
    try{writer.save(world.snapshot())}
    catch(error){ui?.message(error.message);throw error}
  }
  ui=controls(game,view,accessible?save:()=>{},work,pickup,typeof __WATER_PREVIEW__!=='undefined'&&__WATER_PREVIEW__?{vessel:basinPilot,mountVesselUI}:{})
  const persist=()=>{if(accessible)try{save()}catch(e){ui.message(e.message)}}
  addEventListener('pagehide',e=>{work?.cancel();pickup.cancel();persist();if(!e.persisted){view.disposeFeedback();ui.disposeCursor()}})
  document.addEventListener('visibilitychange',()=>{if(document.hidden){work?.cancel();pickup.cancel();persist()}})
  let last=performance.now(),pending=0,lastSave=data.tick
  const probe=__TEST__?instrument(view,world):null
  const held=id=>Number(ui.keys.has(id))
  const environmentalReport=receipt=>{if(receipt?.failures?.length)ui.message('Evolução ambiental suspensa em '+receipt.failures.length+' item(ns)')}
  function frame(now) {
    const elapsed=Math.max(0,now-last)
    last=now
    const dt=Math.min(.15,elapsed/1000)
    probe?.start()
    environmentalReport(game.update())
    pending+=dt
    const x=held('KeyD')-held('KeyA'),z=held('KeyS')-held('KeyW')
    const speed=held('ShiftLeft')||held('ShiftRight')?gameSpec.rules.sprint:gameSpec.rules.walk
    const scale=speed*fixedStep/Math.max(1,Math.hypot(x,z))
    const editor=ui.editor
    const [dx,dz]=editor?.flat?[x,z]:view.direction(x,z)
    let next
    while((next=consumeFixedStep(pending))!==null) {
      pending=next
      const moving=!!(dx||dz||held('Space')||editor)
      if(moving){work?.cancel();pickup.cancel()}
      if(editor){
        editor.panX=Math.max(-4,Math.min(4,editor.panX+scale*dx))
        editor.panZ=Math.max(-4,Math.min(4,editor.panZ+scale*dz))
        world.step(0,0)
      }else {
        const request=pickup.movement()
        const walkingScale=wading&&!request&&(dx||dz)?scale*basinPilot.movementPace({jump:!!held('Space')}):scale
        const stepped=world.step(request?.dx??walkingScale*dx,request?.dz??walkingScale*dz,held('Space'))
        if(!stepped&&pickup.active){pickup.cancel();ui.message('Coleta interrompida: terreno indisponível')}
      }
      const reason=work?.advance(ui.tool,moving)??pickup.advance(ui.tool,moving)
      if(reason&&reason!=='complete')ui.message(reason)
      if(__TEST__||(typeof __WATER_PREVIEW__!=='undefined'&&__WATER_PREVIEW__))basinPilot?.tick()
      if((waterCultivation||waterNetwork)&&data.tick%60===0)game.stepWaterCultivation(basinPilot.cultivatedBeds())
      environmentalReport(game.stepEnvironment?.()) // only opt-in slow work, after native actions
      view.stepMaterial() // bounded optical read-only field, after simulation
    }
    view.render(dt,ui.tool,ui.aim,editor,work?.frame??pickup.frame,work?.impact)
    ui.tick()
    probe?.end(elapsed)
    if(data.tick-lastSave>=300){persist();lastSave=data.tick}
    requestAnimationFrame(frame)
  }
  loading.hidden=true
  if(!accessible)ui.message('Prévia sem armazenamento local')
  const bootSnapshot=__TEST__?world.snapshot():null
  if(__TEST__)globalThis.veredas={
    ...((typeof __WATER_PREVIEW__!=='undefined'&&__WATER_PREVIEW__)||basinMode?{basin:()=>({...basinPilot.receipt(),presentation:view.basinReceipt()})}:{}),
    ...((typeof __WATER_PREVIEW__==='undefined'||!__WATER_PREVIEW__)&&basinMode?{chargeBasin:()=>basinPilot.charge(save)}:{}),
    loaded:()=>structuredClone(bootSnapshot),
    visibility:view.visibility,
    constructionFinishReceipt:view.constructionFinishReceipt,
    estimate:()=>ui.editor?.shown?.cost,
    environmentSchedule:()=>game.environmentReceipt?.()??null,
    materialHabitat:(x,z)=>view.materialHabitat(x,z),
    ...(waterCultivation||waterNetwork?{cultivationWater:()=>data.beds.map(b=>({x:b.x,z:b.z,material:b.material,planted:b.planted,baseline:b.moisture,effective:game.bedMoisture(b),growth:b.growth,age:b.age}))}:{}),
    ...(waterNetwork?{waterAim:()=>{
      const point=p=>p?{x:p.x,y:p.y,z:p.z}:null,queued=point(ui.aim),presented=ui.waterPresented()
      const clear=p=>{if(!p)return 'Sem alvo';try{game.clear(game.target(p.x,p.z,.16),.08);return null}catch(error){return String(error.message)}}
      return {queued,presented,depositClear:{queued:clear(queued),presented:clear(presented)}}
    }}:{}),
    selection:()=>ui.aim?.selection,
    presentedSelection:()=>view.presentedSelection,
    workRecord:()=>work?.record,
    pickupRecord:()=>pickup.record,pickupActive:()=>pickup.active,
    pickup:()=>pickup.frame&&{phase:pickup.frame.phase,yaw:pickup.frame.yaw,kind:pickup.frame.kind,rendered:view.workReceipt},
    workImpact:()=>work.impact,
    workFeedback:()=>view.impactStats,
    woodPresentation:id=>view.woodPresentation(id),
    vegetationCulling:()=>view.vegetationCullingReceipt(),
    woodContactWitness:()=>veredasWoodContact(world)?.witness?.()??null,
    woodFalseAir:id=>{const q=world.entities().find(t=>t.id===id),native=veredasWoodContact(world);if(!q||!native)return null;const y=player.y+1.35;let oldHits=0,falseHits=0;for(let j=0;j<72;j++){const a=j*Math.PI/36,from={x:q.x+.7*Math.cos(a),y,z:q.z+.7*Math.sin(a)},to={x:q.x+.18*Math.cos(a),y,z:q.z+.18*Math.sin(a)};if(world.physics.toolOcclusion(from,to,.02)?.id===id){oldHits++;if(native.trace(from,to,.02)===null)falseHits++}}return {oldHits,falseHits}},
    workTreePreview:id=>work.previewTree(game,id),
    workPreview:()=>work.preview(game,view.presentedSelection,ui.aim?.selection),
    lots:()=>world.pages.carried(),
    work:()=>work?.frame&&{phase:work.frame.phase,yaw:work.frame.yaw,rendered:view.workReceipt},
    state:()=>({...world.snapshot(),active:[...world.active.keys()],pending:world.backlog,
      colliders:world.physics.terrainCount,cache:world.pages.cached,weather:{...game.weather().state}}),
    screen:(x,z)=>view.project(ui.editor?{x,z,y:ui.editor.y}:world.surface(x,z)),
    height:(x,z)=>world.surface(x,z)?.y,
    ecology:()=>{const live=game.weather();return {climatology:world.land.climatology?.sampleAt(player.x,player.z)??null,
      trees:world.entities().filter(q=>q.kind==='tree').map(({id,x,z})=>({id,x,z})),origin:[live.originX,live.originZ]}},
    metrics:()=>({...probe.read(),regions:world.timings})
  }
  requestAnimationFrame(frame)
}

// Browser probes are compiled out of the public game. No game mutation,
// time jump, resource grant, movement override or scripted scenario.
function instrument(view,world) {
  const gpu=view.gl.getContext(),ext=gpu.getExtension('EXT_disjoint_timer_query_webgl2')
  const info=gpu.getExtension('WEBGL_debug_renderer_info')
  let start,query=null,queued=[],frames=[],times=[]
  return {
    start(){
      start=performance.now()
      if(!ext)return
      while(queued.length && gpu.getQueryParameter(queued[0],gpu.QUERY_RESULT_AVAILABLE)) {
        const q=queued.shift()
        if(!gpu.getParameter(ext.GPU_DISJOINT_EXT))times.push(gpu.getQueryParameter(q,gpu.QUERY_RESULT)/1e6)
        gpu.deleteQuery(q)
      }
      if(queued.length<5){query=gpu.createQuery();gpu.beginQuery(ext.TIME_ELAPSED_EXT,query)}
    },
    end(dt){
      if(query){gpu.endQuery(ext.TIME_ELAPSED_EXT);queued.push(query);query=null}
      const {calls,triangles}=view.gl.info.render
      frames.push({dt,cpu:performance.now()-start,calls,triangles,active:world.active.size,
        native:world.physics.terrainCount,cache:world.pages.cached})
      if(frames.length>3600)frames.shift()
      if(times.length>3600)times.shift()
    },
    read(){
      return {frames,times,heap:performance.memory?.usedJSHeapSize??null,
        renderer:info?gpu.getParameter(info.UNMASKED_RENDERER_WEBGL):null}
    }}
}
boot().catch(e=>{
  console.error(e)
  loading.textContent='Veredas · '+e.message+'  —  O save anterior foi preservado.'
})
