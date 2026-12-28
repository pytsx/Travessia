import test from 'node:test'
import assert from 'node:assert/strict'
import {terrainPresentation} from '../src/terrain-presentation.js'
test('approved generated surface is the Selva default only; explicit legacy fallback and all photo probes remain separate',()=>{
  assert.deepEqual(terrainPresentation(0),{generated:true,detail:null})
  assert.deepEqual(terrainPresentation(0,{procedural:'0'}),{generated:false,detail:null})
  assert.deepEqual(terrainPresentation(0,{photoDiagnostic:'legacy'}),{generated:false,detail:null})
  assert.deepEqual(terrainPresentation(0,{photoDiagnostic:'normal'}),{generated:false,detail:{normal:true,roughness:false}})
  assert.deepEqual(terrainPresentation(0,{photoDiagnostic:'rough'}),{generated:false,detail:{normal:false,roughness:true}})
  assert.deepEqual(terrainPresentation(0,{photoDiagnostic:'both'}),{generated:false,detail:{normal:true,roughness:true}})
  assert.deepEqual(terrainPresentation(0,{procedural:'1',photoDiagnostic:'both'}),{generated:true,detail:null})
  for(let i=1;i<8;i++){for(const procedural of [null,'0'])assert.deepEqual(terrainPresentation(i,{procedural}),{generated:false,detail:null});assert.deepEqual(terrainPresentation(i,{procedural:'1'}),{generated:true,detail:null})}
})
