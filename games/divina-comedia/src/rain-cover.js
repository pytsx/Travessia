import {structureSolids} from './open-buildings.js'

function roofFootprint(colliders){
  if(!colliders.length)return null
  let left=Infinity,right=-Infinity,front=Infinity,back=-Infinity,underside=Infinity
  for(const c of colliders){
    left=Math.min(left,c.x-c.halfX)
    right=Math.max(right,c.x+c.halfX)
    front=Math.min(front,c.z-c.halfZ)
    back=Math.max(back,c.z+c.halfZ)
    underside=Math.min(underside,c.bottom)
  }
  return {x:(left+right)/2,y:underside,z:(front+back)/2,halfX:(right-left)/2,halfZ:(back-front)/2}
}

// Cover follows the resident world and the same foliage the scene draws.
// Sample only within the weather system's camera-relative rain volume.
export function rainCover(game,vegetation){
  let revision=-1,roofs=[]
  return camera=>{
    const world=game.open
    if(world&&world.revision!==revision){
      revision=world.revision
      roofs=world.parts.filter(p=>p.kind==='roof'||p.kind==='floor'&&p.level>0)
        .map(p=>roofFootprint(p.colliders)).filter(Boolean)
      for(const site of world.sites){
        if(site.design!=='hut'&&site.design!=='shelter')continue
        const roof=roofFootprint(structureSolids(site).flatMap(o=>o.native?.element==='roof'?[o.native]:[]))
        if(roof)roofs.push(roof)
      }
    }
    const {x,y,z}=camera.position
    const distance=c=>Math.hypot(x-c.x,z-c.z)
    const nearby=roofs.filter(c=>c.y>y-8.3&&Math.abs(c.x-x)<12+c.halfX&&Math.abs(c.z-z)<12+c.halfZ)
    nearby.sort((a,b)=>distance(a)-distance(b))
    const crowns=[]
    vegetation.rainCanopies?.(camera,crowns)
    crowns.sort((a,b)=>distance(a)-distance(b))
    return nearby.concat(crowns)
  }
}
