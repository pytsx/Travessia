import { readFileSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { build } from 'esbuild'
const prefix = 'dist/' + (process.argv.includes('--test') ? 'test-' : '')
const { outputFiles, metafile } = await build({
  entryPoints: ['studio/main.js'],
  bundle: true,
  minify: true,
  write: false,
  metafile: true,
  target: 'es2022',
})
for (const file of Object.keys(metafile.inputs)) {
  if (
    !file.startsWith('studio/') &&
    !['engine/src/scene.js', 'games/titanic/schema.js', 'games/divina-comedia/schema.js'].includes(
      file,
    )
  )
    throw Error('Dependência privada do Studio ' + file)
}
const payload = (game, path) =>
  '<script type="application/octet-stream" id="' +
  game +
  '">' +
  gzipSync(readFileSync(prefix + path + '.html')).toString('base64') +
  '</script>'
const html =
  readFileSync('studio/index.html', 'utf8').split('</body>')[0] +
  payload('divina-comedia', 'index') +
  payload('titanic', 'titanic') +
  '<script>' +
  outputFiles[0].text.replace(/<\/script/gi, '<\\/script') +
  '</script></body></html>'
writeFileSync(prefix + 'studio.html', html)
console.log(prefix + 'studio.html', (html.length / 1048576).toFixed(2), 'MiB')
