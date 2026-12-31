import test from 'node:test'
import assert from 'node:assert/strict'
import {runLivingValleyContract,valleyFixture} from './fixtures/living-valley-contract-v1.mjs'

test('Vale v1: authored protection, material channels, bounded ecology, physical pickup and exact checkpoint/rebind; extent is not identity',()=>{
 const {contract:r,authored}=runLivingValleyContract(),e=valleyFixture.expected
 assert.deepEqual(authored,valleyFixture.world)
 assert.equal(r.world.ecologyIdentity,e.identity);assert.equal(r.world.points,e.points);assert.equal(r.world.trees,e.trees);assert.equal(r.world.riverPathCells,e.riverPathCells)
 assert.equal(r.stone.id,e.stoneId);assert.equal(r.budget.projectionBytes,e.projectionBytes)
 assert.deepEqual(r.stages.map(s=>({label:s.label,day:s.ecologicalDay,slots:s.slots,frames:s.frames,revision:s.revision,opticalToken:s.opticalCommitToken,checkpointSHA256:s.checkpointSHA256,projectionSHA256:s.projection.rgbaSHA256})),e.stages)
 assert.equal(r.identityBoundary.expandedIdentity,e.expandedIdentity);assert.equal(r.identityBoundary.oldCheckpointRejected,true)
 console.log('Vale v1',JSON.stringify({identity:e.identity,points:e.points,stone:e.stoneId,day:r.stages.at(-1).ecologicalDay,slots:r.stages.at(-1).slots,opticalRebind:r.stages.at(-1).opticalCommitToken,expandedRejected:r.identityBoundary.oldCheckpointRejected}))
})
