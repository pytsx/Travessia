import {terrainDocumentBounds} from './terrain-profile.js'
// Neutral DOM adapter. Uses the Lab's existing details/fieldset/label/output
// primitives and delegated history commit, not an independent document.
import {navigationPanel} from './navigation-panel.js'
import {validateNavigationProbe} from './navigation.js'

export const defaultNavigationProbe=Object.freeze({
  version:1,start:Object.freeze({x:-8,z:0}),end:Object.freeze({x:8,z:0}),
  observer:Object.freeze({yaw:Math.PI/2,range:24,halfAngle:1.35,memory:3})
})
const DEG=180/Math.PI
const specs=[
  ['start-x','Origem X','start','x',-31,31,.25,1],
  ['start-z','Origem Z','start','z',-31,31,.25,1],
  ['end-x','Destino X','end','x',-31,31,.25,1],
  ['end-z','Destino Z','end','z',-31,31,.25,1],
  ['yaw','Orientação do observador (°)','observer','yaw',-180,180,1,DEG],
  ['range','Alcance (m)','observer','range',1,32,.5,1],
  ['angle','Semiângulo de visão (°)','observer','halfAngle',.1*DEG,180,1,DEG],
  ['memory','Memória (s)','observer','memory',0,10,.25,1]
]
export function mountNavigationPanel(container,{document:readDocument,edit,ports,observe,show,clear,canEdit=()=>true,canCalculate=()=>true,onReport=()=>{}}){
  if(!container?.ownerDocument||![readDocument,edit,ports,observe,show,clear].every(f=>typeof f==='function'))throw TypeError('Invalid Studio navigation UI ports')
  const dom=container.ownerDocument
  function node(tag,text){const n=dom.createElement(tag);if(text)n.textContent=text;return n}
  const details=node('details'),summary=node('summary','Navegação e percepção'),enabled=node('input')
  enabled.type='checkbox';enabled.id='lab-nav-enabled'
  const enabledLabel=node('label','Diagnóstico de rota');enabledLabel.className='studio-inline';enabledLabel.prepend(enabled)
  const fieldset=node('fieldset'),inputs=new Map()
  for(const [id,label,, ,min,max,step] of specs){
    const input=node('input');input.type='number';input.id='lab-nav-'+id
    input.min=String(min);input.max=String(max);input.step=String(step)
    const field=node('label',label);field.append(input);fieldset.append(field);inputs.set(id,input)
  }
  const calculate=node('button','Calcular rota');calculate.type='button';calculate.id='lab-nav-calculate'
  const sample=node('button','Observar alvo');sample.type='button';sample.id='lab-nav-observe'
  const actions=node('div');actions.className='studio-actions';actions.append(calculate,sample);fieldset.append(actions)
  const output=node('output','Diagnóstico desativado.');output.id='lab-nav-result';output.setAttribute('aria-live','polite')
  const memory=node('output','Sem observação.');memory.id='lab-nav-observation';memory.setAttribute('aria-live','polite')
  const note=node('small','Rota estática nativa. A linha de visão consulta os objetos sólidos reais; não é uma análise completa de oclusão do terreno.')
  details.append(summary,enabledLabel,fieldset,output,memory,note);container.append(details)
  function report(result){
    output.dataset.state=result.state
    sample.disabled=!panel.ready
    if(result.state==='ready'||result.state==='unreachable'){
      const {route,stats}=result
      output.value=(route.points?'Rota '+route.distance.toFixed(2)+' m · '+route.points.length+' pontos':'Nenhuma rota completa.')+' · direta '+route.direct.toFixed(2)+' m · visão '+(route.blocked?'obstruída':'livre')
      Object.assign(output.dataset,{distance:route.distance===null?'':String(route.distance),direct:String(route.direct),points:String(route.points?.length??0),
        blocked:String(route.blocked),queries:String(stats.queries),staticSolids:String(stats.staticSolids)})
    }else{
      for(const k of ['distance','direct','points','blocked','queries','staticSolids'])delete output.dataset[k]
      output.value=({disabled:'Diagnóstico desativado.',preparing:'Preparando malha de navegação…',unreachable:'Nenhuma rota completa.',invalidated:'Calcule a rota após editar o mundo.',error:result.message})[result.state]??''
    }
    onReport(output.value,memory.value,result.state)
  }
  const panel=navigationPanel({read:()=>({config:readDocument().navigation,ports:ports()}),show,clear,report})
  function sync(){
    const config=readDocument().navigation
    const bound=terrainDocumentBounds(readDocument()).playable-1
    for(const key of ['start-x','start-z','end-x','end-z']){inputs.get(key).min=String(-bound);inputs.get(key).max=String(bound)}
    enabled.checked=!!config;fieldset.disabled=!config
    const data=config??defaultNavigationProbe
    for(const [id,,group,key,,,,weight] of specs)inputs.get(id).value=String(weight===DEG?Number((data[group][key]*weight).toFixed(2)):data[group][key])
    sample.disabled=!panel.ready
  }
  function invalidate(){
    panel.invalidate();memory.value='Sem observação.'
    delete memory.dataset.mode;delete memory.dataset.point
    report({state:readDocument().navigation?'invalidated':'disabled'})
    sync()
  }
  function commit(config){
    try{
      if(!canEdit())throw Error('Finalize a operação atual antes de editar a rota.')
      if(config!==undefined)validateNavigationProbe(config,terrainDocumentBounds(readDocument()).playable)
      edit(doc=>{if(config===undefined)delete doc.navigation;else doc.navigation=structuredClone(config)})
      invalidate()
    }catch(error){sync();report({state:'error',message:error.message})}
  }
  enabled.onchange=()=>commit(enabled.checked?structuredClone(defaultNavigationProbe):undefined)
  for(const [id,,group,key,,,,weight] of specs)inputs.get(id).onchange=()=>{
    const current=readDocument().navigation
    if(!current)return sync()
    const config=structuredClone(current)
    config[group][key]=inputs.get(id).valueAsNumber/weight
    commit(config)
  }
  calculate.onclick=()=>{
    if(!canCalculate())return report({state:'error',message:'Pause a simulação e finalize a edição antes de calcular.'})
    panel.calculate()
  }
  function observeCurrent(){
    try{
      const {time,self,target}=observe(),result=panel.sample(time,self,target)
      if(!result)return
      const label={track:'Alvo percebido',investigate:'Última posição observada',idle:'Sem estímulo'}[result.mode]
      memory.dataset.mode=result.mode
      if(result.point){memory.dataset.point=JSON.stringify(result.point);memory.value=label+' · X '+result.point.x.toFixed(2)+' / Z '+result.point.z.toFixed(2)}
      else {delete memory.dataset.point;memory.value=label}
      onReport(output.value,memory.value,output.dataset.state)
      return result
    }catch(error){report({state:'error',message:error.message})}
  }
  sample.onclick=observeCurrent
  sync()
  return {element:details,sync,invalidate,calculate:panel.calculate,observe:observeCurrent,get ready(){return panel.ready},dispose(){panel.dispose();details.remove()}}
}
