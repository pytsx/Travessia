// Optional review artifact. No modifications to the production build or its runtime.
import { readFileSync, writeFileSync } from 'node:fs'
import { basename } from 'node:path'
import { gzipSync } from 'node:zlib'
import { build } from 'esbuild'
import { blank, kinds, validate } from '../world.js'
import { snapSteps } from '../transform.js'

const root = 'studio/workspace/'
const test = process.argv.includes('--test')
const prefix = 'dist/' + (test ? 'test-' : '')
const host = readFileSync(prefix + 'studio.html', 'utf8')
if (!host.endsWith('</body></html>') || !host.includes('id="studio-runtime"'))
  throw Error('Compile o Studio correspondente antes de gerar a proposta.')
const files = process.argv.slice(2).filter(s => s !== '--test')
const examples = files.map(file => {
  const bytes = readFileSync(file)
  const {models, ...world} = JSON.parse(bytes)
  validate(world)
  return {name:basename(file).replace(/\.json$/i, ''), data:gzipSync(bytes).toString('base64')}
})
const {outputFiles,metafile} = await build({
  entryPoints:[root + 'shell.js'],bundle:true,write:false,metafile:true,target:'es2022',minify:true,
  define:{__CATALOG__:JSON.stringify({kinds,snapSteps,empty:blank()})}
})
for (const path of Object.keys(metafile.inputs))
  if (path !== '<define:__CATALOG__>' && !path.startsWith(root)) throw Error('O shell deve consumir apenas o host pronto. ' + path)
const shell = '<style id="ws-style">' + readFileSync(root + 'shell.css','utf8') +
  '</style><script>' + outputFiles[0].text.replace(/<\/script/gi,'<\\/script') + '</script>'
const data = '<script id="ws-examples" type="application/json">' +
  JSON.stringify(examples).replaceAll('<','\\u003c') + '</script>'
const output = host.slice(0,-14) + data + shell + '</body></html>'
writeFileSync(prefix+'workspace.html', output)
console.log({host:Buffer.byteLength(host),shell:Buffer.byteLength(shell),gzip:gzipSync(shell).length,
  examples:Buffer.byteLength(data),total:Buffer.byteLength(output)})
