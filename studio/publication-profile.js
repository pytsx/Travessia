import {definePublicationPresentation,publicationPresentation} from '@travessia/engine/publication-presentation'
// Studio owns the authored document/history, not another rendering policy.
export const defaultStudioPublicationProfile=Object.freeze({version:1,title:'Meu jogo',mode:'clean',showControls:true})
export const validateStudioPublicationProfile=definePublicationPresentation
export const studioPublicationPresentation=publicationPresentation
const plain=v=>v!==null&&typeof v==='object'&&Object.getPrototypeOf(v)===Object.prototype
const exact=(o,ks)=>plain(o)&&Object.keys(o).length===ks.length&&ks.every(k=>Object.hasOwn(o,k))
export function createStudioPublicationAuthor({document:readDocument,edit,canEdit=()=>true}){
  if(![readDocument,edit,canEdit].every(f=>typeof f==='function'))throw TypeError('Invalid publication authoring ports')
  const read=()=>validateStudioPublicationProfile(readDocument().publicationProfile)
  function apply(command){
    if(!canEdit())throw Error('Saia do modo de jogo antes de editar a publicação.')
    let next
    if(exact(command,['type','profile'])&&command.type==='set'&&command.profile!==undefined)
      next=validateStudioPublicationProfile(command.profile)
    else if(exact(command,['type'])&&command.type==='reset')next=undefined
    else throw Error('Edição da publicação inválida.')
    if(JSON.stringify(next)===JSON.stringify(read()))return false
    edit(d=>{if(next)d.publicationProfile=structuredClone(next);else delete d.publicationProfile})
    return true
  }
  return Object.freeze({read,apply})
}
