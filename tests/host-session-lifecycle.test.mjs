import test from 'node:test'
import assert from 'node:assert/strict'
import {createHostSessionLifecycle} from '../engine/src/host-session-lifecycle.js'
import {createSessionMenu} from '../engine/src/session-menu.js'
const ok=()=>true
function fixture(initial='idle',steps=['neutral','commit','audio','present','focus']){
  let phase=initial
  const calls=[]
  const capabilities=Object.fromEntries(['prepare','neutral','release','commit','activate','audio','present','focus','finish'].map(id=>[id,t=>{
    calls.push([id,t.action,t.context])
    if(id==='commit')phase=t.to
  }]))
  const transitions=Object.fromEntries(['start','pause','resume','restart','exit'].map(action=>[action,{steps:[...steps],allow:ok}]))
  return {calls,capabilities,transitions,readPhase:()=>phase,setPhase:value=>phase=value}
}
test('host owns authoritative phase; ordered game-specific callbacks remain trusted and separate',()=>{
  const f=fixture('idle',['prepare','neutral','present','commit','activate','focus','audio'])
  const session=createHostSessionLifecycle(f)
  const context={fresh:true}
  assert.deepEqual(session.dispatch('start',context),{accepted:true,reason:null,from:'idle',to:'active'})
  assert.deepEqual(f.calls.map(c=>c[0]),f.transitions.start.steps)
  assert.ok(f.calls.every(c=>c[2]===context))
  assert.equal(f.readPhase(),'active')
  assert.equal(session.dispatch('pause').accepted,true)
  assert.equal(session.dispatch('resume').accepted,true)
  f.setPhase('ended') // terminal status belongs exclusively to the game
  assert.equal(session.dispatch('restart').accepted,true)
  assert.equal(session.dispatch('exit').accepted,true)
  assert.equal(f.readPhase(),'idle')
})
test('illegal source, missing action, denied or changed guard never dispatch effects',()=>{
  const f=fixture('active')
  f.transitions.pause.allow=()=>false
  f.transitions.exit.allow=()=>{f.setPhase('unavailable');return true}
  delete f.transitions.restart
  const session=createHostSessionLifecycle(f)
  assert.equal(session.dispatch('start').reason,'phase')
  assert.equal(session.dispatch('resume').reason,'phase')
  assert.equal(session.dispatch('restart').reason,'unsupported')
  assert.equal(session.dispatch('pause').reason,'denied')
  assert.equal(session.dispatch('exit').reason,'changed')
  assert.deepEqual(f.calls,[])
})
test('invalid plans fail atomically, copied plans cannot be mutated, commit required once',()=>{
  const f=fixture()
  for(const steps of [['unknown','commit'],['audio'],['commit','commit'],[],['commit',undefined]]){
    assert.throws(()=>createHostSessionLifecycle({...f,transitions:{start:{steps,allow:ok}}}),/session/)
  }
  assert.throws(()=>createHostSessionLifecycle({...f,transitions:{magic:{steps:['commit'],allow:ok}}}),/transition/)
  assert.deepEqual(f.calls,[])
  const session=createHostSessionLifecycle(f)
  f.transitions.start.steps.splice(0,1)
  f.capabilities.neutral=()=>assert.fail()
  assert.equal(session.dispatch('start').accepted,true)
  assert.equal(f.calls[0][0],'neutral')
})
test('guard, reader, and effects reject reentrancy; exceptions release guard without fake rollback',()=>{
  const f=fixture()
  let session,attempts=0
  const readPhase=()=>{if(session)assert.equal(session.dispatch('exit').reason,'busy');return f.readPhase()}
  f.transitions.start.allow=()=>{assert.equal(session.dispatch('pause').reason,'busy');return true}
  f.capabilities.audio=()=>{assert.equal(session.dispatch('exit').reason,'busy');if(++attempts===1)throw Error('audio failure')}
  session=createHostSessionLifecycle({...f,readPhase})
  assert.throws(()=>session.dispatch('start'),/audio failure/)
  assert.equal(f.readPhase(),'active') // commit already happened; no rollback claim
  assert.equal(session.dispatch('start').reason,'phase')
  assert.equal(session.dispatch('pause').accepted,true)
})
test('invalid asynchronous contracts and absent host commit are surfaced, not reported as success',()=>{
  const f=fixture()
  f.transitions.start.allow=()=>Promise.resolve(true)
  assert.throws(()=>createHostSessionLifecycle(f).dispatch('start'),/synchronous/)
  assert.deepEqual(f.calls,[])
  f.transitions.start.allow=ok
  f.capabilities.commit=()=>{}
  assert.throws(()=>createHostSessionLifecycle(f).dispatch('start'),/did not commit/)
  assert.equal(f.readPhase(),'idle')
})
test('existing presentation menu can invoke host lifecycle without a second menu or phase store',()=>{
  const f=fixture()
  const lifecycle=createHostSessionLifecycle(f)
  const menu=createSessionMenu({start:e=>lifecycle.dispatch('start',e)})
  const view=menu.present({version:1,id:'home',title:'Jogo',subtitle:'',actions:[{id:'start',label:'Jogar',capability:'start',primary:true}]})
  const event={type:'click'}
  assert.equal(view.actions[0].activate(event),true)
  assert.equal(f.readPhase(),'active')
  const count=f.calls.length
  // Menu continues to report dispatch, while lifecycle rejects duplicate start.
  assert.equal(view.actions[0].activate(event),true)
  assert.equal(f.calls.length,count)
})
