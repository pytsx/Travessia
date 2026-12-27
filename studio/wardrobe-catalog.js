// Studio-owned neutral recipe IDs. The engine knows geometry and binding,
// not which game or editor style a user has selected.
export const studioActorOutfits=Object.freeze({
  standard:'Padrão',
  utility:'Colete utilitário neutro',
})
export const defaultActorOutfit='standard'
export function actorOutfit(e){return e.outfit??defaultActorOutfit}
export function studioActorArchetype(e){
  return (e.model??(e.id%2?'man':'woman'))+':'+e.scale+':'+actorOutfit(e)
}
