// Node replay and instrumented test builds only. B is the unmodified engine.
import assert from 'node:assert/strict'
const alternatives={
  C:'lead=a.normal>b.normal?a:b',
  D:"lead=a.s.id==='foot_l'?a:b",
  E:"lead=a.s.id==='foot_r'?a:b",
  F:'lead=chooseRelease(f,groups.sole,parts,surfaces,gravity,scale,split,probe)'
}
export function replayPolicy(src,mode,module){
  const key='lead=a.normal<b.normal?a:b'
  assert.equal(src.split(key).length,2)
  if(!alternatives[mode])return src
  const header=mode==='F'?`import {chooseRelease} from '${module}'\n`:''
  const pick=mode==='F'&&src.includes('const pinned=pair(')&&process.env.SHANK==='distal'
    ?alternatives.F.slice(0,-1)+',pinned)':alternatives[mode]
  return header+src.replace(key,pick)
}
