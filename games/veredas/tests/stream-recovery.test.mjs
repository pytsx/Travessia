import test from 'node:test'
import assert from 'node:assert/strict'
import {openWorld} from '../src/world.js'

const across={x:9,z:3}
const natives=w=>[...w.active.values()].filter(q=>!q.lod)
function verify(w){
 const rows=natives(w)
 assert.equal(w.physics.terrainCount,rows.length)
 // Probe the real native ID as well as the vertical mesh contact, so
 // equal counts cannot mask the wrong registration after a late throw.
 for(const q of rows){
  const x=q.x*6+3,z=q.z*6+3
  const hit=w.physics.sweepTerrainContact({x,y:8,z},{x,y:.1,z},.012)
  assert.equal(hit?.body.id,q.serial)
 }
}
for(const method of ['addTerrain','removeTerrain','sync'])for(const late of [false,true])
test('stream rollback + retry '+method+(late?' after':' before'),async()=>{
 const w=await openWorld()
 try{
  await w.settle()
  w.edit({center:w.top(3,5.25).center,mode:'dig',revision:0,workBudget:1e6})
  w.data.bag.seed=2
  const p=w.physics,raw=p[method]
  // Each transition loses three native pages, then loads three. Every
  // attempt checks the immediately preceding frame, including mid-stream.
  let count=0,failures=0
  const goal=method==='sync'?1:3
  for(let n=1;n<=goal;n++){
    let fired=false
    p[method]=(...args)=>{
      if(fired||++count!==n)return raw(...args)
      fired=true
      if(late)raw(...args)
      throw Error('injected')
    }
    for(let i=0;i<120&&!fired;i++){
      const old=new Map(w.active),snapshot=w.snapshot(),rev=w.changed
      try{w.update(across)}catch(e){
        assert.match(e.message,/injected/)
        assert.equal(w.changed,rev)
        assert.deepEqual(w.snapshot(),snapshot)
        assert.deepEqual([...w.active.keys()],[...old.keys()])
        for(const [k,v] of old)assert.equal(w.active.get(k),v)
        verify(w)
        failures++
      }
      await Promise.resolve()
      await Promise.resolve()
    }
    assert.ok(fired,'missing fault '+n)
    count=0
    p[method]=raw
    await w.settle(across)
    verify(w)
    assert.equal(p.terrainCount,9)
    assert.equal(w.pages.carried().length,1)
    await w.settle()
    verify(w)
  }
  assert.equal(failures,goal)
 }finally{w.dispose()}
})

test('if even native recovery fails no partial world can be saved or advanced',async()=>{
 const w=await openWorld()
 try{
  await w.settle()
  const remove=w.physics.removeTerrain
  w.physics.removeTerrain=id=>{remove(id);throw Error('permanent fault')}
  assert.throws(()=>w.update(across),AggregateError)
  assert.throws(()=>w.snapshot(),AggregateError)
  assert.throws(()=>w.step(.1,0),AggregateError)
  assert.throws(()=>w.update(),AggregateError)
 }finally{w.dispose()}
})
