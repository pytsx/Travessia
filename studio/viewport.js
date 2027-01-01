import {mountLivingLandscape} from './living-landscape.js'
import {bindingTime,sequenceFrame} from './sequence.js'
import {createStudioPlayerViewBinding} from './player-scene-binding.js'
import {bodyClips,createBodyActions} from '@travessia/engine/body-actions'
import {mountConstruction} from './authoring/construction.js'
import {compileLibrary} from './authoring/library.js'
import {playback} from './authoring/playback.js'
import {studioSurfaceDetail} from './surface-detail.js'
import {responsiveSurface} from '@travessia/engine/material-relations'
import {surfacePool} from '@travessia/engine/pbr-surfaces'
import {mountImportedSurfaceMaterials} from './glb-material-presentation.js'
import {mountRiverCrossing} from '@travessia/engine/river-crossing'
import {createLocalLights} from '@travessia/engine/local-lights'
import {compileStudioLocalLights} from './local-light-authoring.js'
import {createStudioCameraProfile,createStudioOpticsProfile} from './play-profile.js'
import { navigationOverlay } from './navigation-overlay.js'
import {setStudioVisibility} from './scene-transition.js'
import { actorOutfit, studioActorArchetype } from './wardrobe-catalog.js'
import { applyStudioOutfit } from './wardrobe.js'
import { ActorPool, releasePresentationResources, retainedPresentationResources } from '@travessia/engine'
import * as T from '@travessia/engine/three'
import { finishSteps, clamp } from '@travessia/engine'
import { loadTerrainTexturePack } from '@travessia/engine/terrain-textures'
import { Display, sectors, createTerrainResidency, streakBatch, projectedAreaMarker, createAreaMarkerLayer, configureSceneAtmosphere, enableLayeredAtmosphere, updateSceneAtmosphere, terrainSurfaceSteps, shallowWaterSurface, waveTexture, sceneAtmosphereDensity, createVegetationWindClock, defineVegetationWind, attachVegetationWind, vegetationPolicy, vegetationFogRange, atmosphereVisibilityProfile, withAtmosphereVisibility } from '@travessia/engine/graphics'
import vegetationPack from '@travessia/engine/vegetation-pack'
import {decodeVegetationPack,createVegetationCatalogue} from '@travessia/engine/vegetation-catalogue'
import {
  actors,
  clipMixer,
  fittedOutfit,
  humanCharacter,
} from '@travessia/engine/humans'
import { instantiateModel, modelSurfaceSlots, modelSurfaceSlotAt } from '@travessia/engine/assets'
import {mountStudioVoxelPreview} from './voxel-preview.js'
import {createTerrainPortGroup} from '@travessia/engine/rigid-bodies'
import {terrainEntityLimit} from "./terrain-profile.js"
import { extent, isSectorWorld, worldExtent, physicalTerrainExtent, actorSpec, studioSpec } from './world.js'
import { characterController } from '@travessia/engine/character-controller'
import { createOutdoorEnvironment, environmentValues } from './environment.js'

const colors = { block: 0x8aa6b9, ball: 0xf6bd66, target: 0xf0745c, platform: 0x7d9e9a }
const geometries = {
  block: new T.BoxGeometry(1, 1, 1),
  ball: new T.SphereGeometry(0.5, 24, 16),
  target: new T.CylinderGeometry(0.5, 0.5, 1, 24),
  platform: new T.BoxGeometry(2, 0.18, 2),
}

export { loadModel } from '@travessia/engine/assets'

