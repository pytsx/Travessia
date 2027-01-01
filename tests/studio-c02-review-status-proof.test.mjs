import {test} from 'node:test'
import assert from 'node:assert/strict'
import {contained,verifyLayout} from '../tools/studio/c02-review-status-proof.mjs'
const bounds=(x,y,width,height)=>({x,y,width,height})
const box=bounds(0,0,960,620)
const item=(text,properties={})=>({text,visible:true,rect:bounds(20,80,300,20),clip:box,fragments:[bounds(20,80,100,15)],...properties})
const sample=()=>({focused:true,canvas:item('',{rect:bounds(0,100,960,300)}),
  status:item('',{rect:bounds(0,65,960,20)}),
  info:item('Treino · 100000 · 900 passos a 60 Hz',{role:'status',warn:false,inStatus:true}),
  connection:item('Python local conectado',{live:'polite',inStatus:true}),
  nameA:item('A · Físico de pesquisa'),nameB:item('B · R4')})
const expect={scenario:/Treino · 100000/,connection:/Python local conectado/}
test('native CSS bounds verifier accepts full canvas and status within clip',()=>{
 assert.equal(contained(bounds(0,0,960,620),box),true)
 assert.doesNotThrow(()=>verifyLayout(sample(),expect))
})
test('hidden text, clipped text and clipped canvas cannot count as successful',()=>{
 let s=sample();s.info.visible=false;assert.throws(()=>verifyLayout(s,expect))
 s=sample();s.connection.fragments=[bounds(900,80,100,15)];assert.throws(()=>verifyLayout(s,expect))
 s=sample();s.info.clip=bounds(0,0,50,620);assert.throws(()=>verifyLayout(s,expect))
 s=sample();s.canvas.rect= bounds(0,100,960,600);assert.throws(()=>verifyLayout(s,expect))
})
test('identity, ARIA and actual error state are required; alternate pane preserves node identity contract',()=>{
 let s=sample();s.info.role=null;assert.throws(()=>verifyLayout(s,expect))
 s=sample();s.info.inStatus=false;assert.throws(()=>verifyLayout(s,expect))
 s=sample();s.info.text='Treino · 100001 · 900 passos a 60 Hz';assert.throws(()=>verifyLayout(s,expect))
 s=sample();s.info.text='Treinador indisponível';s.connection.text='Treinador indisponível';s.info.warn=true
 assert.doesNotThrow(()=>verifyLayout(s,{scenario:/indisponível/,connection:/indisponível/,error:true}))
 s.info.warn=false;assert.throws(()=>verifyLayout(s,{scenario:/indisponível/,connection:/indisponível/,error:true}))
})
test('nonfinite, zero sizes and metadata-only receipts are rejected',()=>{
 assert.equal(contained(bounds(0,0,Infinity,10),box),false)
 assert.equal(contained(bounds(0,0,0,10),box),false)
 const s=sample();s.info.fragments=[];assert.throws(()=>verifyLayout(s,expect))
})
