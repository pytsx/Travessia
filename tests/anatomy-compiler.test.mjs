import {build} from 'esbuild'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {verify,verifyProfile} from '../tools/anatomy/verify.mjs'
import profile from '../engine/src/shoulder-v1.json' with {type:'json'}
import evidence from '../docs/anatomy/evidence.json' with {type:'json'}

test('reviewed release verifies without the archive and rejects edited bytes',()=>{
  assert.ok(verify().bytes<2048)
  for(const path of ['manifest.json','evidence.json','shoulder-v1.json']){
    assert.throws(()=>verify(name=>{
      const bytes=readFileSync(name)
      if(name.endsWith(path))bytes[10]^=1
      return bytes
    }),assert.AssertionError)
  }
})
test('invalid frame, side, correlation, unit, missing or extra fields cannot enter v1',()=>{
  for(const corrupt of [
    p=>p.surface.frame='world',
    p=>p.surface.lt=p.surface.rt,
    p=>p.anthropometry.female.r[2][0]=.99,
    p=>p.anthropometry.male.r[1][0]=p.anthropometry.male.r[0][1]=1,
    p=>p.units='mm',
    p=>delete p.fibers.deltoideus_middle,
    p=>p.individual={}
  ]){
    const p=structuredClone(profile)
    corrupt(p)
    assert.throws(()=>verifyProfile(p,evidence))
  }
})

// Optional end-to-end replay for maintainers with the scientific snapshot.
test('regenerate release from ZIP and directory', {skip:!process.env.ANATOMY_DATASET},()=>{
  execFileSync('python',['-B','tools/anatomy/test_snapshot.py',process.env.ANATOMY_DATASET])
  for(const path of [process.env.ANATOMY_DATASET,process.env.ANATOMY_DIRECTORY].filter(Boolean))
    execFileSync('python',['tools/anatomy/compile.py','--dataset',path,'--check'])
})

test('factory bundle consumes a single compiled profile without evidence files or tools',async()=>{
  const {metafile}=await build({entryPoints:['engine/src/body-factory.js'],bundle:true,
    external:['three'],write:false,metafile:true})
  const inputs=Object.keys(metafile.inputs)
  assert.deepEqual(inputs.filter(p=>/\/(shoulder-v\d+|dataset|coverage|sources|bone_inventory|evidence)\.json$/.test(p)),['engine/src/shoulder-v1.json'])
  assert.ok(inputs.every(p=>p.startsWith('engine/')))
})
