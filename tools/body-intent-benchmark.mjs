import assert from 'node:assert/strict'
import { MeshBasicMaterial } from 'three'
import { actor,humans,data } from '../tests/body-rig.mjs'
import { characterWorld,prepareCharacters } from '@travessia/engine/character-controller'
import { rigidWorld,rigidStep } from '@travessia/engine/rigid-bodies'
import { humanoidBody,createIntentBody,createArticulatedContacts } from '@travessia/engine/articulated-body'
import { recorder } from '../engine/src/diagnostics.js'
import { fitNpcProfile } from '../studio/body-npc.js'

await prepareCharacters()
const field={resolution:32,step:1,height:()=>0}
const trials=[]
for(const count of [1,4,8,9]){
  const character=characterWorld(field,{splitSupport:true})
  const physics=rigidWorld(field)
  character.sync([])
  const actors=[]
  const begin=process.memoryUsage()
  const sizes=[]
  try{
    for(let id=1;id<=count;id++){
      const {rig,parent,clips}=actor(),s=data.man
      const mesh=humans.skin(rig.root,rig.skeleton,s.points,s.joints,s.weights,s.indices,null,new MeshBasicMaterial())
      const recipe=fitNpcProfile(humanoidBody(rig),rig,s)
      const body={x:(id-(count+1)/2)*3,y:0,z:0,r:.21,yaw:Math.PI,grounded:true,moving:0,vy:0}
      const contacts=createArticulatedContacts({rig,mesh})
      const instance=createIntentBody({id,rig,recipe,physics,character,body,contacts,
        place:b=>parent.position.set(b.x,b.y+b.support,b.z)})
      const pose=humans.groundActionMotion(rig,clips,{floor:field.height})
      const sample=(b,dt)=>pose(dt,b,{walking:b.moving>.025})
      actors.push({instance,sample,dispose(){
        instance.dispose()
        mesh.geometry.dispose()
        mesh.material.dispose()
        rig.skeleton.dispose()
      }})
    }
    const now=()=>performance.now()
    const diagnostics=recorder(now,512)
    function tick(input){
      for(const {instance,sample} of actors)instance.step(input,sample)
      if(physics.articulatedCount)physics.step()
    }
    function measure(name,input,steps=120){
      diagnostics.reset('body-'+name)
      for(let i=0;i<steps;i++){
        const start=now()
        diagnostics.begin(start,true,start,{mode:name})
        tick(input)
        diagnostics.mark('corpo')
        diagnostics.end()
        diagnostics.begin(now(),false,now())
      }
      const {p50,p95,p99,max,samples}=diagnostics.report().quantiles
      assert.equal(samples,steps)
      sizes.push({name,samples,p50,p95,p99,max,bodies:physics.articulatedCount,joints:physics.articulatedJoints,
        states:actors.map(a=>a.instance.frame?.state??a.instance.frame?.mode??'reference')})
    }
    for(let i=0;i<60;i++)tick({})
    measure('supported',{})
    measure('far',{distance:60})
    for(let i=0;i<30;i++)tick({})
    const impact={serial:1,impulse:{x:0,y:0,z:100},segment:'pelvis'}
    measure('impact-fall',{impact},90)
    const admitted=actors.map(a=>a.instance.state.impacts)
    assert.deepEqual(admitted,Array.from({length:count},(_,i)=>Number(i<8)))
    assert.equal(physics.articulatedCount,Math.min(count,8)*14)
    assert.equal(physics.articulatedJoints,Math.min(count,8)*13)
    for(let i=0;i<230;i++)tick({})
    measure('settled',{})
    measure('recovery',{recover:true},180)
    const after=process.memoryUsage()
    diagnostics.dispose()
    trials.push({count,dt:rigidStep,admitted,heapDelta:after.heapUsed-begin.heapUsed,rssDelta:after.rss-begin.rss,sizes})
  }finally{
    for(const a of actors)a.dispose()
    assert.equal(physics.articulatedCount,0)
    assert.equal(physics.articulatedJoints,0)
    if(trials.at(-1)?.count===count)trials.at(-1).afterRelease=[physics.articulatedCount,physics.articulatedJoints]
    physics.dispose()
    character.dispose()
  }
}
console.log(JSON.stringify({node:process.version,platform:process.platform,units:'ms per shared fixed tick, no renderer',trials},null,2))
