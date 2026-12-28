import test from 'node:test'
import assert from 'node:assert/strict'
import {defineSessionMenu,createSessionMenu} from '../engine/src/session-menu.js'
const action=(id,capability=id,primary=false)=>({id,label:id,capability,primary})
const spec=(actions=[action('start','play',true)])=>({version:1,id:'home',title:'Travessia',subtitle:'Aventura',actions})
test('validated menu is immutable, ordered and accepts only bounded literal labels',()=>{
  const src=spec([action('start','play',true),action('help')])
  src.title='<b>Literal</b>'
  const out=defineSessionMenu(src)
  src.actions[0].label='changed'
  assert.equal(out.title,'<b>Literal</b>');assert.equal(out.actions[0].label,'start')
  assert.ok(Object.isFrozen(out)&&Object.isFrozen(out.actions)&&Object.isFrozen(out.actions[0]))
  for(const invalid of [{...spec(),title:' '},{...spec(),subtitle:'x'.repeat(321)}, {...spec(),script:'alert(1)'},spec([action('x'),action('x')]),spec([action('x','play',true),action('y','help',true)]),spec([{...action('bad'),label:'a\nb'}]),spec([{...action('__bad')}]),spec(Array.from({length:13},(_,i)=>action('x'+i)))])
    assert.throws(()=>defineSessionMenu(invalid))
})
test('missing capability is rejected before changing active view or invoking the host',()=>{
  let calls=0;const menu=createSessionMenu({play:()=>calls++})
  const view=menu.present(spec())
  assert.throws(()=>menu.present(spec([action('start','play',true),action('missing')])),/Unavailable/)
  assert.equal(calls,0);assert.equal(view.actions[0].activate(),true);assert.equal(calls,1)
})
test('dispatch uses only trusted host registry, rejects stale callbacks and reentrancy',()=>{
  let calls=0,other=0,initial,session
  session=createSessionMenu({play:event=>{
    calls++;assert.equal(event.type,'click');assert.equal(initial.actions[0].activate(event),false)
    assert.equal(initial.actions[1].activate(),false)
  },help:()=>other++})
  initial=session.present(spec([action('start','play',true),action('help')]))
  assert.equal(initial.actions[0].activate({type:'click'}),true)
  assert.equal(calls,1);assert.equal(other,0)
  const next=session.present({...spec([action('help')]),id:'pause'})
  assert.equal(initial.actions[0].activate({type:'click'}),false)
  assert.equal(next.actions[0].activate(),true);assert.equal(other,1)
  session.clear();assert.equal(next.actions[0].activate(),false)
})
test('callback failures release guard; capability source mutation cannot alter dispatch',()=>{
  let calls=0
  const capabilities={play:()=>{calls++;if(calls===1)throw Error('host error')}}
  const menu=createSessionMenu(capabilities);capabilities.play=()=>assert.fail()
  const next=menu.present(spec())
  assert.throws(()=>next.actions[0].activate(),/host error/)
  assert.equal(next.actions[0].activate(),true);assert.equal(calls,2)
})
