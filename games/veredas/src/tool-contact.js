import { check } from './world.js'
import { hitTrunk } from './materials.js'
import { gameSpec } from '../game.js'
import {veredasWoodContact} from './tree-wood-contact.js'

const valid=p=>[p?.x,p?.y,p?.z].every(Number.isFinite)
const xyz=([x,y,z])=>({x,y,z})
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)
// Non-authoritative routing tag for the existing selection object. Both
// preview and paid action still revalidate live native bracing/terrain.
const bracedSelections=new WeakSet()
export const markBracedSelection=selection=>{bracedSelections.add(selection);return selection}
export const isBracedSelection=selection=>!!selection&&bracedSelections.has(selection)

// The authoritative tree body is registered by world.solidsFor. Aim at the
// selected trunk's near lateral surface, at the actor's working height.
// The pin uses this same authored target, not a hardcoded world Y.
// No ray, guessed endpoint, or search for unrelated targets admits a hit.
export function treeWorkTarget(world,tree,solids=world.obstacles){
 const native=veredasWoodContact(world);if(native)return native.aim(tree)
 const solid=solids.find(q=>q.id===tree.id),p=world.player
 const dx=p.x-tree.x,dz=p.z-tree.z,d=Math.hypot(dx,dz)
 if(!solid||!d||!Number.isFinite(solid.r))return null
 const normal={x:dx/d,y:0,z:dz/d}
 const target={x:solid.x+normal.x*solid.r,y:p.y+1.35,z:solid.z+normal.z*solid.r}
 if(target.y<=solid.bottom||target.y>=solid.top)return null
 return {target,normal,solid}
}

// Bounded presentation cache only. Tool admission never reads this cache.
export function createTreePinTargets(world){
 const cache=new Map()
 return Object.freeze({
  target(tree,solids,active){
   if(active?.tool==='axe'&&active.id===tree.id)return active.target
   if(!veredasWoodContact(world))return treeWorkTarget(world,tree,solids)?.target??null
   const p=world.player,tick=world.data.tick,revision=world.changed
   let row=cache.get(tree.id)
   if(!row||row.revision!==revision||tick<row.tick||tick-row.tick>=6||Math.hypot(p.x-row.x,p.y-row.y,p.z-row.z)>.10){
    row={revision,tick,x:p.x,y:p.y,z:p.z,target:treeWorkTarget(world,tree,solids)?.target??null}
    cache.set(tree.id,row)
   }
   return row.target
  },
  prune(seen){for(const id of cache.keys())if(!seen.has(id))cache.delete(id)},
  clear(){cache.clear()}
 })
}
// Host boundary only. The shared action system owns timing and trajectory.
// An unconnected host requests one native sample of the terminal segment.
// A connected authorizer may supply the head segment and the first witness.
// Always check it against the live KCC world before any receiver can spend.
export function toolContact(world,authorize,tool,{tree,selection,point}){
 const {player,physics,data,pages}=world
 const native=tree?veredasWoodContact(world):null
 const frozen=tree&&native?authorize?.treeTarget?.(tree.id,data.tick,pages.revision):null
 const terrainTarget=selection?authorize?.terrainTarget?.(selection,data.tick,pages.revision):null
 const target=tree?(native?(frozen??treeWorkTarget(world,tree)?.target):authorize?treeWorkTarget(world,tree)?.target:{x:tree.x,y:tree.y+.7,z:tree.z}):selection?(terrainTarget??xyz(selection.point)):point
 check(valid(target),'Sem superfície do tronco')
 const kind=tree?'tree':'terrain'
 const intent=Object.freeze({tool,kind,tick:data.tick,revision:pages.revision,
   target:Object.freeze({...target}),id:tree?.id,selection})
 const normal=selection?.normal??[0,1,0]
 const sample=d=>xyz([target.x,target.y,target.z].map((n,i)=>n+d*normal[i]))
 const trajectory=Object.freeze({from:Object.freeze(tree?{x:player.x,y:player.y+(native?1.35:1),z:player.z}:sample(.14)),
   to:Object.freeze(tree?target:sample(-.08)),radius:.02})
 function trace(path){
  const {from,to,radius}=path??{}
  check(valid(from)&&valid(to)&&Number.isFinite(radius)&&radius>=.01&&radius<=.5&&
    distance(from,to)>1e-6&&[from,to].every(q=>Math.hypot(q.x-player.x,q.z-player.z)<=gameSpec.rules.reach+.5&&
      Math.abs(q.y-player.y)<=gameSpec.rules.reach+.5),
    'Trajetória inválida')
  const first=native?native.trace(from,to,radius):physics.toolOcclusion(from,to,radius,null,{witness:!!tree&&!!authorize})
  if(tree){
   if(first?.id!==tree.id)return null
   if(authorize||native){
    if(!first.contactPoint||native&&!first.trunk||distance(first.contactPoint,target)>.045)return null
    const l=distance(from,to)
    return {kind,id:tree.id,point:first.contactPoint,direction:[(to.x-from.x)/l,(to.y-from.y)/l,(to.z-from.z)/l]}
   }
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
