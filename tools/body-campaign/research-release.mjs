// Node replay and instrumented test builds only. P is the unmodified engine.
import assert from 'node:assert/strict'
const alternatives={
  C:'lead=a.normal>b.normal?a:b',
  D:"lead=a.s.id==='foot_l'?a:b",
  E:"lead=a.s.id==='foot_r'?a:b",
  F:'lead=chooseRelease(f,groups.sole,parts,surfaces,gravity,scale,split,probe)'
}
export function replayPolicy(src,mode,module){
  const key='if(ready&&(solesJam||shinJam))lead=light'
  assert.equal(src.split(key).length,2)
  if(mode==='P')return src
  const header=mode==='F'?`import {chooseRelease} from '${module}'\n`:''
  const study=mode==='F'&&process.env.SHANK
  const value=alternatives[mode]??'lead=light'
  const pick=study==='distal'?value.slice(0,-1)+',pinned)':value
  return header+src.replace(key,(study?'if(ready&&(solesJam||pinned))':'if(ready&&solesJam)')+pick)
}
