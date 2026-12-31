import test from 'node:test'
import assert from 'node:assert/strict'
import {architect} from '../src/construction.js'
import {createFloorPlan,editFloorPlan,floorSession} from '@travessia/engine/floor-plan'

// A deterministic event-order fixture of the actual architect controller.
// The only omitted stage is the graphics frame: marking state.presented
// explicitly lets the test reproduce two input edges in one render gap.
function harness(){
 const oldDoc=globalThis.document,oldAdd=globalThis.addEventListener
 const elements=new Map()
 function element(){
  const e={children:[],dataset:{},style:{},classList:{toggle(){},remove(){},add(){}},events:new Map(),
   setAttribute(){},append(...children){this.children.push(...children)},replaceChildren(...children){this.children=children},replaceWith(){},setPointerCapture(){},
   addEventListener(k,f){this.events.set(k,f)},
   dispatch(k,event){this.events.get(k)?.(event)},
   get firstElementChild(){return this.children[0]??{replaceWith(){}}}
  }
  return e
 }
 const get=id=>{if(!elements.has(id))elements.set(id,element());return elements.get(id)}
 globalThis.document={getElementById:get,createElement:element,elementFromPoint:()=>get('world'),body:element()}
 globalThis.addEventListener=()=>{}
 const bag={board:12},world={player:{x:0,z:0,y:1},data:{bag},surface:()=>({y:1}),changed:0}
 const env={height:()=>1}
 let session=floorSession(createFloorPlan({grid:1.5,storey:2.4,seed:4172})),commits=0,actions=0,saved=null
 const messages=[]
 const game={world,plan:()=>session,pieces:()=>[],previewPlan(command){
  try{const r=editFloorPlan(session,command,env);return {...r,command,prior:session,cost:r.added.length-r.removed.length,reason:null}}
  catch(e){return {command,reason:e.message,added:[],removed:[],updated:[],repainted:[]}}
 },construct(shown){
  assert.equal(shown.prior,session);assert(!shown.reason)
  bag.board-=shown.cost;session=shown.session;commits++;world.changed++
 }}
 const view={buildPoint:(x,z)=>({x,z})},builder=architect(game,view,fn=>{actions++;fn();saved=structuredClone({plan:session.doc,bag});return true},()=>{},text=>messages.push(text))
 builder.toggle()
 const mode=get('parts').children.find(b=>b.dataset.part==='floor')
 mode.onclick({detail:0})
 builder.current.renderedLevel=0
 const canvas=get('world')
 const event=(x,z=.75,type='mouse')=>({clientX:x,clientY:z,button:0,buttons:0,pointerId:1,pointerType:type})
 const move=(x,z=.75,type='mouse')=>canvas.dispatch('pointermove',event(x,z,type))
 const down=(x,z=.75,type='mouse')=>canvas.dispatch('pointerdown',event(x,z,type))
 const up=(x,z=.75,type='mouse')=>canvas.dispatch('pointerup',event(x,z,type))
 const frame=()=>{builder.current.presented=builder.current.shown;builder.tick()}
 const restore=()=>{globalThis.document=oldDoc;globalThis.addEventListener=oldAdd}
 return {get,builder,canvas,bag,game,messages,move,down,up,frame,event,restore,
  get actions(){return actions},get commits(){return commits},get saved(){return saved}}
}

test('normal pointerup cannot buy a rectangle or tile that was not the last presented ghost',()=>{
 const h=harness()
 try{
  const {move,down,up,frame,game,bag,builder}=h
  move(.75);frame()
  const visible=builder.current.presented
  assert.equal(visible.added.length,1)
  down(.75)
  // A is still the last rendered ghost. Release on B without intervening
  // frame. The old callback re-inspects and pays for an unseen rectangle.
  up(2.25)
  console.log('Construction release witness',JSON.stringify({presented:visible.added.length,actions:h.actions,commits:h.commits,boards:bag.board,parts:game.plan().doc.parts.length,saved:!!h.saved}))
  assert.equal(h.actions,0,'no game action without presentation authority')
  assert.equal(h.commits,0);assert.equal(h.saved,null)
  assert.equal(game.plan().doc.parts.length,0);assert.equal(bag.board,12)
  assert(h.messages.some(s=>/prévia/i.test(s)))
  assert.notEqual(builder.current.shown,visible)
  frame();const next=builder.current.presented;assert.equal(next.added.length,1)
  down(2.25);up(2.25)
  assert.equal(h.commits,1);assert.equal(bag.board,11)
  assert.deepEqual(game.plan().doc,next.session.doc)
  assert.deepEqual(h.saved,{plan:game.plan().doc,bag})
  // Explicit history buttons retain the existing native economy.
  h.get('undo').onclick();assert.equal(bag.board,12);assert.equal(game.plan().doc.parts.length,0)
  h.get('redo').onclick();assert.equal(bag.board,11);assert.deepEqual(game.plan().doc,next.session.doc)
 }finally{h.restore()}
})

test('a first stationary touch may wait for its exact ghost, never pay before render or for a changed gesture',()=>{
 const h=harness()
 try{
  h.down(.75,.75,'touch');h.up(.75,.75,'touch')
  assert.equal(h.commits,0);assert.equal(h.bag.board,12)
  h.frame();assert.equal(h.commits,1);assert.equal(h.bag.board,11)
  // A fresh touch gesture moves to another tile before any frame.
  h.canvas.dispatch('pointerleave',h.event(2.25))
  h.down(2.25,.75,'touch');h.up(3.75,.75,'touch')
  assert.equal(h.commits,1);assert.equal(h.bag.board,11)
  h.frame();assert.equal(h.commits,1)
 }finally{h.restore()}
})
