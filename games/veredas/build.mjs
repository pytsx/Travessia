import {pbrEmbedding} from '../../tools/pbr-embedding.mjs'
import { readFileSync } from 'node:fs'
import { humanCredits } from '@travessia/engine/credits'
export const output='veredas.html'
export async function configure({bundle}) {
  const licenses=['engine/licenses/Rapier.txt','engine/licenses/Vegetation-PolyHaven.txt',
    'node_modules/three/LICENSE','node_modules/@fontsource/inter/LICENSE']
  return {plugins:[await pbrEmbedding(bundle)],loader:{'.gz':'binary','.webp':'dataurl'},
    notes:[humanCredits,...licenses.map(path=>readFileSync(path,'utf8'))].join('\n\n')}
}
