import { check } from './world.js'
import { hitTrunk } from './materials.js'
import { gameSpec } from '../game.js'

const valid=p=>[p?.x,p?.y,p?.z].every(Number.isFinite)
const xyz=([x,y,z])=>({x,y,z})
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)

// Host boundary only. The shared action system owns timing and trajectory.
// An unconnected host requests one native sample of the terminal segment.
// A connected authorizer may supply the head segment and the first witness.
// Always check it against the live KCC world before any receiver can spend.
export function toolContact(world,authorize,tool,{tree,selection,point}){
 const {player,physics,data,pages}=world
 const target=tree?{x:tree.x,y:tree.y+.7,z:tree.z}:selection?xyz(selection.point):point
 const kind=tree?'tree':'terrain'
 const intent=Object.freeze({tool,kind,tick:data.tick,revision:pages.revision,
   target:Object.freeze({...target}),id:tree?.id,selection})
 const normal=selection?.normal??[0,1,0]
 const sample=d=>xyz([target.x,target.y,target.z].map((n,i)=>n+d*normal[i]))
 const trajectory=Object.freeze({from:Object.freeze(tree?{x:player.x,y:player.y+1,z:player.z}:sample(.14)),
   to:Object.freeze(tree?target:sample(-.08)),radius:.02})
 function trace(path){
  const {from,to,radius}=path??{}
  check(valid(from)&&valid(to)&&Number.isFinite(radius)&&radius>=.01&&radius<=.5&&
    distance(from,to)>1e-6&&[from,to].every(q=>Math.hypot(q.x-player.x,q.z-player.z)<=gameSpec.rules.reach+.5&&
      Math.abs(q.y-player.y)<=gameSpec.rules.reach+.5),
    'Trajetória inválida')
  const first=physics.toolOcclusion(from,to,radius)
  if(tree){
   if(first?.id!==tree.id)return null
   return {kind,id:tree.id,point:hitTrunk(from,tree,to,radius)}
  }
  const hit=physics.sweepTerrainContact(from,to,radius)
  if(!hit||first?.id!=null||distance(hit.contactPoint,target)>.045)return null
  const l=distance(from,to)
  return {kind,id:hit.body.id,point:hit.contactPoint,direction:[(to.x-from.x)/l,(to.y-from.y)/l,(to.z-from.z)/l]}
 }
 if(!authorize){
  const hit=trace(trajectory)
  check(hit,'Sem contato físico autorizado')
  return hit
 }
 const result=authorize(intent,{trajectory,trace})
 check(result?.contact&&valid(result.contact.point)&&result.intent===intent&&intent.tick===data.tick&&
   intent.revision===pages.revision,'Ação não autorizada ou vencida')
 const actual=trace(result.trajectory),contact=result.contact
 check(actual&&actual.kind===contact.kind&&actual.id===contact.id&&distance(actual.point,contact.point)<.001,
  'Contato físico divergente')
 return actual
}
