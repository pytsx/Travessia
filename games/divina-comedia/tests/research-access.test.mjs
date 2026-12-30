import test from 'node:test'
import assert from 'node:assert/strict'
import {researchAccess} from '../src/research-access.js'
import {spawnSync} from 'node:child_process'
const keys=['dizimo-body','heightfield-impact','brasa-impact','materialPlayground','voxelStreamed','voxelSelvaBlend','voxelSelvaFar','voxelSelvaStreamedNatural','voxelSelvaNatural','voxelSelvaFine','voxelSelva','voxelWorld']
const query='?'+keys.map(k=>k+'=1').join('&')+'&profile=1&fps=1'
test('release denies every research ingress and dedicated/test build retains exact query contract',()=>{
 const release=researchAccess(query)
 assert.equal(release.enabled,false)
 for(const k of keys)assert.equal(release.requested(k),false,k)
 for(const options of [{testing:true},{preview:true}]){
  const enabled=researchAccess(query,options)
  assert.equal(enabled.enabled,true)
  for(const k of keys)assert.equal(enabled.requested(k),true,k)
  for(const k of ['profile','fps','anything'])assert.equal(enabled.requested(k),false,k)
  assert.equal(researchAccess('?brasa-impact=0',options).requested('brasa-impact'),false)
 }
})
test('research build cannot overwrite ordinary release or combine with another dedicated artifact',()=>{
 for(const args of [['--research-preview','--dizimo-preview','divina-comedia'],['--research-preview','--voxel-selva-preview','divina-comedia'],['--research-preview','titanic'],['--research-preview']]){
  const result=spawnSync(process.execPath,['tools/build.mjs',...args],{encoding:'utf8'})
  assert.equal(result.status,1,args.join(' '))
  assert.match(result.stderr,/Use uma única prévia dedicada|requer divina-comedia/)
 }
})
