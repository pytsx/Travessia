// Isolated historical sources. No edits to either revision and no runtime switches.
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { build } from 'esbuild'
import { referencePlugin } from './baseline.mjs'
export const before = 'c00cf471fbac7bbdefbda066e3c6ca5edabeb580'
const source = (name) =>
  execFileSync('git', ['show', before + ':engine/src/creatures/' + name], { encoding: 'utf8' })
const compare = source('quadruped.js'),
  motion = source('motion.js')
function substitute(text, from, to) {
  if (!text.includes(from)) throw Error('Missing reference: ' + from)
  return text.replace(from, to)
}
const isolate = {
  cadence: ['catalog?.p.timing.turnStride ?? 0.65', '0.65'],
  lateral: ['side || turning', 'side'],
  body: ['catalog?.pose(state', 'false && catalog?.pose(state'],
  transfer: ['support * b.transfer +', '0 +'],
  twist: [' * b.twist * weight', ' * 0 * weight'],
  sole: ['if (catalog) y = catalog.sole', 'if (false) y = catalog.sole'],
}
export const variants = Object.keys(isolate)
export const turnsPlugin = {
  name: 'turns',
  setup(builder) {
    builder.onResolve({ filter: /^previous-turn/ }, ({ path }) => ({ path, namespace: 'pinned' }))
    builder.onResolve({ filter: /^\.\/motion\.js$/, namespace: 'pinned' }, ({ importer }) => ({
      path: importer + '/motion',
      namespace: 'pinned',
    }))
    builder.onLoad({ filter: /.*/, namespace: 'pinned' }, ({ path }) => {
      const [, key] = path.split('/')
      let contents = path.endsWith('/motion') ? motion : compare
      if (
        key &&
        isolate[key] &&
        ['lateral', 'transfer', 'twist'].includes(key) === path.endsWith('/motion')
      ) {
        contents = substitute(contents, ...isolate[key])
        if (key === 'sole') contents = substitute(contents, 'if (!catalog?.p.sole)', 'if (true)')
      }
      return { contents, resolveDir: resolve('engine/src/creatures') }
    })
  },
}
export async function references() {
  const entries = [
    ['A', 'approved-205'],
    ['B', 'previous-turn'],
    ...variants.map((k) => [k, 'previous-turn/' + k]),
  ]
  await build({
    stdin: {
      contents: entries
        .map(([name, file]) => 'export {createQuadruped as ' + name + '} from "' + file + '"')
        .join('\n'),
    },
    bundle: true,
    platform: 'node',
    format: 'esm',
    external: ['three'],
    plugins: [referencePlugin, turnsPlugin],
    outfile: 'dist/turn-reference.mjs',
  })
  return import('../../dist/turn-reference.mjs')
}
