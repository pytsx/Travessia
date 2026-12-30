// Offline falsification. Do not change servo targets or acceptance gates.
import {registerHooks} from 'node:module'
import assert from 'node:assert/strict'
const sides=process.env.SHANK??'distal'
process.env.SHANK=sides
assert.ok(['both','distal'].includes(sides))
registerHooks({load(url,ctx,next){
  const result=next(url,ctx)
  if(url.endsWith('/body-campaign/research-policies.mjs')){
    const src=Buffer.from(result.source).toString()
    return {...result,source:src.replace('split,probe){','split,probe,pinned){').replace('const patch=patches[i]','if(pinned&&foot!==pinned)return null;const patch=patches[i]')}
  }
  return result
}})
