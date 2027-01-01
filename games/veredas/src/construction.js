import * as T from '@travessia/engine/three'
import {surfacePool,surfaceBytes,surfaceDetailResidency} from '@travessia/engine/pbr-surfaces'
import {snapFloorPlan} from '@travessia/engine/floor-plan'
import {region} from './land.js'
import {hudIcon} from './hud-icons.js'
import {catalogueModelPreview} from '@travessia/engine/catalogue-preview'
import {constructionCatalogue,catalogueDrag} from './construction-catalogue.js'
import {constructionFinishPool,bindConstructionFinishes} from './construction-finishes.js'
import {finishEditor} from './finish-editor.js'
import {constructionDatum,constructionLevelY} from './construction-datum.js'

const $=id=>document.getElementById(id)
const modes={room:'Casa',floor:'Piso',wall:'Parede',door:'Porta',window:'Janela',stairs:'Escada',roof:'Telhado',erase:'Remover'}

// Presentation only. Display the exact catalogue parts returned by the
// transaction, including openings, per-tile foundations and stair treads.
export function constructionView(game,scene,cutaway,{adaptiveDetail=false,workerFactory=null,bakeCache=null}={}){
 const {world}=game,{player}=world
 const {grid:g,storey}=game.plan().doc
 const parts=new Map(),pool=constructionFinishPool(bakeCache),grid=new T.GridHelper(g*10,10,0xffcd77,0xfffbdc)
 const detailPool=adaptiveDetail?surfacePool({budgetBytes:surfaceBytes(2),workerFactory,cooperativeFallback:true,bakeCache}):null
 const detail=detailPool?surfaceDetailResidency(detailPool,{near:4.5,far:6.5}):null
 let detailKey=null,detailMaterial=null
 function bindDetail(key,material){detailKey=key;detailMaterial=material;for(const {binding} of parts.values())binding.setDetail(key,material)}
 function updateMaterialDetail(camera,dt){
  detail?.update(dt,function*(){for(const {binding} of parts.values())yield* binding.candidates(camera.position)},bindDetail)
 }
 grid.material.transparent=true
 grid.material.opacity=.43
 grid.material.depthTest=grid.material.depthWrite=false
 grid.renderOrder=11
 scene.add(grid)
 let last
 const ghosts=[]
 function retire(key,entry){
  entry.binding.dispose()
  entry.b.dispose()
  parts.delete(key)
 }
 function reconcile(){
  const wanted=new Map(game.pieces().filter(p=>world.active.has(region(p.x,p.z))).map(p=>[p.key,p]))
  // The unchanged instantiate function is the exact metric piece and
  // cutaway group owner. Paint-only clones retain it; structural changes
  // keep their existing rebuild semantics.
  for(const [key,entry] of parts)if(wanted.get(key)?.instantiate!==entry.piece.instantiate)retire(key,entry)
  for(const [key,p] of wanted){
   const entry=parts.get(key)
   if(entry){
    if(entry.piece!==p){entry.binding.apply(p.finishRecipes);entry.piece=p}
    continue
   }
   const b=p.instantiate({cutaway}),binding=bindConstructionFinishes(b.root,pool)
   try{binding.apply(p.finishRecipes);if(detail)binding.setDetail(detailKey,detailMaterial);scene.add(b.root);parts.set(key,{piece:p,b,binding})}
   catch(e){binding.dispose();b.dispose();throw e}
  }
 }
 function update(editor){
  grid.visible=!!editor
  if(editor){
   editor.resolveDatum()
   grid.position.set(Math.round((player.x+editor.panX)/g)*g,editor.y+.025,Math.round((player.z+editor.panZ)/g)*g)
   editor.renderedLevel=editor.level
   if(typeof __TEST__!=='undefined'&&__TEST__){
    const receipt=$('workshop').dataset
    receipt.planeY=String(editor.y);receipt.gridY=String(grid.position.y)
    receipt.gridX=String(grid.position.x);receipt.gridZ=String(grid.position.z)
    receipt.reference=JSON.stringify(editor.reference)
   }
  }
  for(const {piece:p,b} of parts.values()){
   b.root.visible=!editor||p.level<=editor.level&&(p.kind!=='roof'||editor.roofs||editor.kind==='erase')
  }
  const shown=editor?.shown
  // This is the exact proposal whose ghost is passed to this render frame.
  if(editor)editor.presented=shown??null
  if(last===shown)return
  last=shown
  for(const b of ghosts){b.root.removeFromParent();b.dispose()}
  ghosts.length=0
  if(!shown||shown.command.kind==='finish'||shown.repainted?.length&&!shown.added.length&&!shown.removed.length)return
  const erase=!shown.added.length
  const color=shown.reason?0xff5044:erase?0xffab46:0x54ffdf
  for(const p of erase?shown.removed:shown.added){
   const b=p.instantiate()
   b.root.traverse(o=>{
    if(!o.isMesh)return
    o.castShadow=false
    o.material.transparent=true
    o.material.opacity=p.kind==='roof'?.44:.62
    o.material.color.lerp(new T.Color(color),.68)
    o.material.emissive.setHex(color).multiplyScalar(.19)
    o.material.depthWrite=false
    o.material.depthTest=!erase
    o.renderOrder=12
   })
   ghosts.push(b)
   scene.add(b.root)
  }
  if(!ghosts.length&&shown.command.from){
   const {x,z}=shown.command.from
   const root=new T.Mesh(new T.BoxGeometry(g,.05,g),new T.MeshBasicMaterial({
    color,transparent:true,opacity:.55,depthTest:false,depthWrite:false}))
   root.position.set((Math.floor(x/g)+.5)*g,editor.y+.04,(Math.floor(z/g)+.5)*g)
   root.renderOrder=20
   ghosts.push({root,dispose(){root.material.dispose();root.geometry.dispose()}})
   scene.add(root)
  }
 }
 function hitAt(ray,level){
  const at=[...parts.values()].filter(({piece,b})=>piece.level===level&&b.root.visible)
  const hit=ray.intersectObjects(at.map(({b})=>b.root),true).find(h=>h.object.visible)
  const entry=at.find(({b})=>b.root===hit?.object.parent)
  return entry?{key:entry.piece.key,slot:hit.object.name}:null
 }
 function keyAt(ray,level){
  const at=[...parts.values()].filter(({piece,b})=>piece.level===level&&b.root.visible)
  const hit=ray.intersectObjects(at.map(({b})=>b.root),true)[0]
  return at.find(({b})=>b.root===hit?.object.parent)?.piece.key
 }
 function visibleParts(){
  return [...parts.values()].map(({piece:p,b})=>({key:p.key,kind:p.kind,x:p.x,z:p.z,
   visible:b.root.visible&&b.root.children.some(mesh=>mesh.visible&&mesh.userData.architectureKind===p.kind),
   ...(p.finishRecipes&&Object.keys(p.finishRecipes).length?{finishes:Object.keys(p.finishRecipes)}:{})}))
 }
 function dispose(){
  detail?.dispose(bindDetail);detailPool?.dispose()
  for(const [key,entry] of parts)retire(key,entry)
  for(const b of ghosts){b.root.removeFromParent();b.dispose()}
  ghosts.length=0;grid.removeFromParent();grid.geometry.dispose();grid.material.dispose();pool.dispose()
 }
 function finishReceipt(key,bytes=false){
  const e=parts.get(key)
  if(!e)return null
  return {root:e.b.root.id,meshes:e.b.root.children.filter(m=>m.isMesh).map(m=>({
   slot:m.name,geometry:m.geometry.id,material:m.material.id,
   hasAlbedo:!!m.material.map?.image?.data,width:m.material.map?.image?.width??null,albedo:bytes&&m.material.map?.image?.data?Array.from(m.material.map.image.data):null
  })),pool:pool.stats,...(detail?{detail:detail.receipt,detailPool:detailPool.stats,detailPending:detailPool.preparationStats}:{})}
 }
 return {reconcile,update,updateMaterialDetail,keyAt,hitAt,storey,visibleParts,dispose,...(typeof __TEST__!=='undefined'&&__TEST__?{finishReceipt}:{})}
}

