import {build} from 'esbuild'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
const outfile=resolve(process.env.OUT??'dist/r5/visits','field.mjs')
await build({entryPoints:['tools/motor/field-r5.mjs'],bundle:true,platform:'node',format:'esm',define:{__TEST__:'true'},loader:{'.webp':'empty','.gz':'binary'},outfile})
await import(pathToFileURL(outfile))
