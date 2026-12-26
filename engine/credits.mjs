import { readFileSync } from 'node:fs'
export const humanCredits = ['Quaternius', 'MediaPipe', 'MakeHuman', 'CMU']
  .map((file) => readFileSync(new URL('./licenses/' + file + '.txt', import.meta.url), 'utf8'))
  .join('\n\n')
