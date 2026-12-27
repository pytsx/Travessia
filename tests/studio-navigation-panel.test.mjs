import test from 'node:test'
import assert from 'node:assert/strict'
import { navigationPanel } from '../studio/navigation-panel.js'

function fixture(){
 let config={id:'a'},shown=[],reports=[],clears=0
 const pending=[]
 const panel=navigationPanel({read:()=>({config,ports:{}}),show:v=>shown.push(v),clear:()=>clears++,report:v=>reports.push(v),
  build:(c)=>new Promise((resolve,reject)=>pending.push({c,resolve,reject}))})
 function probe(id,points=[{x:1,y:0,z:1}]){
  let disposed=0
  return {route:()=>({id,points}),stats:()=>({queries:1}),observe:()=>({mode:'track',id}),dispose:()=>disposed++,get disposed(){return disposed}}
 }
 return {panel,shown,reports,pending,probe,set:v=>config=v,get clears(){return clears}}
}

test('stale build after a world edit or newer request is disposed without rendering or changing current status',async()=>{
 const f=fixture(),a=f.probe('a'),b=f.probe('b')
 const first=f.panel.calculate()
 f.set({id:'b'});const second=f.panel.calculate()
 f.pending[1].resolve(b);assert.equal(await second,true)
 f.pending[0].resolve(a);assert.equal(await first,false)
 assert.equal(a.disposed,1);assert.equal(b.disposed,0)
 assert.deepEqual(f.shown.map(s=>s.id),['b'])
 assert.deepEqual(f.panel.sample(1),{mode:'track',id:'b'})
 f.panel.invalidate();assert.equal(b.disposed,1);assert.equal(f.panel.sample(2),null)
 f.panel.dispose()
})

test('unreachable is explicit, stale errors are quiet, disabled and disposed panels cannot issue queries',async()=>{
 const f=fixture(),a=f.probe('unreachable',null)
 const stale=f.panel.calculate();f.panel.invalidate()
 f.pending[0].reject(Error('stale'));assert.equal(await stale,false)
 const current=f.panel.calculate();f.pending[1].resolve(a);assert.equal(await current,true)
 assert.equal(f.reports.at(-1).state,'unreachable')
 f.set(null);assert.equal(await f.panel.calculate(),false)
 assert.equal(a.disposed,1);assert.equal(f.reports.at(-1).state,'disabled')
 f.set({id:'pending'});const running=f.panel.calculate();f.panel.dispose()
 const later=f.probe('late');f.pending[2].resolve(later)
 assert.equal(await running,false);assert.equal(later.disposed,1)
 assert.equal(await f.panel.calculate(),false)
})
