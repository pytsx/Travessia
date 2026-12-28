import {registerHooks} from 'node:module'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'

// Apply only to a test process or a disposable worktree. Fail closed on drift.
export function instrument(file,source,probe='./torque-probe.mjs'){
  source=source.replaceAll('\r\n','\n')
  const edit=(from,to)=>{
    assert.equal(source.split(from).length,2,file+' '+from)
    source=source.replace(from,to)
  }
  if(file==='intent.js'){
    edit('if(walkingResponse&&absorb(', "if((!globalThis.__torqueLab||globalThis.__torqueLab.mode==='current')&&walkingResponse&&absorb(")
  }else if(file==='response.js'){
    edit('chest.body.applyTorqueImpulse(torque.clone().multiplyScalar(.45),true)',
      'if(root.test)root.test.external(chest.body,torque.clone().multiplyScalar(.45));else chest.body.applyTorqueImpulse(torque.clone().multiplyScalar(.45),true)')
    edit('root.body.applyTorqueImpulse(torque.multiplyScalar(.55),true)',
      'if(root.test)root.test.external(root.body,torque.multiplyScalar(.55));else root.body.applyTorqueImpulse(torque.multiplyScalar(.55),true)')
    assert.equal(source.match(/applyTorqueImpulse/g).length,2)
  }else if(file==='dynamics.js'){
    if(!source.includes('import { loadedPatch'))source="import {loadedPatch,readBalance} from './centroidal.js'\n"+source
    source="import {probe} from '"+probe+"'\n"+source
    edit('function drive() {',`const test=probe(parts,world,surfaces)
    const external=(b,t)=>test?test.external(b,t):b.applyTorqueImpulse(t,true)
    function drive() {
      test?.start(state)`)
    edit('for(const s of r.segments)build(s)','for(const s of r.segments)build(s)\n      parts[0].test=test;parts[0].testActor=id')
    for(const b of ['root','parts[0].body'])edit(b+'.applyTorqueImpulse(torque,true)','external('+b+',torque)')
    edit('root.applyTorqueImpulse(torque.multiplyScalar(power*t),true)','external(root,torque.multiplyScalar(power*t))')
    assert.equal(source.match(/transfer.applyTorqueImpulse/g).length,2)
    source=source.replaceAll('transfer.applyTorqueImpulse(torque,true)','external(transfer,torque)')
    assert.equal(source.match(/applyTorqueImpulse/g).length,1)
    edit('    }\n    function intent(source)', '      test?.control(frame,state)\n    }\n    function intent(source)')
    edit('function tryStep(delta) {','function tryStep(delta) {\n      if(test?.qp)return')
    edit('const reactions=[]','const measured=test?[]:null\n      const reactions=[]')
    edit('if(response&&!own&&normal.y>=.55){',`if(test&&!members.has(other.handle))loadedPatch(measured,p,m,flipped,normal,world.timestep)
            if(response&&!own&&normal.y>=.55){`)
    edit('displacement:rig.bones[r.root].getWorldPosition(V()).sub(origin)}',
      'displacement:rig.bones[r.root].getWorldPosition(V()).sub(origin)}\n      if(test)test.finish(frame,readBalance(parts,measured,center,velocity,mass,Math.abs(world.gravity.y),height,r.control))')
  }else throw Error(file)
  return source
}

export function install(){
  return registerHooks({load(url,context,next){
    const r=next(url,context)
    if(!/\/engine\/src\/articulation\/(response|dynamics|intent)\.js$/.test(url))return r
    return {...r,source:instrument(url.split('/').pop(),readFileSync(new URL(url),'utf8'),new URL('probe.mjs',import.meta.url).href)}
  }})
}
