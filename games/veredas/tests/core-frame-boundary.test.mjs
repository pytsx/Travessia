import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {consumeFixedStep,fixedStep} from '@travessia/engine'
import {openWorld} from '../src/world.js'

test('native Veredas world and durable tick agree at 30/60/144 frame boundary',async()=>{
  const source=readFileSync(new URL('../src/main.js',import.meta.url),'utf8').replace(/\r\n/g,'\n')
  assert.match(source,/Math\.min\(\.15,elapsed\/1000\)/)
  assert.match(source,/while\(\(next=consumeFixedStep\(pending\)\)!==null\) \{\n      pending=next/)
  async function replay(hz,canonical){
    const world=await openWorld()
    try{
      await world.settle()
      let pending=0,last=0
      const step=()=>assert.equal(world.step(.01,0),true)
      for(let i=1;i<=hz*3;i++){
        const now=i*1000/hz;pending+=Math.min(.15,(now-last)/1000);last=now
        if(canonical){let next;while((next=consumeFixedStep(pending))!==null){pending=next;step()}}
        else while(pending>=fixedStep){step();pending-=fixedStep}
      }
      return world.snapshot()
    }finally{world.dispose()}
  }
  const old=await replay(60,false),new30=await replay(30,true),new60=await replay(60,true),new144=await replay(144,true)
  assert.equal(old.tick,179)
  assert.equal(new30.tick,180)
  assert.deepEqual(new60,new30)
  assert.deepEqual(new144,new30)
  assert.deepEqual(await replay(30,false),new30)
  assert.ok(new30.player.grounded)
  assert.notEqual(old.player.x,new30.player.x)
  assert.deepEqual(new30.matter,old.matter)
  assert.equal(new30.recipe,old.recipe)
  assert.equal(new30.version,old.version)
  const reopened=await openWorld(JSON.parse(JSON.stringify(new60)))
  try{await reopened.settle();assert.deepEqual(reopened.snapshot(),new60)}finally{reopened.dispose()}
  console.log(JSON.stringify({oldTick:old.tick,newTick:new30.tick,oldX:old.player.x,newX:new30.player.x,version:new30.version}))
})
