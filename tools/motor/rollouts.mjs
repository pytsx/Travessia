import {build} from 'esbuild'
import {actorMeshes} from '../optimize-actors.mjs'
import {mkdirSync} from 'node:fs'
import {Worker} from 'node:worker_threads'
import {createInterface} from 'node:readline'
import {resolve} from 'node:path'
import {condition} from '../../studio/motor/conditions.js'
const dir=process.env.OUT??'dist/physical'
mkdirSync(dir,{recursive:true})
await build({stdin:{contents:`
import {parentPort} from 'node:worker_threads'
import {prepare,episode} from './studio/motor/episode.js'
const lib=await prepare()
parentPort.on('message',({c,p,trace,diagnose})=>parentPort.postMessage(episode(lib,c,p,{trace,diagnose})))`,resolveDir:process.cwd()},
  platform:'node',bundle:true,format:'esm',define:{__TEST__:'false'},plugins:[actorMeshes],
  loader:{'.gz':'binary','.webp':'empty'},outfile:dir+'/episode.mjs'})
const pool=Array.from({length:Number(process.env.JOBS??4)},()=>new Worker(resolve(dir,'episode.mjs')))
async function batch(jobs){
  let cursor=0
  const results=[]
  await Promise.all(pool.map(async worker=>{
    while(cursor<jobs.length){
      const i=cursor++
      results[i]=await new Promise((resolve,reject)=>{
        function error(e){reject(e)}
        worker.once('error',error)
        worker.once('message',r=>{worker.off('error',error);resolve(r)})
        worker.postMessage(jobs[i])
      })
    }
  }))
  return results
}
// Headless Rapier runner. Python owns every update. stdout is NDJSON only.
try{
  for await(const line of createInterface({input:process.stdin})){
    const {split='train',indices,cases,policies,trace=false,diagnose=false}=JSON.parse(line)
    const scenarios=cases??indices.map(i=>condition(split,i,true))
    const jobs=policies.flatMap(p=>scenarios.map(c=>({p,c,trace,diagnose})))
    const rows=await batch(jobs)
    console.log(JSON.stringify({scenarios,results:policies.map((_,i)=>rows.slice(i*scenarios.length,(i+1)*scenarios.length))}))
  }
}finally{for(const worker of pool)await worker.terminate()}
