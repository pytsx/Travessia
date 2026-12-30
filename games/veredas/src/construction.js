import * as T from '@travessia/engine/three'
import {snapFloorPlan} from '@travessia/engine/floor-plan'
import {region} from './land.js'
import {hudIcon} from './hud-icons.js'

const $=id=>document.getElementById(id)
const modes={room:'Casa',floor:'Piso',wall:'Parede',door:'Porta',window:'Janela',stairs:'Escada',roof:'Telhado',erase:'Remover'}

// Presentation only. Display the exact catalogue parts returned by the
// transaction, including openings, per-tile foundations and stair treads.
export function constructionView(game,scene,cutaway){
 const {world}=game,{player}=world
 const {grid:g,storey}=game.plan().doc
 const parts=new Map(),grid=new T.GridHelper(g*10,10,0xffcd77,0xfffbdc)
 grid.material.transparent=true
 grid.material.opacity=.43
 grid.material.depthTest=grid.material.depthWrite=false
 grid.renderOrder=11
 scene.add(grid)
 let last
 const ghosts=[]
 function reconcile(){
  const wanted=new Set(game.pieces().filter(p=>world.active.has(region(p.x,p.z))))
  for(const [p,b] of parts)if(!wanted.has(p)){
   b.root.removeFromParent()
   b.dispose()
   parts.delete(p)
  }
  for(const p of wanted)if(!parts.has(p)){
   const b=p.instantiate({cutaway})
   scene.add(b.root)
   parts.set(p,b)
  }
 }
 function update(editor){
  grid.visible=!!editor
  if(editor)grid.position.set(Math.round(player.x/g)*g,editor.y+.025,Math.round(player.z/g)*g)
  for(const [p,b] of parts){
   b.root.visible=!editor||p.level<=editor.level&&(p.kind!=='roof'||editor.roofs||editor.kind==='erase')
  }
  const shown=editor?.shown
  if(last===shown)return
  last=shown
  for(const b of ghosts){b.root.removeFromParent();b.dispose()}
  ghosts.length=0
  if(!shown)return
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
 function keyAt(ray,level){
  const at=[...parts].filter(([p,b])=>p.level===level&&b.root.visible)
  const hit=ray.intersectObjects(at.map(([,b])=>b.root),true)[0]
  return at.find(([,b])=>b.root===hit?.object.parent)?.[0].key
 }
 function visibleParts(){
  return [...parts].map(([p,b])=>({key:p.key,kind:p.kind,x:p.x,z:p.z,
   visible:b.root.visible&&b.root.children.some(mesh=>mesh.visible&&mesh.userData.architectureKind===p.kind)}))
 }
 return {reconcile,update,keyAt,storey,visibleParts}
}

export function architect(game,view,action,close,message){
 const canvas=$('world'),{world}=game,{player,data}=world
 const state={kind:'room',level:0,turn:0,flat:false,roofs:true,panX:0,panZ:0}
 let active=false,anchor,signature,hover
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
  state.shown=null
  anchor=signature=null
  $('estimate').classList.remove('invalid')
  $('estimate').textContent='Módulo de '+grid.toLocaleString('pt-BR')+' m · 1 tábua por peça'
 }
 function toggle(){
  close()
  active=!active
  document.body.classList.toggle('design',active)
  $('workshop').hidden=!active
  state.panX=state.panZ=0
  state.base=player.y+.13
  hover=null
  refresh()
 }
 function inspect(e){
  if(!active)return
  const point=view.buildPoint(e.clientX,e.clientY,state)
  if(!point)return
  const {kind,level,turn}=state
  const {x,z,key}=point
  const command={kind,from:anchor??{x,z},to:{x,z},turn,level,key}
  let next
  try{next=JSON.stringify([key,snapFloorPlan(game.plan().doc,command),world.changed])}
  catch{next='outside'}
  if(signature===next)return
  signature=next
  state.shown=game.previewPlan(command)
  const {reason,cost,added,removed}=state.shown
  $('estimate').classList.toggle('invalid',!!reason)
  $('estimate').textContent=reason??(modes[kind]+' · '+(added.length||removed.length)+' peças · '+
   (cost<0?'+':cost>0?'−':'')+Math.abs(cost)+' tábuas')
 }
 function apply(shown){
  if(shown?.reason)return message(shown.reason)
  if(!shown)return
  action(()=>{game.construct(shown);return 'Planta atualizada'})
  refresh()
 }
 for(const [k,label] of Object.entries(modes)){
  const el=document.createElement('button')
  el.dataset.part=k
  el.onclick=()=>{state.kind=k;refresh()}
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
  if(!active||e.button!==0)return
  const p=view.buildPoint(e.clientX,e.clientY,state)
  if(!p)return
  anchor={x:p.x,z:p.z}
  hover=e
  inspect(e)
 })
 canvas.addEventListener('pointermove',e=>{hover=e;if(!e.buttons||anchor)inspect(e)})
 canvas.addEventListener('pointerleave',()=>{hover=anchor=signature=state.shown=null})
 canvas.addEventListener('pointercancel',()=>{anchor=signature=state.shown=null})
 canvas.addEventListener('pointerup',e=>{
  if(!active||e.button!==0||!anchor)return
  inspect(e)
  const shown=state.shown
  anchor=null
  apply(shown)
 })
 return {toggle,get current(){
  if(!active)return null
  state.y=state.base+state.level*storey
  return state
 },tick(){if(active&&hover)inspect(hover)}}
}
