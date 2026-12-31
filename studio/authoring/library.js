import {vfxHands} from '@travessia/engine/vfx'
import {compileStudioVfx} from '../vfx/capabilities.js'
import {compileBodyRecipe} from '@travessia/engine/body-catalog'
import {compileNpc} from '../body-npc-document.js'
import {compileHandSequence} from '@travessia/engine/hand-poses'
import {surfaceRecipe} from '@travessia/engine/pbr-surfaces'
import {compilePosture} from './behavior.js'
import {facialScore} from '../animation-score.js'
import {compilePerformance} from './performance.js'
import {operationVfxTarget,operationVfxBinding} from '../operation-vfx.js'

// Only portable inputs belong to history. Compiled plans, rigs and leases live per visit.
export const kinds=Object.freeze({
  vfx:{label:'Efeito',compile:compileStudioVfx},
  hands:{label:'Gesto',compile:compileHandSequence},
  body:{label:'Corpo',compile(data){
    if(data?.npc!==undefined)return compileNpc(data)
    const {walk=[],...recipe}=data
    check(Array.isArray(walk)&&!walk.length&&!recipe.steps?.some(s=>s.target),
      'A cena aceita posturas e gestos sem caminhada, assento ou objeto de ensaio. Use Gestos sociais ou Posturas.')
    return compileBodyRecipe(recipe)
  }},
  face:{label:'Expressão',compile:facialScore},
  behavior:{label:'Comportamento',compile:compilePosture},
  surface:{label:'Material',compile:surfaceRecipe},
})
export const surfaces=['block','target','platform','ball']
export const handAnchors=['hand_l','hand_r','focus']
export const emptyLibrary=()=>({version:1,items:[],links:[]})
export function check(ok,message){
  if(!ok)throw Error(message)
}
export const fields=(value,keys)=>value&&Object.getPrototypeOf(value)===Object.prototype&&
  Object.keys(value).every(k=>keys.includes(k))&&keys.every(k=>Object.hasOwn(value,k))
export const socketsOf=recipe=>recipe.external??[...new Set(recipe.components.map(c=>c.socket).filter(Boolean))]
export function socketBindings(root,recipe,hand){
  const result=Object.create(null)
  for(const name of socketsOf(recipe)){
    const node=hand?.sockets[name]??root?.getObjectByName(name)
    check(node,'Vínculo ausente · '+name)
    result[name]=node
  }
  return result
}
export function palmPair(root){
  const l=root?.getObjectByName('hand_l'),r=root?.getObjectByName('hand_r')
  if(l&&r){
    const pair=vfxHands({l,r})
    pair.update()
    return pair
  }
}
export function compileLibrary(doc,capabilities=[]){
  const lib=doc.studioRecipes
  if(lib===undefined)return
  check(fields(lib,lib?.performance===undefined?['version','items','links']:['version','items','links','performance'])&&
    lib.version===1&&Array.isArray(lib.items)&&lib.items.length<=48&&Array.isArray(lib.links)&&
    lib.links.length<=48&&JSON.stringify(lib).length<=524288,'Biblioteca inválida ou acima do limite de 48 receitas e 512 Ki caracteres.')
  const byKey=new Map(),bindings=[],operationBindings=[],occupied=new Set()
  let effects=0,materials=new Set()
  for(const item of lib.items){
    check(fields(item,['kind','key','data'])&&typeof item.key==='string'&&/^[a-zA-Z][a-zA-Z0-9_-]{0,47}$/.test(item.key)&&
      !byKey.has(item.key)&&typeof item.kind==='string'&&Object.hasOwn(kinds,item.kind),'Nome de receita inválido ou repetido.')
    const plan=item.kind==='behavior'?compilePosture(item.data,capabilities):kinds[item.kind].compile(item.data)
    byKey.set(item.key,{...item,plan})
  }
  for(const link of lib.links){
    check(fields(link,['key','target','anchor','loop'])&&typeof link.loop==='boolean','Vínculo incompleto.')
    const item=byKey.get(link.key)
    check(item,'Receita ausente · '+link.key)
    const {kind,plan}=item,{target,anchor}=link
    const entity=doc.entities.find(e=>e.id===target)
    const human=entity?.kind==='actor'||target==='player'
    const slot=kind+':'+target+':'+(kind==='vfx'?link.key:'')
    check(!occupied.has(slot),'Já existe um vínculo para este alvo.')
    occupied.add(slot)
    const operationTarget=operationVfxTarget(target)
    if(operationTarget!==undefined){
      check(++effects<=8,'Use até oito efeitos na cena.')
      operationBindings.push(operationVfxBinding(link,item,doc,socketsOf))
      // Event-only links never enter the normal playback slots (autoplay).
      continue
    }
    if(kind==='surface'){
      materials.add(link.key)
      check(surfaces.includes(entity?.kind)&&anchor==='root'&&!link.loop&&materials.size<=12,'Use até 12 materiais em objetos geométricos.')
    }else if(kind==='face'){
      check(entity?.kind==='actor'&&anchor==='root','A expressão requer um humano.')
    }else if(kind==='body'){
      check(!plan.npc,'O NPC físico tem seu próprio controle. Abra o documento para executar ou exportar.')
      check(entity?.kind==='actor'&&anchor==='root','A sequência corporal requer um humano.')
    }else if(kind==='behavior'){
      check(entity?.kind==='actor'&&anchor==='root'&&!link.loop,'O comportamento requer um humano.')
    }else if(kind==='hands'){
      check(human&&anchor==='root','O gesto precisa de um humano ou do jogador.')
    }else{
      check(++effects<=8&&(entity||['floor','impact','player'].includes(target))&&
        (anchor==='root'||(human&&handAnchors.includes(anchor))),'Confira alvo e âncora. Use até oito efeitos na cena.')
      for(const name of socketsOf(plan))check((human&&['hand_l','hand_r','l','r','focus','projected'].includes(name))||
        entity?.kind==='glb','Socket indisponível para o alvo · '+name)
    }
    bindings.push({...link,...item})
  }
  const performance=lib.performance===undefined?null:compilePerformance(lib.performance,byKey,doc)
  return {bindings,byKey,performance,...(operationBindings.length?{operationBindings:Object.freeze(operationBindings)}:{})}
}
export function checkModels(doc,modelFor){
  for(const link of doc.studioRecipes?.links??[]){
    const entity=doc.entities.find(e=>e.id===link.target)
    if(entity?.kind!=='glb')continue
    const item=doc.studioRecipes.items.find(i=>i.key===link.key)
    socketBindings(modelFor(entity.asset),compileStudioVfx(item.data))
  }
}
export function saveRecipe(world,kind,key,data){
  const lib=world.studioRecipes??=emptyLibrary()
  const item=lib.items.find(i=>i.key===key)
  check(!item||kind===item.kind,'Este nome já identifica outro tipo de receita.')
  const copy=structuredClone(data)
  if(item)item.data=copy
  else lib.items.push({kind,key,data:copy})
}
export function bindRecipe(world,key,target,anchor='root',loop=true){
  const lib=world.studioRecipes
  const item=lib?.items.find(i=>i.key===key)
  check(item,'Salve uma receita antes de vincular.')
  lib.links=lib.links.filter(l=>l.target!==target||(item.kind==='vfx'?l.key!==key:
    lib.items.find(i=>i.key===l.key)?.kind!==item.kind))
  lib.links.push({key,target,anchor,loop:['surface','behavior'].includes(item.kind)||target==='impact'||operationVfxTarget(target)!==undefined?false:loop})
}
