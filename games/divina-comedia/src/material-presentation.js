import { chapterEdit } from './mundo.js'

// One choice, shared by bark and terrain. Existing explicit links retain
// their exact meaning (in particular matter=2 alone is the original A/B arm).
export function resolveDivinaMaterialPresentation(chapter,params,official=false){
  const explicit=params.has('matter')
  const structural=chapter===0&&(explicit?params.get('matter')==='2':official)
  const relations=structural&&(params.has('relations')?params.get('relations')==='1':official&&!explicit)
  return {structural,relations}
}

export function divinaMaterialPresentation(game,params=new URLSearchParams(globalThis.location?.search)){
  // Only the ordinary Divina release acquires the new default. Authored
  // documents, Studio chapter previews, research and test builds retain
  // their previous flags unless explicitly requested by the original URL.
  const official=typeof __TEST__!=='undefined'&&!__TEST__&&
    !(typeof __RESEARCH_PREVIEW__!=='undefined'&&__RESEARCH_PREVIEW__)&&
    !(typeof __MOTOR_TRAINING_PREVIEW__!=='undefined'&&__MOTOR_TRAINING_PREVIEW__)&&
    !game.voxelMode&&!game.dizimoPreview&&!chapterEdit(game.i)&&
    !globalThis.document?.getElementById?.('travessia-studio-start')
  // All three geological research arms use the same approved material policy.
  // Explicit bookmarks still override that policy exactly as in the release.
  return resolveDivinaMaterialPresentation(game.i,params,official||game.geologyStudy===true)
}
