import test from 'node:test'
import assert from 'node:assert/strict'
import {build} from 'esbuild'
import {mkdtempSync,rmSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {join} from 'node:path'
import * as T from '@travessia/engine/three'
import {strictBladeContacts} from '@travessia/engine'
import {sweptToolContacts,cylinderToolQuery} from '@travessia/engine/tool-sweep'
import {gameSpec} from '../game.js'

test('original mounted world blade calibrates contact window; literal strict sample differs from gameplay reach',async()=>{
  const tmp=mkdtempSync('.strike-rig-')
  let r
  try{
    const output=join(tmp,'runtime.mjs')
    await build({stdin:{contents:"export {actors} from './games/divina-comedia/src/corpo.js';export {Art} from './games/divina-comedia/src/arte.js';export {model} from './games/divina-comedia/src/personagens.js'",resolveDir:process.cwd()},
      loader:{'.webp':'empty','.gz':'binary'},external:['three','three/*'],bundle:true,format:'esm',outfile:output})
    r=await import(pathToFileURL(output))
  }finally{rmSync(tmp,{recursive:true,force:true})}
  const data=await r.actors(),tex=new T.Texture()
  const art=new r.Art({sky:tex,actors:data,armor:Array(4).fill(tex),tiles:[tex,tex],light:tex})
  const m={kind:'player',x:0,z:0,hp:100,face:0,moving:0,wind:0,swing:0,pitch:0,yaw:0,equipped:'sword',
    swingDuration:gameSpec.strike.duration,grounded:true,cycle:0,hurt:0,stun:0}
  const scene=new T.Group(),run=r.model(scene,art,m,{height:()=>0,i:0})
  let t=0
  for(let j=0;j<60;j++){t+=1/60;run(t,false,false,true)}
  const sword=scene.getObjectByName('Espada do peregrino')
  assert.ok(sword)
  const samples=[]
  for(let j=0;j<=24;j++){
    const phase=j/24;m.swing=(1-phase)*m.swingDuration
    t+=m.swingDuration/24;run(t,false,false,true);scene.updateMatrixWorld(true)
    const base=sword.localToWorld(new T.Vector3(0,.02,0))
    const tip=sword.localToWorld(new T.Vector3(0,1.07,0))
    samples.push({base,tip,phase})
  }
  for(const [phase,heading] of gameSpec.strike.curve){
    const sample=samples.find(p=>p.phase===phase)
    assert.ok(Math.abs(Math.atan2(sample.tip.x,-sample.tip.z)-heading)<.002,'calibration must follow actual world rig')
  }
  const active=samples.filter(p=>p.phase>=gameSpec.strike.curve[0][0]&&p.phase<=gameSpec.strike.curve.at(-1)[0])
  const max=Math.max(...active.map(p=>Math.hypot(p.tip.x,p.tip.z)))
  assert.ok(max>1.45&&max<1.55)
  assert.equal(gameSpec.strike.reach,2.85)
  const tall={name:'standing',x:.2,z:-1.2,r:.2,min:0,max:2.2},
    low={name:'low',x:.2,z:-1.2,r:.43,min:0,max:1.15},
    far={name:'far',x:0,z:-2.5,r:.43,min:0,max:2.2}
  const hit=new Set()
  for(let i=1;i<active.length;i++)for(const h of strictBladeContacts(active[i-1],active[i],[tall,low,far],{slab:p=>p}))hit.add(h.body.name)
  assert.deepEqual([...hit],['standing'])
  // Native Rapier query against the same world blade samples and cylinder
  // hurtboxes. The required scale calculation holds the existing hand/hilt
  // position fixed and extends ONLY the blade axis (diagnostic, not an edit).
  // The low and standing targets deliberately occupy the same coordinates.
  // Test each independently, so a first-hit query cannot mask the lower one.
  const edge={name:'authored-edge',x:0,z:-3.27,r:.43,min:0,max:2.2}
  const nativeHits=(poses,targets=[tall,low,far])=>targets.filter(target=>{
    const query=cylinderToolQuery([{...target,id:target.name}])
    return poses.slice(1).some((p,i)=>sweptToolContacts(poses[i],p,query,{radius:.04}).contacts.length)
  }).map(t=>t.name)
  assert.deepEqual(nativeHits(active),['standing'])
  const extendedScale=Math.min(...active.map(({base,tip})=>{
    const dx=tip.x-base.x,dz=tip.z-base.z,a=dx*dx+dz*dz,b=2*(base.x*dx+base.z*dz)
    const c=base.x*base.x+base.z*base.z-gameSpec.strike.reach**2
    return (-b+Math.sqrt(b*b-4*a*c))/(2*a)
  }))
  const extended=active.map(p=>({...p,tip:p.base.clone().addScaledVector(p.tip.clone().sub(p.base),extendedScale)}))
  const extendedReach=Math.max(...extended.map(p=>Math.hypot(p.tip.x,p.tip.z)))
  assert.ok(Math.abs(extendedReach-gameSpec.strike.reach)<1e-8)
  const extendedHits=nativeHits(extended)
  const heights=poses=>[Math.min(...poses.map(p=>p.tip.y)),Math.max(...poses.map(p=>p.tip.y))]
  // Illustrative only: preserve the hilt and world azimuth, vary the
  // tool's overall length and physical pitch. This is not an animation
  // edit, merely a native geometry feasibility measurement.
  const alternatives=[],fullReachAlternatives=[]
  for(const pitchDegrees of [-30,-20,-15,-10,0]){
    const pitch=pitchDegrees*Math.PI/180
    for(const scale of [1,1.5,2,2.5,extendedScale,3,3.5]){
      const poses=active.map(p=>{
        const d=p.tip.clone().sub(p.base),horizontal=Math.hypot(d.x,d.z),length=d.length()*scale
        const tip=p.base.clone().add(new T.Vector3(d.x/horizontal*Math.cos(pitch)*length,Math.sin(pitch)*length,d.z/horizontal*Math.cos(pitch)*length))
        return {...p,tip}
      })
      const hits=nativeHits(poses)
      const reach=Math.max(...poses.map(p=>Math.hypot(p.tip.x,p.tip.z)))
      if(hits.length===3&&!alternatives.some(a=>a.pitchDegrees===pitchDegrees))alternatives.push({pitchDegrees,scale,reach,height:heights(poses)})
      if(hits.length===3&&reach>=gameSpec.strike.reach&&nativeHits(poses,[edge]).length){fullReachAlternatives.push({pitchDegrees,scale,reach,height:heights(poses)});break}
    }
  }
  console.log('Native literal blade tradeoff',{hiltFixedMultiplier:extendedScale,actualReach:max,
    originalHeight:heights(active),extendedHeight:heights(extended),extendedReach,
    originalHits:nativeHits(active),extendedHits,illustrativeAllTargets:alternatives,fullReachAlternatives})
  assert.ok(extendedScale>1.5&&extendedScale<4)
  // Evidence of the balance tradeoff. The strict path is an optional
  // engine primitive, NOT the enabled player strike rule.
  console.log('World blade measured:',{activeTipReach:Number(max.toFixed(3)),authoredEnvelope:gameSpec.strike.reach,strict:[...hit]})
})
