import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/jogo.js'
import { fresh } from '../src/memoria.js'
import { indexObstacles } from '@travessia/engine'
const dt=1/60
function encounter({enabled=true,kind='guarda',distance=3,wall=false}={}){
  const g=new Game({...fresh('Noite',true),seeds:{0:234890}},()=>{},{physicalBrasa:enabled})
  // actual canonical terrain and existing Rapier native wrapper; isolate
  // target/guide AI to avoid an unrelated projectile or guide kill.
  g.friends=[];g.mobs=[]
  const m=g.enemy(kind,g.p.x,g.p.z-distance,0)
  m.hp=m.max=500;g.mobs.push(m)
  if(wall){
    // One explicit tall test cylinder behind the target, not in the
    // projectile's incoming path; existing native sync owns this collider.
    const barrier={kind:'rock',x:m.x,z:m.z-m.r-1.1,r:1,h:3}
    g.obstacles=[...g.obstacles,barrier];indexObstacles(g.obstacles)
    g.testBarrier=barrier
  }
  g.equip('fire');g.p.yaw=0;g.p.pitch=0
  return {g,m}
}
function launch(g,{alias=false}={}){
  g.action('primary')
  assert.equal(g.shots.length,1,'real Brasa launched via input and ability cost')
  const shot=g.shots[0]
  if(alias)g.shots.push(shot)
  for(let i=0;i<60&&g.shots.length;i++)g.projectiles(dt)
  assert.equal(g.shots.length,0)
}
function stepAI(g,n){for(let i=0;i<n;i++){g.time+=dt;g.ai(dt)}}
test('opt-in real Brasa contact moves a live pursuing target backwards before it resumes AI; default damage unchanged',()=>{
  for(const enabled of [false,true]){
    const {g,m}=encounter({enabled,distance:5})
    try{
      const z=m.z;launch(g,{alias:true});assert.equal(m.hp,464,'one hit even with an aliased shot reference')
      if(enabled){
        assert.ok(m.push?.impact);assert.ok(Math.abs(m.push.z+.416)<1e-12)
        stepAI(g,16)
        assert.ok(m.z<z-.4&&m.z>z-.43);assert.equal(m.push,null)
        assert.ok(Number.isFinite(m.support)&&m.grounded,'native terrain contact')
        const after=m.z;stepAI(g,16);assert.ok(m.z>after+.1,'AI resumes after bounded recoil')
      }else{
        assert.equal(m.push,undefined);stepAI(g,16);assert.ok(m.z>z,'normal default pursuit is unchanged')
      }
    }finally{g.disposeMotion()}
  }
})
test('native capsule recoil sweeps wall and preserves terrain support, not teleport through collider',()=>{
  const {g,m}=encounter({wall:true})
  try{
    const wall=g.testBarrier,z=m.z
    launch(g);assert.ok(m.push?.impact)
    stepAI(g,16)
    assert.ok(m.z<z-.025&&m.z>z-.18,'only available wall clearance consumed')
    assert.ok(Math.hypot(m.x-wall.x,m.z-wall.z)>=m.r+wall.r-.015)
    assert.ok(Number.isFinite(m.support)&&m.grounded)
    assert.equal(m.push,null);assert.equal(m.hp,464)
  }finally{g.disposeMotion()}
})
test('Brasa guarded, guardian, killed and already-moving targets retain prior damage/reaction authority',()=>{
  for(const reason of ['guarded','dead','busy']){
    const {g,m}=encounter()
    try{
      if(reason==='guarded')m.aegis=g.time+3
      if(reason==='dead')m.hp=10
      if(reason==='busy')m.push={x:1,z:0,left:.32,duration:.32}
      const oldPush=m.push
      launch(g)
      assert.ok(!m.push?.impact)
      assert.equal(m.push,oldPush)
      const expected=reason==='guarded'?500-36*.35:reason==='dead'?0:464
      assert.ok(Math.abs(m.hp-expected)<1e-8)
    }finally{g.disposeMotion()}
  }
})

test('actual authored guardian retains its normal damage rules and never receives experimental recoil',()=>{
  const hp=[]
  for(const enabled of [false,true]){
    const {g,m}=encounter({enabled,kind:'Fome da Loba'})
    try{
      assert.ok(m.boss&&m.duel);launch(g)
      assert.ok(m.hp<500&&m.hp>0);assert.equal(m.push,undefined);hp.push(m.hp)
    }finally{g.disposeMotion()}
  }
  assert.equal(hp[0],hp[1])
})
test('projectile contact uses its flight direction, not a source that moved after launch; wall-first never applies damage',()=>{
  const {g,m}=encounter({distance:5})
  try{
    g.action('primary');assert.equal(g.shots.length,1)
    g.p.x+=2 // move source after actual projectile creation
    for(let i=0;i<60&&g.shots.length;i++)g.projectiles(dt)
    assert.ok(m.push?.impact);assert.ok(Math.abs(m.push.x)<1e-12&&m.push.z<0)
  }finally{g.disposeMotion()}
  const blocked=encounter({distance:5})
  try{
    const {g,m}=blocked
    g.obstacles=[...g.obstacles,{kind:'rock',x:m.x,z:m.z+2,r:.7,h:3}]
    indexObstacles(g.obstacles)
    g.action('primary')
    for(let i=0;i<60&&g.shots.length;i++)g.projectiles(dt)
    assert.equal(m.hp,500);assert.equal(m.push,undefined)
  }finally{blocked.g.disposeMotion()}
})
