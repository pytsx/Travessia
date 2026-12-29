// Use only with node --import ... tools/build.mjs --test. Keep the
// campaign entry, selection, controls and camera intact. A disables
// only the extra reach in the shared engine at acquisition.
import {registerHooks} from 'node:module'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
assert.ok(process.argv.includes('--test'))
registerHooks({load(url,ctx,next){
  if(!url.endsWith('/tools/build.mjs'))return next(url,ctx)
  const current=next(url,ctx)
  const source=Buffer.from(current.source).toString()
  const key='plugins: ['
  assert.equal(source.split(key).length,2)
  const plugin=String.raw`{name:'body-witness',setup(b){
    b.onLoad({filter:/[\\/]articulation[\\/]controller\.js$/},async args=>{
      const file=await (await import('node:fs/promises')).readFile(args.path,'utf8')
      const src=file
      const marker="adaptiveReach,loadShapes"
      if(src.split(marker).length!==2)throw Error("Changed controller")
      return {contents:src.replace(marker,"adaptiveReach:${process.env.CONTROL==='1'?'false':'adaptiveReach'},observeBody:globalThis.bodyLog&&globalThis.bodyObserver(row=>globalThis.bodyLog(id,row)),loadShapes"),loader:'js'}
    })
  }},`
  return {...current,source:source.replace(key,key+plugin)}
}})
