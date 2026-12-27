import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/jogo.js'
import { fresh } from '../src/memoria.js'

const dt=1/60
test('real sword and Brasa contact send one accepted envelope on the existing presentation event, no second damage or sparks',()=>{
  for(const [id,physicalBrasa,heavy,expected] of [
    ['sword',false,false,34],['fire',false,false,36],['fire',true,false,36],['fire',false,true,59.4],
  ]){
    const contacts=[],visuals=[],sounds=[]
    const g=new Game({...fresh('Contato',true),seeds:{0:234890}},(type,data)=>{
      if(type==='sparks'&&data.contact)visuals.push({data,x:data.at.x,z:data.at.z})
      if(type==='sound'&&data.cue==='clash')sounds.push(data)
    },{physicalBrasa})
    try{
      g.mode='play';g.obstacles=[];g.friends=[];g.mobs=[]
      const p=g.p;p.yaw=0;p.pitch=-.12
      const m=g.enemy('guarda',p.x+.15,p.z-(id==='sword'?2:4),99)
      m.hp=m.max=500;m.stun=5;g.mobs.push(m)
      g.onCombatEffect=e=>{if(e.command==='damage')contacts.push(e)}
      assert(g.equip(id))
      if(heavy)for(let i=0;i<51;i++)g.tick(dt,{secondary:true})
      else g.action('primary')
      for(let i=0;i<60;i++)g.tick(dt,{})
      assert(Math.abs(500-m.hp-expected)<1e-8,id)
      assert.equal(contacts.length,1);assert.equal(visuals.length,1);assert.equal(sounds.length,1)
      const sound=sounds[0]
      assert(Object.isFrozen(sound)&&Object.isFrozen(sound.position),'semantic audio cue remains immutable')
      assert.match(sound.id,/^game:\d+$/);assert.equal(sound.emitter,'actor:99');assert.equal(sound.cue,'clash')
      assert.equal(sound.gain,.68);assert(sound.rate>=.84&&sound.rate<=1.12)
      assert.equal(sound.position.x,visuals[0].x);assert.equal(sound.position.z,visuals[0].z)
      assert.equal(Object.hasOwn(sound,'contact'),false,'no live actor reference in the audio cue')
      const c=contacts[0].contact
      assert(Object.isFrozen(c))
      assert.equal(c,visuals[0].data.contact)
      assert.equal(c.target,m);assert.equal(c.source,p);assert.equal(c.time,contacts[0].time)
      assert(Math.abs(sound.at-c.time)<=dt+1e-9,'semantic audio stays on the same contact tick')
      assert.equal(visuals[0].data.at,m);assert.equal(visuals[0].data.n,10)
      assert.equal(g.data.spells,id==='fire'?1:0)
    }finally{g.disposeMotion()}
  }
})
