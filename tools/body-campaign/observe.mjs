// Use only with node --import ... tools/build.mjs --test. Keep the
// campaign entry, selection, controls and camera intact. A disables
// only the extra reach in the shared engine at acquisition.
import {registerHooks} from 'node:module'
import assert from 'node:assert/strict'
assert.ok(process.argv.includes('--test'))
registerHooks({load(url,ctx,next){
  if(!url.endsWith('/tools/build.mjs'))return next(url,ctx)
  const current=next(url,ctx)
  const source=Buffer.from(current.source).toString()
  const key='plugins: ['
  assert.equal(source.split(key).length,2)
  const face=process.env.AUDIT_FACE==='1'
  const plugin=String.raw`{name:'body-witness',setup(b){
    b.onLoad({filter:/[\\/]campaign-patrol\.js$/},async args=>{
      const file=await (await import('node:fs/promises')).readFile(args.path,'utf8')
      return {contents:file+'\nglobalThis.readPatrol=campaignPatrolState',loader:'js'}
    })
    b.onLoad({filter:/[\\/]articulation[\\/](arm-reach|dynamics|response)\.js$/},async args=>{
      const file=${process.env.PRIOR_MOTORS==='396'}?
        (await import('node:child_process')).execFileSync('git',['show','94b0161844bce4cfad8b66ba920097e875c7e7a6:engine/src/articulation/'+(await import('node:path')).basename(args.path)],{encoding:'utf8'}):
        await (await import('node:fs/promises')).readFile(args.path,'utf8')
      return {contents:file.replace('probe?.contact(p,m,flipped,normal)','probe?.contact(p,m,flipped,normal,other)'),loader:'js'}
    })
    if(${face})b.onLoad({filter:/[\\/]elenco\.js$/},async args=>{
      const file=await (await import('node:fs/promises')).readFile(args.path,'utf8')
      const key='parts.push({ batch, o })'
      if(file.split(key).length!==2)throw Error('Changed instance binding')
      return {contents:file.replace(key,key+'; (globalThis.bodyInstances??=new WeakSet()).add(o)'),loader:'js'}
    })
    b.onLoad({filter:/[\\/]articulation[\\/]controller\.js$/},async args=>{
      const file=await (await import('node:fs/promises')).readFile(args.path,'utf8')
      const src=file
      const marker="adaptiveReach,loadShapes"
      if(src.split(marker).length!==2)throw Error("Changed controller")
      return {contents:src.replace(marker,"adaptiveReach:${process.env.CONTROL==='1'?'false':'adaptiveReach'},auditSupport:${face?'{instances:globalThis.bodyInstances}':'false'},observeBody:globalThis.bodyLog&&globalThis.bodyObserver(row=>globalThis.bodyLog(id,row)),loadShapes"),loader:'js'}
    })
  }},`
  return {...current,source:source.replace(key,key+plugin)}
}})
