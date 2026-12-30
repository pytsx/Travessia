// Offline falsification. Do not change servo targets or acceptance gates.
import {registerHooks} from 'node:module'
import assert from 'node:assert/strict'
const sides=process.env.SHANK??'distal'
assert.ok(['both','distal'].includes(sides))
registerHooks({load(url,ctx,next){
  const result=next(url,ctx)
  if(url.endsWith('/articulation/response.js')){
    const src=Buffer.from(result.source).toString()
    const marker='if((id===a.s.id&&other===b.s.id)||(id===b.s.id&&other===a.s.id))'
    assert.ok(src.includes(marker))
    return {...result,source:src.replace(marker,`
      const pair=(p,q)=>id===p.s.id&&other===q.s.id||id===q.s.id&&other===p.s.id
      const pinned=pair(a,b.parent)?a:pair(b,a.parent)?b:null
      if(pair(a,b)||pinned)`.trim()).replace('scale,split,probe)','scale,split,probe,'+(sides==='distal'?'pinned':'null')+')')}
  }
  if(url.endsWith('/articulation/replant.js')){
    const src=Buffer.from(result.source).toString()
    return {...result,source:src.replace('split,probe){','split,probe,pinned){').replace('const patch=patches[i]','if(pinned&&foot!==pinned)return null;const patch=patches[i]')}
  }
  if(url.endsWith('/body-campaign/matrix.mjs')){
    const src=Buffer.from(result.source).toString()
    return {...result,source:src.replace('assert.deepEqual([pair.a,pair.b].sort(),feet)',`
      assert.ok(recipe.supports.some(({bones},i)=>[pair.a,pair.b].includes(bones[2])&&recipe.supports[1-i].bones.slice(1).includes(pair.a===bones[2]?pair.b:pair.a)))`)}
  }
  return result
}})
