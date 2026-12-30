// Only the disposable research visit may enter via this factory.
// Ordinary campaigns use their own stored preference, combat and save.
import { createGuardHost } from './guard-body.js'
export { selectedDizimo } from './guard-body.js'

export function createDizimoPilot(cast){
  if(!cast.game.dizimoBodyEnabled)throw Error('Visita corporal não habilitada')
  return createGuardHost(cast)
}
