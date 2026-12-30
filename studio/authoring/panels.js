import {clouds} from './clouds.js'
import {worldPanels} from './world-panels.js'
import {behaviorSchema} from '@travessia/engine/behavior'
import {postureRecipe} from './behavior.js'
import {surfacePresets,surfaceRecipe} from '@travessia/engine/pbr-surfaces'
import {bindRecipe,emptyLibrary,kinds,saveRecipe,surfaces,check,socketsOf} from './library.js'
import {operationVfxTarget,operationVfxTargets} from '../operation-vfx.js'
import {compileStudioVfx} from '../vfx/capabilities.js'
import {performanceDraft} from './performance.js'
import {materialDraftKey,applySurfaceSelection} from '../material-library.js'

function element(tag,parent,text){
  const node=document.createElement(tag)
  if(text!==undefined)node.textContent=text
  parent.append(node)
  return node
}
function section(parent,id,title){
  const box=element('details',parent)
  box.id='recipe-'+id
  element('summary',box,title)
  return box
}
function field(box,id,title,type='number',value=''){
  const label=element('label',box,title)
  const input=element(type==='select'?'select':'input',label)
  input.id='recipe-'+id
  if(type!=='select')input.type=type
  if(type==='number')input.step='any'
  if(type==='checkbox')input.checked=value
  else input.value=value
  return input
}
function options(select,entries,preferred=select.value){
  select.replaceChildren(...entries.map(([id,text])=>new Option(text,id)))
  if(entries.some(([id])=>String(id)===String(preferred)))select.value=preferred
}
function button(parent,id,label,click){
  const el=element('button',parent,label)
  el.type='button'
  if(id)el.id='recipe-'+id
  el.onclick=click
  return el
}
function row(parent){
  const node=element('div',parent)
  node.className='studio-actions'
  return node
}
const title=e=>e.kind+' #'+e.id
const targetName=id=>({player:'Jogador',floor:'Solo',impact:'Impactos'})[id]??'#'+id
export function authoringPanels(root,{world,selected,commit,fx,hands,body,face,openEffect,openBehavior,capabilities}){
  const catalog=section(root,'library','Receitas do projeto')
  const current=field(catalog,'key','Receita','select')
  const actions=row(catalog)
  const target=field(catalog,'target','Alvo','select')
  const anchor=field(catalog,'anchor','Âncora','select')
  const loop=field(catalog,'loop','Repetir','checkbox',true)
  const links=element('div',catalog)
  const note=element('output',root)
  note.setAttribute('role','status')
  const status=(text,error=false)=>{note.textContent=text;note.toggleAttribute('data-error',error)}
  const safe=fn=>()=>{try{fn()}catch(error){status(error.message,true)}}
  const library=()=>world().studioRecipes??emptyLibrary()
  const worldPointEffects=new WeakMap()
  function worldPointEffect(r){
    if(r.kind!=='vfx')return false
    if(!worldPointEffects.has(r))worldPointEffects.set(r,!socketsOf(compileStudioVfx(r.data)).length)
    return worldPointEffects.get(r)
  }
  const item=()=>library().items.find(i=>i.key===current.value)
  const open=box=>{box.open=true;box.querySelector('summary').focus()}
  function save(kind,key,data){
    commit(d=>saveRecipe(d,kind,key,data))
    current.value=key;catalog.open=true;refreshLinks()
    status('Salva no projeto · '+key)
  }
  function duplicate(kind,key,data){
    let i=2,name
    do{name=key.slice(0,42)+'-'+i++}while(library().items.some(r=>r.key===name))
    save(kind,name,data)
    return name
  }
  fx.connect({save,duplicate})
  button(actions,'open','Editar',safe(()=>{
    const r=item()
    if(!r)return
    if(r.kind==='vfx')openEffect?openEffect(r):fx.open(r)
    if(r.kind==='surface'){surfaceName.value=r.key;paint(r.data);open(surface)}
    if(r.kind==='hands')hands.open(r)
    if(r.kind==='body')body(structuredClone(r))
    if(r.kind==='face')face(structuredClone(r))
    if(r.kind==='behavior'){
      if(openBehavior){openBehavior(structuredClone(r));return}
      profileName.value=r.key
      const [rest,alert]=r.data.states
      const values={...r.data.senses,hold:alert.hold,priority:r.data.transitions[0].priority,
        rest:rest.action.capabilities[0],alert:alert.action.capabilities[0]}
      for(const [key,input] of Object.entries(perception))input.value=values[key]
      open(behavior)
    }
  }))
  button(actions,'duplicate','Duplicar',safe(()=>{const r=item();if(r)duplicate(r.kind,r.key,r.data)}))
  button(actions,'delete','Excluir',safe(()=>{
    const r=item()
    if(!r)return
    check(!library().links.some(l=>l.key===r.key),'Desvincule a receita antes de excluir.')
    commit(d=>{d.studioRecipes.items=d.studioRecipes.items.filter(i=>i.key!==r.key)})
    status('Receita excluída. Use Desfazer para recuperar.')
  }))
  const attach=button(catalog,'bind','Vincular ao alvo',safe(()=>{
    const id=Number(target.value)||target.value
    commit(d=>bindRecipe(d,current.value,id,anchor.value,loop.checked))
    status('Vínculo salvo. Execute a simulação ou jogue para testar.')
  }))
  catalog.insertBefore(attach,links)
  function refreshAnchors(){
    const human=target.value==='player'||world().entities.find(e=>String(e.id)===target.value)?.kind==='actor'
    const effect=item()?.kind==='vfx'
    options(anchor,[['root','Origem'],...human&&effect?[['hand_l','Mão esquerda'],['hand_r','Mão direita'],['focus','Entre as mãos']]:[]])
    anchor.parentElement.hidden=!human||!effect
    loop.parentElement.hidden=['behavior','surface'].includes(item()?.kind)||target.value==='impact'||operationVfxTarget(target.value)!==undefined
  }
  function refreshLinks(){
    const r=item(),lib=library()
    for(const node of [actions,target.parentElement,links,attach])node.hidden=!r
    if(!r){anchor.parentElement.hidden=loop.parentElement.hidden=true;return}
    const choices=world().entities.filter(e=>r.kind==='vfx'||(['behavior','hands','body','face'].includes(r.kind)?e.kind==='actor':surfaces.includes(e.kind)))
    const special=['behavior','surface','body','face'].includes(r.kind)?[]:r.kind==='hands'?['player']:['player','floor','impact']
    const operationChoices=worldPointEffect(r)?operationVfxTargets(world()):[]
    const preferred=operationVfxTarget(target.value)!==undefined?target.value:selected()??target.value
    options(target,[...special.map(id=>[id,targetName(id)]),...choices.map(e=>[e.id,title(e)]),...operationChoices.map(c=>[c.target,c.label])],preferred)
    attach.disabled=!target.value
    refreshAnchors()
    links.replaceChildren()
    element('small',links,'Contrato v'+r.data.version+(r.kind==='hands'?' · revisão '+r.data.revision:''))
    for(const link of lib.links.filter(l=>l.key===r.key)){
      const line=row(links)
      const label=operationChoices.find(c=>c.target===link.target)?.label??targetName(link.target)
      element('span',line,label+' · '+link.anchor)
      button(line,null,'Desvincular',safe(()=>{
        commit(d=>{d.studioRecipes.links=d.studioRecipes.links.filter(l=>l.key!==link.key||l.target!==link.target)})
        status('Vínculo removido.')
      }))
    }
    for(const [slot,key] of Object.entries(world().building?.materials??{})){
      if(key===r.key)element('small',links,'Construção · '+slot)
    }
    if([lib.performance?.hands,lib.performance?.vfx].includes(r.key))element('small',links,'Em uso na ação do jogador.')
  }
  target.onchange=refreshAnchors
  current.onchange=refreshLinks

  const surface=section(root,'surface','Material procedural')
  const sample=element('div',surface);sample.className='studio-material-sample';sample.hidden=true
  const sampleImage=element('img',sample);sampleImage.alt='Amostra de albedo'
  const sampleLabel=element('small',sample)
  const surfaceName=field(surface,'material','Nome no projeto','text','pedra')
  const preset=field(surface,'preset','Família','select')
  options(preset,Object.keys(surfacePresets).map(id=>[id,id]),'stone')
  const attrs={},detail={}
  const labels={seed:'Semente',color:'Albedo',accent:'Cor secundária',normal:'Normal',roughness:'Rugosidade',
    metalness:'Metal',opacity:'Opacidade',relief:'Relevo',scale:'Escala',variation:'Variação',dirt:'Sujeira',wear:'Desgaste'}
  for(const [key,label] of Object.entries(labels))attrs[key]=field(surface,key,label,['color','accent'].includes(key)?'color':'number')
  const more=section(surface,'detail','Detalhe multiescala')
  const useDetail=field(more,'fine','Ativar detalhe','checkbox',true)
  for(const [key,label] of Object.entries({meters:'Metros',direction:'Ângulo',macro:'Macro',meso:'Médio',micro:'Micro',
    contrast:'Contraste',cut:'Corte',stains:'Manchas',oxidation:'Oxidação',chips:'Lascas',deposits:'Depósitos'}))
    detail[key]=field(more,key,label)
  // Only wood accepts this optional field. Preserve old normalized recipe
  // identities when no bark is authored; preserve explicit zero if loaded.
  const bark=field(more,'bark','Casca (0–1)')
  const barkDensity=field(more,'barkDensity','Densidade das placas (0,5–2)')
  const morphology=section(surface,'morphology','Estrutura física · 2.0')
  const structureFields={},coatFields={},habitatFields={}
  for(const [key,label] of Object.entries({widthMm:'Largura (mm)',depthMm:'Profundidade (mm)',density:'Densidade',
    fissility:'Fissilidade',porosity:'Porosidade',coarse:'Fração grossa',compaction:'Compactação',strata:'Estratos'}))
    structureFields[key]=field(morphology,key,label)
  const coat=field(morphology,'coat','Camada','select')
  options(coat,[['none','Sem camada'],['moss','Musgo'],['silt','Sedimento']],'none')
  const coating=element('div',morphology)
  coatFields.coverage=field(coating,'coverage','Cobertura potencial')
  coatFields.thicknessMm=field(coating,'thicknessMm','Espessura (mm)')
  for(const [key,label] of Object.entries({humidity:'Umidade habitual',precipitation:'Precipitação habitual',shade:'Sombra',exposure:'Exposição'}))
    habitatFields[key]=field(coating,key,label)
  coat.onchange=()=>{coating.hidden=coat.value==='none'}
  const readNumbers=fields=>Object.fromEntries(Object.entries(fields).map(([k,f])=>[k,f.valueAsNumber]))
  let structure=null,originalDetail
  let authoredBark=false,authoredBarkDensity=false
  bark.oninput=()=>{authoredBark=true;barkDensity.parentElement.hidden=!(bark.valueAsNumber>0)}
  barkDensity.oninput=()=>{authoredBarkDensity=true}
  function paint(data){
    sample.hidden=true
    const raw=surfaceRecipe({...data,detail:data.detail??{version:1}})
    structure=raw.morphology
    originalDetail=raw.detail
    morphology.hidden=!structure
    if(structure){
      for(const [k,f] of Object.entries(structureFields))f.value=structure[k]
      coat.value=structure.coat?.kind??'none'
      coatFields.coverage.value=structure.coat?.coverage??.7
      coatFields.thicknessMm.value=structure.coat?.thicknessMm??9
      for(const [k,f] of Object.entries(habitatFields))f.value=structure.coat?.habitat[k]??.6
      coat.onchange()
    }
    preset.value=raw.preset;useDetail.checked=!!data.detail
    for(const key of Object.keys(attrs))attrs[key].value=raw[key]
    for(const key of Object.keys(detail))detail[key].value=raw.detail[key]
    authoredBark=Object.hasOwn(raw.detail,'bark')
    bark.value=raw.detail.bark??0
    authoredBarkDensity=Object.hasOwn(raw.detail,'barkDensity')
    barkDensity.value=raw.detail.barkDensity??1
    bark.parentElement.hidden=raw.preset!=='wood'
    barkDensity.parentElement.hidden=raw.preset!=='wood'||!(raw.detail.bark>0)
  }
  preset.onchange=()=>paint({version:1,preset:preset.value,detail:{version:1}})
  preset.onchange()
  function surfaceData(){
    const data={version:1,preset:preset.value}
    for(const [key,f] of Object.entries(attrs))data[key]=f.type==='color'?f.value:f.valueAsNumber
    if(useDetail.checked){
      if(structure){
        data.morphology={version:2,substrate:structure.substrate,...readNumbers(structureFields)}
        if(coat.value!=='none')data.morphology.coat={kind:coat.value,...readNumbers(coatFields),habitat:readNumbers(habitatFields)}
      }
      data.detail={...originalDetail,version:1,...Object.fromEntries(Object.entries(detail).map(([k,f])=>[k,f.valueAsNumber]))}
      if(preset.value==='wood'&&(authoredBark||bark.valueAsNumber!==0)){
        delete data.detail.barkDensity
        data.detail.bark=bark.valueAsNumber
        if(data.detail.bark>0&&(authoredBarkDensity||barkDensity.valueAsNumber!==1))data.detail.barkDensity=barkDensity.valueAsNumber
      }
    }
    return data
  }
  const surfaceActions=row(surface)
  button(surfaceActions,'save-surface','Salvar material',safe(()=>save('surface',surfaceName.value,surfaceData())))
  const applySurface=button(surfaceActions,'apply-surface','Aplicar à seleção',safe(()=>{
    const key=surfaceName.value,id=selected(),data=surfaceData()
    commit(d=>applySurfaceSelection(d,key,data,id))
    current.value=key;catalog.open=true;refreshLinks()
    status('Material aplicado · '+key+' · #'+id+'. Desfazer recupera o anterior.')
  }))
  applySurface.disabled=true
  element('small',surface,'Vincule a um bloco, esfera, plataforma ou alvo. Salve para usar também nos acabamentos de construção. O objeto na cena mostra o PBR real; a miniatura mostra apenas albedo.')
  function openMaterial(entry,thumbnail){
    surfaceName.value=materialDraftKey(world(),entry)
    paint(entry.recipe)
    sampleImage.src=thumbnail;sampleLabel.textContent=entry.label+' · '+entry.collectionLabel+' · Albedo original';sample.hidden=false
    applySurface.disabled=!surfaces.includes(world().entities.find(e=>e.id===selected())?.kind)
    open(surface);surface.scrollIntoView({block:'nearest'})
    status('Material da engine · '+entry.label+'. A cena ainda não foi alterada.')
  }

  const action=section(root,'action','Ação e atributos')
  const gesture=field(action,'hands','Gesto','select')
  const effect=field(action,'vfx','Efeito','select')
  const tool=field(action,'tool','Alvo da ferramenta','select')
  const timing=element('div',action)
  timing.className='recipe-phases'
  const controls={}
  for(const [key,label] of Object.entries({charge:'Carga',recovery:'Recuperação',cooldown:'Recarga'})){
    controls[key]=field(action,key,label+' · quadros a 60 Hz')
    controls[key].oninput=timeline
  }
  function timeline(){
    timing.replaceChildren()
    for(const [key,label] of [['charge','Carga'],['recovery','Saída']]){
      const t=element('span',timing,label+' '+(controls[key].valueAsNumber/60).toFixed(2)+' s')
      t.style.flexGrow=String(controls[key].valueAsNumber)
    }
  }
  const attr=section(action,'attributes','Atributos e modificador')
  for(const [key,label] of Object.entries({cost:'Custo',minimum:'Saldo mínimo',initial:'Saldo inicial',max:'Capacidade',
    speed:'Velocidade inicial · m/s',value:'Modificador da ferramenta',duration:'Duração · quadros',delay:'Atraso · quadros'}))
    controls[key]=field(attr,key,label)
  const resource=field(attr,'resource','ID do recurso','text')
  const power=field(attr,'power','ID da força','text')
  const operator=field(attr,'operator','Operação','select')
  options(operator,[['add','Somar'],['multiply','Multiplicar']])
  const stack=field(attr,'stack','Repetição','select')
  options(stack,[['renew','Renovar'],['replace','Substituir']])
  const targetCharge=field(attr,'target-charge','Consumir recurso do objeto ao aceitar ferramenta','checkbox',false)
  const targetInitial=field(attr,'target-initial','Saldo inicial do objeto')
  const targetCost=field(attr,'target-cost','Consumo por contato aceito')
  function syncTargetCharge(){targetInitial.disabled=targetCost.disabled=!targetCharge.checked}
  targetCharge.onchange=syncTargetCharge
  element('small',attr,'Opcional: o alvo dinâmico possui saldo independente do jogador, na mesma unidade. F só aplica o impulso se houver saldo e o contato físico for aceito.')
  element('small',action,'Segure Q até a saída para lançar. Solte antes para cancelar. F usa a ferramenta em um corpo próximo e apoiado. O impulso aceito ativa o modificador.')
  const buttons=row(action)
  button(buttons,'apply','Aplicar ação',safe(()=>{
    const p=structuredClone(library().performance??performanceDraft())
    const [r,s]=p.attributes.attributes,[m]=p.attributes.effects
    for(const k of ['charge','recovery','cooldown','cost','minimum'])p[k]=controls[k].valueAsNumber
    p.seed=world().seed;p.hands=gesture.value;p.vfx=effect.value;p.tool=Number(tool.value)
    r.id=resource.value;r.max=r.base=controls.max.valueAsNumber;r.current=controls.initial.valueAsNumber
    s.id=power.value;s.base=controls.speed.valueAsNumber
    m.stack=stack.value;m.duration=controls.duration.valueAsNumber;m.delay=controls.delay.valueAsNumber
    m.modifier={op:operator.value,value:controls.value.valueAsNumber,attribute:s.id}
    if(targetCharge.checked){p.version=2;p.toolCharge={initial:targetInitial.valueAsNumber,cost:targetCost.valueAsNumber}}
    else {p.version=1;delete p.toolCharge}

    commit(d=>{(d.studioRecipes??=emptyLibrary()).performance=p})
    status('Ação vinculada ao jogador.')
  }))
  const remove=button(buttons,'disable','Desativar',safe(()=>{
    commit(d=>{delete d.studioRecipes.performance})
    status('Ação desativada.')
  }))
  const behavior=section(root,'behavior','Comportamento contextual')
  const profileName=field(behavior,'profile','Nome no projeto','text','sentinela')
  const perception={}
  const schema=behaviorSchema.properties
  for(const [id,text,value,limits] of [
    ['range','Visão · m',9,schema.senses.properties.range],
    ['halfAngle','Meio ângulo · rad',3.14,schema.senses.properties.halfAngle],
    ['memory','Memória · s',2,schema.senses.properties.memory],
    ['hold','Permanência · quadros',30,schema.states.items.properties.hold],
    ['priority','Prioridade de alerta',5,schema.transitions.items.properties.priority],
  ]){
    const f=perception[id]=field(behavior,id,text,'number',value)
    f.min=limits.minimum;f.max=limits.maximum;f.step=limits.type==='integer'?1:'any'
  }
  for(const [key,label,value] of [['rest','Em repouso','idle'],['alert','Ao ver o jogador','interact']]){
    const input=perception[key]=field(behavior,key,label,'select')
    options(input,capabilities.map(k=>[k,k]),value)
  }
  element('small',behavior,'Repouso → visão → alerta. Ao perder a pista, o agente aguarda a memória expirar para retornar ao repouso.')
  const presetBehavior=()=>postureRecipe(Object.fromEntries(Object.entries(perception).map(([k,f])=>[k,f.type==='number'?f.valueAsNumber:f.value])))
  button(behavior,'save-profile','Salvar perfil',safe(()=>save('behavior',profileName.value,presetBehavior())))
  if(openBehavior)button(behavior,'open-behavior','Editor de estados',safe(()=>openBehavior({kind:'behavior',key:profileName.value,data:presetBehavior()})))

  const storm=section(root,'storm','Descarga ambiental')
  const warning=field(storm,'warning','Aviso visual','select')
  const strike=field(storm,'impact','Efeito no solo','select')
  const weather={}
  for(const [k,text] of Object.entries({minX:'X mínimo',maxX:'X máximo',minZ:'Z mínimo',maxZ:'Z máximo',
    min:'Intervalo mínimo · quadros',max:'Intervalo máximo · quadros',lead:'Antecedência · quadros',
    radius:'Raio · m',threshold:'Intensidade mínima',debit:'Consumo do recurso'}))
    weather[k]=field(storm,k,text)
  const stormTools=row(storm)
  button(stormTools,'enable-storm','Aplicar evento',safe(()=>{
    const {minX,maxX,minZ,maxZ,min,max,lead,radius,threshold,debit}=Object.fromEntries(
      Object.entries(weather).map(([k,f])=>[k,f.valueAsNumber]))
    check(threshold>0,'Informe um limiar acima de zero.')
    commit(d=>{
      d.stormEvent={warning:warning.value,impact:strike.value,cost:debit,recipe:{
        version:1,id:'storm',effect:'exposure',threshold,interval:[min,max],warningTicks:lead,radius,maxTargets:1,
        bounds:{minX,maxX,minZ,maxZ}}}
    })
    status('Evento salvo. Selecione Exterior natural e Tempestade em Mundo para testar.')
  }))
  const disableStorm=button(stormTools,'disable-storm','Desativar',safe(()=>commit(d=>{delete d.stormEvent})))
  element('small',storm,'O clima controla a intensidade. A descarga só consome o recurso quando o jogador está exposto e dentro do raio.')
  let previousStorm
  function syncStorm(optionsList){
    const event=world().stormEvent
    disableStorm.disabled=!event
    const signature=JSON.stringify(event??null),changed=previousStorm!==signature
    options(warning,optionsList,changed?event?.warning:warning.value)
    options(strike,optionsList,changed?event?.impact:strike.value)
    if(!changed)return
    previousStorm=signature
    const r=event?.recipe
    const values=r?{...r.bounds,min:r.interval[0],max:r.interval[1],lead:r.warningTicks,radius:r.radius,
      threshold:r.threshold,debit:event.cost}:{minX:-4,maxX:4,minZ:-4,maxZ:4,min:180,max:300,lead:45,radius:2,threshold:.5,debit:0}
    for(const [key,input] of Object.entries(weather))input.value=values[key]
  }
  const syncSky=clouds(document.getElementById('lab-env-fields'),{world,commit},{section,field,element,button,row})
  const syncWorld=worldPanels(root,{world,commit},{section,field,options,element,button,row,safe,status})
  let previous
  function sync(){
    syncSky()
    syncWorld()
    applySurface.disabled=!surfaces.includes(world().entities.find(e=>e.id===selected())?.kind)
    const lib=library(),p=lib.performance??performanceDraft()
    options(current,lib.items.length?lib.items.map(i=>[i.key,kinds[i.kind].label+' · '+i.key]):[['','Nenhuma receita salva']])
    refreshLinks()
    const choices=kind=>lib.items.filter(i=>i.kind===kind).map(i=>[i.key,i.key])
    syncStorm(choices('vfx'))
    const changed=JSON.stringify(p)!==previous
    options(gesture,choices('hands'),changed?p.hands:gesture.value)
    options(effect,choices('vfx'),changed?p.vfx:effect.value)
    options(tool,[[0,'Desativada'],...world().entities.filter(e=>e.solid&&(e.kind==='ball'||e.dynamic)).map(e=>[e.id,title(e)])],changed?p.tool:tool.value)
    remove.disabled=!lib.performance
    if(changed){
      const [r,s]=p.attributes.attributes,[m]=p.attributes.effects
      resource.value=r.id;power.value=s.id;operator.value=m.modifier.op;stack.value=m.stack
      targetCharge.checked=p.version===2
      targetInitial.value=p.toolCharge?.initial??r.current
      targetCost.value=p.toolCharge?.cost??p.cost
      syncTargetCharge()

      const values={...p,initial:r.current,max:r.max,speed:s.base,value:m.modifier.value,duration:m.duration,delay:m.delay}
      for(const [key,input] of Object.entries(controls))input.value=values[key]
      previous=JSON.stringify(p)
      timeline()
    }
  }
  return {sync,save,openMaterial}
}
