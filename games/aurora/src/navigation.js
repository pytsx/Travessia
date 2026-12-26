import { createNavigationMesh } from '@travessia/engine/navigation'

// Central two-by-two districts: bounded launch pilot, not an entire-city
// raster. Ground and exclusions come from the SAME terrain/solid list used
// by Aurora's Rapier character world, including building lots and barriers.
export const cityNavigationExtent=104
const spacing=2
export function insideCityNavigation(point){
  return !!point&&Math.abs(point.x)<cityNavigationExtent-2&&Math.abs(point.z)<cityNavigationExtent-2
}
export function cityNavigationGeometry(surface,solids){
  const extent=cityNavigationExtent
  const obstacles=solids.filter(o=>o.halfX&&o.halfZ&&Math.abs(o.x)<extent+o.halfX&&Math.abs(o.z)<extent+o.halfZ)
  const positions=[],indices=[]
  const vertex=(x,z)=>{
    indices.push(positions.length/3)
    positions.push(x,surface.height(x,z),z)
  }
  for(let z=-extent;z<extent;z+=spacing)
    for(let x=-extent;x<extent;x+=spacing){
      const right=x+spacing,bottom=z+spacing
      // Conservatively discard intersecting terrain cells. Recast adds the
      // character radius clearance; Rapier remains authoritative on motion.
      if(obstacles.some(o=>x<o.x+o.halfX&&right>o.x-o.halfX&&z<o.z+o.halfZ&&bottom>o.z-o.halfZ))continue
      vertex(x,z);vertex(x,bottom);vertex(right,z)
      vertex(right,bottom);vertex(right,z);vertex(x,bottom)
    }
  return {positions,indices}
}
export function cityNavigation(surface,solids){
  return createNavigationMesh({...cityNavigationGeometry(surface,solids),cellSize:0.5,cellHeight:0.14,
    radius:0.36,height:1.8,maxStep:0.28,maxSlope:45,snapDistance:0.75})
}
