import {readFileSync} from 'node:fs'
import {strict as assert} from 'node:assert'

// Optional test build. Select at acquisition only. No game, camera, actor,
// terrain or player code participates in the decision.
export const experiment={name:'articular-study',setup(b){
  b.onLoad({filter:/[\\/]articulation[\\/]controller\.js$/},({path})=>{
    const source=readFileSync(path,'utf8')
    const key='const next=physics.attachBody({rig,recipe:config,'
    assert.equal(source.split(key).length,2)
    const study=process.env.STUDY_PLAYER==='1'
      ? "config.recovery?.contactTransfer&&motorStudy({mode:'catch',...globalThis.studyOptions})"
      : "globalThis.studyOptions&&motorStudy(globalThis.studyOptions)"
    return {contents:"import {motorStudy} from './cooperation.js'\n"+source.replace(key,
      key+'motorStudy:'+study+','),loader:'js'}
  })
}}
