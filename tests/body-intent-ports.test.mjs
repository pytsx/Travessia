import assert from 'node:assert/strict'
import { test } from 'node:test'
import { actor,humans } from './body-rig.mjs'
import { characterWorld } from '@travessia/engine/character-controller'
import { rigidWorld,rigidStep } from '@travessia/engine/rigid-bodies'
import { humanoidBody,quadrupedBody,createIntentBody } from '@travessia/engine/articulated-body'
import { createBodyActions,bodyClips } from '@travessia/engine/body-actions'
import { actionRuntime,nativeActions,compileAction } from '@travessia/engine/actions'
import { createBehavior,behaviorActions,behaviorInputs } from '@travessia/engine/behavior'
import { attributeSession } from '@travessia/engine/attributes'
import { createQuadruped } from '../engine/src/creatures/quadruped.js'
import anatomy from '../tools/creatures/fox.json' with {type:'json'}

const field={resolution:16,step:1,height:()=>0}
function host(){
  const physics=rigidWorld(field),character=characterWorld(field,{splitSupport:true})
  character.sync([])
  const body={x:0,y:0,z:0,yaw:0,r:.18,grounded:true,vy:0,moving:0}
  return {physics,character,body,dispose(){character.dispose();physics.dispose()}}
}

test('a second rig supplies four contacts to the same intent port, with local sector pins and rebase',()=>{
  const h=host(),q=createQuadruped({recipe:anatomy,floor:field.height})
  const recipe=quadrupedBody(q.rig,anatomy)
  const model=createIntentBody({...h,rig:q.rig,id:2,recipe,place(){}})
  const sample=(actor,dt)=>{q.apply({actor,dt})}
  try{
    for(let i=0;i<24;i++)model.step({},sample)
    assert.equal(model.frame.contacts.filter(c=>c.planted).length,4)
    const impact={serial:7,segment:recipe.root,impulse:{x:0,y:0,z:1}}
    model.step({impact},sample)
    h.physics.step()
    assert.equal(model.state.impacts,1)
    assert.equal(model.frame.joints.length,recipe.segments.length-1)
    const bounds={extent:8,size:2}
    const prior=model.sectors(bounds)
    assert.ok(prior.length>0&&prior.length<64)
    const before=model.frame.center.clone()
    model.rebase({x:2,y:0,z:0})
    h.body.x+=2
    q.rebase(2,0)
    assert.ok(Math.abs(model.frame.center.x-before.x-2)<1e-6)
    assert.notDeepEqual(model.sectors(bounds),prior)
    model.step({impact},sample)
    h.physics.step()
    assert.equal(model.state.impacts,1)
  }finally{
    model.dispose()
    assert.equal(h.physics.articulatedJoints,0)
    h.dispose()
    q.dispose()
  }
})

test('behavior, attributes and native action composition supply one sampled reference per tick',()=>{
  const h=host(),{parent,rig,clips}=actor()
  h.body.yaw=Math.PI
  const model=createIntentBody({...h,rig,recipe:humanoidBody(rig),id:1,
    place:b=>parent.position.set(b.x,b.y+b.support,b.z)})
  const motion=humans.groundActionMotion(rig,clips,{floor:field.height,contextual:bodyClips})
  const pose=createBodyActions(rig,clips,motion)
  const binding={actor:'walker',visit:'body',home:{x:0,z:0}}
  const attributes=attributeSession({version:1,attributes:[
    {id:'energy',type:'number',unit:'u',base:4,min:0,max:20,round:'none',override:true},
  ],effects:[]},{session:'visit',authorize:()=>false})
  attributes.register(binding.actor)
  let active=0,edge=0,poses=0,waves=0
  const library=nativeActions({acquire(){
    active++
    return {body:h.body,pose(...args){
      poses++
      if(pose(...args).some(s=>s.action==='wave'&&!s.fallback))waves++
    },release(){active--}}
  }})
  const plan=compileAction({
    version:1,id:'wave',revision:1,seed:7,inputs:{actor:'actor'},facts:{},
    policy:{concurrency:'deny',suspend:'pause',release:0},phases:[{id:'show',ticks:90}],
    tracks:[{id:'gesture',phase:'show',offset:0,ticks:90,use:'body-wave',version:1,
      params:{hand:'r',intensity:1},mask:[],priority:1,curve:'smooth',fade:12}],markers:[],
  },library.registry)
  const runtime=actionRuntime({...library,session:'body',mode:'live',
    host:{inspect:()=>true,request(){throw Error('Unrequested gameplay effect')}}})
  const actions=behaviorActions({...binding,runtime,nextEdge:()=>++edge,
    resolve:()=>({plan,input:{actor:binding.actor},facts:{}})})
  const behavior=createBehavior({id:'signal',version:1,initial:'idle',inputs:['warning','energy'],
    senses:{range:8,halfAngle:1,memory:2,capacity:4},
    states:[{id:'idle',action:{kind:'rest'}},{id:'signal',action:{kind:'request',capabilities:['wave']}}],
    transitions:[{id:'respond',from:'idle',to:'signal',priority:1,when:[
      {fact:'warning',op:'eq',value:true},{fact:'energy',op:'gt',value:1},
    ]}]},{...binding,interrupt:actions.interrupt})
  try{
    const inputs=behaviorInputs({actor:'walker',attributes,read:['energy'],warning:true})
    for(let i=0;i<60;i++){
      const proposal=behavior.step({self:{x:0,z:0},inputs,capabilities:['wave']})
      const before=poses
      model.step({action:proposal?.capability??'stand'},()=>{
        if(proposal){
          const result=actions.apply(proposal)
          if(proposal.kind==='request')behavior.feedback(proposal,result)
        }
        if(poses===before){motion(rigidStep,h.body);poses++}
      })
      assert.equal(poses,before+1)
      assert.equal(model.state.owner,'kcc')
      assert.ok(model.frame.contacts.some(c=>c.planted))
    }
    assert.ok(waves>45)
    assert.equal(edge,1)
    assert.equal(attributes.inspect('walker').attributes.energy.effective,4)
  }finally{
    actions.dispose()
    behavior.dispose()
    model.dispose()
    rig.skeleton.dispose()
    h.dispose()
    assert.equal(active,0)
  }
})
