import test from 'node:test'
import assert from 'node:assert/strict'
import {changeWorldField,hourLabel,sunPosition} from './world-canvas.js'

test('horas do dia: escala sem arredondamento para fora do intervalo, ciclo coerente',()=>{
  assert.equal(hourLabel(0),'00:00')
  assert.equal(hourLabel(6.5),'06:30')
  assert.equal(hourLabel(23.9),'23:54')
  assert.deepEqual(sunPosition(6),[7,48])
  assert.ok(sunPosition(12)[1]<sunPosition(0)[1])
})
test('controle visual usa apenas handler nativo e não gera edição sem alteração',async()=>{
  let called=0
  const field={matches:()=>false,type:'number',value:'10',validity:{valid:true},onchange:async()=>{called++}}
  assert.equal(await changeWorldField(field,15.5),true)
  assert.equal(field.value,'15.5')
  assert.equal(called,1)
  assert.equal(await changeWorldField(field,15.5),false)
  assert.equal(called,1)
  field.matches=()=>true
  assert.equal(await changeWorldField(field,18),false)
  assert.equal(field.value,'15.5')
})
test('seletores não aplicam opções ausentes ou desabilitadas',async()=>{
  let called=0
  const field={matches:()=>false,tagName:'SELECT',value:'clear',validity:{valid:true},
    options:[{value:'clear'},{value:'rain'},{value:'storm',disabled:true}],onchange:async()=>{called++}}
  assert.equal(await changeWorldField(field,'tempest'),false)
  assert.equal(await changeWorldField(field,'storm'),false)
  assert.equal(await changeWorldField(field,'rain'),true)
  assert.equal(called,1)
})
