// Historical ablation only. Use the actual motors and the same world.
import {registerHooks} from 'node:module'
import assert from 'node:assert/strict'
const policies=new URL('./research-policies.mjs',import.meta.url).href
registerHooks({load(url,ctx,next){
  const result=next(url,ctx)
  if(url.endsWith('/articulation/recipe.js')){
    const src=Buffer.from(result.source).toString()
    return {...result,source:src.replace("c.balanceSteps===false","typeof c.balanceSteps==='boolean'")}
  }
  if(!url.endsWith('/articulation/dynamics.js'))return result
  let src=Buffer.from(result.source).toString()
  function patch(key,value){
    assert.equal(src.split(key).length,2,key)
    src=src.replace(key,value)
  }
  patch('    function tryStep(delta) {\n',`    let landed=null,reachableImpulse=false
    function tryStep(delta,capture,reactions,margin) {
      // Inside the recoverable band use measured support. Beyond the
      // existing loss boundary retain the original protective flexion.
      if(reachableImpulse&&response&&!response.committed&&margin>=-.115*scale){
        if(phase>0&&!landed)return
        const feet=parts.filter(p=>p.pad)
        const chosen=chooseBalanceStep(feet,reactions,capture,surfaces,scale,r.recovery.slope,landed)
        if(chosen){
          phase=0
          step=chosen
          state='stepping'
          probe?.read?.('balanceStep',{id:chosen.tip.s.id,after:landed?.s.id,cost:chosen.cost})
          landed=null
        }
        return
      }
`)
  patch('          if(++phase',`          if(step.tip){
            const loaded=reactions.filter(r=>r.id===step.tip.s.id&&r.ns>0)
            if(!loaded.length)step.unloaded=true
            if(step.unloaded&&loaded.some(r=>r.patch?.fixed)&&phase>=9)landed=step.tip
          }
          if(++phase`)
  patch('      stable=phase=0\n',`      stable=phase=0
      landed=null
      // A very large blow can cross the recoverable band again on its
      // way down. That is not evidence of a new voluntary step. Compare
      // the capture displacement due to J/m against the authored reach
      // once per impact, before any transient loss of ground reactions.
      reachableImpulse=false
      if(r.recovery?.balanceSteps&&height>0&&world.gravity.y<0){
        const mass=parts.reduce((m,p)=>m+p.body.mass(),0)
        const excursion=Math.hypot(impulse.x,impulse.z)/mass*Math.sqrt(height/-world.gravity.y)
        reachableImpulse=r.supports.some(p=>excursion<=p.reach*scale)
      }
`)
  patch('tryStep(capture.clone().sub(base.pressure).setY(0))','tryStep(capture.clone().sub(base.pressure).setY(0),capture,reactions,margin)')
  return {...result,source:`import {chooseBalanceStep} from '${policies}'\n`+src}
}})
