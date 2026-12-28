import { build } from 'esbuild'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
const dir = 'examples/voxel-cells/'
const { outputFiles } = await build({
  entryPoints: [dir + 'main.js'],
  bundle: true,
  write: false,
  format: 'iife',
  target: 'es2022',
  define: { __TEST__: 'false' },
  minify: true,
  legalComments: 'inline',
})
const template = await readFile(dir + 'index.html', 'utf8')
const three = await readFile('node_modules/three/LICENSE', 'utf8')
const rapier = await readFile('engine/licenses/Rapier.txt', 'utf8')
const notices =
  '<script type="text/plain" id="licenses">Three.js\n' + three + '\nRapier 3D\n' + rapier + '</script>'
const html = template
  .replace('</html>', () => notices + '\n</html>')
  .replace('/*bundle*/', () => outputFiles[0].text.replaceAll('</script', '<\\/script'))
await mkdir('dist', { recursive: true })
await writeFile('dist/Travessia-Celulas.html', html)
console.log('dist/Travessia-Celulas.html', Buffer.byteLength(html), 'bytes')
