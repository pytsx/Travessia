import test from 'node:test'
import assert from 'node:assert/strict'
import {blank,validate,makeWorld,worldExtent} from '../studio/world.js'
import {history} from '../studio/history.js'
import {compileStudioLocalLights} from '../studio/local-light-authoring.js'
import {createLocalLightAuthor} from '../studio/local-light-panel.js'
import {localLightBudget} from '@travessia/engine/local-lights'
import {publishedGameHtml} from '../studio/published-game-shell.js'
function setup(doc=blank()){
 const h=history(doc,{load:validate,validate})
 let editable=true,attempts=0,commits=0
 const author=createLocalLightAuthor({document:()=>h.document,extent:()=>worldExtent(h.document),canEdit:()=>editable,edit(fn){attempts++;h.edit(fn);commits++}})
 return {h,author,mode:v=>editable=v,counts:()=>({attempts,commits})}
}
const block={id:1,kind:'block',solid:true,dynamic:false,x:1,y:0,z:2,scale:1,yaw:0}
function fixture(){
 const s=setup({...blank(),relief:'hills',amplitude:4,entities:[block]})
 const point=s.author.add('point',{x:-3,z:5}),spot=s.author.add('spot',{x:2,z:-4})
 s.author.set(point,'position.y',3.125);s.author.set(point,'color',0x223344);s.author.set(point,'range',7.5);s.author.set(point,'intensity',12.5)
 s.author.set(spot,'position.y',.75);s.author.set(spot,'spot.yaw',123.4);s.author.set(spot,'spot.pitch',-27.5);s.author.set(spot,'spot.halfAngle',45.5);s.author.set(spot,'spot.penumbra',.62)
 const anchored=s.author.add('spot',{x:1,z:2});s.author.set(anchored,'anchor','1')
 const fourth=s.author.add('point',{x:0,z:0})
 assert.equal(s.author.read().lights.length,localLightBudget)
 return {doc:s.h.document,point,spot,anchored,fourth}
}
test('native atomic move matches previous two coordinate edits exactly; single history, full light profile and terrain relative height',()=>{
 const {doc,point,spot}=fixture(),a=setup(doc),b=setup(doc)
 for(const [id,at] of [[point,{x:6.125,z:-5.75}],[spot,{x:-2.875,z:4.25}]]){
  const before=b.h.document,prior=b.author.read().lights.find(l=>l.id===id)
  assert.equal(a.author.set(id,'position.x',at.x),true);assert.equal(a.author.set(id,'position.z',at.z),true)
  let counts=b.counts()
  assert.equal(b.author.move(id,at),true);assert.equal(b.counts().commits,counts.commits+1)
  assert.deepEqual(b.h.document,a.h.document,'native old manual path and atomic end state exactly match')
  const current=b.author.read().lights.find(l=>l.id===id)
  assert.deepEqual(current,{...prior,position:{x:at.x,y:prior.position.y,z:at.z}})
  assert.deepEqual(b.author.read().lights.filter(l=>l.id!==id),before.localLights.lights.filter(l=>l.id!==id))
  const moved=b.h.document,terrain=makeWorld(moved).field,compiled=compileStudioLocalLights(moved,worldExtent(moved),terrain).lights.find(l=>l.id===id)
  assert.deepEqual(compiled.position,{x:at.x,y:prior.position.y+terrain.height(at.x,at.z),z:at.z})
  b.h.undo();assert.deepEqual(b.h.document,before)
  a.h.undo();assert.notDeepEqual(a.h.document,before,'old path needs two undos');a.h.undo();assert.deepEqual(a.h.document,before)
  a.h.redo();a.h.redo();b.h.redo();assert.deepEqual(b.h.document,moved)
 }
 assert.deepEqual(a.counts(),{attempts:4,commits:4});assert.deepEqual(b.counts(),{attempts:2,commits:2})
 // Versioned saved/exported declaration remains the same public shape.
 const saved=b.h.document,reopened=history(JSON.parse(JSON.stringify(saved)),{load:validate,validate}).document
 assert.deepEqual(reopened,saved)
 const html=publishedGameHtml({document:JSON.stringify(reopened),style:'/* proof */',runtime:'/* proof */',licenses:''})
 assert.deepEqual(JSON.parse(html.match(/id="travessia-world">([^<]*)<\/script>/)[1]),saved)
})
test('at full budget move is permitted; same-position, malformed, stale, anchored or edit-disabled requests preserve history/future',()=>{
 const {doc,point,spot,anchored}=fixture(),s=setup(doc)
 assert.equal(s.author.move(point,{x:2,z:1}),true)
 s.h.undo();const saved=s.h.document,counts=s.counts();assert.equal(s.h.canRedo,true)
 const current=s.author.read().lights.find(l=>l.id===point).position
 assert.equal(s.author.move(point,{x:current.x,z:current.z}),false)
 for(const at of [undefined,null,{}, {x:1}, {x:1,z:2,y:3}, {x:'1',z:2}, {x:NaN,z:0}, {x:0,z:Infinity}, {x:worldExtent(saved)+1,z:0},Object.create({x:1,z:2})]){
  assert.throws(()=>s.author.move(point,at));assert.deepEqual(s.h.document,saved);assert.deepEqual(s.counts(),counts);assert.equal(s.h.canRedo,true)
 }
 assert.throws(()=>s.author.move(anchored,{x:2,z:3}),/ancorad/)
 assert.throws(()=>s.author.move('light-999',{x:2,z:3}),/encontrada/)
 assert.throws(()=>s.author.move(1,{x:2,z:3}),/encontrada/)
 assert.deepEqual(s.h.document,saved);assert.deepEqual(s.counts(),counts);assert.equal(s.h.canRedo,true)
 s.mode(false);assert.throws(()=>s.author.move(spot,{x:2,z:3}),/modo de jogo/)
 assert.deepEqual(s.h.document,saved);assert.deepEqual(s.counts(),counts);assert.equal(s.h.canRedo,true)
 s.mode(true);s.h.redo()
 assert.equal(s.author.read().lights.length,localLightBudget)
 assert.equal(s.author.move(spot,{x:8,z:-8}),true);assert.equal(s.author.read().lights.length,localLightBudget)
})
