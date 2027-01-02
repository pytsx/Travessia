import test from 'node:test'
import assert from 'node:assert/strict'
import { faberMarkers, faberPhrasing } from '../src/faber-timing.js'

test('Faber uses frame counts, including padding, stress and long pauses',()=>{
  const ids=[1,0,25,0,120,0,14,0,3,0,19,0,35,0,2]
  const frames=[1,4,5,1,1,1,6,3,5,6,4,1,8,2,2]
  const marks=faberMarkers(ids,frames,50*256)
  assert.deepEqual(marks.map(([time,id])=>[Math.round(time*22050/256),id]),
    [[0,'rest'],[5,'MBP'],[11,'AA'],[22,'rest'],[33,'FV'],[38,'U'],[48,'rest']])
  assert.throws(()=>faberMarkers(ids,frames,50*256-1),/PCM/)
  assert.throws(()=>faberMarkers(ids,frames.slice(1),50*256),/incompletas/)
  assert.throws(()=>faberMarkers(ids,frames.with(3,-1),50*256),/inválida/)
})

test('a short bilabial anticipates the next vowel within the previous phone',()=>{
  const marks=faberMarkers([14,0,15,0,27,0,2],[8,2,1,1,6,2,2],22*256)
  assert.deepEqual(marks.map(([,id])=>id),['AA','MBP','O','rest'])
  assert.ok(marks[1][0]>=5*256/22050)
  assert.ok(Math.abs(marks[2][0]-marks[1][0]-.043)<1e-6)
  assert.equal(marks[2][0],12*256/22050)
})

test('pt-BR separates list items and exclamations without splitting normal sentences',()=>{
  assert.equal(faberPhrasing('Mapa, bolo, pipa.'),'Mapa. Bolo. Pipa.')
  assert.equal(faberPhrasing('Cuidado! À sua esquerda!'),'Cuidado. À sua esquerda!')
  assert.equal(faberPhrasing('Lívia, siga o farol.'),'Lívia, siga o farol.')
})
