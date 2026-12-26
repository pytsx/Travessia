import { humanCredits } from '@travessia/engine/credits'
import { readFileSync } from 'node:fs'
export const output = 'titanic.html'
export function configure() {
  return {
    loader: { '.gz': 'binary', '.webp': 'dataurl' },
    notes:
      humanCredits + '\n\n' + readFileSync('engine/licenses/Rapier.txt', 'utf8') +
      '\n\n' +
      ['three', '@fontsource/inter', '@fontsource/cinzel']
        .map((dep) => readFileSync('node_modules/' + dep + '/LICENSE', 'utf8'))
        .join('\n\n'),
  }
}
