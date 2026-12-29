import test from 'node:test'
import assert from 'node:assert/strict'
import {validateStudioLocalLights,compileStudioLocalLights} from '../studio/local-light-authoring.js'
const point=(extra={})=>({id:'lamp',kind:'point',color:0xffad52,intensity:8,range:4,position:{x:2,y:1,z:-4},...extra})
const doc=(...lights)=>({version:1,entities:[{id:7,kind:'glb'},{id:8,kind:'block',dynamic:true},{id:9,kind:'actor'}],localLights:{version:1,lights}})
test('optional legacy absence, terrain-relative placement and anchor roundtrip are exact',()=>{
 const legacy={version:1,entities:[]};assert.equal(validateStudioLocalLights(legacy,32),undefined);assert.equal(compileStudioLocalLights(legacy,32,{}),undefined)
 const anchored=point({id:'lantern',anchor:'7',position:{x:0,y:.6,z:0}}),authored=doc(point(),anchored),before=structuredClone(authored)
 const resolved=compileStudioLocalLights(authored,32,{height:(x,z)=>x-z});assert.deepEqual(resolved.lights[0].position,{x:2,y:7,z:-4});assert.deepEqual(resolved.lights[1],anchored);assert.deepEqual(authored,before);assert.deepEqual(validateStudioLocalLights(JSON.parse(JSON.stringify(authored)),32),authored.localLights)
})
test('dangling/dynamic/unsupported anchors and out-of-world position rejected atomically',()=>{
 for(const bad of [doc(point({anchor:'8'})),doc(point({anchor:'9'})),doc(point({anchor:'10'})),doc(point({position:{x:33,y:1,z:0}})),doc(point({anchor:'7',position:{x:13,y:0,z:0}})),doc(point({position:{x:0,y:-1,z:0}}))])assert.throws(()=>validateStudioLocalLights(bad,32))
 const d=doc(point({anchor:'7'})),next=structuredClone(d);next.entities=next.entities.filter(e=>e.id!==7);assert.throws(()=>validateStudioLocalLights(next,32));assert.equal(d.entities[0].id,7)
})
