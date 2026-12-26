import test from 'node:test'
import assert from 'node:assert/strict'
import {beginStrike,strikeWindow,validateStrikeEnvelope} from '@travessia/engine'
const spec={duration:1,reach:3,halfAngle:1,curve:[[.2,1.2],[.5,0],[.8,-.6]]}
const source={x:0,z:0,yaw:0},target=(a,d=2)=>({x:Math.sin(a)*d,z:-Math.cos(a)*d,r:.4})
test('sweeps measured sector in time order, no early/duplicate/expired hit, rotated actor only',()=>{
  assert.deepEqual(strikeWindow(spec),[.2,.8])
  const left=target(.6),center=target(0),right=target(-.6),outside=target(1.1),far=target(0,3.5)
  const candidates=[left,center,right,outside,far]
  const hit=[],sweep=beginStrike(spec,0),update=t=>sweep.advance(t,source,candidates,()=>true,(a,time)=>hit.push([a,time]))
  update(.1);assert.equal(hit.length,0)
  update(.35);assert.deepEqual(hit.map(x=>x[0]),[left])
  update(.55);assert.deepEqual(hit.map(x=>x[0]),[left,center])
  update(.75);assert.deepEqual(hit.map(x=>x[0]),[left,center,right])
  assert.equal(update(.9),false)
  assert.equal(hit.length,3)
  const exact=beginStrike(spec,0),late=[]
  exact.advance(.8,source,[],()=>true,a=>late.push(a))
  exact.advance(.81,source,[right],()=>true,a=>late.push(a))
  assert.deepEqual(late,[])
  const reverse=beginStrike({...spec,curve:spec.curve.map(([phase,yaw])=>[phase,-yaw])},0)
  const reversed=[]
  reverse.advance(.35,source,[left,right],()=>true,a=>reversed.push(a))
  assert.deepEqual(reversed,[right])
  const rotated=target(Math.PI/2),other=beginStrike(spec,0),hits=[]
  other.advance(1,{...source,yaw:Math.PI/2},[rotated],()=>true,a=>hits.push(a))
  assert.deepEqual(hits,[rotated])
})
test('occlusion and cancellation never sneak in a deferred impact',()=>{
  const a=target(0),sweep=beginStrike(spec,0),hits=[]
  sweep.advance(.6,source,[a],()=>false,a=>hits.push(a))
  sweep.advance(.9,source,[a],()=>true,a=>hits.push(a))
  assert.deepEqual(hits,[])
  const canceled=beginStrike(spec,0);canceled.cancel()
  canceled.advance(.8,source,[a],()=>true,a=>hits.push(a))
  assert.deepEqual(hits,[])
  assert.throws(()=>validateStrikeEnvelope({...spec,curve:[[.2,1],[.1,-1]]}))
})

test('native Rapier static query blocks a rotated box independently of planar compatibility checks',async()=>{
  const {characterWorld}=await import('@travessia/engine/character-controller')
  const world=characterWorld({height:()=>0},{extent:8,resolution:16,bounds:{x:8,z:8}})
  const box={id:'solid',x:0,z:-1,halfX:.8,halfZ:.3,yaw:.4,bottom:0,top:2}
  try{
    world.sync([box])
    const a={x:0,y:1,z:0},b={x:0,y:1,z:-2}
    assert.equal(world.clearSegment(a,b),false)
    assert.equal(world.clearSegment(a,b,'solid'),true)
    assert.equal(world.clearSegment({...a,y:3},{...b,y:3}),true)
    world.sync([])
    assert.equal(world.clearSegment(a,b),true)
  }finally{world.dispose()}
})
