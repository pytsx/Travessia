import {compileVfx,vfxCatalog,vfxOperators} from '@travessia/engine/vfx'

// The Studio host currently provides particles, geometry, height and sockets,
// but no trusted portable texture registry for preview and offline playback.
// Do not advertise a renderer resource that the project cannot carry.
export const textureHaloUnavailable='Halo com textura indisponível no Studio: a receita requer um registro de texturas confiável, ainda não suportado na prévia e no jogo offline.'
export const studioVfxUnavailable=Object.freeze({textureHalo:textureHaloUnavailable})
export const studioVfxPalette=Object.freeze(Object.keys({...vfxCatalog,...vfxOperators})
  .filter(type=>!Object.hasOwn(studioVfxUnavailable,type)))

export function requireStudioVfxType(type){
  if(Object.hasOwn(studioVfxUnavailable,type))throw Error(studioVfxUnavailable[type])
}
export function compileStudioVfx(document){
  const plan=compileVfx(document)
  // Validate the lowered plan, including nested groups/presets, rather
  // than guessing from the raw input or replacing the requested texture.
  for(const component of plan.components){
    requireStudioVfxType(component.op??component.type)
    if(component.texture!==undefined)throw Error(textureHaloUnavailable)
  }
  return plan
}
