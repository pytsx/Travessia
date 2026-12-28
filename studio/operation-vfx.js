// Pure event-link metadata for the existing Studio VFX recipe library.
// The accepted operation projector is shared with audio; no new lifecycle,
// clock, pool, renderer, gameplay effects, or event polling here.
import {operationPresentationId} from './operation-presentation.js'
import {validateStudioOperations} from './operations-authoring.js'

const prefix='operation:'
const recipeKey=v=>typeof v==='string'&&/^[a-zA-Z][a-zA-Z0-9_-]{0,47}$/.test(v)

export function operationVfxTarget(target){
  if(typeof target!=='string'||!target.startsWith(prefix))return undefined
  const targetId=target.slice(prefix.length)
  if(!operationPresentationId(targetId))throw Error('ID de alvo de operação inválido.')
  return targetId
}

export function operationVfxTargets(doc){
  const authoring=validateStudioOperations(doc)
  return Object.freeze((authoring?.targets??[]).map(t=>Object.freeze({
    target:prefix+t.id,label:t.label+' · operação aceita'
  })))
}

// The existing compileLibrary owns the recipe compiler, strict fields,
// duplicate slots and shared eight-effect budget. This seam selects an
// already compiled, world-point effect: no external sockets or follow rig.
export function operationVfxBinding(link,item,doc,socketsOf){
  const targetId=operationVfxTarget(link.target)
  if(targetId===undefined)return undefined
  if(item?.kind!=='vfx'||link.anchor!=='root'||link.loop!==false||socketsOf(item.plan).length)
    throw Error('Efeito de operação exige VFX de ponto root, sem repetição ou sockets externos.')
  if(!validateStudioOperations(doc)?.targets.some(t=>t.id===targetId))
    throw Error('Alvo de operação inexistente para o efeito.')
  return Object.freeze({targetId,key:link.key,plan:item.plan})
}

// Private host delivery only: pass once-projected receipts from the same
// operationPresentation instance used for audio, never raw DOM/event, actor
// focus, animation marker or HUD. The router returns existing recipe keys and
// actual accepted point. An immutable compiled binding can only produce one
// cue per configured key on the accepted target. Shared projection guarantees
// once per native token; the factory also receives a bounded event identity
// to protect overlapping playback. No audio or VFX allocation here.
function operationVfxCues(bindings,receipt){
  if(receipt?.trigger!=='operation'||!operationPresentationId(receipt.target)||
    !Number.isSafeInteger(receipt.token)||receipt.token<=0||!Number.isSafeInteger(receipt.tick)||receipt.tick<0||
    !receipt.position||!['x','y','z'].every(k=>Number.isFinite(receipt.position[k])&&Math.abs(receipt.position[k])<=100000))return Object.freeze([])
  const cues=[]
  for(const b of bindings??[])if(b.targetId===receipt.target&&recipeKey(b.key))
    cues.push(Object.freeze({key:b.key,position:receipt.position,
      event:'operation:'+receipt.token+':'+receipt.tick+':'+b.key}))
  return Object.freeze(cues)
}

// One small delivery guard per visit, not another operation resolver or
// factory. Protect the post-commit handoff itself if a retained receipt is
// forwarded twice, including after the native effect slot has expired.
// The shared authoritative projector still owns all commit eligibility.
export function operationVfxRouter(bindings){
  let lastToken=0,lastTick=-1
  return receipt=>{
    if(!Number.isSafeInteger(receipt?.token)||receipt.token<=lastToken||
      !Number.isSafeInteger(receipt.tick)||receipt.tick<lastTick)return Object.freeze([])
    const cues=operationVfxCues(bindings,receipt)
    if(cues.length){lastToken=receipt.token;lastTick=receipt.tick}
    return cues
  }
}
