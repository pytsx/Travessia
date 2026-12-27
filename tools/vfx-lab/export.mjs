import { writeFileSync, mkdirSync } from 'node:fs'
import { dustSet } from './dust.js'
import { family } from '../../games/divina-comedia/experiments/vfx/palette.js'
import { compileSet } from './preview.js'
const dir = 'dist/vfx-json/'
mkdirSync(dir, { recursive: true })
for (const [name, key] of Object.entries({
  Brasa: 'fire',
  Geada: 'ice',
  Raio: 'bolt',
  Veu: 'ward',
  Poeira: 'dust',
})) {
  for (const c of [false, true]) {
    const data = key === 'dust' ? dustSet(c) : family(key, c)
    const text = JSON.stringify(data, null, 2)
    compileSet(JSON.parse(text))
    writeFileSync(dir + name + (c ? '-C' : '-B') + '.json', text + '\n')
  }
}
