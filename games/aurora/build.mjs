import { readFileSync } from 'node:fs'
import { humanCredits } from '@travessia/engine/credits'
export const output = 'aurora.html'
export const configure = () => ({
  loader: { '.gz': 'binary', '.webp': 'dataurl' },
  notes: [
    humanCredits,
    readFileSync('engine/licenses/Rapier.txt', 'utf8'),
    readFileSync('engine/licenses/RecastNavigation.txt', 'utf8'),
    ...['core','generators','wasm'].map(name=>readFileSync('node_modules/@recast-navigation/'+name+'/LICENSE','utf8')),
    ...['three', '@fontsource/inter'].map((dep) =>
      readFileSync('node_modules/' + dep + '/LICENSE', 'utf8'),
    ),
  ].join('\n\n'),
})
