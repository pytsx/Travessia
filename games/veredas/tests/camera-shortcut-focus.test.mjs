// Run the actual installed keyboard listener in isolation. The native
// build-camera-browser journey separately verifies full game camera/HUD.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import test from 'node:test'
import {browserShortcut} from '@travessia/engine'

const source=readFileSync(new URL('../src/ui.js',import.meta.url),'utf8')
const start=source.indexOf("  addEventListener('keydown',e=>{")
const end=source.indexOf("\n  if(typeof __WATER_PREVIEW__",start)
assert(start>=0&&end>start,'resident Veredas keyboard listener')
const listener=source.slice(start,end)

function input({target='BODY',repeat=false,ctrlKey=false,metaKey=false,altKey=false,pack=false,building=false,code='KeyV'}={}){
  let handler,shoulders=0
  const keys=new Set(),packElement={hidden:!pack}
  runInNewContext(listener,{
    browserShortcut,
    addEventListener:(name,fn)=>{assert.equal(name,'keydown');handler=fn},
    view:{shoulder:()=>shoulders++},keys,builder:{current:building},
    $:id=>{assert.equal(id,'pack');return packElement},
  })
  handler({code,key:'v',target:{tagName:target},repeat,ctrlKey,metaKey,altKey})
  return {shoulders,keys:[...keys]}
}
test('V normal toggles camera exactly once',()=>{
  assert.deepEqual(input(),{shoulders:1,keys:['KeyV']})
  assert.deepEqual(input({repeat:true}),{shoulders:0,keys:[]})
})
test('V focused on the editable seed field cannot toggle the camera',()=>{
  assert.deepEqual(input({target:'INPUT'}),{shoulders:0,keys:[]})
  for(const modifier of ['ctrlKey','metaKey','altKey'])
    assert.deepEqual(input({target:'INPUT',[modifier]:true}),{shoulders:0,keys:[]})
})
test('Ctrl/Cmd/Alt V in the world cannot toggle the camera',()=>{
  for(const modifier of ['ctrlKey','metaKey','altKey'])
    assert.deepEqual(input({[modifier]:true}),{shoulders:0,keys:[]})
})
test('Inventory and construction retain their existing camera input isolation',()=>{
  assert.deepEqual(input({pack:true}),{shoulders:0,keys:[]})
  assert.deepEqual(input({building:true}),{shoulders:0,keys:['KeyV']})
})
