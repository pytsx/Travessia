import {readFileSync} from 'node:fs'
import {strict as assert} from 'node:assert'

// Optional test build. Select at acquisition only. No game, camera, actor,
// terrain or player code participates in the decision.
export const experiment={name:'articular-study',setup(b){
  b.onLoad({filter:/[\\/]articulation[\\/]controller\.js$/},({path})=>{
    const source=readFileSync(path,'utf8')
    const key='const next=physics.attachBody({rig,recipe:config,'
    assert.equal(source.split(key).length,2)
    const opts="globalThis.studyOptions"
    const study=opts+"&&("+opts+".testFactory??motorStudy)("+opts+".mode==='integrated'?{..."+opts+",mode:'observe'}:"+opts+")"
    const marker="predictContacts:explicitHandoff,adaptiveReach,loadShapes"
    assert.equal(source.split(marker).length,2)
    const selected=source.replace(marker,"predictContacts:explicitHandoff,adaptiveReach:adaptiveReach||globalThis.studyOptions?.mode==='integrated',loadShapes")
    const module="import {motorObserver as motorStudy} from './motor-observer.js'"
    return {contents:module+"\n"+selected.replace(key,
      key+'motorStudy:'+study+','),loader:'js'}
  })
}}
