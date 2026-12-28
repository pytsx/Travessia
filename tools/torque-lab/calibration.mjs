import R from '@dimforge/rapier3d-compat'
import {Vector3} from 'three'
import assert from 'node:assert/strict'
import {writeFileSync,mkdirSync} from 'node:fs'
import {loadedPatch} from '../../engine/src/articulation/centroidal.js'
await R.init()
assert.equal(R.version(),'0.19.3')
const checks=[]
for(const extra of [0,6,24]){
  const world=new R.World({x:0,y:-9.81,z:0})
  world.timestep=1/60
  world.integrationParameters.numSolverIterations=8
  try{
    const floor=world.createCollider(R.ColliderDesc.cuboid(3,.1,3).setTranslation(0,-.1,0))
    const body=world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(0,.51,0).setCanSleep(false).setAdditionalSolverIterations(extra))
    const collider=world.createCollider(R.ColliderDesc.cuboid(.5,.5,.5).setMass(69.1),body)
    const part={s:{id:'box'},role:'sole',collider,body}
    let upward=0,first=0,other=0,impact=null
    const force=(c1,c2)=>{
      const patches=[]
      world.contactPair(c1,c2,(m,flipped)=>{
        const ownFirst=flipped===(c1===floor)
        const n=new Vector3().copy(m.normal()).multiplyScalar(ownFirst?-1:1)
        loadedPatch(patches,part,m,!ownFirst,n,world.timestep)
      })
      return patches.reduce((s,p)=>s+p.normalN*p.normal.y,0)
    }
    for(let i=0;i<360;i++){
      const before=body.linvel().y
      world.step()
      if(!impact&&force(collider,floor)>1){
        const expected=body.mass()*(9.81+(body.linvel().y-before)/world.timestep)
        impact={tick:i,reportedN:force(collider,floor),expected,ratio:force(collider,floor)/expected}
      }
      if(i===119)first=body.linvel().y
      if(i<120)continue
      upward+=force(collider,floor)
      other+=force(floor,collider)
    }
    assert.ok(Math.abs(upward-other)<1e-6)
    const expected=body.mass()*(9.81+(body.linvel().y-first)/(240*world.timestep))
    const ratio=upward/(240*expected)
    checks.push({extra,reportedN:upward/240,expected,ratio,impact})
    // Regression specific to 0.19.3. Recalibrate on a dependency change.
    assert.ok(Math.abs(ratio-(1+1/(8+extra)))<.001)
    assert.ok(Math.abs(impact.ratio-1)<.02)
  }finally{world.free()}
}
mkdirSync('dist',{recursive:true})
writeFileSync('dist/calibration.json',JSON.stringify(checks,null,2))
console.log(checks)
