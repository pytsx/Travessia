import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {createCameraImpact,followCamera} from '@travessia/engine/graphics'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
import {castCameraImpulse,castCameraProfiles} from '../src/cast-camera.js'
import {playerImpactProfile} from '../src/player-impact.js'
const dt=1/60
const input={rank:1,heavy:false,yaw:0,pitch:0}
function arena({ignoreCamera=false,target=true,rank=1,id='fire',x=.4}={}){
  const events=[],g=new Game({...fresh('Cast câmera',true),seeds:{0:234890},gifts:{ranks:{[id]:rank}}},(type,data)=>events.push({type,data}))
  g.obstacles=[];g.friends=[];g.mobs=[]
  const p=g.p;p.hp=45;p.pitch=-.12
  const enemy=target?g.enemy('guarda',p.x+x,p.z-4,99):null
  if(enemy){enemy.hp=enemy.max=500;enemy.stun=5;g.mobs.push(enemy)}
  if(ignoreCamera)g.queueCameraImpulse=()=>{}
  assert(g.equip(id))
  return {g,enemy,events}
}
function release(g,heavy){
  if(heavy){
    for(let i=0;i<49;i++)g.tick(dt,{secondary:true})
    assert.equal(g.data.spells,0,'charging is not accepted release')
    assert.equal(g.playerImpacts.filter(e=>e.type==='cast').length,0)
    for(let i=0;i<2;i++)g.tick(dt,{secondary:true})
  }else g.action('primary')
  assert.equal(g.data.spells,1)
}
const gameplay=({g,enemy,events})=>({
  p:[g.p.x,g.p.y,g.p.z,g.p.yaw,g.p.pitch,g.p.hp,g.p.mana,g.p.energy,g.p.castRank,g.p.castVariant],
  time:g.time,spells:g.data.spells,meta:structuredClone(g.book.profile),cd:[...g.book.cooldowns],
  enemy:enemy&&[enemy.x,enemy.z,enemy.hp,enemy.stun,enemy.frozenUntil,enemy.pulling],
  shots:g.shots.map(s=>[s.x,s.y,s.z,s.vx,s.vy,s.vz,s.damage,s.life,s.rank,s.heavy]),
  castEvents:events.filter(e=>e.type==='cast'),
})
test('todos os oito dons têm vetores próprios, força limitada e aumento por rank/carga',()=>{
  assert.equal(Object.keys(castCameraProfiles).length,8)
  const unique=new Set()
  for(const id of Object.keys(castCameraProfiles)){
    const normal=castCameraImpulse(id,input),heavy=castCameraImpulse(id,{...input,heavy:true}),rank3=castCameraImpulse(id,{...input,rank:3,heavy:true})
    assert.equal(normal.type,'cast');assert(heavy.strength>normal.strength&&rank3.strength>heavy.strength&&rank3.strength<=.58,id)
    assert(Math.abs(Math.hypot(...Object.values(normal.direction))-1)<1e-12)
    unique.add(JSON.stringify(normal.direction))
  }
  assert.equal(unique.size,8)
  assert(castCameraImpulse('fire',input).direction.z>0,'Brasa recoil')
  assert(castCameraImpulse('ice',input).direction.y<-.9,'Geada grounded impact')
  assert(castCameraImpulse('pull',input).direction.z<0,'Laço pulls forward')
  assert.equal(castCameraImpulse('sword',input),null)
  for(const invalid of [{...input,rank:4},{...input,yaw:NaN},{...input,heavy:null},{...input,travel:{x:0,y:0,z:0}}])
    assert.equal(castCameraImpulse('fire',invalid),null)
})
test('o Game real emite uma vez após cada lançamento normal/carregado, sem alterar dano, mira, custo ou recarga',()=>{
  for(const id of Object.keys(castCameraProfiles))for(const heavy of [false,true]){
    const a=arena({id}),b=arena({id,ignoreCamera:true})
    try{
      release(a.g,heavy);release(b.g,heavy)
      const events=a.g.playerImpacts.filter(e=>e.type==='cast')
      assert.equal(events.length,1,`${id} heavy=${heavy}`)
      const bshot=a.g.shots[0]
      const actualProjectile=bshot?.from===a.g.p
      assert.equal(actualProjectile,id==='fire','classify by actual player emission, not spell name in engine')
      const expected=castCameraImpulse(id,{...input,heavy,pitch:a.g.p.pitch,
        projectile:actualProjectile,travel:actualProjectile?{x:bshot.vx,y:bshot.vy,z:bshot.vz}:null})
      assert.equal(events[0].strength,expected.strength)
      assert.deepEqual(gameplay(a),gameplay(b),id)
      assert.equal(Object.hasOwn(a.g.data,'playerImpacts'),false)
      if(id==='fire'){
        assert(events[0].strength>(heavy?.80:.50),'visible normal/charged launch recoil')
        const s=a.g.shots[0],d=events[0].direction
        assert.ok((d.x*s.vx+d.y*s.vy+d.z*s.vz)/Math.hypot(s.vx,s.vy,s.vz)<-.85,'actual projectile recoil, not just aim')
      }
      if(id==='pull')assert(events[0].direction.x>0&&events[0].direction.z<0,'accepted target vector includes off-axis target')
      a.g.action('primary') // recarga/rejected release is not another event
      assert.equal(a.g.playerImpacts.filter(e=>e.type==='cast').length,1)
    }finally{a.g.disposeMotion();b.g.disposeMotion()}
  }
})
test('sem evento para dom bloqueado, mana insuficiente ou carga interrompida; pressão contínua não repete',()=>{
  const {g}=arena({id:'fire',target:false})
  try{
    for(let i=0;i<30;i++)g.tick(dt,{secondary:true})
    g.tick(dt,{secondary:false});assert.equal(g.playerImpacts.length,0)
    g.p.mana=0;g.action('primary');assert.equal(g.playerImpacts.length,0)
    g.p.mana=100;g.equip('pull');g.action('primary');assert.equal(g.playerImpacts.filter(e=>e.type==='cast').length,1)
    assert.equal(g.links.length,0)
    g.equip('fire')
    for(let i=0;i<49;i++)g.tick(dt,{secondary:true})
    assert.equal(g.data.spells,1)
    for(let i=0;i<92;i++)g.tick(dt,{secondary:true})
    assert.equal(g.data.spells,2);assert.equal(g.playerImpacts.filter(e=>e.type==='cast').length,2)
    g.load(0);assert.deepEqual(g.playerImpacts,[])
  }finally{g.disposeMotion()}
  const campaign=new Game({...fresh('Bloqueado'),origin:'ice'});campaign.mode='play'
  assert.equal(campaign.equip('fire'),false);campaign.action('primary')
  assert.equal(campaign.playerImpacts.filter(e=>e.type==='cast').length,0);campaign.disposeMotion()
})
test('solver/Three câmera real 1P: Brasa, Geada e Laço têm deslocamentos distintos, carga maior, recuperação e reduced motion',()=>{
  const body=Object.freeze({x:0,z:0,y:0,yaw:0,pitch:0,moving:0})
  for(const id of ['fire','ice','pull']){
    const magnitudes=[]
    for(const heavy of [false,true]){
      const q=castCameraImpulse(id,{...input,heavy}),solver=createCameraImpact(playerImpactProfile),cam=new T.PerspectiveCamera(73,1,.045,365)
      const follow=followCamera(cam,{distance:3.36,response:6,fov:73,zoom:16})
      const options={body,eye:1.67,third:false}
      follow.update(1,options);const base=cam.position.clone()
      solver.impulse(q.direction,q.strength);assert.equal(Math.hypot(solver.sample().x,solver.sample().y,solver.sample().z),0)
      const peak=solver.update(.06);follow.update(.06,{...options,impact:peak})
      const d=cam.position.clone().sub(base);magnitudes.push(d.length())
      if(id==='fire')assert(d.z>.035&&d.y>0)
      if(id==='ice')assert(d.y<-.04)
      if(id==='pull')assert(d.z<-.025)
      assert(d.length()<.14,'subtle bounded release')
      follow.update(.01,{...options,impact:peak,motion:false});assert(cam.position.distanceTo(base)<1e-12)
      const before=solver.sample();solver.impulse({x:1,y:0,z:0},.5);assert.deepEqual(solver.sample(),before,'hit composition does not jump at dispatch')
      const overlap=solver.update(.04);assert(overlap.x>0)
      assert.equal(body.yaw,0);assert.equal(body.pitch,0)
      const settled=solver.update(3);follow.update(3,{...options,impact:settled});assert(cam.position.distanceTo(base)<1e-12)
    }
    assert(magnitudes[1]>magnitudes[0],id+' heavy visible')
  }
})

