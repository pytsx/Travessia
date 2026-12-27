import test from 'node:test'
import assert from 'node:assert/strict'
import {matches, preferences} from './model.js'

test('busca inclui acentos, termos em ordem livre, tipo e id',()=>{
  assert.ok(matches(' #78 ARVore ', 'Árvore · Small', '#78'))
  assert.equal(matches('árvore #71','Árvore',' #78'),false)
  assert.ok(matches('','Objetos'))
})
test('preferências corrompidas não contaminam o projeto nem quebram a área de trabalho',()=>{
  const defaults=preferences()
  assert.deepEqual(preferences(null),defaults)
  const input={left:9000,right:NaN,bottom:-13,leftHidden:'true',favorites:['actor','actor',null],entities:[{}]}
  assert.deepEqual(preferences(input),{...defaults,left:390,bottom:142,favorites:['actor']})
  assert.equal(input.favorites.length,3)
})
