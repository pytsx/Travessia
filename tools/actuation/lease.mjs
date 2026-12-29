// Include the trial inside the existing Studio and native controller fixtures.
import {registerHooks} from 'node:module'
import assert from 'node:assert/strict'
registerHooks({load(url,context,next){
  const file=next(url,context)
  if(!url.endsWith('/articulation/controller.js'))return file
  const source=Buffer.from(file.source).toString()
  const key='const next=physics.attachBody({rig,recipe:config,'
  assert.equal(source.split(key).length,2)
  const mode=process.env.MODE??'integrated'
  if(mode==='integrated'){
    const option='predictContacts:explicitHandoff,adaptiveReach,loadShapes'
    assert.equal(source.split(option).length,2)
    return {...file,source:source.replace(option,'predictContacts:explicitHandoff,adaptiveReach:true,loadShapes')}
  }
  return {...file,source:"import {motorStudy} from '../../../tools/actuation/cooperation.mjs'\n"+source.replace(key,
    key+'motorStudy:config.recovery?.contactTransfer&&motorStudy({mode:'+JSON.stringify(mode)+'}),')}
}})