test('liberação especial #117 após rank adquirido preserva seu efeito e nunca cria impulso pago extra',()=>{
  const {g,enemy}=arena({id:'fire',rank:1})
  try{
    // Earn the upgrade through the real paid projectile contact, not a
    // fabricated grant. The existing rank preview consumes the visual queue.
    g.book.profile.mastery.fire={rank:1,sublevel:3,defeats:7,legacyCredit:0}
    enemy.hp=20
    g.action('primary')
    assert.equal(g.playerImpacts.filter(e=>e.type==='cast').length,1)
    for(let i=0;i<60&&g.shots.length;i++)g.projectiles(dt)
    assert.equal(enemy.hp,0);assert.equal(g.book.rank('fire'),2)
    assert.equal(g.rankReleases.get('fire'),2)
    g.playerImpacts.splice(0)
    const count=g.data.spells,mana=g.p.mana
    assert.equal(g.releaseRank('fire',2),true)
    assert.equal(g.shots.length,1,'existing earned rank projectile remains actual')
    assert.equal(g.shots[0].rank,2);assert.equal(g.shots[0].heavy,true)
    assert.equal(g.data.spells,count);assert.equal(g.p.mana,mana)
    assert.equal(g.playerImpacts.filter(e=>e.type==='cast').length,0)
    assert.equal(g.releaseRank('fire',2),false)
    assert.equal(g.shots.length,1)
  }finally{g.disposeMotion()}
})
