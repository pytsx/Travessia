// Work-plane reference is local to the selected footprint, never the
// player's current floor height or the minimum elevation of all houses.
// Adjacent structural floors are required by floor-plan to share a deck;
// a missing upper deck is the same metric storey above the ground deck.
export function constructionDatum(doc,focus,fallback,previous=null){
 const g=doc.grid,x=focus.x,z=focus.z,cellX=Math.floor(x/g),cellZ=Math.floor(z/g)
 let nearest=null,nearestDistance=Infinity,prior=null
 for(const p of doc.parts){
  if(p.kind!=='floor'||p.level!==0)continue
  if(previous?.x===p.x&&previous?.z===p.z)prior=p
  if(p.x===cellX&&p.z===cellZ)return {x:p.x,z:p.z,deck:p.deck}
  const dx=Math.max(0,p.x*g-x,x-(p.x+1)*g),dz=Math.max(0,p.z*g-z,z-(p.z+1)*g)
  const distance=Math.hypot(dx,dz)
  // Select a local entrance/edge even when the avatar is just outside.
  // Deterministic tie-break is independent of authored document order.
  if(distance<=g/2&&(distance<nearestDistance||distance===nearestDistance&&
   (p.x<nearest.x||p.x===nearest.x&&p.z<nearest.z))){
   nearest=p;nearestDistance=distance
  }
 }
 // Panning out of a selected footprint to extend it retains its real
 // datum until another local footprint is selected or support is removed.
 const p=nearest??prior
 return p?{x:p.x,z:p.z,deck:p.deck}:{deck:fallback}
}
export const constructionLevelY=(reference,level,storey)=>reference.deck+level*storey
