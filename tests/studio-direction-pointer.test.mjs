import test from 'node:test'
import assert from 'node:assert/strict'
import {contextPointerPress} from '../studio/workspace/direction.js'

const event=(pointerId,button=2,x=10,y=10)=>({pointerId,button,clientX:x,clientY:y})
test('a abertura contextual preserva o ponteiro dono apesar de outro dispositivo',()=>{
  const gesture=contextPointerPress()
  gesture.start(event(1),true)
  gesture.start(event(2,0),true)
  gesture.move(event(2,0,90,90))
  gesture.cancel(event(2))
  assert.equal(gesture.release(event(2,0),true),false)
  assert.equal(gesture.release(event(1),true),true)
  assert.equal(gesture.release(event(1),true),false)
})
test('arraste, cancelamento, perda de captura ou saída pelo dono invalidam intenção',()=>{
  for(const stop of [g=>g.move(event(1,2,15)),g=>g.cancel(event(1)),g=>g.reset()]){
    const g=contextPointerPress();g.start(event(1),true)
    stop(g);assert.equal(g.release(event(1),true),false)
  }
})
test('cliques válidos, bloqueados e botões diferentes continuam distintos',()=>{
  const g=contextPointerPress()
  g.start(event(1),true);assert.equal(g.release(event(1,2,14),true),true)
  g.start(event(1),false);assert.equal(g.release(event(1),true),false)
  g.start(event(1),true);assert.equal(g.release(event(1),false),false)
  g.start(event(1,0),true);assert.equal(g.release(event(1,0),true),false)
  g.start(event(1),true);assert.equal(g.release(event(1,0),true),false)
})
