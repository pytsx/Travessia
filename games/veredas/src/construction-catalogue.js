// A catalogue sample is an isolated, read-only design using the same metric
// floor-plan compiler and geometry as the playable construction. It never
// invokes the game's economy, terrain, physics, or saved document.
import {Group} from '@travessia/engine/three'
import {createFloorPlan,floorSession,editFloorPlan} from '@travessia/engine/floor-plan'

const labels={wall:'Parede',stone:'Pedra',frame:'Moldura',metal:'Metal',wood:'Madeira',tile:'Telha',glass:'Vidro'}
export function constructionCatalogue(doc,renderPreview){
 const {grid:g,storey,seed}=doc
 const empty=()=>floorSession(createFloorPlan({grid:g,storey,seed}))
 const env={height:()=>1}
 const a={x:g/2,z:g/2},b={x:g*1.5,z:g/2}
 const room=editFloorPlan(empty(),{kind:'room',from:a},env)
 const supports=editFloorPlan(empty(),{kind:'floor',from:a,to:b},env)
 const stairs=editFloorPlan(supports.session,{kind:'stairs',from:a,turn:0},env)
 const models=new Map([['room',room.added],...['floor','wall','door','window','roof'].map(kind=>[kind,room.added.filter(p=>p.kind===kind).slice(0,1)]),['stairs',stairs.added]])
 const entries={}
 for(const [kind,parts] of models){
  const root=new Group(),owners=[],finishes=new Map()
  try{
   for(const part of parts){
    const b=part.instantiate();owners.push(b);root.add(b.root)
    b.root.traverse(mesh=>{
     if(mesh.isMesh&&mesh.material?.color&&labels[mesh.name])finishes.set(mesh.name,{slot:mesh.name,label:labels[mesh.name],color:'#'+mesh.material.color.getHexString()})
    })
   }
   entries[kind]={image:renderPreview(root),finishes:[...finishes.values()]}
  }finally{for(const b of owners)b.dispose()}
 }
 return entries
}

// The input helper owns pointer identity and drag intent only. The host
// callbacks preview/commit the actual floor plan; there is no second editor.
export function catalogueDrag({select,preview,leave,drop},threshold=8){
 let active=null
 const point=e=>({clientX:e.clientX,clientY:e.clientY})
 function begin(kind,e){
  if(active||kind==='erase'||e.button!==0)return false
  active={kind,id:e.pointerId,start:point(e),dragging:false}
  return true
 }
 function move(e,overWorld){
  const a=active
  if(!a||a.id!==e.pointerId)return false
  if(!a.dragging&&Math.hypot(e.clientX-a.start.clientX,e.clientY-a.start.clientY)>=threshold){
   a.dragging=true;select(a.kind)
  }
  if(a.dragging){
   if(overWorld)preview(e)
   else leave()
  }
  return a.dragging
 }
 function end(e,overWorld){
  if(active?.id!==e.pointerId)return false
  const dragged=move(e,overWorld)
  active=null
  if(dragged){if(overWorld)drop(e);else leave()}
  return dragged
 }
 function cancel(id){
  if(!active||id!==undefined&&active.id!==id)return false
  const dragged=active.dragging;active=null
  if(dragged)leave()
  return dragged
 }
 return {begin,move,end,cancel,get active(){return !!active}}
}
