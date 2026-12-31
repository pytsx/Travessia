// Optical representation of existing loose resources. Three fragments share
// the original pickup owner, region, transform and removal transaction.
import * as T from '@travessia/engine/three'
import {rockFormation} from '@travessia/engine/rock-formation'
import {rockSurfaceSteps} from '@travessia/engine/rock-surface'
import {materialSiteAt} from '@travessia/engine/material-relations'

export async function rockItems(game,workerFactory){
 const {data,land}=game.world
 const pieces=Array.from({length:3},(_,i)=>rockFormation({type:i===1?'tuff':'shale',
   seed:(data.seed^Math.imul(i+1,0x7f4a7c15))>>>0,radius:.156,height:.28+i*.056,resolution:10}))
 const it=rockSurfaceSteps({types:pieces.map(p=>p.type),quality:2,workerFactory})
 let palette
 try{
  while(!palette){
   const end=performance.now()+5
   do{
    const r=it.next()
    if(r.done){palette=r.value;break}
   }while(!workerFactory?.stats.pending&&performance.now()<end)
   if(!palette)await new Promise(resolve=>setTimeout(resolve,4))
  }
 }finally{it.return?.()}
 const active=new Map()
 function site(q){
  return materialSiteAt(land,q.x,q.z,{moisture:game.groundMoistureAt(q.x,q.z),rain:game.weather().state.rain})
 }
 function add(q){
  const group=new T.Group(),inputs=site(q)
  const members=pieces.map((part,i)=>{
    const entry=palette.create(part,inputs,{sharedGeometry:true})
    const {mesh}=entry
    mesh.castShadow=true
    mesh.position.set((i-1)*.13,.104,.07*(i%2))
    mesh.rotation.y=i
    group.add(mesh)
    return entry
  })
  active.set(q.id,{members,q})
  return group
 }
 function remove(id){
  const row=active.get(id)
  if(!row)return
  for(const {mesh} of row.members)mesh.material.dispose()
  active.delete(id)
 }
 let last=-1
 function step(){
  const tick=Math.floor(data.tick/15)
  if(tick===last)return
  last=tick
  for(const {q,members} of active.values()){
   const inputs=site(q)
   for(const member of members)member.update(inputs)
  }
 }
 function dispose(){
  for(const id of active.keys())remove(id)
  palette.dispose()
 }
 return {add,remove,step,dispose}
}
