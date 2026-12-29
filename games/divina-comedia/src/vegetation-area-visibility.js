import {nearby} from '@travessia/engine'
import {sweepSolidContact,staticSolidContactCache} from '@travessia/engine/character-controller'
import {rockVegetationContactOverhang} from '@travessia/engine/vegetation-contact'

// Fixed authoritative source and obstacles for one paid cast. Static native
// collision (including actual rock mesh) is reused, with the target excluded.
// No branch collision witness is inferred from this visibility test.
export function vegetationAreaVisibility(game,origin,radius){
 const from={x:origin[0],y:origin[1],z:origin[2]},margin=game.obstacles.reduce((m,o)=>o.kind==='rock'?Math.max(m,rockVegetationContactOverhang(o.r)):m,0),
   obstacles=nearby(game.obstacles,from,radius+margin+1),cache=staticSolidContactCache()
 function visible(_origin,to,owner){
  const dx=to.x-from.x,dy=to.y-from.y,dz=to.z-from.z,steps=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.2))
  for(let i=1;i<steps;i++){const t=i/steps;if(game.field.height(from.x+dx*t,from.z+dz*t)>=from.y+dy*t-.025)return false}
  const length=dx*dx+dz*dz||1,targets=obstacles.filter(o=>{if(o===owner)return false;const t=Math.max(0,Math.min(1,((o.x-from.x)*dx+(o.z-from.z)*dz)/length)),r=o.r+(o.kind==='rock'?rockVegetationContactOverhang(o.r):0)+.002;return (o.x-from.x-dx*t)**2+(o.z-from.z-dz*t)**2<=r*r});return !sweepSolidContact(from,to,targets,0,o=>game.projectileSolid(o),cache)
 }
 return {visible,dispose:()=>cache.dispose()}
}
