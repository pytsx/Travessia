// Persistent NDJSON port: the same fixed-step Rapier actor simulation as Studio.
import {build} from 'esbuild'
import {actorMeshes} from '../optimize-actors.mjs'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {createInterface} from 'node:readline'
const dir=mkdtempSync(join(tmpdir(),'travessia-rollout-')),entry=join(dir,'episode.mjs')
try{
 await build({entryPoints:['tools/motor/rollout-worker.mjs'],platform:'node',bundle:true,format:'esm',define:{__TEST__:'false'},
   plugins:[actorMeshes],loader:{'.gz':'binary','.webp':'empty'},outfile:entry})
 const {evaluatePair}=await import(pathToFileURL(entry).href)
 const input=createInterface({input:process.stdin,crlfDelay:Infinity})
 for await(const line of input){
  try{if(line.length>32*1024*1024)throw Error('Lote excessivo');console.log(JSON.stringify({ok:true,value:evaluatePair(JSON.parse(line))}))}
  catch(error){console.log(JSON.stringify({ok:false,error:error.message}))}
  if(!process.argv.includes('--stream'))break
 }
}finally{rmSync(dir,{recursive:true,force:true})}
