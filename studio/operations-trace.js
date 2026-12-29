import {fixedStep} from '@travessia/engine'
import {publicationObjectiveText} from './publication-objective.js'
import {operationTrace} from './operations-authoring.js'

// Mount in the existing play HUD, separate from editor controls. The host
// supplies its actual accepted trace (never inferred from animation/focus).
export function mountOperationsTrace(mount){
  const dom=mount.ownerDocument,output=dom.createElement('output')
  output.id='ops-runtime';output.setAttribute('aria-label','Objetivo autorado');output.hidden=true
  const holdProgress=dom.createElement('progress')
  holdProgress.id='ops-hold-progress';holdProgress.hidden=true
  holdProgress.setAttribute('aria-label','Permanência contínua na área')
  mount.append(output,holdProgress)
  let lastText='',lastTitle=''
  return Object.freeze({
    update(authoring,state,accepted,{diagnostics=true}={}){
      const trace=operationTrace(authoring,state,accepted)
      output.hidden=!state
      holdProgress.hidden=!trace.hold
      if(trace.hold){
        holdProgress.max=trace.hold.durationTicks;holdProgress.value=trace.hold.elapsedTicks
      }
      const {title,text}=publicationObjectiveText(trace,{diagnostics,fixedStep})
      if(title!==lastTitle){output.title=lastTitle=title}
      if(text!==lastText){output.textContent=lastText=text}
    },
    clear(){output.hidden=holdProgress.hidden=true;holdProgress.value=0;output.textContent=lastText='';output.title=lastTitle=''},
    dispose(){output.remove();holdProgress.remove()}
  })
}
