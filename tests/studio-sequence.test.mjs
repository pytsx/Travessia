import test from 'node:test'
import assert from 'node:assert/strict'
import {blank,validate} from '../studio/world.js'
import {bindingTime,sequenceFrame} from '../studio/sequence.js'
test('janela de clipe, câmera, luz e legenda usam o tempo da visita e recusam áudio remoto',()=>{
 const cues=['camera','light','marker'].map(kind=>({kind,at:1,duration:4,strength:75,label:'A entrada'}))
 const d=validate({...blank(),sequence:{version:1,cues}})
 const middle=sequenceFrame(d.sequence,3)
 assert.ok(middle.zoom>1&&middle.light>0)
 assert.equal(middle.caption,'A entrada')
 assert.equal(sequenceFrame(d.sequence,5).zoom,1)
 const link={key:'hands',target:2}
 cues.push({...link,kind:'binding',at:1,duration:2,label:'Olá'})
 assert.equal(bindingTime(d.sequence,link,1.5),.5)
 assert.equal(bindingTime(d.sequence,link,3),null)
 assert.throws(()=>validate(d),/receita vinculada/)
 cues.pop()
 cues.push({kind:'voice',at:0,duration:1,label:'Voz',data:'https://example.org'})
 assert.throws(()=>validate(d),/incorporado/)
})
