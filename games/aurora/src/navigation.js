import { createNavigationMesh, navigationGeometry } from '@travessia/engine/navigation'
import { gameSpec } from '../game.js'

const config = gameSpec.rules.navigation
export const cityNavigationExtent = config.extent
export function insideCityNavigation(point) {
  return !!point && Math.max(Math.abs(point.x), Math.abs(point.z)) < config.extent - config.spacing
}
export function cityNavigationGeometry(surface, solids) {
  return navigationGeometry(surface, solids, config)
}
export function cityNavigation(surface,solids){
  return createNavigationMesh({...cityNavigationGeometry(surface,solids),cellSize:0.5,cellHeight:0.14,
    radius:gameSpec.character.radius,height:gameSpec.character.height,maxStep:gameSpec.character.maxStep,maxSlope:45,snapDistance:0.75})
}
