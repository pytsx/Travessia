import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {chooseRelease} from '../tools/body-campaign/research-policies.mjs'
import {prepareTrial,validation} from '../tools/body-campaign/conditions.mjs'
import {replication} from '../tools/body-campaign/replication.mjs'
import {actor} from './body-rig.mjs'
import {prepareCharacters} from '@travessia/engine/character-controller'
import {rigidWorld} from '@travessia/engine/rigid-bodies'
import {relief} from '../games/divina-comedia/src/relevo.js'

await prepareCharacters()

// The capture stops at loss of support. No recorded recovery targets,
// decisions or transforms. KCC adoption is checked separately in Chromium.
function run(correction,angle=0,input){
  const take=JSON.parse(readFileSync(new URL('./fixtures/bilateral-stance.json',import.meta.url)))
  const {rig,parent}=actor()
  const {extent,resolution,recipe,bones,solids,seed,warmup,frames,id,hit,velocity,first}=take
  recipe.recovery.bilateralReplant=correction
  const a=angle*Math.PI/180,{x,y,z}=hit[1]
  hit[1]={x:x*Math.cos(a)+z*Math.sin(a),y,z:z*Math.cos(a)-x*Math.sin(a)}
  const field=relief(1,seed)
  const height=input?prepareTrial(take,input,field.height):field.height
  const physics=rigidWorld({resolution,step:2*extent/resolution,height},
    {extent,contactHz:120,bodyLimit:120,jointLimit:115})
  function sample({parent:matrix,joints}){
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
    for(const [i,solid] of solids.entries())physics.add({id:i+1,shape:'cylinder',...solid})
    sample(frames[0])
    for(let k=0;k<warmup;k++)physics.step()
    const axes=new Set(),inputs=[]
    let measuredMass=0,loaded=false,members
    function observeBody(profile,parts,basis,dt){
      members=parts
      for(const p of parts){
        const m=p.body.mass(),I=p.body.principalInertia()
        assert.ok(Math.abs(m-p.s.mass)<1e-4)
        assert.ok(I.x>0&&I.y>0&&I.z>0)
        measuredMass+=m
      }
      assert.equal(parts.length,15)
      assert.ok(Math.abs(dt-1/60)<1e-8)
      return {
        read(key){assert.notEqual(key,'release','F must stay outside the engine')},
        impulse(origin,b,v,point,angular){
          inputs.push(origin)
          assert.equal(angular,origin!=='impact')
        },
        prepare(){axes.clear()},contact(){},
        issue(p,m,i,aim,angle,speed,demand,cap){
          assert.ok(!axes.has(m)&&Number.isFinite(demand)&&demand<=cap+1e-8)
          axes.add(m)
        },
        observe(frame){
          assert.ok(Math.abs(frame.mass-measuredMass)<1e-5)
          if(!correction)return
          for(const row of frame.reactions)if(row.patch){
            const w=row.patch
            assert.ok(w.normalNs>0&&w.fixed&&w.friction>=0&&w.tangent>=0)
            assert.ok(Math.abs(w.normalNs*w.normal.y-row.ns)<1e-6)
            assert.ok(Number.isFinite(w.point.length()))
            loaded=true
          }
        }
      }
    }
    lease=physics.attachBody({id,rig,recipe,velocity,predictContacts:true,adaptiveReach:true,observeBody,loadShapes:new Map(take.loadShapes)})
    lease.impact(hit[0],hit[1])
    const steps=[]
    let rest=0,start,extend,controlled,peak=0,maxGap=0,decision,selected
    for(let j=first;j<=735;j++){
      const pose=frames[j-first+1]
      if(pose){sample(pose);lease.intent(rig)}
      if(!start&&rest>=24){
        start=j
        assert.ok(lease.recover(true))
      }
      const prev=lease.frame
      physics.step()
      const f=lease.frame,c=f.control
      rest=f.state==='resting'?rest+1:0
      maxGap=Math.max(maxGap,f.gap)
      if(f.state==='rising')peak=Math.max(peak,f.penetration)
      if(!decision)steps.push([f.state,f.tilt,f.margin,f.gap,f.penetration])
      if(c.lead&&!decision){
        decision=j
        selected=c.lead
        const pair=prev.deepest
        assert.ok(pair.own&&pair.signed<0)
        const feet=recipe.supports.map(p=>p.bones[2]).sort()
        if(input){
          const shin=recipe.supports.find(p=>p.bones[2]!==selected).bones[1]
          assert.deepEqual([pair.a,pair.b].sort(),[shin,selected].sort())
          for(const id of feet){
            assert.ok(prev.reactions.some(r=>r.id===id&&r.ns>0&&r.patch?.fixed))
            const signed=Math.min(...prev.contacts.filter(c=>c.id===id).map(c=>c.signed))
            assert.ok(signed>=-.002&&signed<=(id===selected?0:.002))
          }
        }else assert.deepEqual([pair.a,pair.b].sort(),feet)
        assert.ok(prev.margin<0&&c.tuck===1)
        const load=id=>prev.reactions.filter(p=>p.id===id).reduce((n,r)=>n+r.ns,0)
        assert.ok(feet.every(id=>load(id)>0))
        // Same articulated state, no actuator side effects. A virtual
        // plane or a sensor-only hit cannot supply a valid release.
        const rank=(frame,port)=>chooseRelease(frame,members.filter(p=>p.pad),members,port,9.81,1,true)
        const noGround={sampleFootprint:()=>null}
        assert.equal(rank(prev,noGround),null)
        assert.equal(rank({...prev,reactions:[]},null),null)
        const slick=prev.reactions.map(r=>({...r,patch:r.patch&&{...r.patch,friction:0}}))
        assert.equal(rank({...prev,reactions:slick},null),null)
        const other=feet.find(id=>id!==selected)
        assert.ok(load(selected)<load(other))
      }
      if(c.lead)assert.equal(c.lead,selected)
      if(c.stage==='extend'&&!extend){
        extend=j
        for(const {bones} of recipe.supports){
          assert.ok(prev.contacts.some(p=>p.id===bones[2]&&p.pad&&p.signed<=.002))
          assert.ok(prev.reactions.some(r=>r.id===bones[2]&&r.ns>0))
        }
      }
      if(f.state==='controlled'){
        assert.ok(f.margin>=-.02&&f.tilt<.18&&f.velocity.length()<.16&&f.spin<2.5)
        controlled=j
        break
      }
    }
    assert.equal(inputs.filter(k=>k==='impact').length,1)
    assert.ok(inputs.includes('rise-trunk')&&inputs.includes('rise-root'))
    assert.equal(loaded,correction)
    return {start,peak,maxGap,decision,steps,extend,controlled,selected}
  }finally{
    lease?.dispose()
    assert.equal(physics.articulatedCount+physics.articulatedJoints,0)
    physics.dispose()
    rig.skeleton.dispose()
  }
}

