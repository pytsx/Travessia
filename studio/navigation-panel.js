// UI lifecycle only. The authored document remains the single source of
// coordinates. The Lab supplies actual world/collider ports and rendering;
// this adapter never starts a render loop, physics world or nav simulation.
import {createStudioNavigationProbe} from './navigation.js'

export function navigationPanel({read,show,clear,report,build=createStudioNavigationProbe}){
  if(![read,show,clear,report,build].every(f=>typeof f==='function'))throw TypeError('Invalid navigation panel ports')
  let generation=0,active,closed=false
  function invalidate(){
    generation++
    active?.dispose();active=undefined
    clear()
  }
  async function calculate(){
    if(closed)return false
    invalidate()
    const token=generation
    let probe
    try{
      const {config,ports}=read()
      if(!config){report({state:'disabled'});return false}
      report({state:'preparing'})
      probe=await build(config,ports)
      if(closed||token!==generation){probe.dispose();return false}
      const route=probe.route()
      active=probe
      show(route)
      report({state:route.points?'ready':'unreachable',route,stats:probe.stats()})
      return true
    }catch(error){
      // A stale async rejection must not overwrite a new world's status.
      probe?.dispose()
      if(token!==generation||closed)return false
      active=undefined;clear();report({state:'error',message:error.message})
      return false
    }
  }
  function sample(time,self,target){
    if(closed||!active)return null
    if(active.current?.()===false){invalidate();report({state:'invalidated'});return null}
    // Called only by an explicit observation action or the existing fixed
    // update, not per render. No fabricated target or hidden future state.
    return active.observe(time,self,target)
  }
  return {calculate,sample,invalidate,dispose(){if(closed)return;closed=true;invalidate()},get ready(){return !!active}}
}

// Same human-readable native diagnostic in author preview and published play.
export function navigationReportText(result){
  if(result.state==='ready'||result.state==='unreachable'){
    const {route}=result
    return (route.points?'Rota '+route.distance.toFixed(2)+' m · '+route.points.length+' pontos':'Nenhuma rota completa.')+' · direta '+route.direct.toFixed(2)+' m · visão '+(route.blocked?'obstruída':'livre')
  }
  return ({disabled:'Diagnóstico desativado.',preparing:'Preparando malha de navegação…',unreachable:'Nenhuma rota completa.',invalidated:'Calcule a rota após editar o mundo.',error:result.message})[result.state]??''
}
export function navigationMemoryText(result){
  const label={track:'Alvo percebido',investigate:'Última posição observada',idle:'Sem estímulo'}[result.mode]
  return result.point?label+' · X '+result.point.x.toFixed(2)+' / Z '+result.point.z.toFixed(2):label
}
