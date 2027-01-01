import test from 'node:test'
import assert from 'node:assert/strict'
import {catalogDragIntent} from '../studio/workspace/content.js'

const state=(revision=1,canEdit=true,playing=false)=>({revision,canEdit,playing})
test('arraste pertence à revisão e não renasce ao voltar do Play',()=>{
 const drag=catalogDragIntent(),tile={}
 assert.equal(drag.start('block',tile,state()),true)
 assert.equal(drag.read(state()).type,'block')
 assert.equal(drag.read(state(2)),undefined)
 assert.equal(drag.end(),true)
 assert.equal(drag.read(state()),undefined)
 assert.equal(drag.start('block',tile,state(2)),true)
 assert.equal(drag.read(state(2,false,true)),undefined)
 assert.equal(drag.end(),true)
 assert.equal(drag.read(state(2)),undefined)
})
test('fim de arraste de outro tile não apaga intenção vigente',()=>{
 const drag=catalogDragIntent(),first={},second={}
 drag.start('block',first,state())
 drag.start('target',second,state())
 assert.equal(drag.end(first),false)
 assert.equal(drag.read(state()).type,'target')
 assert.equal(drag.end(second),true)
 assert.equal(drag.active,false)
})
test('intenção nova sob bloqueio de autoria não é aceita',()=>{
 const drag=catalogDragIntent(),tile={}
 assert.equal(drag.start('block',tile,state(1,false)),false)
 assert.equal(drag.start('block',tile,state(1,true,true)),false)
 assert.equal(drag.active,false)
 assert.equal(drag.start('block',tile,state()),true)
 assert.equal(drag.read(state()).source,tile)
 assert.equal(drag.end(tile),true)
})
