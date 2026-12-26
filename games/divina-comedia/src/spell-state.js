// Presentation selectors read the same rank/variant snapshot in the world,
// viewmodel, hand FX and cinematic. Charging describes the next held action;
// a release describes an already accepted action, never the newly earned rank.
export function spellState(actor){
  if(actor.charge>0)return [actor.equipped,actor.equippedRank,'hold']
  if(actor.cast>0)return [actor.castAbility??actor.castKind,actor.castRank,actor.castVariant]
  return [actor.equipped,actor.equippedRank,'tap']
}
