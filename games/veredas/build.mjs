import { readFileSync } from 'node:fs'
import { humanCredits } from '@travessia/engine/credits'
export const output='veredas.html'
export function configure() {
  const licenses=['engine/licenses/Rapier.txt','engine/licenses/Vegetation-PolyHaven.txt',
    'node_modules/three/LICENSE','node_modules/@fontsource/inter/LICENSE']
  return {loader:{'.gz':'binary','.webp':'dataurl'},
    notes:[humanCredits,...licenses.map(path=>readFileSync(path,'utf8'))].join('\n\n')}
}
