import test from 'node:test'
import assert from 'node:assert/strict'
import {installRankFrameBuffer} from './rank-frame-buffer.mjs'
test('same actual synchronous PNG snapshot completes before marker, marker before immediate large binding',async()=>{
 const order=[],original='data:image/png;base64,'+'a'.repeat(8100)
 let tick=0,resolve
 const scope={performance:{now:()=>++tick},console:{info:m=>order.push(['marker',m])},captureBinding(name,png,timings){order.push(['binding',name,png,timings]);return new Promise(r=>resolve=r)}}
 installRankFrameBuffer({binding:'captureBinding',names:['01-lift'],id:'ice',scope})
 scope.__rankFrameBuffer.capture('01-lift',{toDataURL(type){order.push(['actual',type]);return original}},.24)
 assert.deepEqual(order.map(x=>x[0]),['actual','marker','binding'])
 assert.equal(order[2][2],original)
 assert.deepEqual(order[2][3],{name:'01-lift',captureStart:1,encodeDone:2,markerEmit:3,transportStart:4})
 let completed=false;const flushed=scope.__rankFrameBuffer.flush().then(()=>completed=true)
 await Promise.resolve();assert.equal(completed,false)
 resolve();await flushed;assert.ok(completed)
 assert.deepEqual(scope.__rankFrameBuffer.timings(),[{...order[2][3],transportAck:5}])
 scope.__rankFrameBuffer.dispose();assert.equal(scope.__rankFrameBuffer,undefined)
})
test('failed actual PNG capture never emits a completion marker or binding',()=>{
 const order=[],scope={performance:{now:()=>1},console:{info:()=>order.push('marker')},captureBinding:()=>order.push('binding')}
 installRankFrameBuffer({binding:'captureBinding',names:['01-lift'],id:'ice',scope})
 assert.throws(()=>scope.__rankFrameBuffer.capture('01-lift',{toDataURL:()=>''},.24),/nonempty rendered scene/)
 assert.deepEqual(order,[])
})