export function viewport(canvas, assets, onTransform = {}) {
  const {TransformControls,OrbitControls,vfxPreview,changedTransform,projectTransform,snapSteps,transformTestGeometry}=onTransform.authorPorts??{}
  const display = Display.forGame(canvas,studioSpec,{surfaceSize:()=>{
    const {clientWidth:width,clientHeight:height}=canvas
    if(!width||!height)return null
    return {width,height,pixelRatio:Math.min(devicePixelRatio,1.5,Math.sqrt(1.7e6/(width*height)))}
  }})
  const { gl, cam } = display
  const crosshair=canvas.parentElement.querySelector('.studio-crosshair')
  function projectReticle(point){
    if(!crosshair)return
    if(point){crosshair.style.left=50*(1+point.x)+'%';crosshair.style.top=50*(1-point.y)+'%'}
    else{crosshair.style.removeProperty('left');crosshair.style.removeProperty('top')}
  }
  const scene = new T.Scene()
  scene.background = new T.Color(0x172733)
  const navigation=navigationOverlay(scene)
  if(typeof __TEST__!=='undefined'&&__TEST__)Object.defineProperty(canvas,'__studioNavigationTest',{value:()=>{
    const group=scene.getObjectByName('StudioNavigationDiagnostic')
    const line=group?.getObjectByName('DetourRoute')
    return {objects:group?.children.length??0,points:line?.geometry.attributes.position.count??0,gl:gl.getContext().getError()}
  }})
  configureSceneAtmosphere(scene,studioSpec.visuals.fog)
  const editor=(typeof __PUBLISHED_RUNTIME__==='undefined'||!__PUBLISHED_RUNTIME__)&&onTransform.editor
  const orbit = editor?new OrbitControls(cam,canvas):{target:new T.Vector3(),enabled:false,update(){cam.lookAt(this.target)}}
  const gizmo = editor?new TransformControls(cam,canvas):null
  const proxy = editor?new T.Object3D():null
  if(gizmo){scene.add(proxy,gizmo.getHelper())
  // Editor affordances are not scenery; remain legible at maximum zoom.
  gizmo.getHelper().traverse(o=>{if(o.material)for(const m of Array.isArray(o.material)?o.material:[o.material])m.fog=false})
  gizmo.setSize(0.85)
  gizmo.enabled = false}
  orbit.target.set(0, 0.6, 0)
  cam.position.set(8, 9, 13)
  orbit.maxPolarAngle = Math.PI * 0.495
  orbit.minDistance = 1.6
  orbit.maxDistance = 60
  orbit.update()
  const sun = new T.DirectionalLight(0xffe2b5, 2.2)
  sun.position.set(-8, 14, 6)
  const hemi = new T.HemisphereLight(0xc4dffc, 0x50514a, 1.7)
  scene.add(sun, hemi)
  const fill=new T.DirectionalLight(0xffd49f,0)
  fill.position.set(3,6,4)
  let sequenceZoom=1
  const terrain = new T.Mesh(
    undefined,
    new T.ShaderMaterial({
      uniforms: { contact: { value: new T.Vector3(0, 0, 0) }, contour: { value: 0 } },
      vertexShader: `varying vec3 p;
      void main() { p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); }`,
      fragmentShader: `varying vec3 p; uniform float contour; uniform vec3 contact;
      float grid(vec2 pos) {
        vec2 w = max(fwidth(pos), vec2(.0001));
        vec2 d = abs(fract(pos - .5) - .5) / w;
        return 1. - min(1., min(d.x, d.y));
      }
      void main() {
        vec3 col = mix(vec3(.067,.098,.113), vec3(.098,.153,.155), clamp((p.y+3.)/6.,0.,1.)*contour);
        col += vec3(.042,.06,.069)*grid(p.xz) + vec3(.052,.08,.09)*grid(p.xz/5.);
        col = mix(col, vec3(.18,.33,.40), .65*max(1.-smoothstep(.025,.065,abs(p.x)), 1.-smoothstep(.025,.065,abs(p.z))));
        col = mix(col, vec3(.027,.051,.075), smoothstep(14.,56.,length(cameraPosition-p)));
        vec2 delta=p.xz-contact.xy;
        col*=1.-contact.z*exp(-dot(delta,delta)*7.);
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }`,
    }),
  )
  // Picking and authored river collisions keep the full, immutable grid.
  // Only the visual index is compacted. Neither streamed nor voxel terrain
  // uses this path.
  let groundView, groundIndex
  function pickGround() {
    if (voxelPreview || residentTerrain)
      return ray.intersectObject(voxelPreview?.root ?? scene.getObjectByName('ResidentTerrain'), true)[0]?.point
    const geo = terrain.geometry
    if (!groundView) return ray.intersectObject(terrain, false)[0]?.point
    const index = geo.index, count = geo.drawRange.count
    try {
      geo.setIndex(groundIndex)
      geo.setDrawRange(0, groundIndex.count)
      return ray.intersectObject(terrain, false)[0]?.point
    } finally {
      geo.setIndex(index)
      geo.setDrawRange(0, count)
    }
  }
  const labMaterial=terrain.material
  let sectorPhysics, residentTerrain, terrainPorts, voxelPreview, voxelEditView, activeExtent=extent,activeDoc
  function disposeSectors(){voxelPreview?.dispose();voxelPreview=undefined;residentTerrain?.dispose();terrainPorts?.dispose();sectorPhysics?.dispose();residentTerrain=sectorPhysics=terrainPorts=undefined}
  let living, outdoor, environmentKey, climateState, terrainTextures, terrainTexturePending, climate, basin, water, ripples, river, riverPhysics
  function disposeRiver(){if(!river)return;river.dispose();river=riverPhysics=undefined;ripples?.dispose();ripples=undefined}
  function disposeWater(){disposeRiver();water?.dispose();water=undefined;ripples?.dispose();ripples=undefined}
  scene.add(terrain)
  const objects = new T.Group()
  scene.add(objects)
  const indicator=editor?new T.Box3Helper(new T.Box3(),0xffd584):null
  if(indicator){indicator.visible=false;indicator.material.fog=false;scene.add(indicator)}
  const ray = new T.Raycaster()
  const mouse = new T.Vector2()
  const projectiles = streakBatch(200)
  const amber = new T.Color(0xffa443)
  const tail = new T.Vector3()
  scene.add(projectiles.mesh)
  const visuals = new Map(),emptyGroup=new Set()
  const localLights=createLocalLights(scene,{resolveAnchor:id=>visuals.get(Number(id))?.root})
  // Studio owns this explicitly selected authored-GLB profile and preview
  // climate. No Divina species, asset pack or rules are imported.
  const windClock=createVegetationWindClock(),windProfile=defineVegetationWind({amplitude:.16,space:'world',attribute:'_bend'})
  const windPolicy=vegetationPolicy({near:15,mid:30,range:45,smallRadius:0})
  const windFrustum=new T.Frustum(),windVP=new T.Matrix4()
  const catalogueWindClock=createVegetationWindClock()
  // Keep existing authored root/segment LOD policy. Native pass frusta can
  // additionally reject individual wood, foliage and cover meshes.
  const conservativeCatalogueCulling=!(typeof __TEST__!=='undefined'&&__TEST__&&new URLSearchParams(globalThis.location?.search).get('vegetationCull')==='0')
  let catalogueDraws
  let windObjects=0,catalogue,cataloguePending
  if(typeof __TEST__!=='undefined'&&__TEST__){
    let error=0
    Object.defineProperty(window,'__studioVegetationTest',{value:Object.freeze({
      snapshot:()=>{
        const next=gl.getContext().getError();if(next)error=next
        return {frame:testFrame,camera:cam.position.toArray(),cameraQuaternion:cam.quaternion.toArray(),
          draws:catalogueDraws,enabled:conservativeCatalogueCulling,
          time:windClock.time.value,strength:windClock.strength.value,catalogueTime:catalogueWindClock.time.value,catalogueStrength:catalogueWindClock.strength.value,gl:error,
          objects:[...visuals.entries()].map(([id,v])=>({id,visible:v.root.visible,weighted:v.wind?.weighted??0,padding:v.wind?.padding??0,asset:v.vegetation?.definition?.label??null,lod:v.vegetation?.lod??null}))}
      }
    })})
  }

  let actorDisposals=0
  const bodySequences=new WeakMap()
  const actorKey=e=>studioActorArchetype(e)+(bodySequences.has(e)?':composed':'')
  const actorPool=new ActorPool({
    identity:e=>e.id,archetype:actorKey,
    bind:(visual,e,lease)=>visual.bind(e,lease),
    detach:visual=>objects.remove(visual.root),
  })
  let loadingActors, actorData, selected, player, posePreview,library,performanceView
  let construction
  const detail=studioSurfaceDetail()
  const materials=surfacePool({budgetBytes:24*1024*1024})
  function resetPlayback(){
    performanceView?.dispose()
    performanceView=library?playback(library,{sequence:activeDoc?.sequence,scene,cam,height:(x,z)=>worldField.height(x,z),
      visuals,player,clips:actorData?.clips,particles:studioSpec.budgets.particles,storm:!!activeDoc.stormEvent}):undefined
  }
  let entities = new Map(), worldField, mode = 'translate', snapping = true
  let transformEnabled = false, gesture = false, drag = null
  const snapshot = () => ({
    position: proxy.position.clone(),
    scale: proxy.scale.clone(),
    yaw: T.MathUtils.radToDeg(Math.atan2(2*(proxy.quaternion.w*proxy.quaternion.y + proxy.quaternion.x*proxy.quaternion.z), 1-2*(proxy.quaternion.y**2 + proxy.quaternion.z**2))),
  })
  function orbitState() { if(gizmo)orbit.enabled = !player && !gizmo.dragging && !(gizmo.enabled && gizmo.axis) }
  function placeProxy(entity) {
    const object = visuals.get(entity.id)?.root
    if (!object) return
    proxy.position.copy(object.position)
    proxy.rotation.set(0,T.MathUtils.degToRad(entity.kind === 'platform' ? 0 : entity.yaw),0)
    proxy.scale.setScalar(entity.scale)
    proxy.updateMatrixWorld()
  }
  function updateGizmo() {
    if(!gizmo)return
    const entity = entities.get(selected)
    const available = transformEnabled && !player && entity && !(mode === 'rotate' && entity.kind === 'platform')
    if (!available) { gizmo.detach(); gizmo.enabled = false; orbitState(); return }
    if (!drag) {
      placeProxy(entity)
      gizmo.attach(proxy)
    }
    gizmo.enabled = true
    orbitState()
  }
  function configureGizmo() {
    if(!gizmo)return
    gizmo.setMode(mode)
    gizmo.setSpace('world')
    gizmo.showX = gizmo.showZ = mode !== 'rotate'
    gizmo.showY = true
    gizmo.showXY = gizmo.showYZ = gizmo.showXZ = mode !== 'rotate'
    gizmo.showXYZE = gizmo.showE = false
    gizmo.setTranslationSnap(snapping ? snapSteps.translate : null)
    gizmo.setRotationSnap(snapping ? T.MathUtils.degToRad(snapSteps.rotate) : null)
    gizmo.setScaleSnap(snapping ? snapSteps.scale : null)
    updateGizmo()
  }
  function pick(event, mode) {
    const box = canvas.getBoundingClientRect()
    mouse.set(
      (2 * (event.clientX - box.left)) / box.width - 1,
      1 - (2 * (event.clientY - box.top)) / box.height,
    )
    ray.setFromCamera(mouse, cam)
    if (mode === 'ground') return pickGround()
    const hits=ray.intersectObject(objects,true)
    let obj=hits.find(({object})=>{
      for(let node=object;node;node=node.parent)if(!node.visible)return false
      return true
    })?.object
    const hitMesh=obj
    while (obj && obj.parent !== objects) obj = obj.parent
    const id=obj?.userData.id
    if(mode==='detail'&&id!==undefined){
      const imported=visuals.get(id)?.importedModel
      const slot=imported&&modelSurfaceSlotAt(imported.root,hitMesh)
      return {id,...(imported?{asset:imported.asset,slot:slot&&surfaceSlots(id).find(s=>s.id===slot.id)}:{})}
    }
    return id
  }
  function surfaceSlots(id,expectedAsset){
    const imported=visuals.get(id)?.importedModel
    if(!imported||expectedAsset!==undefined&&imported.asset!==expectedAsset)return Object.freeze([])
    const slots=modelSurfaceSlots(imported.root)
    return imported.wind?Object.freeze(slots.map(s=>Object.freeze({...s,eligible:false,reasons:Object.freeze([...s.reasons,'wind'])}))):slots
  }
  let grab
  function releaseGrab(){
    const contact=grab
    grab=null
    if(!contact)return
    if(canvas.hasPointerCapture(contact.pointer))canvas.releasePointerCapture(contact.pointer)
    canvas.style.cursor=''
  }
  function cancelTransform() {
    releaseGrab()
    if (!drag) return false
    drag = null
    gizmo.reset()
    gizmo.pointerUp(null)
    gizmo.disconnect()
    gizmo.connect(canvas)
    canvas.style.touchAction = 'none'
    updateGizmo()
    onTransform.cancel?.()
    return true
  }
  // Capture resets the selection guard before the official controls handle
  // the new pointer. Their hover axis steals orbit only while on the gizmo.
  if(gizmo){
  canvas.addEventListener('pointerdown', event => {
    gesture = false
    if (gizmo.enabled && event.button === 0) {
      const rect = canvas.getBoundingClientRect()
      gizmo.pointerHover({ x: 2*(event.clientX-rect.left)/rect.width-1, y:1-2*(event.clientY-rect.top)/rect.height, button:0 })
    }
  }, true)
  // A surface drag owns the left button only on a visible object. The
  // official axis controls keep priority, empty space remains OrbitControls.
  canvas.addEventListener('pointerdown',e=>{
    if(e.button!==0||!e.isPrimary||e.shiftKey||e.ctrlKey||e.altKey||e.metaKey||
      gizmo.enabled&&gizmo.axis||!onTransform.canGrab())return
    const id=pick(e,'object')
    if(!id)return
    const point=pick(e,'ground')
    if(!point)return
    e.stopImmediatePropagation()
    canvas.focus({preventScroll:true})
    canvas.setPointerCapture(e.pointerId)
    grab={id,point,x:e.clientX,y:e.clientY,pointer:e.pointerId}
    canvas.style.cursor='grabbing'
  },true)
  canvas.addEventListener('pointermove',e=>{
    if(!grab||e.pointerId!==grab.pointer)return
    e.stopImmediatePropagation()
    if(!drag){
      if(Math.hypot(e.clientX-grab.x,e.clientY-grab.y)<5)return
      if(!onTransform.canGrab())return releaseGrab()
      const contact=grab
      // Changing selection may invalidate a previous gizmo, but the
      // pointer capture belongs to this transaction.
      grab=null
      if(selected!==contact.id&&!onTransform.group.has(contact.id))onTransform.pick(contact.id)
      grab=contact
      if(!transformEnabled||selected!==grab.id&&!onTransform.group.has(grab.id))return releaseGrab()
      gesture=true
      drag={direct:true,entity:entities.get(selected),mode:'translate',start:snapshot(),next:null}
      onTransform.start()
    }
    const point=pick(e,'ground')
    if(!point){drag.next=null;canvas.style.cursor='not-allowed';return}
    canvas.style.cursor='grabbing'
    const position=drag.start.position.clone()
    position.x+=point.x-grab.point.x
    position.z+=point.z-grab.point.z
    drag.next=projectTransform(drag.entity,'translate',drag.start,{position},snapping,terrainEntityLimit(activeDoc,drag.entity))
    if(drag.next)onTransform.preview(drag.next)
  },true)
  canvas.addEventListener('pointerup',e=>{
    if(!grab||e.pointerId!==grab.pointer||e.button!==0)return
    e.stopImmediatePropagation()
    const id=grab.id
    releaseGrab()
    if(drag?.direct)finishTransform()
    else if(onTransform.canGrab())onTransform.pick(id)
  },true)
  canvas.addEventListener('pointercancel', cancelTransform)
  canvas.addEventListener('lostpointercapture', () => { if (drag||grab) cancelTransform() })
  gizmo.addEventListener('axis-changed', orbitState)
  gizmo.addEventListener('dragging-changed', orbitState)
  gizmo.addEventListener('mouseDown', () => {
    const entity = entities.get(selected)
    if (!entity || !transformEnabled) return
    gesture = true
    drag = { entity, mode, start: snapshot(), next: null }
    onTransform.start?.()
  })
  gizmo.addEventListener('objectChange', () => {
    if (!drag) return
    drag.next = projectTransform(drag.entity, drag.mode, drag.start, snapshot(), snapping,terrainEntityLimit(activeDoc,drag.entity))
    if (drag.next) onTransform.preview?.(drag.next)
  })
  function finishTransform(){
    if (!drag) return
    const { entity, next } = drag
    drag = null
    // Official controls complete their pointer lifecycle before document rebuild.
    queueMicrotask(() => {
      if (changedTransform(entity, next)) onTransform.commit?.(entity.id, next)
      else { updateGizmo(); onTransform.cancel?.() }
    })
  }
  gizmo.addEventListener('mouseUp',finishTransform)
  }
  // Test builds expose only read-only facts/geometry from the real controls.
  // The browser proof still uses native pointer input; release builds omit
  // this entire observer and its helper through the build-time constant.
  let testFrame = 0, testPreviews = 0
  if (typeof __TEST__ !== 'undefined' && __TEST__) {
    // Keep pixel dimensions identical across A/B captures even on software GL.
    if (new URLSearchParams(location.search).has('vfxProof')) display.adapt = undefined
    if(gizmo){
    const geometry = transformTestGeometry(gizmo, cam, canvas)
    gizmo.addEventListener('objectChange', () => { if (drag) testPreviews++ })
    Object.defineProperty(window, '__studioTransformTest', { value: Object.freeze({
      ...geometry,
      segmentObjects:()=>[...visuals].map(([id,{root}])=>({id,identity:root.uuid,visible:root.visible,position:root.position.toArray()})),
      state: () => ({
        frame: testFrame, previews: testPreviews, enabled: gizmo.enabled,
        axis: gizmo.axis, mode:gizmo.mode, dragging:gizmo.dragging,
        orbit:orbit.enabled, selected, preview:drag?.next??null,
        pointStart:gizmo.pointStart.toArray(), cameraPosition:cam.position.toArray(), cameraQuaternion:cam.quaternion.toArray(),
      }),
    }) })
    }else Object.defineProperty(window,'__studioTransformTest',{value:Object.freeze({segmentObjects:()=>[...visuals].map(([id,{root}])=>({id,identity:root.uuid,visible:root.visible,position:root.position.toArray()}))})})
  }
  if(typeof __TEST__!=='undefined'&&__TEST__){
    Object.defineProperty(canvas,'__studioActorPoolTest',{value:()=>({stats:actorPool.stats(),disposedResources:actorDisposals,actors:[...visuals].filter(([,v])=>v.bind).map(([id,v])=>({id,uuid:v.root.uuid,x:entities.get(id).x,action:entities.get(id).action,model:entities.get(id).model,outfit:actorOutfit(entities.get(id)),panel:v.root.getObjectByName('Studio utility vest')?.geometry.attributes.position.count??0,socket:v.root.getObjectByName('Studio utility clip')?.parent.name??null}))})})
    Object.defineProperty(canvas,'__studioEnvironmentTest',{value:()=>({
      outdoor:!!outdoor, hdr:display.postprocessing,
      material:terrain.material.type, surface:environmentKey?JSON.parse(environmentKey).surface:'plain', texture:!!terrain.material.map?.isTexture, mappedNormal:!!terrain.material.normalMap, mappedRoughness:!!terrain.material.userData.terrainWet, bump:terrain.material.bumpScale??(outdoor?.procedural?terrain.material.normalScale.x/5:null), procedural:outdoor?.procedural??null, sky:!!scene.getObjectByName('Sky'),
      rain:!!scene.getObjectByName('Rain')?.visible, time:climateState?.time??null,
      fog:climateState?.fog??null,swell:climateState?.swell??null,
      water:water?{level:basin.level,columns:basin.columns,rows:basin.rows,
        clock:water.mesh.material.uniforms.clock.value,swell:water.mesh.material.uniforms.swell.value,
        pulses:water.mesh.material.uniforms.count.value,reflection:water.mesh.material.uniforms.mirrorActive.value,
        geometry:water.mesh.geometry.getAttribute('depth').count}:null,
    })})
  }
  const markerLayer = createAreaMarkerLayer(scene)
  const exits=createAreaMarkerLayer(scene)
  function showExit(){
    exits.clear()
    const m=activeDoc?.mission
    if(!m)return
    const item={x:m.x,z:m.z,radius:m.radius,shape:'ring',innerRadius:.88*m.radius,color:0xfbc471}
    exits.sync([item],{create:i=>projectedAreaMarker(worldField,i),progress:()=>1})
  }
  const boundaryLayer = createAreaMarkerLayer(scene)
  let boundaryPreviewView=null
  function clearBoundaryPreview(){
    boundaryLayer.clear()
    if(!boundaryPreviewView)return
    const saved=boundaryPreviewView;boundaryPreviewView=null
    cam.position.copy(saved.position);orbit.target.copy(saved.target);orbit.update()
  }
  const boundaryFog=atmosphereVisibilityProfile({distance:1.75,transmittance:.008,color:0x788892,horizon:1,layer:{near:.08,height:4.5,variation:.08,frequency:.45,far:3.1}})
  const playerEye = new T.Vector3()
  const editPosition = new T.Vector3()
  let editFov

  function dressed(rig, owned, blue, source) {
    const outfit = studioSpec.assets[studioSpec.character.outfit]
    const coat = new T.Color(blue ? outfit.coat : 0x487962)
    const trousers = new T.Color(outfit.trousers)
    const skin = new T.Color(outfit.skin), shoes = new T.Color(outfit.shoes)
    const mesh = fittedOutfit(rig, source, { coat, trousers, skin, shoes })
    owned.push(mesh.geometry, mesh.material, rig.skeleton)
  }
  function previewObject(type){
    const root=new T.Group(),owned=[]
    if(Object.hasOwn(geometries,type)){
      const material=new T.MeshStandardMaterial({color:colors[type],roughness:.76})
      owned.push(material)
      const mesh=new T.Mesh(geometries[type],material)
      mesh.position.y=type==='platform'?.09:.5
      root.add(mesh)
    }else if(type==='actor'||type==='player'||Object.hasOwn(onTransform.authorPorts.roles,type)){
      const model=type==='player'?activeDoc.model??studioSpec.character.model:activeDoc.entities.length%2?'woman':'man'
      const rig=humanCharacter(root,actorData,actorSpec,{model})
      dressed(rig,owned,false,rig.source)
      rig.face({owned})
      const pose=rig.motion({floor:()=>0,scale:1,clock:0})
      pose(.016,{x:0,z:0,yaw:0,moving:0,grounded:true},{action:'idle',loop:true})
    }else root.add(catalogue.instantiate(type).root)
    return {root,owned}
  }
  const tools=editor?onTransform.authorPorts.sceneTools({scene,gl,create:previewObject,visuals,
    height:(x,z)=>worldField.height(x,z)}):null
  function removeObj(visual) {
    if(!visual.importedModel){objects.remove(visual.root);releasePresentationResources(visual.owned);return}
    // Imported surface, wind and rig/mixer leases are independent. A
    // failed disposer cannot strand the other private presentation owners.
    const errors=[],released=new Set()
    try{objects.remove(visual.root)}catch(error){errors.push(error)}
    for(const resource of visual.owned)try{releasePresentationResources([resource],undefined,released)}catch(error){errors.push(error)}
    if(errors.length===1)throw errors[0]
    if(errors.length)throw new AggregateError(errors,'Imported model release failed')
  }
  function put(e, foundation, field) {
    const root = new T.Group()
    const owned = []
    let animate, poseRig, wind, vegetation, importedSurface, importedModel
    if (e.kind === 'actor') {
      const model = e.model ?? (e.id % 2 ? 'man' : 'woman')
      const rig=humanCharacter(root,actorData,actorSpec,{model})
      dressed(rig,owned,false,rig.source)
      applyStudioOutfit(rig,owned,actorOutfit(e),model)
      const face=rig.face({owned})
      let current=e,previous=0,bound=false
      const composed=bodySequences.has(e)
      const pose=rig.motion({...(composed?{contextual:[...actorSpec.actions,...bodyClips]}:{}),floor:(x,z)=>worldField.height(x,z)+current.y,scale:e.scale,clock:e.id*.37})
      const bodyPose=composed?createBodyActions(rig,actorData.clips,pose):null
      const actor={x:e.x,z:e.z,yaw:e.yaw*Math.PI/180,moving:0,grounded:true}
      const shadows=[]
      root.traverse(o=>{if(o.isMesh)shadows.push([o,o.castShadow,o.receiveShadow])})
      const visual={root,owned,shadows,poseRig:rig,faceFeatures:face,bind(next,{wasFree}){
        // The editor restarts its simulation clock on rebuild. Retain the
        // rig, not the previous timeline or action blend.
        if(bound&&(wasFree||next!==current)){pose.reset(next.id*.37);previous=0}
        bound=true
        current=next
        Object.assign(actor,{x:next.x,z:next.z,yaw:next.yaw*Math.PI/180})
        root.userData.id=next.id
      },animate(time,posture,native){
        if(time<previous){pose.reset(current.id*.37);previous=0}
        const dt=Math.min(.1,Math.max(0,time-previous)),sequence=bodySequences.get(current)
        const local=sequence?bindingTime(activeDoc?.sequence,sequence,time):null
        if(native) {Object.assign(actor,native);pose(dt,actor,{walking:native.moving>.01,grounded:native.grounded,loop:true})}
        else if(sequence&&local!==null&&(!posture||(posture.kind==='rest'&&posture.capability==='idle'))&&(sequence.loop||local<sequence.plan.duration))
          bodyPose(dt,actor,sequence.plan,local%sequence.plan.duration)
        else {Object.assign(actor,{x:current.x,z:current.z,yaw:current.yaw*Math.PI/180,moving:0,grounded:true});pose(dt,actor,{action:posture?.capability??current.action,loop:true})}
        face.animate(time)
        previous=time
      }}
      actorPool.reserve(e,()=>visual)
      return visual
    } else if(e.kind==='vegetation'){
      vegetation=catalogue.instantiate(e.asset)
      root.add(vegetation.root)
      if(typeof __TEST__!=='undefined'&&__TEST__)vegetation.root.traverse(mesh=>{
        if(!mesh.isMesh)return
        mesh.onBeforeRender=(_renderer,_scene,camera,geometry)=>{
          if(!catalogueDraws)return
          const counts=camera===cam?catalogueDraws.main:catalogueDraws.other
          counts.parts++;counts.triangles+=geometry.index.count/3
        }
        mesh.onBeforeShadow=(_renderer,_mesh,_camera,_shadowCamera,geometry)=>{
          if(!catalogueDraws)return
          catalogueDraws.shadow.parts++;catalogueDraws.shadow.triangles+=geometry.index.count/3
        }
      })
      windObjects++
      const {base,padding,definition,weighted}=vegetation
      wind={weighted,base,padding,policy:vegetationPolicy({...definition,smallRadius:0}),item:{x:0,z:0,bounds:new T.Sphere()}}
    } else if (e.kind === 'glb') {
      const source=assets.get(e.asset).model,instance=instantiateModel(source)
      importedModel={root:instance.root,asset:e.asset,wind:e.wind===true,ownsInstance:instance.ownsInstance}
      if(instance.ownsInstance)owned.push(instance)
      try{
      importedSurface=mountImportedSurfaceMaterials(instance,e,library,materials)
      if(importedSurface)owned.push(importedSurface)
      root.add(instance.root)
      animate=instance.animate
      if(e.wind&&!instance.animate){
        const bindings=[]
        instance.root.traverse(mesh=>{
          const binding=attachVegetationWind(mesh,windProfile,windClock)
          if(binding){bindings.push(binding);owned.push(binding)}
        })
        if(bindings.length){
          const bounds=new T.Box3().setFromObject(root).getBoundingSphere(new T.Sphere())
          windObjects++
          wind={weighted:bindings.length,base:bounds,padding:Math.max(...bindings.map(b=>b.padding)),
            item:{x:0,z:0,bounds:new T.Sphere()}}
        }
      }
      }catch(error){
        try{removeObj({root,owned,importedModel})}catch(cleanup){throw new AggregateError([error,cleanup],'Imported model preparation failed')}
        throw error
      }
    } else {
      const surface=library?.bindings.find(l=>l.kind==='surface'&&l.target===e.id)
      const lease=surface&&materials.acquire(surface.data,1)
      const response=lease?.recipe.morphology&&outdoor&&activeDoc.environment?.materialResponse?
        responsiveSurface(lease,{field:()=>worldField,position:root.position,
          weather:(x,z)=>({rain:climate?.sampleAt?.(x,z)?.rain??climate?.state.rain,wet:climate?.wet})}):null
      if(response){
        owned.push(detail.register(root,lease,response),response)
        response.ready.catch(error=>console.error('Falha ao preparar a camada biológica',error))
      }
      const material=response?.material??lease?.material??new T.MeshStandardMaterial({ color: colors[e.kind], roughness: 0.76 })
      owned.push(lease?{dispose:lease.release}:material)
      const mesh = new T.Mesh(geometries[e.kind], material)
      mesh.position.y = e.kind === 'platform' ? 0.09 : 0.5
      root.add(mesh)
      if (foundation) {
        const footing = new T.Mesh(geometries.block, material)
        footing.scale.set(2, foundation.height / e.scale, 2)
        footing.position.y = -footing.scale.y / 2
        root.add(footing)
      }
    }
    try{
    if(outdoor&&!vegetation)root.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true}})
    root.userData.id = e.id
    root.scale.setScalar(e.scale)
    root.rotation.y = T.MathUtils.degToRad(e.kind === 'platform' ? 0 : e.yaw)
    objects.add(root)
    visuals.set(e.id, { root, owned, animate, poseRig, wind, vegetation, ...(importedModel?{importedModel}:{}), ...(importedSurface?{importedSurface:true}:{}) })
    }catch(error){
      if(importedModel)try{removeObj({root,owned,importedModel})}catch(cleanup){throw new AggregateError([error,cleanup],'Imported model installation failed')}
      throw error
    }
  }
  const vfx = editor ? vfxPreview({
    scene, canvas, gl, cam, particles: studioSpec.budgets.particles,
    selection: () => visuals.get(selected)?.root,
    height: (x=0,z=0) => worldField.height(x,z),
  }) : null
  function resize(){display.resize()}
  new ResizeObserver(resize).observe(canvas)

  return {
    async prepareTerrain(){
      if(!terrainTextures){terrainTexturePending??=loadTerrainTexturePack().catch(error=>{terrainTexturePending=undefined;throw error});terrainTextures=await terrainTexturePending}
    },
    audioListener(){return {position:{x:cam.position.x,y:cam.position.y,z:cam.position.z},
      quaternion:{x:cam.quaternion.x,y:cam.quaternion.y,z:cam.quaternion.z,w:cam.quaternion.w}}},
    get sectorPhysics(){return sectorPhysics},
    get sectorTerrain(){return residentTerrain},
    get riverPhysics(){return riverPhysics},
    get riverActive(){return river?.active===true},
    riverDiagnostics(){const u=river?.water.mesh.material.uniforms;return river?.active?{active:true,crossing:worldField.crossing,depthVertices:river.water.mesh.geometry.getAttribute('depth').count,reflection:u.mirrorActive.value,clock:u.clock.value,current:u.current.value.toArray(),pulses:u.count.value}:null},
    releaseTerrain(){living?.dispose();living=undefined;exits.clear();clearBoundaryPreview();disposeSectors();disposeRiver()},
    get voxelPreview(){return voxelPreview},
    prepareSectors(sim,body){if(residentTerrain)sim.prepareSectorBodies(body??orbit.target,residentTerrain)},
    resetEnvironment(terrain) {
      showExit()
      markerLayer.clear();clearBoundaryPreview()
      worldField=terrain.field;climate=terrain.climate;basin=terrain.water
      localLights.sync(compileStudioLocalLights(activeDoc,worldExtent(activeDoc),worldField))
      water?.update(0,null,[]);outdoor?.invalidate()
    },
    clearAreaMarker(){markerLayer.clear()},
    clearBoundaryGates(){clearBoundaryPreview()},
    previewBoundaryGates(items){
      boundaryLayer.clear();boundaryLayer.sync(items,{create:item=>projectedAreaMarker(worldField,item),progress:()=>1})
      // Explicit author preview only: frame both real aperture spans with the
      // existing orbit camera, without altering gameplay or projection.
      if(!player&&items.length){
        boundaryPreviewView??={position:cam.position.clone(),target:orbit.target.clone()}
        const minX=Math.min(...items.map(p=>p.x-p.radius)),maxX=Math.max(...items.map(p=>p.x+p.radius)),
          minZ=Math.min(...items.map(p=>p.z-p.radius)),maxZ=Math.max(...items.map(p=>p.z+p.radius)),
          cx=(minX+maxX)*.5,cz=(minZ+maxZ)*.5,cy=worldField.height(cx,cz),
          aspect=Math.max(.2,cam.aspect),xHorizontal=((maxX-minX)>=(maxZ-minZ))===(aspect>=1),
          horizontal=xHorizontal?maxX-minX:maxZ-minZ,vertical=xHorizontal?maxZ-minZ:maxX-minX,
          half=Math.tan(cam.fov*Math.PI/360),distance=Math.min(orbit.maxDistance,Math.max(12,1.24*Math.max(horizontal/(2*half*aspect),vertical/(2*half))))
        orbit.target.set(cx,cy,cz)
        cam.position.set(cx+(xHorizontal?0:.16*distance),cy+.987*distance,cz+(xHorizontal ? .16*distance : 0))
        orbit.update()
      }
    },
    previewAreaMarker(profile,progress){
      markerLayer.clear()
      markerLayer.sync([profile],{create:item=>projectedAreaMarker(worldField,item),progress:()=>progress})
      return markerLayer.get(profile)
    },
    tools,
    overHandle:()=>!!gizmo?.enabled&&!!gizmo.axis,
    async prepareVegetation(){
      if(catalogue)return
      if(!cataloguePending)cataloguePending=decodeVegetationPack(vegetationPack).then(assets=>{catalogue=createVegetationCatalogue(assets,catalogueWindClock,{conservativeCulling:conservativeCatalogueCulling})}).finally(()=>{cataloguePending=null})
      await cataloguePending
    },
    async prepareActor() {
      if(!actorData){
        loadingActors??=actors().finally(()=>{loadingActors=null})
        actorData=await loadingActors
      }
    },
    resize,
    get opticalAvailable(){return display.postprocessing},
    segmentVisibility(id,visible) {
      const visual=visuals.get(id)
      if(visual)setStudioVisibility(visual,{segment:visible})
    },
    segmentObject(id) {
      const root=visuals.get(id)?.root
      return root ? {visible:root.visible,identity:root.uuid,position:root.position.toArray()} : null
    },
    vegetationMeshes:id=>visuals.get(id)?.wind?.weighted??0,
    transform(modeValue, snapValue, enabled) {
      if (modeValue !== mode || snapValue !== snapping || !enabled) cancelTransform()
      mode = modeValue
      snapping = snapValue
      transformEnabled = enabled
      configureGizmo()
    },
    vfx,navigation,resetPlayback,
    signal(key,position){performanceView?.signal(key,position)},
    operationCue(receipt){performanceView?.operationCue(receipt)},
    get performance(){return library?.performance},
    get recipes(){return library},
    presentationStats(){return {...performanceView?.inspect(),materials:materials.stats.materials}},
    sockets(id){
      const names=new Set()
      visuals.get(id)?.root.traverse(node=>{
        if(/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(node.name))names.add(node.name)
      })
      return [...names]
    },
    transformGesture: () => gesture || !!drag,
    cancelTransform,
    beginPlayer(field, model = 'man', definition, walkSpeed) {
      markerLayer.clear();clearBoundaryPreview()
      const source = actorData[model]
      if (player) this.endPlayer()
      const follow=createStudioCameraProfile(cam,definition,{walkSpeed})
      editFov=cam.fov
      const root = new T.Group()
      scene.add(root)
      const rig = humanCharacter(root, actorData, studioSpec, { model })
      const owned = []
      dressed(rig, owned, true, source)
      rig.face({ owned })
      if(outdoor)root.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true}})
      const sceneBinding=createStudioPlayerViewBinding(field,root)
      player = {
        root,
        poseRig:rig,
        sceneBinding,
        eyeHeight: source.eyes[0][1],
        owned,
        showArms: rig.perspective(),
        animation: rig.motion({floor:(x,z)=>voxelPreview?(voxelPreview.sampleFoot(x,z,root.position.y)??root.position.y):sceneBinding.floor(x,z)}),
        third: follow.initialThird,
        follow,optics:createStudioOpticsProfile(display,definition),
        lastTime: 0, boundaryRevision:0,
      }
      resetPlayback()
      enableLayeredAtmosphere(scene)
      editPosition.copy(cam.position)
      updateGizmo()
      orbit.enabled = false
    },
    endPlayer() {
      voxelPreview?.endPlay()
      if (!player) return
      scene.remove(player.root)
      for (const disposable of player.owned) disposable.dispose()
      player.optics?.dispose()
      labMaterial.uniforms.contact.value.z = 0
      player = undefined
      resetPlayback()
      projectReticle(null)
      delete canvas.dataset.playCamera;delete canvas.dataset.playBoundary
      cam.position.copy(editPosition)
      if(sequenceZoom!==1){cam.zoom=sequenceZoom=1;cam.updateProjectionMatrix()}
      fill.removeFromParent()
      if(cam.fov!==editFov){cam.fov=editFov;cam.updateProjectionMatrix()}
      updateGizmo()
      orbit.update()
    },
    ecologicalView(mode){
      if(player)return
      const near=mode==='bank',x=near?0:7,z=near?Math.min(7,activeExtent*.82):22
      const y=(x,z)=>worldField.voxelDatum&&worldField.ecology?worldField.ecology.sample('height',x,z):worldField.height(x,z)
      orbit.target.set(0,y(0,-6)+.6,-6)
      cam.position.set(x,y(x,z)+(near?2.4:18),z)
      orbit.update()
    },
    environmentalStats(){
      return {resident:living?.count??0,draws:gl.info.render.calls,triangles:gl.info.render.triangles,
        textures:gl.info.memory.textures,programs:gl.info.programs.length,material:outdoor?.procedural}
    },
    turnCamera() {
      if (player&&!voxelPreview) player.third = !player.third
    },
    rebuild(doc, { field, foundations, water:authoredWater, river:authoredRiver, voxel:authoredVoxel, climate:clock },sim) {
      living?.dispose();living=undefined
      markerLayer.clear();clearBoundaryPreview()
      if(!authoredVoxel&&voxelEditView){cam.position.copy(voxelEditView.position);orbit.target.copy(voxelEditView.target);orbit.update();voxelEditView=undefined}
      localLights.detach() // retain native slots, detach before visual roots retire
      cancelTransform()
      gizmo?.detach()
      library=compileLibrary(doc,actorSpec.actions)
      entities = new Map(doc.entities.map(e => [e.id,e]))
      for(const link of library?.bindings??[])if(link.kind==='body')bodySequences.set(entities.get(link.target),link)
      worldField = field
      disposeSectors();activeDoc=doc;activeExtent=worldExtent(doc);const renderExtent=physicalTerrainExtent(doc);terrain.visible=!authoredVoxel&&!isSectorWorld(doc);orbit.maxDistance=doc.terrainProfile===undefined?(activeExtent===128?120:60):Math.max(60,renderExtent*.94)
      climate=clock;basin=authoredWater;disposeWater()
      const values=environmentValues(doc), key=JSON.stringify((doc.ecology||values.surface==='procedural')?{...values,weather:undefined,hour:undefined,ecology:doc.ecology?[doc.ecology.seed,activeExtent]:undefined,proceduralSeed:doc.terrainProfile?.seed??doc.seed}:values)
      if(key!==environmentKey){
        outdoor?.dispose();outdoor=undefined
        scene.remove(sun,hemi)
        display.setPostprocessing(values.mode==='outdoor'&&values.hdr)
        if(values.mode==='outdoor'){
          outdoor=createOutdoorEnvironment(scene,studioSpec,doc,terrainTextures,activeExtent)
          terrain.material=outdoor.material
          scene.background=new T.Color(0xa1bdce)
        }else{
          terrain.material=labMaterial
          scene.background=new T.Color(0x172733)
          scene.add(sun,hemi)
          configureSceneAtmosphere(scene,studioSpec.visuals.fog)
        }
        environmentKey=key
      }
      terrain.geometry.dispose()
      let geo
      if(authoredVoxel){
        voxelPreview=mountStudioVoxelPreview({scene,document:authoredVoxel,spec:studioSpec,field,rigidPort:sim.voxelPort,quality:studioSpec.visuals.quality});geo=new T.BufferGeometry();if(!voxelEditView){voxelEditView={position:cam.position.clone(),target:orbit.target.clone()};const bounds=new T.Box3().setFromObject(voxelPreview.root),center=bounds.getCenter(new T.Vector3()),span=bounds.getSize(new T.Vector3()).length();orbit.target.copy(center);cam.position.set(center.x+span*.65,bounds.max.y+span*.48,center.z+span*.7);orbit.update()}
        if(field.bindHabitat){
          let spawn
          try{spawn=voxelPreview.resolveSpawn(doc.playerSpawn)}catch{/* keep the existing no-spawn diagnostic */}
          field.bindHabitat(voxelPreview.habitatInput(),spawn)
        }
      }else if(isSectorWorld(doc)){
        sectorPhysics=characterController(studioSpec,field,{extent:activeExtent,streamedTerrain:true,splitSupport:false})
        terrainPorts=sim?.sectorPort?createTerrainPortGroup([sectorPhysics,sim.sectorPort]):undefined
        residentTerrain=createTerrainResidency({field,scene,material:terrain.material,physics:terrainPorts??sectorPhysics,uvScale:values.surfaceScale,
          maskAt:field.ecology?.maskAt??function(x,z,normalY,sample){sample[0]=clamp((.977-normalY)*3.5,0,1);sample[1]=1;sample[2]=.96+.04*Math.cos(z*.41+x*.38)}})
        geo=new T.BufferGeometry()
      }else if(authoredRiver||outdoor&&values.surface!=='plain'){
        geo=finishSteps(terrainSurfaceSteps({field,extent:renderExtent,uvScale:values.surfaceScale,
          // Neutral slope blend. Game path, river bank and biome policy stay
          // outside the engine; this Lab uses just the authored field.
          maskAt:field.ecology?.maskAt??function(x,z,normalY,sample){
            sample[0]=clamp((.977-normalY)*3.5,0,1)
            sample[1]=1
            sample[2]=.96+.04*Math.cos(z*.41+x*.38)
          },
        }))
      }else{
        geo=new T.PlaneGeometry(renderExtent*2,renderExtent*2,field.resolution,field.resolution)
        geo.rotateX(-Math.PI/2)
        const positions=geo.attributes.position
        for(let i=0;i<positions.count;i++)positions.setY(i,field.height(positions.getX(i),positions.getZ(i)))
        geo.computeVertexNormals()
      }
      terrain.receiveShadow=!!outdoor
      if(field.ecology)living=mountLivingLandscape(scene,field,catalogue,catalogueWindClock,materials)
      terrain.geometry = geo
      groundView = groundIndex = undefined
      delete terrain.userData.mirrorSectors
      if (terrain.visible && field.resolution >= 64) {
        const n = field.resolution
        groundIndex = geo.index
        geo.setIndex(groundIndex.clone())
        groundView = sectors(terrain, n, n, 8, 8)
        terrain.userData.mirrorSectors = groundView.reflected
      }
      labMaterial.uniforms.contour.value = Number(doc.relief === 'hills')
      // Keep authored rig identity on edits. Deleted slots can be reused by a
      // matching archetype during preparation, never materialized in draw().
      for(const slot of [...actorPool.slots]){
        const next=slot.actor&&entities.get(slot.actor.id)
        if(!next||next.kind!=='actor'||actorKey(next)!==actorKey(slot.actor))actorPool.release(slot)
      }
      construction?.dispose()
      for(const [id,visual] of visuals)if(!visual.bind)removeObj(visual)
      construction=mountConstruction(scene,doc,materials)
      visuals.clear();windObjects=0
      const importedPresentations=[]
      try{
      for(const e of doc.entities){
        if(e.kind==='actor'){
          let visual=actorPool.get(e)
          if(!visual){
            if(!actorPool.available(actorKey(e)))put(e,null,field)
            visual=actorPool.acquire(e)
          }else actorPool.rebind(visual,e)
          const {root}=visual
          root.scale.setScalar(e.scale)
          root.rotation.y=T.MathUtils.degToRad(e.yaw)
          setStudioVisibility(visual,{segment:true,lod:true})
          for(const [mesh,cast,receive] of visual.shadows){mesh.castShadow=!!outdoor||cast;mesh.receiveShadow=!!outdoor||receive}
          objects.add(root)
          visuals.set(e.id,visual)
        }else put(e,foundations.get(e.id),field)
        const visual=visuals.get(e.id)
        if(visual.importedSurface||visual.importedModel?.ownsInstance)importedPresentations.push([e.id,visual])
        visual.root.position.set(e.x,(foundations.get(e.id)?.level??field.height(e.x,e.z))+(e.kind==='platform'?0:e.y),e.z)
      }
      localLights.sync(compileStudioLocalLights(doc,activeExtent,field))
      showExit()
      // No indefinite cache for deleted authoring entities: retain at most
      // one free slot per currently used archetype, dispose all others.
      const keys=new Set(doc.entities.filter(e=>e.kind==='actor').map(actorKey))
      const retired=[]
      for(const [key,slots] of actorPool.free){
        let kept=false
        for(const slot of [...slots]){
          if(keys.has(key)&&!kept){kept=true;continue}
          actorPool.retire(slot)
          retired.push(slot)
        }
      }
      if(retired.length){
        const retained=retainedPresentationResources([...actorPool.slots.map(s=>s.root),objects])
        const released=new Set()
        for(const slot of retired)releasePresentationResources(slot.owned,retained,released)
        actorDisposals+=released.size
      }
      if(basin){
        ripples=waveTexture()
        water=shallowWaterSurface(scene,basin,{sky:outdoor.sky,ripples})
      }
      if(authoredRiver){
        ripples=waveTexture()
        try{river=mountRiverCrossing(scene,field,authoredRiver,{sky:outdoor.sky,ripples,activatePhysics:(native,{collision})=>{
          // Terrain geometry is the actual visible bed; crossing triangles
          // come from the actual instanced support plan, not heightfield steps.
          const bed={vertices:geo.attributes.position.array,indices:(groundIndex ?? geo.index).array}
          let controller,releaseRigid
          try{
            controller=characterController(studioSpec,native,{extent:renderExtent,streamedTerrain:true,splitSupport:false})
            controller.addTerrain('river-bed',bed.vertices,bed.indices)
            controller.addTerrain('river-crossing',collision.vertices,collision.indices)
            releaseRigid=sim.attachRiverTerrain(bed,collision)
            controller.sync(sim.colliders());riverPhysics=controller
            return ()=>{releaseRigid();controller.dispose();riverPhysics=undefined}
          }catch(error){releaseRigid?.();controller?.dispose();throw error}
        }})}catch(error){ripples.dispose();ripples=undefined;throw error}
      }
      enableLayeredAtmosphere(scene)
      outdoor?.invalidate()
      updateGizmo()
      }catch(error){
        // A failed rebuild retires only newly-owned GLB presentations. Their
        // pool leases are not stranded if a later entity or scene step fails.
        const errors=[error]
        for(const [id,visual] of importedPresentations){
          if(visuals.get(id)===visual){
            try{removeObj(visual)}catch(cleanup){errors.push(cleanup)}finally{visuals.delete(id)}
          }
        }
        if(errors.length>1)throw new AggregateError(errors,'Imported model rebuild failed')
        throw error
      }
    },
    select(id) {
      if (id !== selected) cancelTransform()
      selected = id
      updateGizmo()
    },
    pick,surfaceSlots,
    // Hold one lease from the real scene pool before committing an explicit
    // imported material. The host releases it after its existing refresh.
    prepareImportedSurfaceMaterial(recipe){
      const lease=materials.acquire(recipe,1)
      return ()=>lease.release()
    },
    startPosePreview(id,action){
      this.endPosePreview()
      const rig=visuals.get(id)?.poseRig,clip=actorData?.clips?.[action]
      if(!rig||!clip||!actorSpec.actions.includes(action))return false
      const nodes=[rig.root,...Object.values(rig.bones)]
      const saved=nodes.map(n=>[n.position.clone(),n.quaternion.clone(),n.scale.clone()])
      const mixer=clipMixer(rig.root,{preview:clip})
      posePreview={id,nodes,saved,mixer,clip}
      return true
    },
    samplePosePreview(progress){
      if(!posePreview)return 0
      const {nodes,saved,mixer,clip}=posePreview
      mixer.pose({preview:1},0,null,{preview:Math.max(0,Math.min(1,progress))*clip.duration})
      return Math.max(...nodes.map((n,i)=>n.position.distanceTo(saved[i][0])+n.quaternion.angleTo(saved[i][1])+n.scale.distanceTo(saved[i][2])))
    },
    endPosePreview(){
      if(!posePreview)return null
      const {nodes,saved,mixer}=posePreview;posePreview=null
      mixer.mixer.stopAllAction();mixer.mixer.uncacheRoot(nodes[0])
      nodes.forEach((n,i)=>{n.position.copy(saved[i][0]);n.quaternion.copy(saved[i][1]);n.scale.copy(saved[i][2])})
      return Math.max(...nodes.map((n,i)=>Math.max(...[n.position,n.quaternion,n.scale].flatMap((v,j)=>v.toArray().map((x,k)=>Math.abs(x-saved[i][j].toArray()[k]))))))
    },
    mapPosition(x,z){
      if(!editor||!worldField||player||!Number.isFinite(x)||!Number.isFinite(z)||
         Math.max(Math.abs(x),Math.abs(z))>activeExtent)return
      const p=new T.Vector3(x,worldField.height(x,z)+.1,z).project(cam)
      if(Math.max(Math.abs(p.x),Math.abs(p.y),Math.abs(p.z))<=1)
        return {x:50+50*p.x,y:50-50*p.y}
    },
    overlook(z) {
      orbit.target.set(0,1,z)
      cam.position.set(3,23,z+21)
      orbit.update()
    },
    focus(id,point) {
      const visual = visuals.get(id)
      const target = visual
        ? new T.Vector3().copy(visual.root.position).add(new T.Vector3(0, 0.5, 0))
        : point?new T.Vector3(point.x,worldField.height(point.x,point.z)+.6,point.z):new T.Vector3(0, 0.6, 0)
      cam.position.add(target).sub(orbit.target)
      orbit.target.copy(target)
      orbit.update()
    },
    aim() {
      const direction = player?.follow.aimDirection?new T.Vector3().copy(player.follow.aimDirection):cam.getWorldDirection(new T.Vector3())
      const point = (player ? playerEye : cam.position).clone().addScaledVector(direction, 0.5)
      return { point, direction }
    },
    draw(sim, time, body, impact, hardware, support,boundary) {
      if (player && body) {
        player.optics?.update(hardware)
        if(boundary&&boundary.revision!==player.boundaryRevision){player.boundaryRevision=boundary.revision;player.follow.reset();display.post?.reset();display.opticalTargetResolver?.reset()}
        const {root,showArms,animation,sceneBinding,third}=player
        const {field}=sceneBinding
        const ground = field.height(body.x, body.z)
        root.position.set(body.x, ground + body.y, body.z)
        const dt = Math.max(0, time - player.lastTime)
        sceneBinding.supports = sim.colliders()
        labMaterial.uniforms.contact.value.set(body.x, body.z, 0.65 / (1 + Math.max(0, body.y) * 3))
        body.facing = body.yaw
        root.rotation.y = Math.PI - body.facing
        playerEye.set(body.x, ground + body.y + player.eyeHeight, body.z)
        const external = player.follow.update(dt, {
          body, eye: playerEye.y, third, impact, support,
          obstacles: sceneBinding.supports, height: voxelPreview?(x,z)=>voxelPreview.sampleFoot(x,z,root.position.y)??root.position.y:field.height,
        },hardware)
        if(activeDoc.sequence){
          const cue=sequenceFrame(activeDoc.sequence,time)
          const zoom=hardware?.reducedMotion||activeDoc.playProfile?.feedback?.motion===false?1:cue.zoom
          if(sequenceZoom!==zoom){cam.zoom=sequenceZoom=zoom;cam.updateProjectionMatrix()}
          if(cue.light>0){if(!fill.parent)scene.add(fill);fill.intensity=cue.light}
          else fill.removeFromParent()
        }
        projectReticle(player.follow.presentationAim)
        if(typeof __TEST__!=='undefined'&&__TEST__){
          canvas.dataset.playBoundary=JSON.stringify(boundary??null)
          canvas.dataset.playCamera=JSON.stringify({third,external,fov:cam.fov,position:cam.position.toArray(),quaternion:cam.quaternion.toArray(),yaw:body.yaw,pitch:body.pitch,support,slope:player.follow.slope,aim:this.aim().direction.toArray(),reticle:player.follow.presentationAim})
        }
        showArms(!external)
        cam.updateMatrixWorld()
        animation.pose(dt, time, body)
        player.lastTime = time
      }
      for (const { id, x, y, z, resident,yaw,moving,grounded,travel,retired } of sim.positions()) {
        const visual = visuals.get(id)
        if(retired){visual.root.visible=false;continue}
        if(resident!==undefined)setStudioVisibility(visual,{segment:!player||resident})
        if(drag?.next&&id!==drag.entity.id&&onTransform.group?.has(id)){
          const entity=entities.get(id)
          const next=onTransform.authorPorts.groupTransform(drag.entity,drag.next,entity)
          visual.root.position.set(next.x,y+next.y-entity.y+worldField.height(next.x,next.z)-worldField.height(x,z),next.z)
          visual.root.rotation.y=T.MathUtils.degToRad(next.yaw)
          visual.root.scale.setScalar(next.scale)
        }else if (drag?.entity.id === id && drag.next) {
          const { next, entity, start } = drag
          visual.root.position.set(x + next.x-entity.x, start.position.y + next.y-entity.y + worldField.height(next.x,next.z)-worldField.height(entity.x,entity.z), z + next.z-entity.z)
          visual.root.rotation.y = T.MathUtils.degToRad(entity.kind==='platform'?0:next.yaw)
          visual.root.scale.setScalar(next.scale)
        } else {
          const entity=entities.get(id)
          visual.root.position.set(x, y, z)
          // Authored angles already live in Three's visual frame. The KCC
          // reports a heading around -Z, just like the player above.
          visual.root.rotation.y = yaw===undefined?T.MathUtils.degToRad(entity.kind==='platform'?0:entity.yaw):Math.PI-yaw
          visual.root.scale.setScalar(entity.scale)
          if(posePreview?.id!==id)visual.animate?.(time,onTransform.intents?.get(id),moving===undefined?undefined:{x,z,yaw,moving,grounded,travel})
        }
      }
      const visual = visuals.get(selected)
      if(tools)tools.mark(player?emptyGroup:onTransform.group)
      if(indicator){indicator.visible=!!visual&&!player;if(visual)indicator.box.setFromObject(visual.root)}
      projectiles.begin()
      for (const shot of sim.shots) {
        const trail = Math.min(0.025, shot.age)
        tail.set(shot.x - shot.vx * trail, shot.y - shot.vy * trail, shot.z - shot.vz * trail)
        projectiles.segment(tail, shot, 0.025, amber, 0.95, 0.09)
      }
      for (const hit of sim.impacts)
        projectiles.point(hit, 0.13 + 0.7 * (0.24 - hit.life), amber, hit.life / 0.24)
      projectiles.end()
      if (gizmo?.enabled && !drag && entities.has(selected)) placeProxy(entities.get(selected))
      if (!player) orbit.update()
      detail.update(cam,performance.now())
      if(residentTerrain){const focus=player&&body?body:orbit.target;residentTerrain.update(focus,sim.prepareSectorBodies(focus,residentTerrain))}
      performanceView?.draw(sim,time,onTransform.actionFrame,posePreview?.id)
      vfx?.draw(sim, time, !!player)
      living?.update(player&&body?body:cam.position,time,cam)
      if(outdoor)climateState=outdoor.update(time,climate.state,worldField?.ecology)
      else {climateState=undefined;updateSceneAtmosphere(scene,{time,heightOrigin:0})}
      if(windObjects||living){
        windClock.update(time,1)
        if(catalogue)catalogueWindClock.update(climateState?.windTravel??time,climateState?.wind??1)
        cam.updateMatrixWorld()
        windVP.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse)
        windFrustum.setFromProjectionMatrix(windVP)
        windPolicy.fog(vegetationFogRange(sceneAtmosphereDensity(scene)))
        for(const v of visuals.values())if(v.wind){
          const {base,item,padding}=v.wind
          // Catalogue LOD reads only the root transform. The normal scene
          // draw updates all descendants before its light/mirror/main passes.
          // Keep imported rigs and manually frozen scenes on the old path.
          if(v.vegetation&&scene.matrixWorldAutoUpdate)v.root.updateWorldMatrix(false,false,true);else v.root.updateMatrixWorld(true)
          item.bounds.copy(base).applyMatrix4(v.root.matrixWorld)
          item.bounds.radius+=padding
          item.x=item.bounds.center.x;item.z=item.bounds.center.z
          // An imported asset without alternatives has one real LOD. No
          // synthetic decimation or replacement art: use identical policy.
          const policy=v.wind.policy??windPolicy
          if(v.vegetation)policy.fog(vegetationFogRange(sceneAtmosphereDensity(scene)))
          const lod=policy.lod(item,cam.position,windFrustum,v.vegetation?.levels??1)
          setStudioVisibility(v,{lod:lod>=0})
          if(lod>=0&&v.vegetation&&v.vegetation.lod!==lod)v.vegetation.select(lod)
        }
      }
      if(water){
        const depth=body?basin.submerged(body,time,climateState.swell):0
        const contacts=depth>.01&&body.moving>.02?[{x:body.x,z:body.z,strength:Math.min(1.42,.18+body.moving*.27)}]:[]
        cam.updateMatrixWorld()
        water.cull(cam);water.update(time,null,contacts)
      }
      if(river?.active){const depth=body?worldField.riverWater.submerged(body,time,climateState.swell):0;const contacts=depth>.01&&body.moving>.02?[{x:body.x,z:body.z,strength:Math.min(1.42,.18+body.moving*.27)}]:[];cam.updateMatrixWorld();river.cull(cam);river.update(time,contacts)}
      if (groundView) {
        cam.updateMatrixWorld()
        const pixels = Math.min(canvas.width, canvas.height) * display.scale
        groundView(cam, null, null, display.post ? 2 / Math.max(1, pixels) : 0)
      }
      if(typeof __TEST__!=='undefined'&&__TEST__)catalogueDraws={main:{parts:0,triangles:0},other:{parts:0,triangles:0},shadow:{parts:0,triangles:0}}
      if(outdoor&&body&&boundary?.mist>0)withAtmosphereVisibility(scene,boundaryFog,boundary.mist,()=>display.present(scene),{keepFogColor:true,heightOrigin:playerEye.y-1.5,time})
      else display.present(scene)
      if (typeof __TEST__ !== 'undefined' && __TEST__) testFrame++
    },
  }
}
