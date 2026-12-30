import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Group,Bone,Vector3} from 'three'
import {createLoop} from '../../../engine/src/runtime.js'
import {guardPose} from '../src/guard-pose.js'

test('display interpolation has no writer access to a guard joint or its next fixed pose',()=>{
  const group=new Group(),body=new Group(),root=new Group(),bone=new Bone()
  group.add(body);body.add(root);root.add(bone)
  const pose=guardPose(group,{root,skeleton:{bones:[bone]}})
  pose.begin()
  body.position.set(4,0,0)
  pose.finish()
  pose.draw(0)
  assert.equal(body.matrixWorld.elements[12],4,'no blend from the prewarm pose')
  pose.begin()
  body.position.x=6
  bone.rotation.y=Math.PI/2
  pose.finish()
  const q=bone.quaternion.toArray(),world=bone.matrixWorld.toArray()
  for(const alpha of [0,.5,.75,.25,.5]){
    pose.draw(alpha)
    assert.equal(body.matrixWorld.elements[12],4+2*alpha)
    assert.ok(Math.abs(bone.matrixWorld.elements[0]-Math.cos(alpha*Math.PI/2))<1e-12)
    assert.deepEqual(bone.quaternion.toArray(),q)
    assert.equal(body.position.x,6)
  }
  pose.begin()
  assert.equal(bone.matrixAutoUpdate,true)
  assert.deepEqual(bone.matrixWorld.toArray(),world)
  assert.deepEqual(bone.getWorldPosition(new Vector3()).toArray(),[6,0,0])
  pose.finish()
  pose.draw(.1);pose.restore()
  assert.deepEqual(bone.matrixWorld.toArray(),world)
})

test('runtime exposes only the remainder between completed updates, including pause',()=>{
  const frames=[]
  let ticks=0,playing=true
  const frame=createLoop({apiVersion:1,prepare:()=>playing,step:()=>{ticks++},
    render:(_,now,alpha)=>frames.push([ticks,Math.round(alpha*1e6)])})
  for(const ms of [0,1000/120,1000/60,50])frame(ms)
  playing=false;frame(70)
  assert.deepEqual(frames,[[1,0],[1,500000],[2,0],[4,0],[4,1000000]])
  frame.dispose()
})
