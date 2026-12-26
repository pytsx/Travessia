import { relative, resolve, sep } from 'node:path'
import { readFileSync, readdirSync } from 'node:fs'
const root = process.cwd()
const local = (path) => relative(root, path).split(sep).join('/')
const dependencies = (dir) =>
  Object.keys(JSON.parse(readFileSync(dir + '/package.json')).dependencies || {})
const apps = readdirSync('games').map(
  (id) => JSON.parse(readFileSync('games/' + id + '/package.json')).name,
)
export function boundaries(game) {
  const app = 'games/' + game
  const allow = { engine: dependencies('engine'), [app]: dependencies(app) }
  for (const [owner, deps] of Object.entries(allow)) {
    if (deps.some((name) => apps.includes(name)))
      throw Error(owner + ' cannot depend on an application')
  }
  return {
    name: 'boundaries',
    setup(build) {
      build.onLoad?.({ filter: /\.[cm]?js$/ }, ({ path }) => {
        const file = local(path)
        if (!file.startsWith(app + '/')) return
        const code = readFileSync(path, 'utf8')
        const direct = /\bnew\s+(?:\w+\.)?(Bone|Skeleton|SkinnedMesh|AnimationMixer|WebGLRenderer|PerspectiveCamera)\s*\(/.exec(code)
        if (direct) return { errors: [{ text: file + ' must use engine components for ' + direct[1] }] }
      })
      build.onResolve({ filter: /.*/ }, ({ path, importer, kind }) => {
        if (kind === 'entry-point' || !importer) return
        const file = local(importer)
        if (file === 'engine/src/pose-layer.js' && !['three', './locomotion.js'].includes(path))
          return { errors: [{ text: file + ' cannot import ' + path }] }
        const owner = file.startsWith('engine/')
          ? 'engine'
          : file.startsWith(app + '/')
            ? app
            : null
        if (!owner) return
        if (owner === app && /^(?:@dimforge|@recast-navigation)\//.test(path))
          return { errors: [{ text: file + ' must use the shared solver/navigation API' }] }
        const target = path.startsWith('.') ? local(resolve(importer, '..', path)) : path
        if (
          (file === 'engine/src/surface.js' && path !== 'three') ||
          file === 'engine/src/core.js' ||
          file === 'engine/src/stream.js' ||
          file === 'engine/src/resolution.js' ||
          file === 'engine/src/acoustics.js' ||
          file === 'engine/src/environment.js' ||
          file === 'engine/src/contacts.js' ||
          file === 'engine/src/awareness.js' ||
          (file === 'engine/src/runtime.js' && target !== 'engine/src/core.js')
        )
          return { errors: [{ text: file + ' cannot import ' + path }] }
        if (path.startsWith('.') && target.startsWith(owner + '/')) return
        if (
          !path.startsWith('.') &&
          !path.includes('..') &&
          allow[owner].some((dep) => path === dep || path.startsWith(dep + '/'))
        )
          return
        return { errors: [{ text: file + ' cannot import ' + path }] }
      })
    },
  }
}
