import {build} from 'esbuild'
import {actorMeshes} from '../optimize-actors.mjs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
const outfile=resolve(process.env.OUT??'dist/field','field.mjs')
await build({entryPoints:['tools/body-campaign/field.mjs'],bundle:true,platform:'node',format:'esm',define:{__TEST__:'true'},plugins:[actorMeshes],loader:{'.webp':'empty','.gz':'binary'},outfile})
await import(pathToFileURL(outfile))
