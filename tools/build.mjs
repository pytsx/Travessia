import { payload } from './model.mjs'
import { build } from 'esbuild'
import { readFileSync as read, writeFileSync as write, mkdirSync, readdirSync } from 'node:fs'
const bundle = async (file, options = {}) =>
  (
    await build({
      bundle: true,
      entryPoints: [file],
      target: 'es2021',
      write: false,
      minify: true,
      legalComments: 'inline',
      ...options,
    })
  ).outputFiles[0].text
const synth = await bundle('src/voz.worker.js', {
  format: 'iife',
  define: { 'import.meta.url': 'self.location.href' },
  plugins: [
    {
      name: 'inline-ort',
      setup(b) {
        b.onLoad({ filter: /ort-wasm-simd-threaded.mjs$/ }, ({ path }) => ({
          contents: read(path, 'utf8')
            .replaceAll('import.meta.url', JSON.stringify('file:///offline/ort.mjs'))
            .replace(/if .isNode. isPthread = .*/, ''),
        }))
        b.onLoad({ filter: /ort.wasm.bundle.min.mjs$/ }, ({ path }) => ({
          contents: read(path, 'utf8').replace(
            'import(/*webpackIgnore:true*/e)',
            "import('./ort-wasm-simd-threaded.mjs')",
          ),
        }))
      },
    },
  ],
  external: ['module', 'worker_threads', 'fs', 'path', 'crypto', 'url', 'node:*'],
})
const js = await bundle('src/main.js', {
  loader: { '.gz': 'binary', '.mp3': 'dataurl', '.webp': 'dataurl' },
  define: { __TEST__: process.argv.includes('--test') ? 'true' : 'false' },
  plugins: [
    {
      name: 'voice',
      setup(b) {
        b.onResolve({ filter: /^voz-local$/ }, () => ({ path: 'worker', namespace: 'embedded' }))
        b.onLoad({ filter: /.*/, namespace: 'embedded' }, () => ({ contents: synth, loader: 'text' }))
      },
    },
  ],
})
const css = await bundle('src/game.css', { loader: { '.woff2': 'dataurl', '.webp': 'dataurl' } })
const notes = readdirSync('docs/licencas')
  .map((file) => read('docs/licencas/' + file, 'utf8'))
  .join('\n\n')
const html = read('src/index.html', 'utf8')
  .replace(
    '</head>',
    () => '<script id="neural" type="application/json">' + payload + '</script></head>',
  )
  .replace('/* STYLES */', () => css)
  .replace('/* GAME */', () => js.replace(/<\/script/gi, '<\\/script'))
  .replace('<!-- CREDITS -->', () => notes.replaceAll('&', '&amp;').replaceAll('<', '&lt;'))
mkdirSync('dist', { recursive: true })
write(process.argv.includes('--test') ? 'dist/test.html' : 'dist/index.html', html)
console.log('Divina Comédia · ' + (Buffer.byteLength(html) / 1048576).toFixed(2) + ' MiB')
