import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { changedTransform, projectTransform } from '../studio/transform.js'
import { history } from '../studio/history.js'
import { blank, validate } from '../studio/world.js'

const entity = { id:1,kind:'block',x:1,y:2,z:3,yaw:170,scale:1,solid:true }
const start = { position:{x:1,y:8,z:3},yaw:170,scale:{x:1,y:1,z:1} }
const pose = (changes={}) => ({...start,...changes})
test('translation projects relative terrain altitude, snaps only changed coordinates and clamps document bounds',()=>{
  const next=projectTransform(entity,'translate',start,pose({position:{x:1.36,y:8.13,z:200}}))
  assert.deepEqual(next,{x:1.25,y:2.25,z:28,yaw:170,scale:1})
  const off=projectTransform(entity,'translate',start,pose({position:{x:1.36,y:8.13,z:3}}),false)
  assert.equal(off.x,1.36);assert.equal(off.y,2.13);assert.equal(off.z,3)
  assert.equal(projectTransform(entity,'translate',start,pose({position:{x:Infinity,y:8,z:3}})),null)
})
test('rotation is yaw-only across the quaternion branch, platform rotation is ignored and scale remains uniform',()=>{
  assert.equal(projectTransform(entity,'rotate',start,pose({yaw:-165})).yaw,195)
  assert.equal(projectTransform({...entity,kind:'platform'},'rotate',start,pose({yaw:0})).yaw,170)
  const scaled=projectTransform(entity,'scale',start,pose({scale:{x:1.46,y:1,z:1}}))
  assert.equal(scaled.scale,1.5)
  assert.equal(projectTransform(entity,'scale',start,pose({scale:{x:-5,y:1,z:1}})).scale,.25)
  assert.equal(projectTransform(entity,'scale',start,pose({scale:{x:20,y:1,z:1}})).scale,3)
})
test('many preview samples leave document unchanged; one accepted transform is one history entry, no-op is not',()=>{
  const h=history({...blank(),entities:[entity]},{load:validate,validate})
  let next
  for(let i=0;i<25;i++) next=projectTransform(entity,'translate',start,pose({position:{x:1+i/8,y:8,z:3}}))
  assert.deepEqual(h.document.entities,[entity])
  assert.equal(h.canUndo,false)
  assert.equal(changedTransform(entity,projectTransform(entity,'translate',start,start)),false)
  assert.equal(changedTransform(entity,next),true)
  h.edit(doc=>Object.assign(doc.entities[0],next))
  assert.equal(h.document.entities[0].x,4)
  h.undo()
  assert.deepEqual(h.document.entities,[entity])
  assert.equal(h.canUndo,false)
  h.redo()
  assert.equal(h.document.entities[0].x,4)
})

test('all asynchronous Studio asset operations share the gizmo interlock',()=>{
  const source=readFileSync(new URL('../studio/lab.js',import.meta.url),'utf8')
  assert.match(source,/function setBusy\(value\) \{\s*busy = value\s*if \(busy\) view.cancelTransform\(\)\s*syncTransform\(\)/)
  // Enumerate every lock owner and the actual work it protects. Also reject
  // an extra lock outside this inventory, rather than widening a count alone.
  const operations=[
    ['chapter activation','async function travel(id)','await prepareScene(next)','await enterPlayer()'],
    ['landscape packs','async run(tool,options)','await view.prepareVegetation()','replace(asset,radius)'],
    ['catalogue drop','async function drop(type,clientX,clientY)','await view.prepareActor()','async function armPlacement'],
    ['context brush','landscapeAt:guard(async','await view.prepareVegetation()','select:guard(id=>'],
    ['collectionOperation','async function collectionOperation(operation)','return await operation()','const collections='],
    ['enterPlayer','const enterPlayer=async (rehearsal) =>','await Promise.all([view.prepareActor(), player.prepare()])',"$('play').onclick=()=>enterPlayer()"],
    ['placement','async function armPlacement(kind, asset, at)','await view.prepareActor()','function fire()'],
    ['environment terrain pack',"if(['forest','rocky'].includes(environment.surface))",'await view.prepareTerrain()',"if(doc!==before)"],
    ['GLB import',"$('glb').onchange = async () =>",'await batch.admit(bytes)','function serializeWorld(publish=false)'],
    ['world open','async function importWorld(file)','await loadWorld(await file.text())',"$('file').onchange"],
    ['command actor placement',"if (args[0] === 'actor')",'.prepareActor()',"} else place(args[0]"],
  ]
  const counts=text=>[(text.match(/setBusy\(true\)/g)||[]).length,(text.match(/setBusy\(false\)/g)||[]).length]
  assert.equal((source.match(/busy = (true|false)/g)||[]).length,1)
  for(const [name,begin,work,end] of operations){
    const at=source.indexOf(begin);assert.ok(at>=0,name+' missing');const stop=source.indexOf(end,at+begin.length);assert.ok(stop>at,name+' end missing');const body=source.slice(at,stop)
    assert.deepEqual(counts(body),[1,1],name+' interlock pair');const lock=body.indexOf('setBusy(true)'),operation=body.indexOf(work),finallyAt=body.indexOf('finally'),unlock=body.indexOf('setBusy(false)');assert.ok(lock<operation&&operation<finallyAt&&finallyAt<unlock,name+' must release in finally, including failure')
  }
  assert.deepEqual(counts(source),[operations.length,operations.length]);assert.match(source,/collectionOperation\(operation\)\{\s*if\(!editAllowed\(\)\)throw/)
  assert.match(source,/preflight:\(document,id\)=>collectionOperation\(\(\)=>preflightStudioCollectionLink\(document,id\)\)/)
  assert.match(source,/openWorld:world=>collectionOperation\(async\(\)=>\{await loadWorld\(JSON.stringify\(world\)\)/)
  assert.match(source,/const enabled = .* !busy .*selected/)
})

test('collection async host operation denies concurrent admission and always unlocks on actual success or rejection',async()=>{
 const source=readFileSync(new URL('../studio/lab.js',import.meta.url),'utf8'),start=source.indexOf('  async function collectionOperation(operation){'),end=source.indexOf('  const collections=',start)
 assert.ok(start>=0&&end>start);let busy=false,changes=[]
 // Execute precisely the existing host closure with an unresolved operation,
 // not another implementation of the interlock or a fake runtime.
 const operation=new Function('editAllowed','setBusy','return '+source.slice(start,end))(()=>!busy,value=>{busy=value;changes.push(value)})
 let resolve;const pending=operation(()=>new Promise(r=>{resolve=r}));assert.equal(busy,true);await assert.rejects(operation(()=>assert.fail('busy operation admitted')),/Pause/);assert.deepEqual(changes,[true]);resolve(42);assert.equal(await pending,42);assert.equal(busy,false);assert.deepEqual(changes,[true,false])
 await assert.rejects(operation(async()=>{assert.equal(busy,true);throw Error('actual async failure')}),/actual async failure/);assert.equal(busy,false);assert.deepEqual(changes,[true,false,true,false])
})

test('group gizmo uses a common pivot and one snapped world delta',async()=>{
 const {groupTransform}=await import('../studio/transform.js')
 const a={id:1,x:1,y:0,z:2,scale:1,yaw:0}
 const b={...a,id:2,x:3}
 assert.deepEqual(groupTransform(a,{...a,z:3},b),{x:3,y:0,z:3,scale:1,yaw:0})
 assert.deepEqual(groupTransform(a,{...a,yaw:90,scale:2},b),{x:1,y:0,z:-2,scale:2,yaw:90})
})
