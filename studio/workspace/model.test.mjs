import test from 'node:test'
import assert from 'node:assert/strict'
import {project, matches, preferences} from './model.js'

test('preserva a identidade do host, mesmo com títulos iguais ou desconhecidos',()=>{
  const options=[{value:'',label:'Nenhum objeto'},{value:'3',label:'Bloco #3'},
    {value:'5',label:'Bloco #5'},{value:'7',label:'Árvore · Small #7'},{value:'9',label:'Outro #9'}]
  const before=structuredClone(options)
  const rows=project(options,{block:'Bloco'},[{label:'Árvore · Small',value:'tree'}])
  assert.deepEqual(rows.map(e=>[e.id,e.type]),[['3','block'],['5','block'],['7','tree'],['9','unknown']])
  assert.deepEqual(options,before)
})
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
