import { build } from 'esbuild'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
const {
  outputFiles: [script],
} = await build({
  entryPoints: ['tools/attributes/panel.js'],
  bundle: true,
  write: false,
  minify: true,
  format: 'iife',
  target: 'es2022',
  legalComments: 'inline',
})
const template = readFileSync('tools/attributes/panel.html', 'utf8')
const html = template.replace('/* SCRIPT */', () => script.text.replace(/<\/script/gi, '<\\/script'))
mkdirSync('dist', { recursive: true })
writeFileSync('dist/attributes.html', html)
console.log('dist/attributes.html', Buffer.byteLength(html), 'bytes')
