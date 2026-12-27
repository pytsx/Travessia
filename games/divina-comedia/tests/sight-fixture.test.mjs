import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/jogo.js'
import { fresh } from '../src/memoria.js'

test('fixed native campaign seed supports the browser dry sight-cone reinforcement fixture',()=>{
  const g=new Game({...fresh('Lívia'),origin:'pull',seeds:{0:42}})
  g.mode='play'
  const target=g.target
  Object.assign(g.p,{x:target.x,z:target.z})
  g.use()
  for(let i=0;i<91;i++)g.tick(1/60)
  const enemy=g.alive[0]
  assert.ok(enemy?.posture)
  assert.ok(Math.hypot(enemy.x-g.p.x,enemy.z-g.p.z)>3)
  assert.equal(enemy.awake,false)
  assert.equal(enemy.postureFrame.state,'patrol')
  let near=null
  for(const d of [2.35,2.55,2.15,1.85,1.5])for(const offset of [0,.25,-.25,.5,-.5,.75,-.75,1,-1,1.25,-1.25]){
    const yaw=enemy.yaw+offset,spot={x:enemy.x+Math.sin(yaw)*d,z:enemy.z-Math.cos(yaw)*d}
    if(!near&&g.canSee(enemy,spot)&&!g.obstructed(spot,spot,g.p.r)&&g.field.depth(spot.x,spot.z)<.08)near=spot
  }
  assert.ok(near)
  assert.ok(Math.hypot(enemy.x-near.x,enemy.z-near.z)<3)
  Object.assign(g.p,{...near,y:0,vy:0,support:0,grounded:true,vx:0,vz:0})
  for(let i=0;i<35;i++)g.tick(1/60)
  assert.equal(enemy.awake,true)
  assert.ok(['alert','chase','attack'].includes(enemy.postureFrame.state))
  g.disposeMotion()
})
