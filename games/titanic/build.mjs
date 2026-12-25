import { readFileSync } from 'node:fs'
export const output = 'titanic.html'
export function configure() {
  return {
    notes: ['three', '@fontsource/inter', '@fontsource/cinzel']
      .map((dep) => readFileSync('node_modules/' + dep + '/LICENSE', 'utf8'))
      .join('\n\n'),
  }
}
