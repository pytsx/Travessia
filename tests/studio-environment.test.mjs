import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import { daylightFor } from '../engine/src/daylight.js'
import { blank, validate, makeWorld, studioSpec } from '../studio/world.js'
import { createOutdoorEnvironment, environmentDefaults, environmentValues, studioClimate } from '../studio/environment.js'
import { history } from '../studio/history.js'
test('optional environment is backward-compatible, strictly validated, undoable and serializable',()=>{
  const legacy=blank(), authored={...legacy,environment:{...environmentDefaults,mode:'outdoor',weather:'fog',hour:7,ground:0x52633b,hdr:true}}
  assert.equal(environmentValues(validate(legacy)).mode,'lab')
  assert.deepEqual(validate(JSON.parse(JSON.stringify(authored))),authored)
  for(const invalid of [{hour:24},{weather:'fake'},{hdr:1},{ground:-1},{unknown:true},{mode:'city'}])assert.throws(()=>validate({...authored,environment:{...authored.environment,...invalid}}),/Ambiente inválido/)
  const edits=history(legacy,{load:validate,validate})
  edits.edit(d=>{d.environment=authored.environment})
  assert.deepEqual(edits.document,authored);edits.undo();assert.deepEqual(edits.document,legacy);edits.redo();assert.deepEqual(edits.document,authored)
  assert.deepEqual(makeWorld(legacy).field.heights,makeWorld(authored).field.heights)
})
test('outdoor composes real sky, daylight, optical fog and weather; reset/dispose',()=>{
  const doc={...blank(),environment:{...environmentDefaults,mode:'outdoor',weather:'storm',hour:10}}
  const scene=new T.Scene(), env=createOutdoorEnvironment(scene,studioSpec,doc)
  let clock=studioClimate(doc,studioSpec)
  const start={...env.update(0,clock.state)}, density=scene.fog.density
  assert.ok(daylightFor(scene));assert.ok(scene.getObjectByName('Sky')?.material.userData.sky);assert.ok(scene.getObjectByName('Rain')?.visible)
  assert.ok(scene.fog.isFogExp2&&start.storm>.99&&start.rain>.99&&density>.016)
  assert.ok(env.update(2,clock.advance(2)).time>start.time)
  clock=studioClimate(doc,studioSpec);assert.deepEqual({...env.update(0,clock.state)},start)
  env.dispose();assert.equal(daylightFor(scene),undefined);assert.equal(scene.children.length,0)
  const clearDoc={...doc,environment:{...doc.environment,weather:'clear'}},clear=createOutdoorEnvironment(scene,studioSpec,clearDoc)
  assert.equal(clear.update(0,studioClimate(clearDoc,studioSpec).state).rain,0);assert.equal(scene.getObjectByName('Rain').visible,false);assert.ok(scene.fog.density<density)
  clear.dispose();assert.equal(scene.children.length,0)
})