test('a seated load transfer clears a bilateral sole jam without moving the rig',()=>{
  const a=run(false),b=run(true)
  assert.equal(a.start,256)
  assert.equal(a.decision,undefined)
  assert.equal(a.controlled,undefined)
  assert.ok(Math.abs(a.peak-.007411166)<1e-7)
  assert.equal(b.decision,412)
  assert.deepEqual(b.steps.slice(0,-1),a.steps.slice(0,b.steps.length-1))
  assert.ok(b.extend>b.decision&&b.controlled>b.extend&&b.controlled-b.start<480)
  assert.ok(b.maxGap<=a.maxGap&&b.peak<=.004)
})

test('B keeps the less loaded shoe even for the known oblique failure',()=>{
  const r=run(true,15)
  assert.equal(r.selected,'foot_l')
  assert.equal(r.controlled,undefined)
})

test('a loaded shin jam must wait for the trapped shoe to unload without digging into the floor',()=>{
  const left=run(true,0,replication[27])
  assert.deepEqual([left.selected,left.decision,left.controlled],['foot_l',465,692])
  assert.ok(left.peak<=.006470)
  const mirrored=run(true,0,replication[26])
  assert.equal(mirrored.decision,undefined)
  assert.ok(mirrored.peak<=.004646)
  const deep=run(true,0,validation[22])
  assert.equal(deep.decision,undefined)
  assert.ok(deep.peak<=.007361)
})
