import test from 'node:test'
import assert from 'node:assert/strict'
import {blank,makeWorld,simulate,validate} from '../studio/world.js'
import {studioPlayer} from '../studio/player.js'
import {publishedGameHtml} from '../studio/published-game-shell.js'

function inputFixture(){
 const priorWindow=globalThis.window,priorDocument=globalThis.document
 const win=new EventTarget(),doc=new EventTarget(),canvas=new EventTarget()
 win.performance=globalThis.performance;doc.activeElement=canvas;doc.pointerLockElement=null;doc.hidden=false;doc.hasFocus=()=>true
 canvas.focus=()=>{doc.activeElement=canvas};canvas.hasAttribute=()=>true
 doc.exitPointerLock=()=>{doc.pointerLockElement=null;doc.dispatchEvent(new Event('pointerlockchange'))}
 globalThis.window=win;globalThis.document=doc
 const send=(target,type,properties={})=>{const e=new Event(type,{cancelable:true});for(const [key,value] of Object.entries(properties))Object.defineProperty(e,key,{value});target.dispatchEvent(e)}
 return {canvas,down:id=>send(canvas,'pointerdown',{pointerId:id,button:0,shiftKey:true}),
  up:id=>send(win,'pointerup',{pointerId:id,button:0}),
  // Native pointercancel bubbles with button=-1; EventTarget has no parent,
  // so dispatch to both actual listeners in the same order.
  cancel:id=>{send(canvas,'pointercancel',{pointerId:id,button:-1});send(win,'pointercancel',{pointerId:id,button:-1})},
  lost:id=>send(canvas,'lostpointercapture',{pointerId:id,button:-1}),
  look:()=>send(win,'mousemove',{movementX:20,movementY:0}),
  key:(type,code)=>send(win,type,{code,repeat:false}),
  lock:()=>{doc.pointerLockElement=canvas;doc.dispatchEvent(new Event('pointerlockchange'))},
  blur:()=>{doc.activeElement=null;canvas.dispatchEvent(new Event('blur'))},
  dispose(){if(priorWindow===undefined)delete globalThis.window;else globalThis.window=priorWindow;if(priorDocument===undefined)delete globalThis.document;else globalThis.document=priorDocument}}
}
function fixture(published){
 const input=inputFixture(),authored=blank()
 const html=publishedGameHtml({document:JSON.stringify({...authored,models:{}}),style:'canvas{}',runtime:'void 0',licenses:''})
 const doc=published?validate(JSON.parse(html.split('id="travessia-world">')[1].split('</script>')[0])):authored
 const terrain=makeWorld(doc),field=terrain.field,sim=simulate(doc,terrain)
 let fired=0
 const player=studioPlayer(input.canvas,{fire(){fired++},leave(){player.exit()},camera(){},operationPresentation(){}})
 player.enter(sim,field,doc.movementProfile,null,null,doc);player.setRunning(true)
 const step=()=>{player.step(1/60,sim,field);sim.step(1/60)}
 for(let i=0;i<3;i++)step()
 const look=()=>{const yaw=player.body.yaw;input.look();return Math.abs(player.body.yaw-yaw)}
 return {input,doc,player,look,step,get fired(){return fired},dispose(){player.exit();sim.dispose();input.dispose()}}
}
for(const published of [false,true]){
 const name=published?'documento publicado':'prévia autoral'
 test(name+' · cancelamento nativo do dono não prende botão após pausa',()=>{
  const f=fixture(published),{input,player,look}=f
  try{
   input.down(1);assert.ok(look()>0)
   input.cancel(1);assert.equal(look(),0)
   player.setRunning(false);player.setRunning(true)
   input.down(1);assert.ok(look()>0,'cancelamento com button=-1 deve liberar o próximo gesto')
   input.lost(1);assert.equal(look(),0)
   player.setRunning(false);player.setRunning(true)
   input.down(2);assert.ok(look()>0,'perda de captura também libera')
   input.up(2);assert.equal(look(),0)
  }finally{f.dispose()}
 })
 test(name+' · ponteiro alheio não encerra gesto nem libera latch do dono',()=>{
  const f=fixture(published),{input,player,look}=f
  try{
   input.down(1);assert.ok(look()>0)
   input.up(2);assert.ok(look()>0,'release alheio')
   input.cancel(2);assert.ok(look()>0,'cancel alheio')
   player.setRunning(false);player.setRunning(true)
   input.up(2);input.down(1);assert.equal(look(),0,'botão do dono continua fisicamente mantido')
   input.up(1);input.down(1);assert.ok(look()>0)
   input.blur();input.down(3);assert.ok(look()>0,'perda de foco esquece estado físico')
   input.up(3)
  }finally{f.dispose()}
 })
 test(name+' · novo ponteiro não dispara ação duplicada, KCC permanece nativo',()=>{
  const f=fixture(published),{input,player,step}=f,author=JSON.stringify(f.doc)
  try{
   input.lock();input.down(1);assert.equal(f.fired,1)
   input.down(2);assert.equal(f.fired,1)
   input.up(2);input.up(1);input.down(2);assert.equal(f.fired,2);input.up(2)
   const z=player.body.z
   input.key('keydown','KeyW');for(let i=0;i<60;i++)step();input.key('keyup','KeyW')
   assert.ok(player.body.z<z-.2);assert.equal(player.body.grounded,true)
   assert.equal(JSON.stringify(f.doc),author)
  }finally{f.dispose()}
 })
}
