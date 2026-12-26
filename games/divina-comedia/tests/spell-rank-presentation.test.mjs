import test from 'node:test'
import assert from 'node:assert/strict'
import {build} from 'esbuild'
import {spellPresentation,spellPresentations,spellInteraction} from '../src/spell-presentation.js'
import {spellState} from '../src/spell-state.js'
import {rankPreviewActor} from '../src/rank-vignette.js'

test('rank I is exactly the approved object and unsupported ranks preserve fallback',()=>{
  for(const kind of ['fire','ice','pull']){
    assert.equal(spellPresentation(kind),spellPresentations[kind])
    assert.equal(spellPresentation(kind,1,'hold'),spellPresentations[kind])
    assert.equal(spellPresentation(kind,99),spellPresentations[kind])
    assert.equal(spellPresentation(kind,'2'),spellPresentations[kind])
  }
  for(const [kind,rank] of [['fire',2],['fire',3],['ice',2]]){
    const profile=spellPresentation(kind,rank)
    assert.notEqual(profile,spellPresentation(kind))
    assert.equal(spellInteraction(kind,rank,'hold'),profile)
    assert.deepEqual(profile.markers,spellPresentation(kind).markers)
    assert.deepEqual(profile.activeHands,['r','l'])
    assert.ok(Object.isFrozen(profile.phases))
  }
  assert.equal(spellPresentation('constructor',2),undefined)
  assert.equal(spellInteraction('sword',2),undefined)
  assert.equal(spellInteraction('heal',2),spellInteraction('heal'))
  assert.equal(spellPresentation('ice',3),spellPresentation('ice',2))
  // The active rank-I projectile/cast may promote the actor while its visual
  // phase remains rank I. New charge and the cutscene both select rank II.
  const p={equipped:'fire',equippedRank:2,cast:1,castAbility:'fire',castRank:1,castVariant:'tap'}
  assert.equal(spellInteraction(...spellState(p)),spellPresentation('fire',1))
  assert.equal(spellInteraction(...spellState({...p,charge:1})),spellPresentation('fire',2,'hold'))
  const preview=rankPreviewActor(p,{id:'fire',to:2,gesturing:true,gesture:.3,lift:.62})
  assert.equal(spellInteraction(...spellState(preview)),spellPresentation('fire',2))
})

test('rank shapes differ in actual male/female native palm positions without stretching limbs',async()=>{
  const {outputFiles:[out]}=await build({stdin:{resolveDir:process.cwd(),contents:`
    import * as T from 'three'
    import {actors,humanRig,humanMotion} from './engine/src/humans.js'
    import {handInteractionSampler} from './engine/src/spell-hands.js'
    import {palmOffset} from './engine/src/upper-body.js'
    import {spellPresentation} from './games/divina-comedia/src/spell-presentation.js'
    const data=await actors(),rows=[]
    for(const source of [data.man,data.woman]){
      const rig=humanRig(new T.Group(),source),motion=humanMotion(rig,data.clips,{keys:['idle']})
      const sampler=handInteractionSampler(rig.bones,data.clips)
      const reset=()=>{motion.sample({idle:1},0,null);rig.root.updateWorldMatrix(true,true)}
      const lengths=()=>['r','l'].flatMap(s=>{
        const p=['upperarm_','lowerarm_','hand_'].map(n=>rig.bones[n+s].getWorldPosition(new T.Vector3()))
        return [p[0].distanceTo(p[1]),p[1].distanceTo(p[2])]
      })
      reset();const baseLength=lengths(),base=Object.values(rig.bones).map(b=>[...b.position.toArray(),...b.scale.toArray()])
      const sample=(kind,rank,input)=>{
        reset();const profile=spellPresentation(kind,rank)
        sampler({magic:true,handInteraction:profile,...input})
        rig.root.updateWorldMatrix(true,true)
        return {palms:['r','l'].map(s=>palmOffset(s).applyMatrix4(rig.bones['hand_'+s].matrixWorld).toArray()),
          fingers:Object.entries(rig.bones).filter(([name])=>/^(index|middle|ring|pinky|thumb)_0[123]_[lr]$/.test(name)).map(([name,b])=>[name,b.quaternion.toArray()]),
          lengthError:Math.max(...lengths().map((x,i)=>Math.abs(x-baseLength[i]))),
          noStretch:Object.values(rig.bones).every((b,i)=>[...b.position.toArray(),...b.scale.toArray()].every((x,j)=>Math.abs(x-base[i][j])<1e-8))}
      }
      for(const [kind,ranks] of [['fire',[1,2,3]],['ice',[1,2]]]){
        const prep=ranks.map(r=>sample(kind,r,{charge:1}))
        const release=ranks.map(r=>sample(kind,r,{casting:true,castPhase:kind==='fire'?.19:.52}))
        const delta=(a,b)=>Math.max(...a.palms.map((p,i)=>new T.Vector3(...p).distanceTo(new T.Vector3(...b.palms[i]))))
        for(let i=0;i<ranks.length;i++)for(let j=i+1;j<ranks.length;j++){
          const fingerDelta=Math.max(...prep[i].fingers.map(([name,q],k)=>new T.Quaternion(...q).angleTo(new T.Quaternion(...prep[j].fingers[k][1]))))
          rows.push({kind,pair:[ranks[i],ranks[j]],prep:delta(prep[i],prep[j]),release:delta(release[i],release[j]),fingerDelta})
        }
        if([...prep,...release].some(s=>!s.noStretch||s.lengthError>.0001))throw new Error('Native limb stretched')
      }
    }
    export {rows}
  `},loader:{'.gz':'binary','.webp':'empty'},bundle:true,write:false,platform:'node',format:'esm'})
  const {rows}=await import('data:text/javascript;base64,'+Buffer.from(out.contents).toString('base64'))
  assert.equal(rows.length,8)
  for(const row of rows)assert.ok(row.prep>.065&&row.release>.060&&row.fingerDelta>.025,JSON.stringify(row))
})
