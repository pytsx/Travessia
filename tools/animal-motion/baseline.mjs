// Build the approved implementation from the integrated commit, with no
// network fetch, fallback, tracked snapshot or extra Three.js instance.
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
export const revision = 'dd376d18f8d9a82cd722ce425d69034daa1534c9'
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' })
export function approved() {
  for (const file of [
    'engine/src/creatures/rig.js',
    'engine/src/quadruped-presentation.js',
    'engine/src/locomotion.js',
    'engine/src/physics.js',
    'tools/creatures/fox.json',
    'tools/creatures/skin.js',
  ]) {
    if (git('hash-object', file) !== git('rev-parse', revision + ':' + file))
      throw Error('Review reference dependency before comparing #205: ' + file)
  }
  return git('show', revision + ':engine/src/creatures/quadruped.js')
}
export const referencePlugin = {
  name: 'approved-205',
  setup(builder) {
    builder.onResolve({ filter: /^approved-205$/ }, () => ({ path: 'approved-205', namespace: 'reference' }))
    builder.onLoad({ filter: /.*/, namespace: 'reference' }, () => ({
      contents: approved(),
      resolveDir: resolve('engine/src/creatures'),
    }))
  },
}
