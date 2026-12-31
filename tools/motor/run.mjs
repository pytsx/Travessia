import {build} from 'esbuild'
import {actorMeshes} from '../optimize-actors.mjs'
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs'
import {Worker} from 'node:worker_threads'
import {initialMotor,proposals,fitPreferences,selectMotor} from '@travessia/engine/motor-learning'
import {stalledContract,plateauContract} from '@travessia/engine/articulated-body'
import {condition} from '../../studio/motor/conditions.js'
const dir=process.env.OUT??'dist/neural'
mkdirSync(dir,{recursive:true})
await build({stdin:{contents:`
import {parentPort} from 'node:worker_threads'
import {prepare,episode} from './studio/motor/episode.js'
const lib=await prepare()
parentPort.on('message',({c,p})=>parentPort.postMessage(episode(lib,c,p)))`,resolveDir:process.cwd()},
  platform:'node',bundle:true,format:'esm',define:{__TEST__:'false'},plugins:[actorMeshes],
  loader:{'.gz':'binary','.webp':'empty'},outfile:dir+'/episode.mjs'})
const pool=Array.from({length:4},()=>new Worker('./'+dir+'/episode.mjs'))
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
const write=(key,v)=>writeFileSync(dir+'/'+key+'.json',JSON.stringify(v)+'\n')
try{
  if(process.argv[2]==='study'){
    const study=JSON.parse(readFileSync(process.argv[3]))
    const first=JSON.parse(readFileSync('docs/articulated/neural/candidate.json'))
    const policies=[null,first,study.policies[study.selected]]
    const cases=Array.from({length:24},(_,i)=>({...condition('blind',9000+i),model:i<12?'woman':'man'}))
    const results=await batch(cases.flatMap(c=>policies.map(p=>({c,p}))))
    write('study-eval',{cases,policies,results})
    console.log('study',...policies.map((_,k)=>results.filter((r,i)=>i%policies.length===k&&r.pass).length))
  }else if(process.argv[2]==='confirm'){
    const policies=[null,...['candidate','late','plateau'].map(name=>JSON.parse(readFileSync('docs/articulated/neural/'+name+'.json')))]
    const cases=Array.from({length:24},(_,i)=>({...condition('blind',5000+i),model:i<12?'woman':'man'}))
    const results=await batch(cases.flatMap(c=>policies.map(p=>({c,p}))))
    write('confirm',{cases,policies,results})
    console.log('confirm',...policies.map((_,k)=>results.filter((r,i)=>i%policies.length===k&&r.pass).length))
  }else if(process.argv[2]==='evaluate'){
    const p=JSON.parse(readFileSync(process.argv[3]))
    for(const split of ['validation','blind']){
      const cases=Array.from({length:24},(_,i)=>condition(split,i+(p.contract.schema===plateauContract.schema?96:p.contract.schema===stalledContract.schema?48:0)))
      const results=await batch(cases.flatMap(c=>[{c},{c,p}]))
      write(split,{cases,results})
      console.log(split,...[0,1].map(k=>results.filter((r,i)=>i%2===k&&r.pass).length))
    }
  }else{
    const plateau=process.argv[2]==='plateau'
    const refine=plateau||process.argv[2]==='refine'
    let policy=initialMotor()
    if(refine){
      const p=JSON.parse(readFileSync(process.argv[3]))
      policy={...p,generation:p.generation+1,contract:plateau?plateauContract:stalledContract}
      write('frozen',policy)
    }
    const log=[],preference=fitPreferences([])
    const rounds=Number(process.env.ROUNDS??12)
    for(let k=0;k<rounds;k++){
      const scenarios=Array.from({length:4},(_,i)=>condition('train',4*k+i+(plateau?96:refine?48:0)))
      const seed=(plateau?12043:refine?9583:7231)+k,options=proposals(policy,seed,2)
      const raw=await batch(options.flatMap(p=>scenarios.map(c=>({c,p}))))
      const results=options.map((_,i)=>raw.slice(4*i,4*i+4))
      const result=selectMotor(options,scenarios,results,preference,'control')
      policy=result.policy
      console.log(k,policy.generation,result.best,result.scores.map(x=>x.toFixed(2)),results[result.best].map(x=>[x.active,x.mm.toFixed(1),x.returnTick,x.post,x.finite]))
      log.push({seed,scenarios,results,...result})
      write('train',log);write('candidate',policy)
    }
  }
}finally{for(const w of pool)await w.terminate()}