export function architect(game,view,action,close,message){
 const canvas=$('world'),{world}=game,{player,data}=world
 const state={kind:'room',level:0,turn:0,flat:false,roofs:true,panX:0,panZ:0}
 let active=false,anchor,gestureStart,signature,hover,pendingDrop,catalogueReady=false,priorKind='room'
 const {storey,grid}=game.plan().doc
 function refresh(){
  const {past,future}=game.plan()
  $('undo').disabled=!past.length
  $('redo').disabled=!future.length
  $('boards').textContent=(data.bag.board??0)+' tábuas'
  $('floorLevel').textContent=state.level?'Pavimento 2':'Térreo'
  $('rotate').textContent='Girar · '+state.turn*90+'°'
  for(const [id,value] of [['overhead',state.flat],['roofs',state.roofs],['architect',active]]){
   $(id).classList.toggle('active',value)
   $(id).setAttribute('aria-pressed',String(value))
  }
  for(const b of $('parts').children){
   const selected=b.dataset.part===state.kind
   b.classList.toggle('active',selected);b.setAttribute('aria-pressed',String(selected))
  }
  clearGhost()
  const finishing=active&&state.kind==='finish'
  $('finishMode').classList.toggle('active',finishing)
  $('finishMode').setAttribute('aria-pressed',String(finishing))
  finish.setActive(finishing)
  if(finishing)finish.refresh()
  $('estimate').classList.remove('invalid')
  $('estimate').textContent=finishing?'Acabamento visual · 0 tábuas':'Módulo de '+grid.toLocaleString('pt-BR')+' m · 1 tábua por peça'
 }
 function clearGhost(){
  state.shown=state.presented=pendingDrop=anchor=gestureStart=signature=hover=null
 }
 function showCatalogue(){
  if(catalogueReady)return
  catalogueReady=true
  const entries=constructionCatalogue(game.plan().doc,root=>catalogueModelPreview(root,{size:96,maxTriangles:12000}))
  for(const b of $('parts').children){
   const entry=entries[b.dataset.part]
   if(!entry)continue
   if(entry.image){
    const img=document.createElement('img');img.src=entry.image;img.alt='';img.draggable=false;img.className='part-preview'
    b.firstElementChild.replaceWith(img)
   }
   const swatches=document.createElement('span');swatches.className='part-finishes';swatches.setAttribute('aria-hidden','true')
   for(const finish of entry.finishes){
    const dot=document.createElement('i');dot.dataset.finish=finish.slot;dot.style.backgroundColor=finish.color;dot.title=finish.label;swatches.append(dot)
   }
   b.append(swatches)
   b.title=modes[b.dataset.part]+' · '+entry.finishes.map(f=>f.label).join(', ')
  }
 }
 function toggle(){
  drag.cancel();close()
  active=!active
  document.body.classList.toggle('design',active)
  $('workshop').hidden=!active
  if(active)showCatalogue()
  state.panX=state.panZ=0
  const ground=world.surface(player.x,player.z)?.y
  state.fallback=(Number.isFinite(ground)?ground:player.y)+.13
  state.reference=null
  state.y=undefined
  state.renderedLevel=null
  hover=null
  refresh()
 }
 function inspect(e){
  if(!active||state.kind==='finish'||state.renderedLevel!==state.level)return
  const point=view.buildPoint(e.clientX,e.clientY,state)
  if(!point){clearGhost();return null}
  const {kind,level,turn}=state
  const {x,z,key}=point
  const command={kind,from:anchor??{x,z},to:{x,z},turn,level,key}
  let next
  try{next=JSON.stringify([key,snapFloorPlan(game.plan().doc,command),world.changed])}
  catch{next='outside'}
  if(signature===next)return state.shown
  signature=next
  state.shown=game.previewPlan(command)
  const {reason,cost,added,removed}=state.shown
  $('estimate').classList.toggle('invalid',!!reason)
  $('estimate').textContent=reason??(modes[kind]+' · '+(added.length||removed.length)+' peças · '+
   (cost<0?'+':cost>0?'−':'')+Math.abs(cost)+' tábuas')
  return state.shown
 }
 function apply(shown){
  if(shown?.reason){message(shown.reason);return false}
  if(!shown)return false
  const ok=action(()=>{game.construct(shown);return shown.command.kind==='finish'?'Acabamento visual aplicado':'Planta atualizada'})
  refresh()
  return ok
 }
 const overWorld=e=>document.elementFromPoint(e.clientX,e.clientY)===canvas
 const choose=k=>{state.kind=k;if(k!=='finish')priorKind=k;refresh()}
 const finish=finishEditor(game,{
  bakeCache:view.finishBakeCache,
  preview(command){state.presented=null;state.shown=game.previewPlan(command);return state.shown},
  commit:apply,
  isPresented:shown=>shown===state.shown&&shown===state.presented&&shown.prior===game.plan(),
  invalidate:clearGhost,
  close:()=>choose(priorKind),
  message,
 })
 $('finishMode').onclick=()=>{drag.cancel();choose(state.kind==='finish'?priorKind:'finish')}
 const drag=catalogueDrag({
  select:choose,
  preview:e=>{anchor=null;hover=e;inspect(e)},
  leave:clearGhost,
  drop:e=>{
   const shown=inspect(e)
   hover=anchor=null
   if(shown?.reason){message(shown.reason);return clearGhost()}
   // Wait for this exact ghost to be presented by the existing render
   // loop. The game still checks terrain, resources and session on commit.
   if(shown)pendingDrop=shown
  }
 })
 for(const [k,label] of Object.entries(modes)){
  const el=document.createElement('button')
  el.dataset.part=k
  let suppress=false
  el.onclick=e=>{if(suppress&&e.detail!==0){suppress=false;return}if(!drag.active)choose(k)}
  el.addEventListener('pointerdown',e=>{
   suppress=false
   if(active&&drag.begin(k,e))el.setPointerCapture(e.pointerId)
  })
  el.addEventListener('pointermove',e=>{
   if(drag.move(e,overWorld(e))){suppress=true;e.preventDefault()}
  })
  el.addEventListener('pointerup',e=>{
   if(drag.end(e,overWorld(e)))suppress=true
  })
  el.addEventListener('pointercancel',e=>{if(drag.cancel(e.pointerId))suppress=true})
  el.addEventListener('lostpointercapture',e=>drag.cancel(e.pointerId))
  el.innerHTML=hudIcon(k)+'<span>'+label+'</span>'
  el.setAttribute('aria-label',label)
  el.title=label
  $('parts').append(el)
 }
 $('architect').onclick=toggle
 $('undo').onclick=()=>apply(game.previewPlan({kind:'undo'}))
 $('redo').onclick=()=>apply(game.previewPlan({kind:'redo'}))
 $('overhead').onclick=()=>{state.flat=!state.flat;refresh()}
 $('floorLevel').onclick=()=>{state.level=1-state.level;refresh()}
 $('roofs').onclick=()=>{state.roofs=!state.roofs;refresh()}
 $('rotate').onclick=()=>{state.turn=(state.turn+1)%4;refresh()}
 canvas.addEventListener('pointerdown',e=>{
  if(!active||e.button!==0||drag.active||state.renderedLevel!==state.level||gestureStart&&gestureStart.pointer!==e.pointerId)return
  pendingDrop=null
  const p=view.buildPoint(e.clientX,e.clientY,state)
  if(state.kind==='finish'){finish.select(p?.key?{key:p.key,slot:p.slot,level:state.level}:null);return}
  if(!p)return
  anchor={x:p.x,z:p.z}
  hover=e
  const presented=state.presented,shown=inspect(e)
  gestureStart={shown,presented,pointer:e.pointerId,type:e.pointerType}
 })
 canvas.addEventListener('pointermove',e=>{if(state.kind==='finish'||pendingDrop||drag.active||gestureStart&&gestureStart.pointer!==e.pointerId)return;hover=e;if(!e.buttons||anchor)inspect(e)})
 // A secondary touch/pointer leaving or cancelling must not revoke a
 // proposal owned by the active gesture or its already released drop.
 canvas.addEventListener('pointerleave',e=>{
  if(gestureStart&&gestureStart.pointer!==e.pointerId)return
  if(state.kind!=='finish'&&!pendingDrop&&!drag.active)clearGhost()
 })
 canvas.addEventListener('pointercancel',e=>{
  if(drag.active){
   drag.cancel(e.pointerId)
   if(!drag.active)clearGhost()
   return
  }
  if(pendingDrop||gestureStart&&gestureStart.pointer!==e.pointerId)return
  clearGhost()
 })
 addEventListener('blur',()=>{drag.cancel();clearGhost()})
 canvas.addEventListener('pointerup',e=>{
  if(!active||e.button!==0||!anchor||gestureStart?.pointer!==e.pointerId)return
  const started=gestureStart,presented=state.presented,shown=inspect(e)
  anchor=gestureStart=null
  if(!shown)return
  if(shown.reason){message(shown.reason);return}
  // Confirm only the exact proposal already submitted to the render
  // loop, not an unseen rectangle computed by the release event.
  if(shown===presented&&shown.prior===game.plan()){apply(shown);return}
  // A touch has no preceding hover. A stationary fresh tap may wait
  // for the same ghost to be presented, as the catalogue drop does.
  // It may not authorize a changed target or replace an older ghost.
  if(started?.shown===shown&&!started.presented&&started.pointer===e.pointerId&&started.type==='touch'&&shown.prior===game.plan()){
   pendingDrop=shown;hover=null;return
  }
  state.presented=signature=null;hover=e
  inspect(e)
  message('A prévia mudou; confirme novamente.')
 })
 function syncDatum(){
  const doc=game.plan().doc
  const focus={x:player.x+state.panX,z:player.z+state.panZ}
  const reference=constructionDatum(doc,focus,state.fallback,state.reference)
  const y=constructionLevelY(reference,state.level,storey)
  // A new work plane cannot authorize a ghost computed on the old plane.
  if(state.y!==undefined&&Math.abs(y-state.y)>1e-6)clearGhost()
  state.reference=reference;state.y=y
 }
 state.resolveDatum=syncDatum
 return {toggle,get current(){
  if(!active)return null
  return state
 },tick(){
  if(!active)return
  if(state.kind==='finish'){finish.tick();return}
  if(pendingDrop){
   if(state.presented===pendingDrop&&state.shown===pendingDrop){
    const shown=pendingDrop;pendingDrop=null;apply(shown)
   }
   return
  }
  if(hover)inspect(hover)
 }}
}
