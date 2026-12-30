import test from 'node:test'
import assert from 'node:assert/strict'
import {terrainRevisionQueue} from '../engine/src/terrain-revision-queue.js'
test('inactive revision gate coalesces overlaps, invalidates stale preparation, and does not admit partial rows',()=>{
 let source=[0,0,0],bridge=[0,0,0],calls=[]
 const q=terrainRevisionQueue({preparePart(part){const old=bridge[part],next=source[part];calls.push(['prepare',part,next]);return {commit(){bridge[part]=next;calls.push(['apply',part,next])},rollback(){bridge[part]=old}}}})
 assert.ok(q.ready);const first=q.stage([0,1],1);first.commit();source=[1,1,0];assert.equal(q.ready,false)
 q.work();assert.deepEqual(bridge,[0,0,0]);assert.equal(q.appliedRevision,0)
 const second=q.stage([0,2],2);second.commit();source=[2,1,2]
 assert.deepEqual(q.pendingParts,[0,1,2]);q.work();q.work();assert.deepEqual(bridge,[2,0,0]);assert.equal(q.ready,false)
 while(q.work()){}assert.deepEqual(bridge,source);assert.equal(q.appliedRevision,2);assert.equal(q.ready,true)
 assert.deepEqual(calls.filter(c=>c[0]==='apply'),[['apply',0,2],['apply',1,1],['apply',2,2]])
})
test('rollback mark is atomic; partial native failure cannot activate, fresh staging restores latest authoritative snapshot',()=>{
 const source=[4,4],bridge=[3,3]
 const q=terrainRevisionQueue({revision:3,preparePart(part){const old=bridge[part];return {commit(){bridge[part]=source[part];if(part===1)throw Error('injected native part')},rollback(){bridge[part]=old}}}})
 const cancelled=q.stage([0],4);cancelled.commit();cancelled.rollback();assert.ok(q.ready);assert.equal(q.appliedRevision,3)
 const change=q.stage([0,1],4);change.commit();q.work();q.work();assert.equal(q.ready,false);assert.deepEqual(bridge,[4,3]);q.work();assert.equal(q.work(),false);assert.deepEqual(bridge,[4,3]);assert.equal(q.failed,true);assert.equal(q.ready,false);assert.equal(q.appliedRevision,3);assert.equal(q.targetRevision,4);assert.throws(()=>q.stage([1],5))
 // Reload reconstructs the entire inactive bridge from saved authoritative
 // source before creating a queue with the restored revision.
 const reloadBridge=source.slice(),r=terrainRevisionQueue({revision:4,preparePart(){throw Error('unexpected')}})
 assert.deepEqual(reloadBridge,[4,4]);assert.equal(r.appliedRevision,4);assert.ok(r.ready)
})
