import {acquireCampaignBridgeLights} from './campaign-bridge-lights.js'
import {persistPreparedMaterialRegion} from './campaign-material-state.js'
import { retainedPresentationResources } from '@travessia/engine'
// Shared campaign connection adapter. The native world uses a stable coordinate frame;
// the renderer changes regional origins only inside the fully mist-covered span.
import * as T from '@travessia/engine/three'
import {characterWorld,prepareHeightfieldRows,discardPreparedHeightfield} from '@travessia/engine/character-controller'
import {sceneTransitionSession,sceneTaskQueue,sceneTransitionProgress} from '@travessia/engine/scene-transition'
import {indexObstacles,monitor} from '@travessia/engine'
import {blendSkyFields,setSceneCloudDetail,resolveCloudDetail,DEFAULT_CLOUD_PREFERENCE} from '@travessia/engine/spatial-sky'
import {signalNpc} from './npc-memory.js'
import {instance,dispose,disposeSteps,invalidateReflections,sceneLeaseResources} from '@travessia/engine/graphics'
import {gameSpec} from '../game.js'
import {terrainRevisionQueue} from '@travessia/engine/terrain-revision-queue'
import {Art} from './arte.js'
import {makeLevelSteps} from './cenarios.js'
import {bridgePreparationProbe} from './bridge-preparation-probe.js'
import {pieces} from './bridge-prototype.js'
import {bridgeTerrainMesh,bridgeDestinationTerrainGuard,campaignLinkFor,campaignRoutePlan} from './campaign-bridge-layout.js'
import {extent} from './relevo.js'

import {readCampaignLink as readSavedCampaignLink,planCampaignLinkSteps,adoptCampaignLink,campaignEntryAllowed,campaignFarewellApproach,campaignFarewellPending,campaignEntranceSolids,captureCampaignPlayer,restoreCampaignPlayer,recordCampaignDestinationWeather} from './campaign-bridge-state.js'
import {regions,treeMovementPadding} from './mundo.js'
export {prepareCampaignLink,prepareCampaignLinkSteps,readCampaignLink,completeCampaignFarewell,prepareFirstLink,readFirstLink} from './campaign-bridge-state.js'
const ease=t=>T.MathUtils.smoothstep(t,0,1)
// A normal restart retains Cast and prewarmed rigs, not the old visit actors.
const reservations=new WeakMap()
function checkpointAt(layout,checkpoint){
  if(checkpoint.checkpoint==='entry')return {x:0,z:-43}
  const p=layout.route.stationAt(layout.route.length*.58).point
  return {x:p.x,z:p.z}
}

