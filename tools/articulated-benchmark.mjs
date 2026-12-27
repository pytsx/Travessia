import assert from 'node:assert/strict'
import R from '@dimforge/rapier3d-compat'
import { prepareCharacters } from '../engine/src/character-controller.js'
import { rigidStep } from '../engine/src/rigid-bodies.js'
import { Vector3, Quaternion, REVISION } from 'three'

await prepareCharacters()
console.log('Rapier',R.version(),'Three',REVISION)
const axis = { x: 1, y: 0, z: 0 }
const up = { x: 0, y: .18, z: 0 }, down = { ...up, y: -.18 }
const at = (b,v) => new Vector3().copy(v).applyQuaternion(new Quaternion().copy(b.rotation())).add(b.translation())
for (const count of [1, 16, 48]) for (const type of ['Impulse','Multibody']) {
  const world = new R.World({ x: 0, y: -9.81, z: 0 })
  world.timestep = rigidStep
  world.integrationParameters.numSolverIterations = 8
  world.createCollider(R.ColliderDesc.cuboid(100,.1,10).setTranslation(0,-.1,0))
  const joints = []
  const before = process.memoryUsage()
  for (let i=0; i<count; i++) {
    let parent
    for (let j=0; j<5; j++) {
      const b=world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(i*2,.25+.36*j,0))
      world.createCollider(R.ColliderDesc.capsule(.105,.075).setMass(3),b)
      if (parent) {
        const joint=world['create'+type+'Joint'](R.JointData.revolute(up,down,axis),parent,b,true)
        joint.setContactsEnabled(false)
        joints.push({parent,b,joint})
      }
      parent=b
    }
    parent.applyImpulse({x:0,y:0,z:3},true)
  }
  let error=0
  const samples=[]
  for(let tick=0;tick<240;tick++){
    const start=performance.now()
    world.step()
    if(tick>=30)samples.push(performance.now()-start)
    for(const {parent,b} of joints)error=Math.max(error,at(parent,up).distanceTo(at(b,down)))
  }
  samples.sort((a,b)=>a-b)
  const after=process.memoryUsage()
  const j=joints[0].joint
  console.log(JSON.stringify({type,count,bodies:world.bodies.len(),joints:joints.length,
    limits:!!j.setLimits,motor:!!j.configureMotor,maxForce:!!j.setMotorMaxForce,
    p50ms:samples[105],p95ms:samples[199],maxGap:error,
    heapDelta:after.heapUsed-before.heapUsed,rssDelta:after.rss-before.rss}))
  assert.ok(Number.isFinite(error))
  world.free()
}
