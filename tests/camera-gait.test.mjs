import { test } from 'node:test'
import assert from 'node:assert/strict'
import { footfallEvents } from '@travessia/engine'
import { createCameraGait } from '@travessia/engine/graphics'

function samples(speed) {
  const gait=createCameraGait(), body={moving:speed,travel:0,yaw:0,cycle:0,y:0,grounded:true}
  const values=[]
  for(let i=0;i<120;i++){body.cycle+=speed/60*2.36;values.push(gait.update(1/60,body))}
  return {gait,body,values}
}
test('same body gait drives bounded vertical bob: running larger/faster, standing settles without oscillator',()=>{
  const walk=samples(4.75), run=samples(7.35)
  const amplitude=({values})=>Math.max(...values.map(v=>Math.abs(v.y)))
  const crossings=({values})=>values.filter((v,i)=>i&&v.y*values[i-1].y<0).length
  assert.ok(amplitude(walk)>.027&&amplitude(walk)<.031)
  assert.ok(amplitude(run)>1.8*amplitude(walk));assert.ok(crossings(run)>crossings(walk))
  const lateral=({values})=>Math.max(...values.slice(30).map(v=>Math.abs(v.x)))
  assert.ok(lateral(run)>2*lateral(walk))
  run.body.moving=0
  for(let i=0;i<90;i++)run.gait.update(1/60,run.body)
  const rest=run.gait.update(1/60,run.body)
  assert.ok(Object.values(rest).every(v=>Math.abs(v)<1e-7))
})
test('acceleration/turn/friction respond to resolved travel, not input; reduced motion resets',()=>{
  const {gait,body}=samples(4.75)
  const steady=gait.update(1/60,body)
  body.travel=Math.PI/2
  const turn=gait.update(1/60,body)
  assert.ok(turn.x<steady.x-.015);assert.ok(turn.z<-.01)
  assert.ok(Math.abs(turn.roll)<=.012)
  assert.deepEqual(gait.update(1/60,body,{enabled:false}),{x:0,y:0,z:0,pitch:0,roll:0})
})

test('the real sound/footprint contact clock supplies continuous phase and alternating camera side',()=>{
  const contact=footfallEvents({walk:.46,run:.31,delay:.28})
  const body={x:0,z:0,travel:0,yaw:0,y:0,moving:4.75,grounded:true}
  const gait=createCameraGait(), steps=[]
  let previous=contact.phase
  for(let i=0;i<140;i++){
    const hit=contact(body,1/60,false,()=>0)
    assert.ok(contact.phase>=previous);previous=contact.phase
    const pose=gait.update(1/60,body,{phase:contact.phase})
    if(hit)steps.push({phase:contact.phase,y:pose.y,x:pose.x})
  }
  assert.ok(steps.length>=4)
  for(let i=0;i<steps.length;i++){
    assert.ok(steps[i].y<0,'camera is low on the exact foot contact')
    assert.ok(Math.abs(steps[i].phase-(i+1)*2*Math.PI)<1e-9)
    if(i)assert.ok(steps[i].x*steps[i-1].x<0,'alternating contact sides')
  }
  const phase=contact.phase
  body.moving=0;contact(body,1,false,()=>0)
  assert.equal(contact.phase,phase)
})
