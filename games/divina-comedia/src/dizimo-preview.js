// Dedicated authored dry encounter, not runtime state manipulation.
import {fresh} from './memoria.js'
import {blocked} from './mundo.js'
export const dizimoPreviewCases=Object.freeze({
 base:Object.freeze({seed:234891,dx:3.5,dz:-4,label:'Prévia · Dízimos (solo seco)'}),
 head:Object.freeze({seed:234898,dx:3.5,dz:4,label:'Prévia · Dízimos (terreno irregular)'})
})
export const ordinaryDizimoEntry='Guardas Dízimos (Max · experimental)'
export function dizimoVisitProfile({dedicated=false,query=false,entry=null,voxel=false}={}){
 if(entry!==null&&!['ordinary','base','head'].includes(entry))throw RangeError('Visita corporal inválida')
 if(voxel&&entry!==null)throw Error('Prévias incompatíveis')
 const chosen=voxel?null:entry??(dedicated?'head':null)
 return Object.freeze({entry:chosen,visit:chosen!==null,curated:chosen==='base'||chosen==='head',body:!voxel&&(query||chosen!==null)})
}
export function dizimoOrdinaryData(seed){
 if(seed!==undefined&&(!Number.isSafeInteger(seed)||seed<0||seed>0xffffffff))throw RangeError('Seed inválida')
 return {...fresh('Dante · Dízimos',true),chapter:1,...(seed===undefined?{}:{seeds:{1:seed}})}
}
export function dizimoPreviewData(id='head'){
 const recipe=dizimoPreviewCases[id]
 if(!recipe)throw RangeError('Prévia Dízimo inválida')
 return {...fresh('Dante · Dízimos',true),chapter:1,seeds:{1:recipe.seed},dizimoCase:id}
}
export function prepareDizimoPreview(game){
 const recipe=dizimoPreviewCases[game.data.dizimoCase]
 if(!recipe||game.dizimoPreview!==true||game.i!==1||game.data.free!==true||game.seed!==recipe.seed)
  throw Error('Prévia Dízimo requer o encontro seco de Aqueronte.')
 const guards=game.mobs.filter(a=>a.kind==='guarda'&&!a.boss)
 const guard=guards.find(a=>a.id===0)
 if(!guard||guards.length<2)throw Error('Guardas Dízimo originais indisponíveis.')
 const position={x:guard.x+recipe.dx,z:guard.z+recipe.dz}
 if(game.field.depth(guard.x,guard.z)>.08||game.field.depth(position.x,position.z)>.08||
  blocked(game.obstacles,position,position,game.p.r)||!game.canSee(position,guard))
  throw Error('Ponto inicial da prévia sem apoio seco ou visibilidade.')
 // Preserve the entire original Dízimo roster and its own native AI,
 // damage and authored starting positions. Only this isolated scene uses
 // a dry player start and removes unrelated actors before world creation.
 game.mobs=guards;game.friends=[]
 Object.assign(game.p,position,{yaw:Math.atan2(guard.x-position.x,position.z-guard.z)})
 game.p.pitch=Math.atan2(game.eye(guard)-game.eye(game.p),Math.hypot(guard.x-position.x,guard.z-position.z))
 if(!game.equip('fire'))throw Error('Brasa original indisponível na prévia.')
 return guards
}
