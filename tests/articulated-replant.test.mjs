import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { actor } from './body-rig.mjs'
import { prepareCharacters } from '@travessia/engine/character-controller'
import { rigidWorld } from '@travessia/engine/rigid-bodies'
import { relief } from '../games/divina-comedia/src/relevo.js'

// Capture ends at loss of support. No recorded targets during the recovery.
// This exercises the physical lease through controlled. Only the game can
// prove that the host actually adopts it and resumes native locomotion.
const input=JSON.parse(readFileSync(new URL('./fixtures/impact-stance.json',import.meta.url),'utf8'))
const campaign=JSON.parse(readFileSync(new URL('./fixtures/impact-stance-campaign.json',import.meta.url),'utf8'))
await prepareCharacters()

for(const take of [...input.takes,campaign])test('recover physical support after running impact on dry terrain '+(take.case??take.seed),()=>{
  const {rig,parent}=actor()
  const {extent,resolution,recipe,loadShapes,bones}=input
  const field=relief(1,take.seed)
  const physics=rigidWorld({resolution,step:2*extent/resolution,height:field.height},
    {extent,contactHz:120,bodyLimit:24,jointLimit:23})
  const sample=({parent:matrix,joints})=>{
    parent.matrixAutoUpdate=false
    parent.matrix.fromArray(matrix)
    for(const [i,row] of joints.entries()){
      const bone=i===0?rig.root:rig.bones[bones[i]]
      bone.position.fromArray(row)
      bone.quaternion.fromArray(row,3)
    }
    parent.updateMatrixWorld(true)
  }
  let lease
  try{
    for(const [i,solid] of take.solids.entries())physics.add({id:i+1,shape:'cylinder',...solid,y:field.height(solid.x,solid.z)})
    sample(take.frames[0])
    for(let tick=0;tick<(take.warmup??20+take.tick);tick++)physics.step()
    lease=physics.attachBody({id:1,rig,recipe,velocity:take.velocity,predictContacts:true,loadShapes:new Map(loadShapes)})
    lease.impact(...take.hit)
    let rest=0,start,first,extend,controlled
    for(let tick=take.tick;tick<1000;tick++){
      if(take.frames[tick-take.tick+1]){
        sample(take.frames[tick-take.tick+1])
        lease.intent(rig)
      }
      if(start===undefined&&rest>=24){
        start=tick
        assert.ok(lease.recover(true))
      }
      const prev=lease.frame
      physics.step()
      const f=lease.frame,c=f.control
      rest=f.state==='resting'?rest+1:0
      if(start===undefined)continue
      assert.ok(tick-start<8*60)
      if(c.replant>0&&first===undefined){
        first=tick
        assert.equal(c.face,1)
        assert.ok(prev.reactions.some(r=>r.ns>0))
        assert.ok(c.stage==='gather'||c.stage==='transfer')
      }
      if(c.stage==='extend'&&extend===undefined){
        const pads=prev.contacts.filter(p=>p.pad&&p.signed<=.002&&prev.reactions.some(r=>r.id===p.id&&r.ns>0))
        assert.equal(new Set(pads.map(p=>p.id)).size,2)
        extend=tick
      }
      if(f.state==='controlled'){
        assert.ok(f.margin>=-.02&&f.tilt<.18&&f.velocity.length()<.16&&f.spin<2.5)
        controlled=tick
        break
      }
    }
    assert.ok(start<first&&first<extend&&extend<controlled,JSON.stringify({start,first,extend,controlled}))
    lease.handoff()
    assert.equal(physics.articulatedCount+physics.articulatedJoints,0)
  }finally{
    lease?.dispose()
    physics.dispose()
    rig.skeleton.dispose()
  }
})
