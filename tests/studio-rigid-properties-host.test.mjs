import test from 'node:test'
import assert from 'node:assert/strict'
import {blank,validate,makeWorld,simulate} from '../studio/world.js'
import {history} from '../studio/history.js'
const entity=(kind='block',extra={})=>({id:1,kind,x:0,y:0,z:0,yaw:0,scale:1,solid:true,...(kind==='block'?{dynamic:true}:{}),...extra})
const authored=e=>({...blank(),entities:[e]})
function replay(doc){const before=structuredClone(doc);const s=simulate(validate(doc),makeWorld(doc));try{s.impulse(1,3,0);const frames=[];for(let i=0;i<90;i++){s.step(1/60);frames.push(s.positions()[0])}assert.deepEqual(doc,before);return frames}finally{s.dispose()}}
test('actual host defaults exactly legacy block scale³ / sphere mass1, without authored profile migration',()=>{
 for(const e of [entity('block',{scale:2}),entity('ball',{scale:2})]){
  const legacy=authored(e),mass=e.kind==='block'?8:1,explicit=authored({...e,rigidProperties:{version:1,mass}})
  const before=JSON.stringify(legacy);assert.deepEqual(replay(legacy),replay(explicit));assert.equal(JSON.stringify(legacy),before);assert.ok(!('rigidProperties' in validate(JSON.parse(before)).entities[0]))
 }
})
test('actual host forwards mass/friction to existing native dynamics; authored roundtrip/reset remains exact',()=>{
 const a=authored(entity('block',{rigidProperties:{version:1,mass:1,friction:0}})),b=authored(entity('block',{rigidProperties:{version:1,mass:4,friction:0}}))
 const light=replay(a).at(-1),heavy=replay(b).at(-1);assert.ok(light.x>heavy.x+.2);assert.deepEqual(replay(JSON.parse(JSON.stringify(a))),replay(a));console.log('Actual Studio host authored impulse',light,heavy)
 const h=history(a,{load:v=>structuredClone(v),validate});h.edit(d=>{d.entities[0].rigidProperties.mass=2});h.undo();assert.equal(h.document.entities[0].rigidProperties.mass,1)
 for(const bad of [d=>{d.entities[0].solid=false},d=>{d.entities[0].dynamic=false},d=>{d.entities[0].rigidProperties.mass=Infinity}])assert.throws(()=>h.edit(bad))
 assert.deepEqual(h.document,a);assert.equal(h.canRedo,true);h.redo();assert.equal(h.document.entities[0].rigidProperties.mass,2)
})
