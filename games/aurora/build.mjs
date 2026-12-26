import { readFileSync } from 'node:fs'
import { humanCredits } from '@travessia/engine/credits'
export const output = 'aurora.html'
export const configure = () => ({
  loader: { '.gz': 'binary', '.webp': 'dataurl' },
  notes: [
    humanCredits,
    ...['three', '@fontsource/inter'].map((dep) =>
      readFileSync('node_modules/' + dep + '/LICENSE', 'utf8'),
    ),
  ].join('\n\n'),
})
