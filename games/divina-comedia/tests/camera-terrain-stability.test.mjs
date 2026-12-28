import test from 'node:test'
import assert from 'node:assert/strict'
import {terrainStabilityProfile,terrainStabilityRequested,terrainSlopeCameraProfile,surfaceCameraProfiles} from '../src/surface-camera.js'
import {createCameraTerrainStability} from '@travessia/engine/graphics'
test('approved Divina terrain stabilization defaults on, explicit rollback only, same proven coefficients',()=>{
  for(const search of ['',undefined,'?cameraStability=1','?other=0','?cameraWalk=0'])assert.equal(terrainStabilityRequested(search),true)
  assert.equal(terrainStabilityRequested('?cameraStability=0'),false)
  assert.equal(terrainStabilityRequested('?cameraStability=0&cameraSurface=1'),false)
  assert.deepEqual(terrainStabilityProfile,{eyeResponse:10,maxEyeCorrection:.08,normalResponse:18,groundedHold:.05})
  assert.deepEqual(terrainSlopeCameraProfile,{rollGain:.4,maxRoll:Math.PI/16})
  assert.equal(surfaceCameraProfiles.stone.bob,1.25)
  const filter=createCameraTerrainStability(terrainStabilityProfile)
  assert.deepEqual(filter.update(1/60,{grounded:true,x:0,z:0},{eye:2,support:null}),{eye:2,support:null})
})
