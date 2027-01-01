import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {browserShortcut,consumeFixedStep,fixedStep} from '@travessia/engine'
import {gameSpec} from '../game.js'
import {farm} from '../src/farming.js'

const source=path=>readFileSync(new URL(path,import.meta.url),'utf8').replace(/\r\n/g,'\n')
const uiSource=source('../src/ui.js')
const at=uiSource.indexOf("  addEventListener('keydown',e=>{"),end=uiSource.indexOf("\n  if(typeof __WATER_PREVIEW__",at)
assert.ok(at>=0&&end>at)
const listener=uiSource.slice(at,end)
const mainSource=source('../src/main.js')
const frameAt=mainSource.indexOf('    const x=held('),frameEnd=mainSource.indexOf('      }else {',frameAt)
assert.ok(frameAt>=0&&frameEnd>frameAt)
// Execute the exact builder branch using the native world's step and the
// actual game manifest. Browser event/DOM ports below isolate the real
// installed listener; they are not a browser trusted-input proof.
const frame=new Function('held','gameSpec','fixedStep','ui','view','consumeFixedStep','pending','work','pickup','world',
  mainSource.slice(frameAt,frameEnd)+'\n}} return editor')
function harness({building=true,pack=false}={}){
  const keys=new Set(),calls=[],nodes=new Map(),editor={flat:true,panX:0,panZ:0}
  const builder={current:building?editor:null,toggle:()=>calls.push('toggle')}
  const $=id=>{
    if(!nodes.has(id))nodes.set(id,{hidden:id==='pack'?!pack:true,click:()=>calls.push(id)})
    return nodes.get(id)
  }
  let handler
  new Function('addEventListener','browserShortcut','keys','builder','$','close','collect','closest','refill','panel','view','tools',
    listener)((type,fn)=>{assert.equal(type,'keydown');handler=fn},browserShortcut,keys,builder,$,
    ()=>calls.push('close'),()=>calls.push('collect'),()=>null,()=>calls.push('refill'),id=>calls.push(id),
    {shoulder:()=>calls.push('shoulder')},[['hand']])
  function press(code,extra={}){
    let prevented=false
    handler({code,key:code==='Digit1'?'1':code,target:{tagName:'BODY',closest:()=>null},repeat:false,
      preventDefault(){prevented=true},...extra})
    return prevented
  }
  return {keys,calls,editor,press}
}
const modifiers=['ctrlKey','metaKey','altKey']
const reserved=['KeyW','KeyA','KeyS','KeyD','KeyR','KeyB','KeyV','KeyI','KeyM','KeyE','Space','Digit1','Escape']

test('reserved browser modifier chords never move, rotate, toggle, use or open game panels in any context',()=>{
  for(const options of [{building:true},{building:false},{building:false,pack:true}]){
    for(const modifier of modifiers){
      const h=harness(options)
      for(const code of reserved){
        assert.equal(h.press(code,{[modifier]:true}),false,modifier+' '+code)
        assert.equal(h.press(code,{[modifier]:true,repeat:true}),false)
      }
      assert.deepEqual([...h.keys],[]);assert.deepEqual(h.calls,[])
    }
  }
  const h=harness()
  for(const code of ['ControlLeft','MetaRight','AltLeft'])assert.equal(h.press(code),false)
  assert.deepEqual([...h.keys],[]);assert.deepEqual(h.calls,[])
})

test('construction still owns explicit Ctrl or Meta undo/redo once, never Alt or held repeats',()=>{
  for(const modifier of ['ctrlKey','metaKey']){
    const h=harness()
    for(const [code,shiftKey] of [['KeyZ',false],['KeyZ',true],['KeyY',false]])
      assert.equal(h.press(code,{[modifier]:true,shiftKey}),true)
    for(const extra of [{repeat:true},{altKey:true}])
      assert.equal(h.press('KeyZ',{[modifier]:true,...extra}),false)
    assert.deepEqual(h.calls,['undo','redo','redo']);assert.deepEqual([...h.keys],[])
  }
  const ordinary=harness({building:false})
  assert.equal(ordinary.press('KeyZ',{ctrlKey:true}),false)
  assert.deepEqual(ordinary.calls,[]);assert.deepEqual([...ordinary.keys],[])
})

test('ordinary construction movement, rotation and builder toggle remain unchanged',()=>{
  const h=harness()
  for(const code of ['KeyW','KeyA','KeyS','KeyD'])h.press(code)
  h.press('KeyR');h.press('KeyB');h.press('KeyR',{repeat:true})
  assert.deepEqual(h.calls,['rotate','toggle'])
  assert.deepEqual([...h.keys],['KeyW','KeyA','KeyS','KeyD','KeyR'])
  const normal=harness({building:false})
  normal.press('KeyB');normal.press('KeyV');normal.press('KeyW')
  assert.deepEqual(normal.calls,['toggle','shoulder'])
  assert.deepEqual([...normal.keys],['KeyV','KeyW'])
})

test('the actual native builder frame stays neutral under chords but ordinary W still pans without walking the player',async()=>{
  const game=await farm()
  try{
    await game.settle()
    const h=harness(),before=game.world.snapshot().player
    const tick=game.world.data.tick
    h.press('KeyW',{ctrlKey:true});h.press('KeyA',{altKey:true})
    h.press('KeyR',{ctrlKey:true});h.press('KeyB',{metaKey:true})
    const run=()=>frame(id=>Number(h.keys.has(id)),gameSpec,fixedStep,{editor:h.editor},null,
      consumeFixedStep,fixedStep,null,{cancel(){}},game.world)
    assert.deepEqual(h.calls,[])
    const neutral=run();assert.deepEqual(neutral,{flat:true,panX:0,panZ:0})
    assert.equal(game.world.data.tick,tick+1)
    assert.equal(game.world.player.x,before.x);assert.equal(game.world.player.z,before.z)
    h.press('KeyW')
    const moved=run();assert.equal(moved.panX,0);assert.ok(moved.panZ<0)
    assert.equal(game.world.data.tick,tick+2)
    assert.equal(game.world.player.x,before.x);assert.equal(game.world.player.z,before.z)
  }finally{game.world.dispose()}
})
