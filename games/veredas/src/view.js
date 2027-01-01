import * as T from '@travessia/engine/three'
import { Display,followCamera,rainfall,createVegetationWindClock } from '@travessia/engine/graphics'
import { buildArchitecture,architectureCutaway } from '@travessia/engine/architecture'
import {structuredGround} from './ground-material.js'
import {spatialMaterialProjection} from '@travessia/engine/spatial-material'
import { surfacePool,surfaceBakeCache } from '@travessia/engine/pbr-surfaces'
import { materialCatalogue } from '@travessia/engine/material-catalogue'
import { decodeVegetationPack,createVegetationCatalogue } from '@travessia/engine/vegetation-catalogue'
import pack from '@travessia/engine/vegetation-pack'
import { voxelGeometry,raycastVoxel } from '@travessia/engine/voxel-world'
import { noise } from '@travessia/engine'
import { gameSpec } from '../game.js'
import { grower,undergrowth,plot,loose } from './art.js'
import { constructionView } from './construction.js'
import { workFeedback } from './work-feedback.js'
import { blueprint } from './recipes.js'
import { water,riverWaves,riverHalfWidth,riverSurfaceAt,cell,distance,region } from './land.js'

import {veredasTreeKey,veredasTreeScale,veredasTreeBaseY,veredasTreeLod} from './tree-wood-contact.js'
// Smooth only the optical boundary. The engine still owns each triangle's
// group, physical profile and contacts. Sample the global lattice, including
// actual deposits on either side of the core, to avoid a page-local phase.
function ground(page,materials,tone,world) {
  const geo=voxelGeometry(page.mesh)
  const {position:p,normal,uv}=geo.attributes
  const colors=new Float32Array(p.count*3),weights=new Float32Array(p.count*3)
  const samples=new Map()
  function palette(x,z) {
    const k=x+','+z
    if(!samples.has(k)){
      const v=world.pages.revision?world.land.materials.indexOf(world.top(x*cell,z*cell).material):
        world.land.materialAt(x*cell,z*cell)
      samples.set(k,v)
    }
    return samples.get(k)
  }
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),z=p.getZ(i),y=p.getY(i)
    const a=tone(x*.36,z*.36),b=tone(x*1.9,z*1.9)
    const history=world.land.history?.sampleAt(x,z)
    const grass=(history ? Math.min(1,.21+history.pioneer+history.moss*.62):1)*Math.max(0,Math.min(1,(normal.getY(i)-.72)*4.2))*Math.min(1,Math.max(0,(y-water)*5))
    const sx=x/cell,sz=z/cell,ix=Math.floor(sx),iz=Math.floor(sz)
    const u=sx-ix,v=sz-iz
    for(let j=0;j<2;j++)for(let k=0;k<2;k++)
      weights[i*3+palette(ix+j,iz+k)]+=(j?u:1-u)*(k?v:1-v)
    colors.set([1+.22*a-.25*grass,1+.23*a+grass*1.13,.84+grass*.12+b*.11],i*3)
    uv.setXY(i,x*.42,z*.42)
  }
  geo.setAttribute('color',new T.BufferAttribute(colors,3))
  geo.setAttribute('weights',new T.BufferAttribute(weights,3))
  const mesh=new T.Mesh(geo,materials)
  mesh.receiveShadow=true
  return mesh
}
function riverSurface(scene,land) {
  const mat=new T.MeshPhongMaterial({color:0x248e99,transparent:true,opacity:.75,
    shininess:34,specular:0xfff8d8,side:T.DoubleSide,depthWrite:false,vertexColors:true})
  const plane=new T.PlaneGeometry(2*riverHalfWidth,48,28,160)
  plane.rotateX(-Math.PI/2)
  const surface=new T.Mesh(plane,mat)
  surface.receiveShadow=true
  scene.add(surface)
  const a=plane.attributes.position,base=a.clone(),colors=new T.BufferAttribute(new Float32Array(a.count*3),3)
  plane.setAttribute('color',colors)
  const reflect=noise(613)
  let previous
  return (p,t,swell)=>{
    const origin=Math.round(p.z/3)*3
    surface.visible=Math.abs(p.x-land.river(p.z))<26
    if(!surface.visible)return
    surface.position.set(land.river(origin),water,origin)
    for(let i=0;i<a.count;i++) {
      const z=origin+base.getZ(i),dx=base.getX(i)
      if(previous!==origin)a.setX(i,land.river(z)-surface.position.x+dx)
      const x=a.getX(i)+surface.position.x
      const light=.77+Math.abs(dx)*.15+.2*reflect(x*2,z*4-t)
      colors.setXYZ(i,light,light,1.05*light)
      a.setY(i,riverWaves.at(x,z,t,swell))
    }
    if(previous!==origin)plane.computeBoundingSphere()
    previous=origin
    a.needsUpdate=colors.needsUpdate=true
    plane.computeVertexNormals()
  }
}
export async function landscapeView(canvas,game,options={}) {
  const {structural=false,workerFactory=null,adaptiveDetail=false,relations=new URLSearchParams(globalThis.location?.search).get('relations')==='1'}=options
  const {world}=game,{data,player}=world
  const display=Display.forGame(canvas,gameSpec)
  const {gl,cam:orbit}=display
  let cam=orbit,yaw=0,pitch=.904,near=false,drag
  // Keep the original construction framing and an independent vertical orbit.
  const buildRadius=Math.hypot(8,10.4-.36)
  let buildPitch=Math.atan2(10.4-.36,8),editorView=false
  const follower=followCamera(orbit,gameSpec.camera)
  const flat=new T.OrthographicCamera(-1,1,1,-1,.1,80)
  flat.up.set(0,0,-1)
  const scene=new T.Scene()
  const impacts=workFeedback(scene,{seed:data.seed})
  const cutaway=architectureCutaway()
  const finishBakeCache=surfaceBakeCache({budgetBytes:4*1024*1024})
  const construction=constructionView(game,scene,cutaway,{adaptiveDetail,workerFactory,bakeCache:finishBakeCache})
  scene.background=new T.Color(0xd2dccc)
  scene.fog=new T.Fog(0xcdd9bc,15,26)
  const basin=(__TEST__||(typeof __WATER_PREVIEW__!=='undefined'&&__WATER_PREVIEW__))&&options.basinPilot?(await import('./conserved-basin-presentation.js')).basinPresentation(scene,options.basinPilot):null
  const fill=new T.HemisphereLight(0xfff8e7,0xffd0ae,1.62)
  const sun=new T.DirectionalLight(0xffedc5,2.35)
  gl.shadowMap.enabled=true
  sun.castShadow=true
  sun.shadow.mapSize.set(1536,1536)
  Object.assign(sun.shadow.camera,{near:1,far:45,left:-13,right:13,top:13,bottom:-13})
  sun.shadow.normalBias=.026
  sun.shadow.bias=-.00027
  scene.add(fill,sun,sun.target)
  const pool=surfacePool({workerFactory,packNormalRoughness:structural})
  const projection=structural&&world.land.climatology?spatialMaterialProjection({
    climatology:world.land.climatology,moistureAt:game.groundMoistureAt,
    formationAt:world.land.history?(x,z,base)=>.55*base+.45*world.land.history.sampleAt(x,z).moss:undefined
  }):null
  let structured=null,materialProjectionFault=null
  try{
    if(projection)await projection.initialize(data.tick,player.x,player.z)
    if(structural)structured=await structuredGround(pool,world.land,{projection,relations})
  }catch(error){projection?.dispose();pool.dispose();throw error}
  const materials=structured?structured.materials:world.land.materials.map((id,i)=>{
    const lease=pool.acquire(materialCatalogue[id].recipe,0)
    const m=lease.material.clone()
    m.vertexColors=true
    m.onBeforeCompile=shader=>{
      for(const [i,k] of ['sand','loam','rock'].entries())shader.uniforms[k]={value:materials[i].map}
      shader.vertexShader='attribute vec3 weights;varying vec3 vWeights;\n'+shader.vertexShader
        .replace('#include <begin_vertex>','#include <begin_vertex>\nvWeights=weights;')
      shader.fragmentShader='uniform sampler2D sand,loam,rock;varying vec3 vWeights;\n'+shader.fragmentShader
        .replace('#include <map_fragment>',`
          vec3 w=smoothstep(vec3(.04),vec3(.98),vWeights);
          w/=max(.01,w.x+w.y+w.z);
          diffuseColor.rgb=texture2D(loam,vMapUv).rgb*w.y*vColor.rgb
            +texture2D(rock,vMapUv).rgb*w.z*.92
            +texture2D(sand,vMapUv).rgb*w.x*vec3(1.65,1.33,.98);
        `)
        .replace('#include <color_fragment>','')
    }
    return m
  })
  const wind=createVegetationWindClock(),tone=noise(data.seed)
  let assets,hero
  try{[assets,hero]=await Promise.all([decodeVegetationPack(pack),grower(scene,world)])}
  catch(error){structured?.release();projection?.dispose();pool.dispose();throw error}
  // Native per-pass culling of conservative, wind-padded prefab bounds.
  const conservativeCulling=!(typeof __TEST__!=='undefined'&&__TEST__&&new URLSearchParams(globalThis.location?.search).get('vegetationCull')==='0')
  const forest=createVegetationCatalogue(assets,wind,{conservativeCulling})
  const trees=new Map(),items=new Map(),tiles=new Map(),beds=new Map(),houses=new Map()
  const timber=pool.acquire(materialCatalogue['polished-walnut'].recipe,0).material.clone()
  timber.vertexColors=true
  timber.color.setRGB(1.5,1.2,.95)
  const river=riverSurface(scene,world.land),rain=rainfall(scene,gameSpec.visuals.quality)
  const cursor=new T.Mesh(new T.RingGeometry(.335,.366,48),new T.MeshBasicMaterial({
    color:0xffef9e,transparent:true,opacity:.96,depthTest:false}))
  cursor.geometry.rotateX(-Math.PI/2)
  cursor.renderOrder=50
  scene.add(cursor)
  const boxes=[]
  const drawn=new Set()
  let presentedSelection=null
  const cube=new T.BoxGeometry(1,1,1), edges=new T.EdgesGeometry(cube)
  function highlight(selection){
    const color=!selection?.allowed?0xff4653:selection.operation==='dig'?0xffb22e:0x21ffcf
    while(boxes.length<(selection?.cells.length??0)){
      const mesh=new T.Mesh(cube,new T.MeshBasicMaterial({transparent:true,opacity:.22,depthWrite:false,depthTest:false}))
      const outline=new T.LineSegments(edges,new T.LineBasicMaterial({transparent:true,depthWrite:false,depthTest:false}))
      mesh.renderOrder=55
      mesh.onAfterRender=(_renderer,_scene,camera)=>{if(camera===cam)drawn.add(mesh)}
      outline.renderOrder=56
      mesh.add(outline)
      boxes.push(mesh)
      scene.add(mesh)
    }
    boxes.forEach((box,i)=>{
      const c=selection?.cells[i]
      box.visible=!!c
      if(!c)return
      box.material.color.setHex(color)
      box.children[0].material.color.setHex(color)
      box.position.fromArray(c.position)
      box.scale.setScalar(selection.size)
    })
  }
  const ray=new T.Raycaster(),pointer=new T.Vector2()
  let blockers=[]
  let lastChange=-1,lastBeds=-1,lastBuild=-1,zoom=1,lastPlan,lastStructure=-1
  function reconcile() {
    const wanted=new Set()
    construction.reconcile()
    blockers=world.obstacles.filter(c=>!c.cutaway)
    const inhabited=lastStructure!==game.structureRevision()||lastBeds!==data.beds.length||lastBuild!==data.buildings.length
    for(const [k,tile] of tiles) if(tile.page!==world.active.get(k)||inhabited) {
      tile.mesh.removeFromParent()
      tile.mesh.geometry.dispose()
      tile.layer?.removeFromParent()
      tile.layer?.dispose()
      tiles.delete(k)
    }
    for(const [k,p] of world.active) {
      if(!tiles.has(k)) {
        const mesh=ground(p,materials,tone,world),layer=p.lod?null:undergrowth(p,world)
        scene.add(mesh)
        if(layer)scene.add(layer)
        tiles.set(k,{mesh,layer,page:p})
      }
      for(const q of p.items) {
        if(p.lod&&q.kind!=='tree')continue
        wanted.add(q.id)
        if(!items.has(q.id)) {
          let o
          if(q.kind==='tree') {
            const tree=forest.instantiate(veredasTreeKey(q))
            trees.set(q.id,tree)
            o=tree.root
            o.scale.setScalar(veredasTreeScale(q))
          } else o=loose(q)
          o.position.set(q.x,q.kind==='tree'?veredasTreeBaseY(q):q.y,q.z)
          o.rotation.y=q.yaw
          items.set(q.id,o)
          scene.add(o)
        }
        trees.get(q.id)?.select(p.lod?2:veredasTreeLod)
      }
    }
    for(const [id,o] of items)if(!wanted.has(id)){
      o.removeFromParent()
      items.delete(id)
      trees.delete(id)
    }
    for(const [b,h] of houses)if(!world.active.has(region(b.x,b.z))){
      h.root.removeFromParent()
      h.dispose()
      houses.delete(b)
    }
    for(const b of data.buildings)if(!houses.has(b)&&world.active.has(region(b.x,b.z))) {
      const h=buildArchitecture(blueprint(b.kind),{materials:{wood:timber},cutaway})
      h.root.position.set(b.x,b.y,b.z)
      h.root.traverse(o=>{if(o.isMesh)o.castShadow=o.receiveShadow=true})
      houses.set(b,h)
      scene.add(h.root)
    }
    lastChange=world.changed
    lastBeds=data.beds.length
    lastPlan=data.plan
    lastStructure=game.structureRevision()
    lastBuild=data.buildings.length
  }
  function crops() {
    const seen=new Set(game.residentBeds()),moisture=b=>game.bedMoisture?.(b)??b.moisture
    // For the opt-in physical basin use the actual art color threshold,
    // not each microscopic change in liquid volume to regenerate meshes.
    const signature=b=>b.growth+':'+(game.bedMoisture?Number(moisture(b)>.48):b.moisture)+':'+b.planted
    for(const [b,o] of beds)if(!seen.has(b)||o.userData.state!==signature(b)) {
      o.removeFromParent()
      o.traverse(m=>{if(m.isInstancedMesh)m.dispose()})
      beds.delete(b)
    }
    for(const b of seen)if(!beds.has(b)) {
      const obj=plot(game.bedMoisture?{...b,moisture:moisture(b)}:b)
      obj.userData.state=signature(b)
      scene.add(obj)
      beds.set(b,obj)
    }
  }
  function project(p,up=0) {
    const v=new T.Vector3(p.x,p.y+up,p.z).project(cam)
    return {x:(v.x*.5+.5)*innerWidth,y:(.5-v.y*.5)*innerHeight}
  }
  function pick(x,y) {
    pointer.set(2*x/innerWidth-1,1-2*y/innerHeight)
    ray.setFromCamera(pointer,cam)
    const hit=raycastVoxel(ray,[...tiles.values()].map(t=>t.mesh))
    return hit&&{x:hit.point[0],y:hit.point[1],z:hit.point[2],hit}
  }
  function buildPoint(x,y,editor){
    pointer.set(2*x/innerWidth-1,1-2*y/innerHeight)
    ray.setFromCamera(pointer,cam)
    const p=ray.ray.intersectPlane(new T.Plane(new T.Vector3(0,1,0),-editor.y),new T.Vector3())
    if(!p)return
    const hit=editor.kind==='finish'?construction.hitAt(ray,editor.level):null
    const key=editor.kind==='erase'?construction.keyAt(ray,editor.level):hit?.key
    return {x:p.x,z:p.z,key,slot:hit?.slot}
  }
  function direction(x,z){
    return [x*Math.cos(yaw)-z*Math.sin(yaw),x*Math.sin(yaw)+z*Math.cos(yaw)]
  }
  function stepMaterial(){
    if(projection&&!materialProjectionFault)try{projection.step(data.tick,player.x,player.z)}
    catch(error){materialProjectionFault=error.message;console.warn('Material climate projection paused:',materialProjectionFault)}
  }
  function materialHabitat(x,z){
    if(!projection)return null
    const gpu=gl.getContext(),samplerTypes=new Set([gpu.SAMPLER_2D,gpu.SAMPLER_CUBE,gpu.SAMPLER_3D,gpu.SAMPLER_2D_ARRAY,
      gpu.SAMPLER_2D_SHADOW,gpu.SAMPLER_CUBE_SHADOW,gpu.SAMPLER_2D_ARRAY_SHADOW,
      gpu.INT_SAMPLER_2D,gpu.INT_SAMPLER_3D,gpu.INT_SAMPLER_CUBE,gpu.INT_SAMPLER_2D_ARRAY,
      gpu.UNSIGNED_INT_SAMPLER_2D,gpu.UNSIGNED_INT_SAMPLER_3D,gpu.UNSIGNED_INT_SAMPLER_CUBE,gpu.UNSIGNED_INT_SAMPLER_2D_ARRAY])
    const programs=gl.info.programs.flatMap(({program})=>{
      const samplers=[]
      for(let i=0,n=gpu.getProgramParameter(program,gpu.ACTIVE_UNIFORMS);i<n;i++){
        const u=gpu.getActiveUniform(program,i);if(u&&samplerTypes.has(u.type))samplers.push({name:u.name,size:u.size,type:u.type})
      }
      return samplers.some(u=>u.name==='groundClimate')?[{samplers,count:samplers.reduce((n,u)=>n+u.size,0)}]:[]
    })
    return {sample:projection.sampleAtGlobal(x,z),stats:projection.stats,
      atlasBytes:structured.atlas.bytes,climate:world.land.climatology.sampleAt(x,z),fault:materialProjectionFault,
      maxFragmentSamplers:gpu.getParameter(gpu.MAX_TEXTURE_IMAGE_UNITS),programs,
      material:world.top(x,z)?.material}
  }
  function render(dt,tool,target,editor,work,impact) {
    if(lastChange!==world.changed||lastBeds!==data.beds.length||lastBuild!==data.buildings.length||lastStructure!==game.structureRevision())reconcile()
    else if(lastPlan!==data.plan){construction.reconcile();lastPlan=data.plan}
    if(game.cover)for(const [key,tile] of tiles)tile.layer?.userData.evolve?.(game.cover.at(key))
    crops()
    const t=data.tick/60,w=game.weather().state
    wind.update(t,w.wind)
    hero.pose(dt,t,tool,work)
    construction.update(editor)
    cam=editor?.flat?flat:orbit
    editorView=!!editor
    if(editor){
      cutaway.clear()
      const x=player.x+editor.panX,z=player.z+editor.panZ,y=editor.y
      if(editor.flat){
        const h=4.85*zoom,w=h*innerWidth/innerHeight
        Object.assign(flat,{left:-w,right:w,top:h,bottom:-h})
        flat.updateProjectionMatrix()
        flat.position.set(x,y+14,z)
      }else{
        const radius=buildRadius*zoom,horizontal=radius*Math.cos(buildPitch)
         cam.position.set(x-Math.sin(yaw)*horizontal,y+.36+Math.sin(buildPitch)*radius,z+Math.cos(yaw)*horizontal)
      }
      cam.lookAt(x,y+.36,z)
      cam.updateMatrixWorld()
    }else{
      follower.update(dt,{body:player,eye:player.y+gameSpec.character.height-.10,third:true,yaw,pitch:-pitch,
        minDistance:1.65,focusY:player.y+(near?1.15:.72),
        distance:(near?4.9:12.1)*zoom,obstacles:blockers,
        terrainSweep:world.physics.sweepTerrainContact})
      cutaway.update(cam,player,gameSpec.character.height)
    }
    construction.updateMaterialDetail(cam,dt)
    impacts.sample(impact,data.tick,cam.position)
    sun.position.set(player.x-8,player.y+13,player.z-6)
    sun.target.position.copy(player)
    sun.intensity=(.42+2.25*w.day)*(1-w.cloud*.76)
    fill.intensity=(.62+1.14*w.day)*(1-w.cloud*.28)
    fill.color.setHex(w.day<.3?0xa6bdec:0xfff8e7)
    scene.fog.near=15-6*w.fog
    scene.fog.far=25-7*w.fog
    if(__TEST__||(typeof __WATER_PREVIEW__!=='undefined'&&__WATER_PREVIEW__))basin?.update(t,w)
    river(player,t,w.swell)
    rain(w,w.flash)
    const drawing=editor?null:target?.selection??null
    highlight(drawing)
    cursor.visible=!!target&&!target.selection
    if(target) {
      cursor.position.set(target.x,Math.max(target.y,riverSurfaceAt(world.land,target.x,target.z,w)??target.y)+.035,target.z)
      cursor.material.color.setHex(distance(player,target)>gameSpec.rules.reach?0xff8d6d:0xffefa4)
    }
    gl.clear()
    // A queued selection can have been culled, or the context lost.
    // Publish the lot only after every cube reached this camera's pass.
    presentedSelection=null
    drawn.clear()
    gl.render(scene,cam)
    if(drawing&&drawn.size===drawing.cells.length&&!gl.getContext().isContextLost())presentedSelection=drawing
  }
  addEventListener('resize',()=>display.resize())
  canvas.addEventListener('wheel',e=>{zoom=T.MathUtils.clamp(zoom+e.deltaY*.001,.67,1.08)},{passive:true})
  canvas.oncontextmenu=e=>e.preventDefault()
  canvas.addEventListener('pointerdown',e=>{
    if(e.button===2){drag=e;canvas.setPointerCapture(e.pointerId)}
  })
  canvas.addEventListener('pointermove',e=>{
    if(!drag)return
    yaw+=(e.clientX-drag.clientX)*.007
    const vertical=(e.clientY-drag.clientY)*.006
    if(!editorView)pitch=T.MathUtils.clamp(pitch+vertical,.16,1.4)
    else if(cam!==flat)buildPitch=T.MathUtils.clamp(buildPitch+vertical,.16,1.4)
    drag=e
  })
  canvas.addEventListener('lostpointercapture',()=>{drag=null})
  function shoulder(){near=!near;pitch=near?.31:.904;follower.reset()}
  function visibility(){
    return {position:cam.position.toArray(),parts:construction.visibleParts(),
      trees:[...trees.values()].every(t=>t.root.visible),
      buildings:[...houses].map(([b,h])=>({kind:b.kind,visible:h.root.children.some(m=>m.visible)}))}
  }
  function vegetationCullingReceipt(){
    const matrix=new T.Matrix4(),main=new T.Frustum().setFromProjectionMatrix(matrix.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse)),sc=sun.shadow.camera,shadow=new T.Frustum().setFromProjectionMatrix(matrix.multiplyMatrices(sc.projectionMatrix,sc.matrixWorldInverse)),rows=[]
    for(const [id,tree] of trees){for(const mesh of tree.root.children[0].children)rows.push({id,lod:tree.lod,tri:mesh.geometry.index.count/3,cull:mesh.frustumCulled,main:!mesh.frustumCulled||mesh.intersectsFrustum(main),shadow:mesh.castShadow&&(!mesh.frustumCulled||mesh.intersectsFrustum(shadow))})}
    return {rows,main:rows.filter(r=>r.main).length,shadow:rows.filter(r=>r.shadow).length}
  }
  function woodPresentation(id){const tree=trees.get(id);if(!tree)return null;const mesh=tree.root.children[0].children[0];tree.root.updateMatrixWorld(true);return {lod:tree.lod,positions:Array.from(mesh.geometry.attributes.position.array),indices:Array.from(mesh.geometry.index.array),bend:Array.from(mesh.geometry.attributes.bend.array),matrix:Array.from(mesh.matrixWorld.elements,Math.fround)}}
  function constructionFinishReceipt(key,bytes=false){
    return {piece:construction.finishReceipt(key,bytes),bakeCache:finishBakeCache.stats,terrain:[...tiles].map(([key,t])=>[key,t.mesh.geometry.id]),structural:game.structureRevision(),worldRevision:world.changed}
  }
  return {gl,finishBakeCache,render,pick,project,buildPoint,direction,shoulder,visibility,stepMaterial,...(__TEST__?{basinReceipt:()=>basin?.receipt()??null}:{}),disposeFeedback:()=>{if(__TEST__||(typeof __WATER_PREVIEW__!=='undefined'&&__WATER_PREVIEW__))basin?.dispose();construction.dispose();finishBakeCache.dispose();impacts.dispose();structured?.release();projection?.dispose()},
    get impactStats(){return impacts.stats},...(typeof __TEST__!=='undefined'&&__TEST__?{woodPresentation,vegetationCullingReceipt,constructionFinishReceipt,materialHabitat}:{}),
    get workReceipt(){return hero.workReceipt},get presentedSelection(){return presentedSelection},turn:p=>hero.turn(p,data.tick/60)}
}
