import test from 'node:test'
import assert from 'node:assert/strict'
import {build} from 'esbuild'
import {mkdtempSync,rmSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {join} from 'node:path'
import * as T from '@travessia/engine/three'
import {strictBladeContacts} from '@travessia/engine'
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
  // Evidence of the balance tradeoff. The strict path is an optional
  // engine primitive, NOT the enabled player strike rule.
  console.log('World blade measured:',{activeTipReach:Number(max.toFixed(3)),authoredEnvelope:gameSpec.strike.reach,strict:[...hit]})
})
