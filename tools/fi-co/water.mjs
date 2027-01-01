// Native, paid, free-mode combat. Keep the same observer and isolation as
// dizimo-brasa-browser. Compare two real water surfaces on the same ticks.
import {build} from 'esbuild'
import {actorMeshes} from '../optimize-actors.mjs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {mkdirSync} from 'node:fs'
const out=process.env.OUT??'dist/fi-co/water'
mkdirSync(out,{recursive:true})
const outfile=resolve(out,'visit.mjs')
await build({entryPoints:['tools/fi-co/water-visit.mjs'],bundle:true,platform:'node',format:'esm',
  define:{__TEST__:'true'},plugins:[actorMeshes],loader:{'.webp':'empty','.gz':'binary'},outfile})
await import(pathToFileURL(outfile))
