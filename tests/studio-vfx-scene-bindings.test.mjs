import assert from 'node:assert/strict'
import test from 'node:test'
import {readFileSync} from 'node:fs'
import {Scene,Object3D,Vector3} from 'three'
import {createVfx} from '@travessia/engine/vfx'
import {createSceneVfxSession,validateSceneVfxBindings} from '../studio/vfx/scene-bindings.js'
const sample=name=>JSON.parse(readFileSync(new URL('../studio/vfx/'+name+'.json',import.meta.url),'utf8'))
const recipes=new Map([['energy',sample('energy')],['dust',sample('dust')],['socket',{version:1,components:[{type:'sphere',socket:'hand_r',duration:.5}]}],['point',{version:1,components:[{type:'sphere',duration:.5}]}]])
const targets=new Map([[1,{kind:'entity',sockets:['hand_r']}],[2,{kind:'entity',sockets:[]}],['spawn',{kind:'position',sockets:[]}]])
const ref=(id,recipe,target,trigger='start',parameters)=>({id,recipe,target,trigger,...(parameters===undefined?{}:{parameters})})
const document=(...bindings)=>({version:1,bindings})
const fact=(id,tick,kind,targetId,position)=>({id,tick,kind,targetId,...(position===undefined?{}:{position})})
const nativePoint=scene=>{
 const mesh=scene.children.find(o=>o.isInstancedMesh&&o.visible&&o.count>0)
 assert.ok(mesh,'native instance batch present');return [...mesh.instanceMatrix.array.slice(12,15)]
}
function harness(doc,mode='play',budget={particles:100,effects:4,segments:192,spheres:8}){
 const scene=new Scene(),root=new Object3D(),wrist=new Object3D(),point=new Vector3(5,1,8)
 root.position.set(2,3,4);wrist.position.set(1,.5,-.3);root.add(wrist);scene.add(root)
 const live=new Map([[1,{root,sockets:new Map([['hand_r',wrist]])}],['spawn',{position:point}]])
 const fx=createVfx(scene,budget),session=createSceneVfxSession({document:doc,recipes,targets,resolveTarget:id=>live.get(id),fx,mode})
 return {scene,root,wrist,point,live,fx,session}
}
test('scene schema references trusted recipes and typed authored anchors, preserves legacy and exact JSON roundtrip',()=>{
 const good=document(ref('follow','energy',{id:1,mode:'follow',socket:'hand_r'},'start',{tint:'#ff4500',radius:.22}),ref('impact','dust',{id:2,mode:'event-position'},'impact'),ref('ground','point',{id:'spawn',mode:'position'}))
 assert.equal(validateSceneVfxBindings(undefined,{recipes,targets}),undefined)
 const canonical=validateSceneVfxBindings(good,{recipes,targets});assert.deepEqual(canonical,good);assert.notEqual(canonical,good)
 canonical.bindings[0].parameters.tint='#ffffff';assert.equal(good.bindings[0].parameters.tint,'#ff4500')
 assert.deepEqual(validateSceneVfxBindings(JSON.parse(JSON.stringify(good)),{recipes,targets}),good)
 for(const bad of [{...good,version:2},{...good,actions:['damage']},document({...good.bindings[0],parameters:null}),document({...good.bindings[0],parameters:{damage:1}}),document({...good.bindings[0],parameters:{radius:Infinity}}),document({...good.bindings[0],recipe:'unknown'}),document({...good.bindings[0],target:{id:99,mode:'follow'}}),document({...good.bindings[0],target:{id:1,mode:'follow',socket:'missing'}}),document({...good.bindings[0],target:{id:'spawn',mode:'follow'}}),document({...good.bindings[0],trigger:'damage'}),document({...good.bindings[1],trigger:'start'}),document(ref('socket','socket',{id:2,mode:'follow'})),document(ref('socket','socket',{id:'spawn',mode:'position'})),document(good.bindings[0],good.bindings[0]),document(...Array.from({length:33},(_,i)=>ref('x'+i,'point',{id:1,mode:'follow'})))])assert.throws(()=>validateSceneVfxBindings(bad,{recipes,targets}),RangeError)
})
test('native scene play uses accepted host facts exactly once, fixed tick and actual live socket; reset/stop/rebase/dispose',()=>{
 const h=harness(document(ref('hand','socket',{id:1,mode:'follow'}))),{scene,wrist,root,session,live}=h
 assert.equal(session.preview('hand'),0,'play cannot emit from preview input')
 assert.throws(()=>session.step(2,[]),/tick/)
 assert.throws(()=>session.step(1,[fact(1,1,'start',1),{...fact(2,1,'start',1),damage:1}]),/host fact/)
 assert.equal(session.stats.tick,0);assert.equal(session.stats.native.effects,0)
 session.step(1,[fact(1,1,'start',1),fact(1,1,'start',1)])
 assert.deepEqual(nativePoint(scene),[3,3.5,Math.fround(3.7)]);assert.deepEqual([session.stats.accepted,session.stats.duplicates,session.stats.played],[1,1,1])
 wrist.position.x=2;session.step(2,[]);assert.deepEqual(nativePoint(scene),[4,3.5,Math.fround(3.7)])
 session.pause();assert.equal(session.step(3,[fact(2,3,'start',1)]),false);assert.equal(session.stats.tick,2)
 const frozen=nativePoint(scene);wrist.position.x=3;assert.deepEqual(nativePoint(scene),frozen)
 const d=new Vector3(-2,1,1);session.rebase(d);assert.deepEqual(root.position.toArray(),[2,3,4],'host owns external transform')
 assert.deepEqual(nativePoint(scene),[2,4.5,Math.fround(4.7)]);root.position.add(d)
 session.pause(false);session.step(3,[fact(1,3,'start',1)]);assert.deepEqual(nativePoint(scene),[3,4.5,Math.fround(4.7)]);assert.equal(session.stats.played,1)
 live.delete(1);session.stopTarget(1);assert.equal(session.stats.native.effects,0)
 session.step(4,[fact(2,4,'start',1)]);assert.equal(session.stats.suppressed,1)
 session.reset();assert.equal(session.stats.tick,0);assert.equal(session.stats.accepted,0);assert.equal(session.stats.native.effects,0)
 session.dispose();session.dispose();assert.equal(scene.children.length,1,'only native effect batches disposed; actor survives');assert.equal(session.step(1,[]),false)
})
test('accepted physical impact copies exact world position; existing energy and dust recipes actually emit bounded native batches',()=>{
 const hitDoc=document(ref('impact','point',{id:1,mode:'event-position'},'impact'))
 const {scene,session}=harness(hitDoc),p={x:7,y:1,z:-4}
 session.step(1,[fact(1,1,'impact',1,p)]);p.x=99
 session.step(2,[]);assert.deepEqual(nativePoint(scene),[7,1,-4]);session.dispose()
 const doc=document(ref('energy','energy',{id:1,mode:'follow',socket:'hand_r'},'start',{tint:'#ff4500'}),ref('dust','dust',{id:1,mode:'event-position'},'impact'),ref('marker','point',{id:'spawn',mode:'position'},'marker'))
 const h=harness(doc);h.session.step(1,[fact(1,1,'start',1),fact(2,1,'impact',1,{x:1,y:0,z:2}),fact(3,1,'marker','spawn')]);
 for(let i=2;i<30;i++)h.session.step(i,[])
 assert.equal(h.session.stats.played,3);assert.ok(h.session.stats.native.particles>0);assert.ok(h.session.stats.native.drawCalls>0&&h.session.stats.native.drawCalls<=4);assert.ok(h.session.stats.native.particles<=100)
 for(let i=30;i<400;i++)h.session.step(i,[])
 assert.equal(h.session.stats.native.effects,0);assert.equal(h.session.stats.native.particles,0);assert.equal(h.session.stats.tracked,0);h.session.dispose()
})
test('preview explicitly samples an existing recipe, never accepts gameplay facts; pool backpressure consumes fact without retry',()=>{
 const doc=document(ref('effect','point',{id:'spawn',mode:'position'},'marker'))
 const a=harness(doc,'preview');const handle=a.session.preview('effect');assert.ok(handle);assert.throws(()=>a.session.step(1,[fact(1,1,'marker','spawn')]),/preview facts/)
 a.session.step(1,[]);assert.deepEqual(nativePoint(a.scene),[5,1,8]);assert.equal(a.session.stop(handle),true);assert.equal(a.session.stop(handle),false);assert.equal(a.session.stats.native.effects,0);a.session.dispose()
 const b=harness(doc,'play',{particles:12,effects:1,spheres:1,segments:16});b.session.step(1,[fact(1,1,'marker','spawn'),fact(2,1,'marker','spawn')]);assert.equal(b.session.stats.played,1);assert.equal(b.session.stats.suppressed,1)
 for(let i=2;i<40;i++)b.session.step(i,[])
 b.session.step(40,[fact(2,40,'marker','spawn')]);assert.equal(b.session.stats.played,1);assert.equal(b.session.stats.duplicates,1)
 b.session.step(41,[fact(3,41,'marker','spawn')]);assert.equal(b.session.stats.played,2);b.session.dispose()
})