export function attachCampaignLink(view,g,prepared){
  const iterator=attachCampaignLinkSteps(view,g,prepared);let result;do result=iterator.next();while(!result.done);return result.value
}
export function* attachCampaignLinkSteps(view,g,prepared){
  const {next,layout,link}=prepared,{route,shift}=layout
  const timing=[]
  const stage=(name,fn)=>{const t=performance.now();try{return fn()}finally{timing.push({name,ms:performance.now()-t});monitor.mark('ponte: '+name)}}
  const IDS=link.encounter.map(e=>e.id),targetName=regions[link.to].name
  const original={scene:view.scene,animate:view.animateLevel,field:g.field,obstacles:g.obstacles,art:view.art}
  const atmosphereBase=original.animate.atmosphereOrigin??0
  const bridgeArt=new Art(view.tex)
  let handedOff=false,stagingWorld=null,stagingEntrance=null,stagingBridgeRoot=null,stagingEntranceSolids=[],bridgeLampLease=null
  const stagedRoots=[]
  const heightfieldVisit=g.heightfieldVisit?.field===layout.source?g.heightfieldVisit:null
  let heightfieldBridge=null,heightfieldQueue=null,heightfieldGateNotice=null
  let destinationTerrainRows=null,destinationPreparedTerrain=null
  function takeDestinationTerrain(){const receipt=destinationPreparedTerrain;destinationPreparedTerrain=null;return receipt}
  function releaseDestinationTerrain(){destinationTerrainRows?.dispose();destinationTerrainRows=null;discardPreparedHeightfield(takeDestinationTerrain())}
  function createArrivalMotion(owner){owner.createMotion({preparedTerrain:takeDestinationTerrain()});monitor.event('ponteFisicaChegadaReuso',owner.character.terrainPrepared?1:0)}
  // Stage the actual destination while the current regional scene is resident.
  // Its animation closure reads the staged chapter until activation.
  const targetScene=new T.Scene(), targetArt=new Art(view.tex)
  let retiring=false
  const session=sceneTransitionSession({id:link.id,
    readCheckpoint:()=>readSavedCampaignLink(g.data),
    writeCheckpoint:value=>{g.data.connection=value},
    rollback(reason){if(reason!=='disposed'){view.builtField=null;if(handedOff&&!retiring)api.dispose()}}
  })
  try {
  const staging=new Proxy(next,{get(o,k){
    if(session.committed)return Reflect.get(g,k,g)
    // Staged material habitat belongs to the destination climate baseline,
    // while visual weather continues to use the live shared bridge climate.
    if(k==='habitatClimate')return o.climate
    if(k==='climate')return g.climate
    return Reflect.get(o,k,o)
  }})
  // A visible native collision gate replaces the old interaction portal on
  // the real Selva mouth. It opens from the existing mission state only.
  const entrance=stagingEntrance=new T.Group();entrance.name=link.from===0?'Portão da Selva':'Portão · '+regions[link.from].name
  entrance.position.set(0,layout.source.height(0,link.entry),link.entry)
  const iron=bridgeArt.mat('#424047')
  for(let i=-3;i<=3;i++)bridgeArt.mesh(entrance,'box',iron,i*.58,1.65,0,.15,3.3,.22)
  for(const y of [.38,2.7])bridgeArt.mesh(entrance,'box',iron,0,y,0,4.15,.18,.25)
  original.scene.add(entrance)
  const entranceSolids=stagingEntranceSolids=campaignEntranceSolids(link)
  const entranceSet=new Set(entranceSolids)
  let entranceClosed=null
  function refreshEntrance(){
    // The inactive collider may lag while its bounded row queue works.
    // Close the existing physical entrance well before an approach only;
    // an ordinary distant impact must not resync the current obstacles.
    const pending=heightfieldQueue&&!heightfieldQueue.ready&&Math.abs(g.p.x)<8&&g.p.z<link.entry+10
    const closed=!handedOff||!g.mission.finished||campaignFarewellPending(g,link)||!!pending
    if(pending&&g.mission.finished){
      const key=heightfieldQueue.failed?'failed':'pending'
      if(heightfieldGateNotice!==key){heightfieldGateNotice=key;g.send('toast',heightfieldQueue.failed?'Solo salvo · recarregue a campanha para preparar a passagem':'Preparando a passagem após a mudança do terreno')}
    }else heightfieldGateNotice=null
    if(closed===entranceClosed)return
    entranceClosed=closed;entrance.visible=closed
    g.obstacles=g.obstacles.filter(o=>!entranceSet.has(o))
    if(closed)g.obstacles.push(...entranceSolids)
    indexObstacles(g.obstacles);g.motionSolids=undefined
    g.syncMotion()
    original.obstacles=g.obstacles.filter(o=>!entranceSet.has(o))
    original.animate.daylight?.invalidate()
  }
  refreshEntrance();yield
  // Detailed F9 only, progressive gameplay preparation only. Loading/retry
  // drains and normal F9 retain the previous scope and generator path.
  const probe=prepared.progressive&&monitor.enabled&&monitor.detailed?bridgePreparationProbe({active:()=>monitor.active,event:(key,value)=>monitor.event(key,value),link:link.id,chapter:next.i,quality:view.settings.quality}):null
  const scenario=makeLevelSteps(targetScene,targetArt,staging,view.settings.quality,probe,prepared.progressive===true?view.pbrWorkerFactory:null,view.settings.cloudDetail??DEFAULT_CLOUD_PREFERENCE);let scenarioStep
  try{do {scenarioStep=stage('montar destino',()=>probe?probe.step(()=>scenario.next()):scenario.next());if(!scenarioStep.done)yield}while(!scenarioStep.done)}
  finally{if(!scenarioStep?.done)scenario.return?.()}
  const targetAnimate=scenarioStep.value
  bridgeLampLease=acquireCampaignBridgeLights(original.scene)
  const fixedSourceChildren=new Set(original.scene.children)
  // Reserve all destination actors + corridor actors before gameplay. Hero
  // and guide retain the very same slots, matrices and native animation state.
  let byLink=reservations.get(view.cast)
  if(!byLink)reservations.set(view.cast,byLink=new Map())
  const stagedFriends=next.friends.filter((friend,i)=>i>0||friend.face!==g.guide.face)
  let reserved=byLink.get(link.id)
  if(!reserved){
    for(const job of view.cast.preparation(next,true)){job();yield}
    // Corridor and next chapter never battle concurrently. Existing reserve
    // capacity can be reused; only add actual deficits for this link's kinds.
    const counts=new Map()
    for(const e of link.encounter){const n=(counts.get(e.kind)||0)+1;counts.set(e.kind,n);if(view.cast.slots.filter(s=>s.pose.kind===e.kind).length<n){view.cast.create(g.enemy(e.kind,0,0,e.id),false)}}
    reserved=[];for(const friend of stagedFriends){reserved.push(view.cast.create(friend));yield}
    byLink.set(link.id,reserved)
    if(!prepared.progressive)stage('aquecer atores',()=>view.cast.warm(view.display))
    else yield* view.cast.warmPrograms(view.display,original.scene)
  }else reserved.forEach((slot,i)=>{view.cast.pool.rebind(slot,stagedFriends[i])})
  // CPU-stage the next world. Do not prime an entire second reflective
  // renderer alongside the active region (measured software GPU memory crash).
  const bridgeRoot=stagingBridgeRoot=new T.Group();bridgeRoot.name='Ponte entre os reinos'
  const {chunks,profile}=campaignRoutePlan(route)
  const routeProgress=sceneTransitionProgress(profile)
  const chunksById=new Map(chunks.map(chunk=>[chunk.id,chunk]))
  const values=new Map()
  for(const zone of chunks) {
    const value=pieces(route,zone.first,zone.last,bridgeArt,{...zone,id:'bridge'})
    // Actual architectural arches under every major structural rib.
    const stone=bridgeArt.mat('#78685a')
    for(let i=zone.first+12;i<zone.last;i+=16){
      const st=route.stations[i],p=st.point
      const arch=new T.Group();arch.position.copy(p);arch.rotation.y=Math.atan2(st.tangent.x,st.tangent.z)
      for(let j=0;j<14;j++){
        const a=j*Math.PI/14,b=(j+1)*Math.PI/14
        bridgeArt.beam(arch,[4.8*Math.cos(a),-8+6.6*Math.sin(a),0],[4.8*Math.cos(b),-8+6.6*Math.sin(b),0],.58,stone,'box')
      }
      // Tall sculpted portal spans above the deck, leaving both player
      // and chase camera a generous unobstructed passage.
      const top=new T.Group();top.position.copy(p);top.rotation.y=arch.rotation.y
      const width=st.width/2+.7
      for(const side of [-1,1])bridgeArt.mesh(top,'box',stone,side*width,3.3,0,.82,6.6,1.0)
      for(let j=0;j<14;j++){const a=j*Math.PI/14,b=(j+1)*Math.PI/14;bridgeArt.beam(top,[width*Math.cos(a),6.3+3*Math.sin(a),0],[width*Math.cos(b),6.3+3*Math.sin(b),0],.42,stone,'box')}
      instance(arch);instance(top);value.root.add(arch,top)
    }
    values.set(zone.id,value);stagedRoots.push(value.root);yield
  }
  const gateStation=route.stationAt(route.length*.56),gp=gateStation.point
  const gate={id:'bridge-lock',x:gp.x,z:gp.z,bottom:gp.y,top:gp.y+4,halfX:gateStation.width/2,halfZ:.22,yaw:Math.atan2(gateStation.tangent.x,gateStation.tangent.z)}
  const bridgeLamps=bridgeLampLease.lights
  const gateArt=bridgeArt.mesh(bridgeRoot,'box',bridgeArt.mat('#39383c'),gp.x,gp.y+2,gp.z,gateStation.width,4,.42);gateArt.rotation.y=gate.yaw
  // The local render frame rebases across the same global physical ribbon.
  let origin=0, world=null, stream=null, checkpoint=null, monsters=[], progress=0, currentScene=original.scene
  const events=[]
  const sourceClimate=g.climate,arrivalClimate=next.climate
  let bridgeStart=0,bridgeElapsed=0,climateBlend=0
  const blendedState={...sourceClimate.state}
  const bridgeClimate={state:blendedState,checkpoint:()=>sourceClimate.checkpoint?.(),
    // A bridge save still belongs to the source visit. Both weather fields
    // share world time, not the interpolated presentation clock.
    get fieldTime(){return sourceClimate.fieldTime},
    fieldFor(chapter){return chapter===link.from?sourceClimate.field:chapter===link.to?arrivalClimate.field:null},
    skyFor(chapter){return blendSkyFields(sourceClimate.skyField?.(),arrivalClimate.skyField?.(),this.fieldFor(chapter),climateBlend)},
    update(t,x=g.p.x,z=g.p.z,worldTime=g.weatherEpoch+g.time){
    const absoluteZ=z+origin
    // The overlapping lattices describe the same global weather. Resolve
    // one spatial sample at the real point on the bridge, never a blend of
    // two clamped edge cells. Only the existing authored clocks are blended.
    const sourceField=sourceClimate.field,arrivalField=arrivalClimate.field
    sourceField?.update(worldTime);arrivalField?.update(worldTime)
    const nearSource=absoluteZ>=shift*.5
    const sampleField=nearSource?sourceField:arrivalField
    const a=sourceClimate.update(t,x,absoluteZ,worldTime,sampleField,nearSource?0:-shift),
      b=arrivalClimate.update(Math.max(0,t-bridgeStart),x,absoluteZ-shift,worldTime,sampleField,nearSource?shift:0)
    bridgeElapsed=Math.max(0,t-bridgeStart)
    for(const [key,value] of Object.entries(a))blendedState[key]=typeof value==='number'&&Number.isFinite(b[key])?T.MathUtils.lerp(value,b[key],climateBlend):value
    return blendedState
  },set(mode){sourceClimate.set(mode);arrivalClimate.set(mode)},next(){const mode=sourceClimate.next();arrivalClimate.set(mode);return mode},advance(){sourceClimate.advance();return arrivalClimate.advance()}}
  // Object identity namespaces same-named source and destination crates.
  const sourceCollision=()=>original.obstacles.map(o=>({id:o,x:o.x,z:o.z,r:o.r,bottom:layout.source.height(o.x,o.z),top:layout.source.height(o.x,o.z)+(o.stepHeight||o.h||1.2),movementPadding:treeMovementPadding(o)}))
  let sourceSolids=sourceCollision()
  const destinationCollision=()=>next.obstacles.map(o=>({id:o,x:o.x,z:o.z+shift,r:o.r,bottom:layout.destination.height(o.x,o.z),top:layout.destination.height(o.x,o.z)+(o.stepHeight||o.h||1.2),movementPadding:treeMovementPadding(o)}))
  const rails=[...values.values()].flatMap((v,k)=>v.solids.map(s=>({...s,id:k+'-'+s.id})))
  let destSolids=destinationCollision()
  // Physical retaining walls keep the original exploration bounds outside
  // the carved mouths. The road itself is the sole boundary opening.
  const walls=[]
  for(const [z,field] of [[-56,layout.source],[shift+56,layout.destination]])for(const side of [-1,1])
    walls.push({id:'rim-'+z+'-'+side,x:side*30,z,bottom:-3,top:30,halfX:26,halfZ:.4,yaw:0})
  const routeField={height:layout.height}
  function solids(){
    const barriers=[]
    for(let i=0;i<=chunks.length;i++){
      const left=i===0||loaded.has(chunks[i-1].id),right=i===chunks.length||loaded.has(chunks[i].id)
      if(left===right)continue
      const st=route.stations[i===chunks.length?route.count:chunks[i].first]
      barriers.push({id:'pending-'+i,x:st.point.x,z:st.point.z,bottom:st.point.y-.4,top:st.point.y+3,halfX:st.width/2,halfZ:.25,yaw:Math.atan2(st.tangent.x,st.tangent.z)})
    }
    return [...sourceSolids,...destSolids,...rails,...walls,...barriers,...(checkpoint?.checkpoint==='cleared'?[]:[gate])]
  }
  function obstacles(){
    const field=origin?next.obstacles:original.obstacles
    return [...field,...rails.map(o=>({x:o.x,z:o.z-origin,r:.23,h:1.4})),...(checkpoint?.checkpoint==='cleared'?[]:[{x:gate.x,z:gate.z-origin,r:2.8,h:4}])]
  }
  function sync(){
    world.sync(solids())
    g.obstacles=obstacles();indexObstacles(g.obstacles,320);g.motionSolids=g.obstacles
  }
  const proxy={
    step(body,dt,input){body.z+=origin;try{world.step(body,dt,input)}finally{body.z-=origin}},
    sync(){sync()},
    clearSegment(a,b,except){return world.clearSegment({...a,z:a.z+origin},{...b,z:b.z+origin},except)},
    toolOcclusion(a,b,radius,except){return world.toolOcclusion({...a,z:a.z+origin},{...b,z:b.z+origin},radius,except)},
    get terrainCount(){return world.terrainCount},
    dispose(){world?.dispose();world=null},
  }
  const loaded=new Set(),activeChunks=new Map(),spawned=new Set()
  let allBridge=[...values.values()]
  function moveScene(nextOrigin){
    return session.rebase({x:0,y:0,z:nextOrigin},change=>{
    const offset=change.offset.z, old=currentScene
    currentScene=nextOrigin?targetScene:original.scene
    invalidateReflections(currentScene)
    // Move only live render actors/VFX into the new render stage. Regional
    // sky, reflections, lights and scenery stay registered in their scene.
    const fixed=origin?targetFixed:fixedSourceChildren
    for(const child of [...old.children])if(!fixed.has(child))currentScene.add(child)
    // Every live actor / projectile receives the identical local-coordinate
    // transform; absolute global positions and relative pose are unchanged.
    for(const a of [...g.friends,...g.mobs,g.p,...g.shots,...g.warnings,...g.links]){
      a.z+=offset
      if(Number.isFinite(a.baseZ))a.baseZ+=offset
      if(Number.isFinite(a.startZ))a.startZ+=offset
      if(Number.isFinite(a.origin?.z))a.origin.z+=offset
      if(Number.isFinite(a.senses?.point?.z))a.senses.point.z+=offset
      a.brain?.translate(0,offset)
      if(Number.isFinite(a.mark?.z))a.mark.z+=offset
    }
    g.pendingStrike?.sweep.rebase({x:0,y:0,z:offset})
    origin=nextOrigin; bridgeRoot.position.z=-origin
    animate.atmosphereOrigin=atmosphereBase+origin
    view.cam.position.z+=offset;view.cam.updateMatrixWorld(true)
    view.magic.rebaseZ?.(offset)
    g.send('audio-rebase',{x:0,y:0,z:offset})
    for(const circle of view.warnings.values())circle.position.z+=offset
    view.scene=currentScene;view.cast.scene=currentScene
    g.field=layout.fieldAt(origin)
    sync()
    events.push(['origin',origin,progress])
    })
  }
  const targetFixed=new Set(targetScene.children)
  // Mark only genuinely static regional rendering objects; actor and VFX
  // matrices must move as a unit. Source objects predate attachFirstLink.
  const sourceCastObjects=new Set([...view.cast.slots.map(s=>s.group),...[...view.cast.batches.values()].map(b=>b.mesh)])
  for(const child of [...fixedSourceChildren])if(sourceCastObjects.has(child)||child.name==='Centelhas'||child===view.magic.worldLight)fixedSourceChildren.delete(child)
  // Magic world light is exposed below by the existing effects port.
  let sourceAnimation=original.animate
  const fogAt=s=>ease((s+18)/30)*ease((route.length+42-s)/42)
  function animate(t,dt,camera,motion=true){
    const fog=fogAt(progress)
    const region=origin?targetAnimate:sourceAnimation
    region.connectionFog=fog
    animate.atmosphereOrigin=atmosphereBase+origin
    region.atmosphereOrigin=animate.atmosphereOrigin
    region(t,dt,camera,motion)
    const fires=[]
    for(const value of allBridge)if(value.root.parent){value.flicker(t);fires.push(...value.fires)}
    fires.sort((a,b)=>Math.hypot(a.x-camera.position.x,a.z-origin-camera.position.z)-Math.hypot(b.x-camera.position.x,b.z-origin-camera.position.z))
    for(const [i,lamp] of bridgeLamps.entries()){const fire=fires[i];lamp.intensity=fire?11+Math.sin(t*5+i):0;if(fire)lamp.position.set(fire.x,fire.y+.24,fire.z)}
  }
  animate.daylight=original.animate.daylight
  animate.atmosphereOrigin=atmosphereBase
  function saveCheckpoint(){session.writeCheckpoint(checkpoint);g.save()}
  // The bridge collider world is prepared without replacing the source
  // controller. At the arch the handoff is atomic and both banks exist.
  world=stagingWorld=stage('criar física ponte staged',()=>characterWorld(routeField,{streamedTerrain:true,extent:320,bounds:{x:56,z:320},height:gameSpec.character.height,maxStep:gameSpec.character.maxStep,acceleration:gameSpec.character.acceleration,jumpSpeed:gameSpec.character.jumpSpeed,splitSupport:true}))
  const destinationGuard=gameSpec.rules.collisionResolution===288?bridgeDestinationTerrainGuard(layout.destination):null
  if(destinationGuard)destinationTerrainRows=prepareHeightfieldRows(layout.destination,extent,288,destinationGuard)
  for(const [id,field,offset] of [['source-'+link.from,layout.source,0],['destination-'+link.to,layout.destination,shift]]){
    const rows=prepared.progressive||heightfieldVisit&&id==='source-'+link.from?12:288
    for(let row=0;row<288;row+=rows){
      const mesh=stage('malha staged '+id,()=>bridgeTerrainMesh(field,offset,288,row,row+rows))
      if(id==='destination-'+link.to&&destinationTerrainRows)
        stage('amostras chegada',()=>destinationTerrainRows.addRows(mesh.vertices,row,row+rows,offset))
      stage('colisor staged '+id,()=>world.addTerrain(id+'-'+row,mesh.vertices,mesh.indices));yield
    }
  }
  if(destinationTerrainRows){destinationPreparedTerrain=stage('validar amostras chegada',()=>destinationTerrainRows.finish());destinationTerrainRows=null}
  stage('sincronizar colisores staged',()=>world.sync(solids()))
  if(heightfieldVisit){
    const rows=12,extent=heightfieldVisit.field.resolution*heightfieldVisit.field.step/2
    heightfieldQueue=terrainRevisionQueue({revision:heightfieldVisit.receiver.revision,preparePart(row){
      if(!world||session.phase!=='staged'||retiring)throw Error('Source terrain bridge not staged')
      const mesh=bridgeTerrainMesh(heightfieldVisit.field,0,288,row,row+rows)
      return world.stageTerrainPartEdit('source-'+link.from+'-'+row,mesh.vertices,mesh.indices)
    }})
    heightfieldBridge={get failed(){return heightfieldQueue.failed},stage(_field,result){
      if(!world||session.phase!=='staged'||retiring)throw Error('Source terrain bridge not staged')
      const parts=[]
      for(let row=0;row<288;row+=rows)
        if((row+rows)*2*extent/288-extent>=result.bounds.minZ&&row*2*extent/288-extent<=result.bounds.maxZ)parts.push(row)
      return heightfieldQueue.stage(parts,result.revision)
    }}
  }
  const lifecycle=sceneTaskQueue({budget:3,maxSteps:8})
  let upcoming=null,sourceEvicted=0,returnable=true
  const evicted=new Set()
  function* evictSource(){
    // Only geometry buffers are evicted; CPU graph and physics stay intact.
    // Three will reupload the same attributes when the player returns.
    const shared=sharedResources(targetScene,view.cast)
    // Explicit scene leases retain custody of their geometry even during a
    // reversible rebase. Keep these out of evicted, which is later passed to
    // disposal only to avoid freeing already-evicted ordinary buffers.
    const leased=sceneLeaseResources(original.scene)
    const stack=[original.scene]
    while(stack.length&&origin===shift){
      for(let i=0;i<32&&stack.length;i++){
        const obj=stack.pop();stack.push(...obj.children)
        const geometry=obj.geometry
        // Keep the tiny smoke owner intact across a reversible rebase; its
        // own pool disposes on actual retirement, not transient terrain eviction.
        if(obj.parent===sourceAnimation?.torchSmoke?.root)continue
        if(geometry&&!shared.has(geometry)&&!leased.has(geometry)&&!evicted.has(geometry)){geometry.dispose();evicted.add(geometry);sourceEvicted++}
      }
      yield
    }
  }
  function* prepareUpcoming(){
    // Prioritize a ready destination controller over optional N+2 planning.
    if(!session.committed&&!next.character)stage('preparar física chegada',()=>createArrivalMotion(next))
    yield
    if(campaignLinkFor(link.to)){
      const plan=planCampaignLinkSteps(g,link.to);let result
      do{result=stage('planejar próximo link',()=>plan.next());if(!result.done)yield}while(!result.done)
      upcoming=result.value
    }
  }
  function begin(saved=null){
    if(session.phase!=='staged'||heightfieldQueue&&!heightfieldQueue.ready||g.i!==link.from||!g.mission.finished||g.mount?.rider||g.p.deck||campaignFarewellPending(g,link))return false
    return session.activate(()=>{
    refreshEntrance()
    original.obstacles=g.obstacles.filter(o=>!entranceSet.has(o));sourceSolids=sourceCollision()
    checkpoint=(saved?session.readCheckpoint()??saved:null)??{id:link.id,version:1,seeds:[g.data.seeds[link.from],g.data.seeds[link.to]],checkpoint:'entry',defeated:[]}
    if(g.p.swordAction){g.cancelStrike();g.p.swing=0}
    bridgeStart=g.time-g.arrival;g.climate=bridgeClimate
    next.bindEnvironmentSurface(next.field,g)
    if(g.materialRegion&&next.materialRegion){
      const base=g.materialRegion.originZ
      g.materialState.activate([g.materialRegion,next.materialRegion],[{minX:-30,maxX:30,minZ:base+layout.far,maxZ:base-72}])
    }
    stage('liberar física fonte',()=>g.disposeMotion())
    g.character=proxy;g.field=layout.fieldAt(origin);g.waves=null;g.trial=null
    // Stationary story characters stay in their own world; only the actual
    // travelling guide accompanies the player, then changes if story requires.
    for(const friend of g.friends.slice(1)){const slot=view.cast.pool.get(friend);slot?.group.removeFromParent()}
    for(const a of [...g.friends.slice(1),...g.mobs])g.send('audio-stop-emitter',a.id!=null?`actor:${a.id}`:`friend:${a.face}`)
    g.friends=[g.guide];g.links.length=0
    g.mobs.length=0;g.shots.length=0;g.warnings.length=0
    g.mode='play'
    monsters=link.encounter.map(e=>{const p=route.stationAt(route.length*e.fraction).point,m=g.enemy(e.kind,p.x,p.z,e.id);m.awake=true;m.wait=1;if(checkpoint.defeated.includes(e.id))m.hp=0;return m})
    gateArt.visible=checkpoint.checkpoint!=='cleared'
    stream=session.stream(routeProgress.plan.zones,{ahead:routeProgress.plan.ahead,behind:routeProgress.plan.behind,
      retain(z){return [g.guide,...g.mobs].some(a=>{const global=a.z+origin;if(a.hp<=0||global>=-72||global<=layout.far)return false;const s=route.project(a.x,global).s;return routeProgress.retains(z,s)})},
      prepare:z=>({value:values.get(z.id)}),
      activate(z,prepared){
        const v=prepared.value
        const chunk=chunksById.get(z.id),m=route.section(chunk.first,chunk.last);world.addTerrain(z.id,m.vertices,m.indices);loaded.add(z.id);activeChunks.set(z.id,prepared)
        session.retain(z.id,[v.root]);if(session.references(v.root)===1)bridgeRoot.add(v.root)
        for(const [i,enemy] of monsters.entries()){
          const s=route.length*link.encounter[i].fraction
          if(enemy.hp>0&&!spawned.has(enemy.id)&&s>=z.start&&s<=z.end){spawned.add(enemy.id);enemy.z-=origin;enemy.baseZ-=origin;signalNpc(enemy,g.time,g.p);g.mobs.push(enemy)}
        }
        sync()
      },
      release(z,prepared){
        if(activeChunks.get(z.id)!==prepared)return
        activeChunks.delete(z.id);session.release(z.id);if(!session.references(prepared.value.root))prepared.value.root.removeFromParent();world?.removeTerrain(z.id);loaded.delete(z.id);if(world)sync()
      },
      onError(z,e){events.push(['failure',z.id]);console.error(e)}
    })
    bridgeLampLease.mount(bridgeRoot);currentScene.add(bridgeRoot);view.animateLevel=animate;g.connection=api
    monitor.event('ponteLuzesReservadas',bridgeLampLease.preallocated?bridgeLamps.length:0)
    if(saved){
      const p=checkpointAt(layout,saved);Object.assign(g.p,{x:p.x,z:p.z,y:0,vy:0,support:0,grounded:true});Object.assign(g.guide,{x:p.x-1,z:p.z+2,y:0,vy:0,support:0})
      const v=saved.player
      // Ordinary reload retains resources; death retains canonical restart
      // health/energy policy. Pending input gestures are never replayed.
      restoreCampaignPlayer(g,v)
    }
    stage('sync entrada e checkpoint',()=>{sync();update();saveCheckpoint()})
    })
  }
  function update(allowEntry=true){
    if(session.committed||session.phase==='aborted')return
    if(!session.active){
      refreshEntrance()
      if(allowEntry&&campaignFarewellApproach(g,link)){g.mode='outro';g.send('connection-farewell',link);return}
      if(allowEntry&&campaignEntryAllowed(g,link)&&stage('entrada total',()=>begin()))g.send('connection-start',link)
      return
    }
    if(!world)return
    const z=g.p.z+origin
    if(g.mode==='play'&&z<-72&&z>layout.far&&layout.height(g.p.x,z)+g.p.y+g.p.support<-15){g.hurt(g.p,10000,true);return}
    progress=z>=-72?-(z+72):z<=layout.far?route.length+(layout.far-z):route.project(g.p.x,z).s
    climateBlend=ease(progress/route.length)
    routeProgress.advance(stream,progress)
    for(const m of monsters)if(m.hp<=0&&!checkpoint.defeated.includes(m.id)){checkpoint.defeated.push(m.id);saveCheckpoint()}
    if(checkpoint.checkpoint!=='cleared'&&IDS.every(id=>checkpoint.defeated.includes(id))){
      checkpoint.checkpoint='cleared';gateArt.visible=false;sync();saveCheckpoint();events.push(['cleared',progress])
    }
    if(!allowEntry||g.mode!=='play')return
    // Rebase only deep in the mist. Both directions before final arrival are
    // supported; geometry and physics still have identical absolute poses.
    const intents=routeProgress.intents(progress,origin===0?'source':'destination')
    if(intents.prepare&&!upcoming&&!next.character)lifecycle.add('prepare-upcoming',prepareUpcoming())
    if(intents.rebase==='destination'){stage('rebase destino',()=>moveScene(shift));evicted.clear();lifecycle.add('evict-source',evictSource())}
    if(intents.rebase==='source'){lifecycle.cancel('evict-source');stage('rebase retorno',()=>moveScene(0))}
    if(checkpoint.checkpoint==='cleared'&&origin===shift&&g.p.z<=link.arrival+.3)arrive()
  }
  function arrive(){
    if(!session.active||g.i!==link.from||checkpoint.checkpoint!=='cleared')return
    return session.commit(()=>{
    lifecycle.cancel('evict-source');returnable=false
    stage('adotar capítulo',()=>adoptCampaignLink(g,next,link))
    if(g.materialRegion&&next.materialRegion){g.materialRegion=next.materialRegion;g.materialState.activate([g.materialRegion]);g.materialState.visit()}
    g.climate={...arrivalClimate,get fieldTime(){return arrivalClimate.fieldTime},update:(t,x,z,worldTime,sampleField,zOffset)=>arrivalClimate.update(t+bridgeElapsed,x,z,worldTime,sampleField,zOffset)}
    stage('liberar física ponte',()=>{stream.dispose();bridgeRoot.removeFromParent();world.dispose();world=null})
    if(g.p.swordAction){g.cancelStrike();g.p.swing=0}
    g.field=layout.destination;g.obstacles=next.obstacles;indexObstacles(g.obstacles)
    // Retain the exact nearest section as the background silhouette. The
    // now unreachable source is released, and distant span geometry is
    // outside fog range; no visible cut at the actual Aqueronte entrance.
    const proxyChunk=values.get(chunks.at(-1).id)
    bridgeRoot.add(proxyChunk.root);gateArt.visible=false
    currentScene.add(bridgeRoot)
    stage('criar física destino',()=>{g.character=next.character??null;next.character=null;g.motionSolids=undefined;if(g.character)g.syncMotion();else createArrivalMotion(g);releaseDestinationTerrain()})
    const arrivedAt=view.age,arrivalFog=fogAt(progress)
    // A subsequent bridge may use this retained destination animation as
    // its source. Combine its outgoing mist with our short incoming fade,
    // rather than silently discarding the next bridge's veil.
    const arrivalAnimate=(t,dt,camera,motion=true)=>{targetAnimate.atmosphereOrigin=arrivalAnimate.atmosphereOrigin;targetAnimate.connectionFog=Math.max(arrivalAnimate.connectionFog||0,arrivalFog*(1-ease((t-arrivedAt)/5)));targetAnimate(t,dt,camera,motion);proxyChunk.flicker(t)}
    arrivalAnimate.torchSmoke=targetAnimate.torchSmoke;arrivalAnimate.daylight=targetAnimate.daylight;arrivalAnimate.atmosphereOrigin=atmosphereBase+shift;view.animateLevel=arrivalAnimate
    view.builtField=g.field;view.builtMossHabitat=g.mossHabitat??null;view.art=targetArt;view.cast.friends=g.friends.map(a=>view.cast.pool.get(a))
    g.connection=null;g.connectionMouth=campaignLinkFor(g.i)?-1:1;delete g.data.connection;stage('checkpoint chegada',()=>g.save())
    // Release source-only actor rigs and their empty instance batches;
    // the protagonist, guide and all reserved destination kinds remain.
    const kinds=new Set(['player','friend',...g.region.threats,g.region.boss])
    const dropped=view.cast.slots.filter(s=>!kinds.has(s.pose.kind)||(s.pose.kind==='friend'&&!view.cast.friends.includes(s)))
    for(const slot of dropped){view.cast.pool.retire(slot);slot.run.dispose?.()}
    byLink.delete(link.id)
    const usedBatches=new Map()
    for(const slot of view.cast.slots)for(const part of slot.parts)usedBatches.set(part.batch,(usedBatches.get(part.batch)||0)+1)
    for(const [key,batch] of view.cast.batches)if(!usedBatches.has(batch)){
      batch.mesh.removeFromParent();batch.mesh.dispose();view.cast.batches.delete(key)
    }else batch.allocated=usedBatches.get(batch)
    // Detach old guides/residents before computing the retained resources;
    // otherwise their own meshes falsely keep themselves alive forever.
    for(const slot of dropped)slot.group.removeFromParent()
    sourceAnimation?.torchSmoke?.dispose()
    const retiredScene=original.scene,retiredChunks=[...values].filter(([,v])=>v!==proxyChunk)
    original.scene=null;original.animate=null;original.art=null;sourceAnimation=null;fixedSourceChildren.clear()
    for(const [id] of retiredChunks)values.delete(id);allBridge=[proxyChunk]
    lifecycle.add('release-source',(function*(){
      const retained=sharedResources(currentScene,view.cast),released=new Set();yield
      for(const slot of dropped){yield* disposeSteps(slot.group,retained,32,released);yield}
      for(const geometry of evicted)retained.add(geometry)
      yield* disposeSteps(retiredScene,retained,32,released);retiredScene.clear();yield
      for(const [,v] of retiredChunks){yield* disposeSteps(v.root,retained,32,released);v.root.clear();yield}
    })())
    events.push(['release',link.from===0?'selva':link.id+':source'],['release','bridge'],['arrival',progress]);stage('preparar link seguinte',()=>g.send('connection-arrival',link))
    })
  }
  function storeMaterialRegion(r){
    if(r===g.materialRegion)g.storeProps()
    else persistPreparedMaterialRegion(g,next)
  }
  function removeMaterialCrate(r){
    if(r===g.materialRegion){original.obstacles=original.obstacles.filter(o=>o!==r.crate);sourceSolids=sourceCollision()}
    else{next.obstacles=next.obstacles.filter(o=>o!==r.crate);destSolids=destinationCollision()}
    storeMaterialRegion(r);sync()
  }
  const api={link,begin,update,
    applyCloudDetail(detail){
      if(session.active)return false
      // The current view is also one of these scenes; repeated application
      // is idempotent. A staged destination shares its own sky/river uniforms.
      const source=setSceneCloudDetail(original.scene,detail),destination=setSceneCloudDetail(targetScene,detail)
      return source||destination
    },
    materialFootfall(contact){
      const z=contact.at.z+origin
      const dest=z<=layout.far,source=z>=-72
      const useDest=dest||(!source&&origin===shift)
      const env=useDest?next.environment:g.environment
      return env.react({...contact,at:{...contact.at,z:useDest?z-shift:z},...(!dest&&!source?{materialOverride:'stone'}:{})})
    },
    updateMaterialEnvironment(dt,rain){
      for(const r of g.materialState.regions){const burning=r.crate?.heat;r.environment.update(dt,rain);if(burning&&!r.crate.strength)removeMaterialCrate(r)}
    },
    materialIgnite(r){
      if(r.environment.react({type:'ignite',object:r.crate}))storeMaterialRegion(r)
    },
    recordCheckpoint(){
    if(!session.active||!checkpoint)return
    if(g.materialRegion&&next.materialRegion)storeMaterialRegion(next.materialRegion)
    checkpoint.player=captureCampaignPlayer(g)
    recordCampaignDestinationWeather(g,next,checkpoint,link)
    session.writeCheckpoint(checkpoint)
  },onDefeat(m){if(!session.active||!IDS.includes(m.id)||checkpoint.defeated.includes(m.id))return;checkpoint.defeated.push(m.id);session.writeCheckpoint(checkpoint)},get active(){return session.active},get committed(){return session.committed},get progress(){return progress},get origin(){return session.origin.z},
    get target(){if(progress>=route.length)return {x:0,z:link.arrival};const s=route.stationAt(Math.min(route.length,Math.max(0,progress+8))).point;return {x:s.x,z:s.z-origin}},
    get goal(){return checkpoint?.checkpoint==='cleared'?'Siga para '+targetName:'Atravesse a ponte · vença as sombras'},
    get checkpoint(){return checkpoint},events,route,timing,
    get heightfieldPreparation(){return heightfieldQueue?{ready:heightfieldQueue.ready,failed:heightfieldQueue.failed,target:heightfieldQueue.targetRevision,applied:heightfieldQueue.appliedRevision,pending:heightfieldQueue.pendingParts}:null},get upcoming(){return upcoming},get lifecycle(){return lifecycle},get sourceEvicted(){return sourceEvicted},get returnable(){return returnable},work(){if(heightfieldQueue&&!heightfieldQueue.ready&&!heightfieldQueue.failed){heightfieldQueue.work();return}lifecycle.step()},
    dispose(){if(retiring)return;retiring=true;releaseDestinationTerrain();heightfieldVisit?.detachBridge(heightfieldBridge);if(session.committed){lifecycle.cancel('prepare-upcoming');lifecycle.cancel('next-link');lifecycle.drain('release-source');lifecycle.dispose();session.dispose();return}lifecycle.dispose();next.disposeForestVisit();next.disposeMotion();stream?.dispose();world?.dispose();world=null;bridgeLampLease?.restore();
      // Active traversal may have rebased to a different scene. Only an
      // ordinary pre-entry retry can reuse the original render world.
      if(session.active)view.builtField=null;
      entrance.removeFromParent();bridgeRoot.removeFromParent();const retained=sharedResources(view.scene,view.cast);dispose(entrance,retained);for(const v of values.values())dispose(v.root,retained);values.clear();if(!session.committed&&targetScene!==view.scene){targetAnimate.torchSmoke?.dispose();dispose(targetScene,retained);targetScene.clear()}if(!session.committed&&original.scene&&original.scene!==view.scene){sourceAnimation?.torchSmoke?.dispose();dispose(original.scene,retained);original.scene.clear()}session.dispose()}
  }
  session.prepare(()=>{
    if(!world||values.size!==chunks.length||!targetScene.children.length)throw Error('Incomplete staged bridge')
    // This iterator may have yielded across a real pause. Match the tier
    // actually applied to the source, not a request pending on an active
    // connection. The destination has not yet been presented/rendered.
    setSceneCloudDetail(targetScene,view.builtCloudTier??resolveCloudDetail(view.settings.quality,view.settings.cloudDetail??DEFAULT_CLOUD_PREFERENCE))
    handedOff=true
    try{refreshEntrance()}catch(error){handedOff=false;throw error}
  })
  if(heightfieldBridge)heightfieldVisit.attachBridge(heightfieldBridge)
  return api
  }finally{if(!handedOff){
    releaseDestinationTerrain();bridgeLampLease?.restore();session.dispose();stagingWorld?.dispose();next.disposeForestVisit();next.disposeMotion();stagingEntrance?.removeFromParent();stagingBridgeRoot?.removeFromParent()
    const retained=sharedResources(view.scene,view.cast);if(stagingEntrance)dispose(stagingEntrance,retained);if(stagingBridgeRoot)dispose(stagingBridgeRoot,retained);for(const root of stagedRoots)dispose(root,retained);dispose(targetScene,retained);targetScene.clear();if(stagingEntranceSolids.length){const set=new Set(stagingEntranceSolids);g.obstacles=g.obstacles.filter(o=>!set.has(o));indexObstacles(g.obstacles);g.motionSolids=undefined;if(g.character)g.syncMotion()}reservations.delete(view.cast);view.builtField=null
  }}
}

function sharedResources(scene,cast){
  return retainedPresentationResources([scene,...cast.slots.map(s=>s.group),...[...cast.batches.values()].map(b=>b.mesh)],[cast.art.tex.sky,cast.art.tex.light,cast.art.tex.water,...cast.art.tex.tiles,...Object.values(cast.art.tex.plants).map(a=>a.tex),...cast.art.tex.armor])
}


export const attachFirstLink=attachCampaignLink
