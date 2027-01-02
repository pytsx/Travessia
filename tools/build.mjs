import { defineGame } from '@travessia/engine'
import { build } from 'esbuild'
import { readFileSync as read, writeFileSync as write, mkdirSync, readdirSync } from 'node:fs'
import { boundaries } from './boundaries.mjs'
const testing = process.argv.includes('--test')
const dizimoPreview=process.argv.includes('--dizimo-preview')
const researchPreview=process.argv.includes('--research-preview')
const motorPreview=process.argv.includes('--motor-training-preview')
const waterNetwork=process.argv.includes('--water-network-preview')
const waterCultivation=process.argv.includes('--water-cultivation-preview')
const waterPreview=process.argv.includes('--water-preview')||waterCultivation||waterNetwork
if(Number(waterCultivation)+Number(waterNetwork)+Number(process.argv.includes('--water-preview'))>1)throw Error('Use apenas uma prévia de água.')
const voxelPreview=process.argv.some(k=>k.startsWith('--voxel-')||k==='--material-playground')
if(Number(dizimoPreview)+Number(researchPreview)+Number(voxelPreview)+Number(waterPreview)+Number(motorPreview)>1)throw Error('Use uma única prévia dedicada.')
const wanted = process.argv.slice(2).filter((k) => !k.startsWith('--'))
const games = readdirSync('games')
if(waterPreview&&(wanted.length!==1||wanted[0]!=='veredas'))throw Error('--water-preview requer veredas como único aplicativo.')
if((researchPreview||motorPreview)&&(wanted.length!==1||wanted[0]!=='divina-comedia'))throw Error('A prévia de pesquisa corporal requer divina-comedia como único aplicativo.')
for (const id of wanted) if (!games.includes(id)) throw Error('Unknown application ' + id)
const outputs = new Set()
mkdirSync('dist', { recursive: true })
for (const id of wanted.length ? wanted : games) {
  const root = 'games/' + id
  const { gameSpec } = await import('../' + root + '/game.js')
  if (defineGame(gameSpec).id !== id) throw Error('Game contract does not match ' + id)
  const { configure, output, assertResearchReleaseFence,assertWaterPreviewFence } = await import('../' + root + '/build.mjs')
  if (!/^[a-z0-9-]+\.html$/.test(output) || outputs.has(output))
    throw Error('Invalid or duplicate output')
  outputs.add(output)
  async function bundle(file, { plugins = [], ...options } = {}) {
    const res = await build({
      ...(testing && process.argv.includes('--trials') && file === root + '/src/main.js'
        ? {
            stdin: {
              contents: "import './tools/trials/entry.mjs';import './" + file + "'",
              resolveDir: process.cwd(),
            },
          }
        : { entryPoints: [file] }),
      bundle: true,
      target: 'es2021',
      write: false,
      minify: true,
      legalComments: 'inline',
      ...options,
      metafile: true,
      plugins: [...plugins, boundaries(id)],
    })
    if (file === root + '/src/main.js' && !Object.hasOwn(res.metafile.inputs, root + '/game.js'))
      throw Error(id + ' must consume its versioned game contract')
    if(file===root+'/src/main.js'&&waterPreview&&id==='veredas')assertWaterPreviewFence(res.metafile,res.outputFiles[0].text,{cultivation:waterCultivation,network:waterNetwork})
    if(file===root+'/src/main.js'&&!testing&&(id==='veredas'&&!waterPreview||id==='divina-comedia'&&!researchPreview&&!dizimoPreview&&!voxelPreview&&!motorPreview))
      assertResearchReleaseFence(res.metafile,res.outputFiles[0].text)
    for(const input of Object.keys(res.metafile.inputs)){
      if(/engine\/assets\/(humano-[fm]\.gz|rostos\.webp)$/.test(input))throw Error('Legacy human asset in bundle: '+input)
    }
    return res.outputFiles[0].text
  }
  const { head = '', notes = '', ...options } = await configure({ bundle, root })
  const js = await bundle(root + '/src/main.js', {
    define: { __TEST__: String(testing), __MOTOR_TRAINING_PREVIEW__:String(id==='divina-comedia'&&motorPreview), __WATER_PREVIEW__:String(id==='veredas'&&waterPreview), __WATER_NETWORK__:String(id==='veredas'&&waterNetwork), __WATER_CULTIVATION__:String(id==='veredas'&&waterCultivation), __RESEARCH_PREVIEW__:String(id==='divina-comedia'&&(researchPreview||dizimoPreview||voxelPreview)), __VOXEL_PREVIEW__:String(id==='divina-comedia'&&process.argv.includes('--voxel-preview')), __MATERIAL_PLAYGROUND__:String(id==='divina-comedia'&&process.argv.includes('--material-playground')), __VOXEL_SUITE__:String(id==='divina-comedia'&&process.argv.includes('--voxel-suite')), __VOXEL_STREAMED_PREVIEW__:String(id==='divina-comedia'&&process.argv.includes('--voxel-streamed-preview')), __VOXEL_SELVA_PREVIEW__:String(id==='divina-comedia'&&process.argv.includes('--voxel-selva-preview')), __VOXEL_SELVA_FINE_PREVIEW__:String(id==='divina-comedia'&&process.argv.includes('--voxel-selva-fine-preview')), __VOXEL_SELVA_STREAMED_FAR_PREVIEW__:String(id==='divina-comedia'&&process.argv.includes('--voxel-selva-streamed-far-preview')), __VOXEL_SELVA_STREAMED_NATURAL_PREVIEW__:String(id==='divina-comedia'&&process.argv.includes('--voxel-selva-streamed-natural-preview')), __VOXEL_SELVA_NATURAL_PREVIEW__:String(id==='divina-comedia'&&process.argv.includes('--voxel-selva-natural-preview')), __VOXEL_SELVA_BLEND_PREVIEW__:String(id==='divina-comedia'&&(process.argv.includes('--voxel-selva-blend-preview')||process.argv.includes('--voxel-selva-blend-persistence-preview'))), __DIZIMO_PREVIEW__:String(id==='divina-comedia'&&dizimoPreview) },
    ...options,
  })
  const css = await bundle(root + '/src/game.css', {
    loader: { '.woff2': 'dataurl', '.webp': 'dataurl' },
  })
  const html = read(root + '/src/index.html', 'utf8')
    .replace('</head>', () => head + '</head>')
    .replace('/* STYLES */', () => css)
    .replace('/* GAME */', () => js.replace(/<\/script/gi, '<\\/script'))
    .replace('<!-- CREDITS -->', () => notes.replaceAll('&', '&amp;').replaceAll('<', '&lt;'))
  const path = 'dist/' + (testing ? 'test-' : '') + (waterPreview&&id==='veredas'?(waterNetwork?'water-network-veredas.html':waterCultivation?'water-cultivation-veredas.html':'water-preview-veredas.html'):id==='divina-comedia'&&motorPreview?'motor-training.html':id==='divina-comedia'&&researchPreview?'research-preview.html':id==='divina-comedia'&&dizimoPreview?'dizimo-preview.html':id==='divina-comedia'&&process.argv.includes('--voxel-suite')?'voxel-suite.html':id==='divina-comedia'&&process.argv.includes('--material-playground')?'material-playground.html':id==='divina-comedia'&&process.argv.includes('--voxel-streamed-preview')?'voxel-streamed-preview.html':id==='divina-comedia'&&process.argv.includes('--voxel-selva-preview')?'voxel-selva-preview.html':id==='divina-comedia'&&process.argv.includes('--voxel-selva-fine-preview')?'voxel-selva-fine-preview.html':id==='divina-comedia'&&process.argv.includes('--voxel-selva-streamed-far-preview')?'voxel-selva-streamed-far-preview.html':id==='divina-comedia'&&process.argv.includes('--voxel-selva-streamed-natural-preview')?'voxel-selva-streamed-natural-preview.html':id==='divina-comedia'&&process.argv.includes('--voxel-selva-natural-preview')?'voxel-selva-natural-preview.html':id==='divina-comedia'&&process.argv.includes('--voxel-selva-blend-preview')?'voxel-selva-blend-preview.html':id==='divina-comedia'&&process.argv.includes('--voxel-selva-blend-persistence-preview')?'voxel-selva-blend-persistence-preview.html':id==='divina-comedia'&&process.argv.includes('--voxel-preview')?'voxel-preview.html':output)
  write(path, html)
  console.log(path, (Buffer.byteLength(html) / 1048576).toFixed(2), 'MiB')
}

if (!testing && !wanted.length) await import('./build-studio.mjs')
