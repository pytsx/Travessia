import {environmentValues} from '../environment.js'

// Opt-in endpoints for the engine's continuous weather sampler. Leave legacy skies untouched.
export function clouds(root,{world,commit},{section,field,element,button,row}){
  const box=section(root,'clouds','Nuvens e luz da tempestade')
  const modes={clear:'Céu limpo',rain:'Chuva',storm:'Tempestade',fog:'Neblina'}
  const inputs=[]
  function channel(parent,key,label,min,max,value,path){
    const f=field(parent,'cloud-'+key,label,'number',value)
    f.min=min;f.max=max;f.step=.01
    inputs.push({f,value,path})
  }
  for(const [mode,label] of Object.entries(modes)){
    const group=section(box,'clouds-'+mode,label)
    for(const [key,text,min,max,value] of [
      ['coverage','Cobertura',0,1,{clear:.72,rain:.83,storm:1,fog:.86}[mode]],
      ['densityBias','Densidade',-.25,.25,0],['formationScale','Escala',.5,2,1],
    ])channel(group,mode+'-'+key,text,min,max,value,['cloudProfile',mode,key])
  }
  const overcast=field(box,'overcast','Personalizar luz do céu','checkbox',false)
  for(const [mode,label] of Object.entries(modes))
    channel(box,mode+'-sky',label+' · céu encoberto',0,1,{clear:0,rain:.4,storm:.84,fog:.48}[mode],['cloudProfile',mode,'skyOvercast'])
  overcast.onchange=()=>{for(const {f,path} of inputs)if(path.at(-1)==='skyOvercast')f.parentElement.hidden=!overcast.checked}
  const optics=section(box,'clouds-light','Luz e névoa')
  for(const [key,label] of Object.entries({skyLight:'Céu',ambientLight:'Ambiente',fogLight:'Luz da névoa',fogDensity:'Densidade na tempestade'}))
    channel(optics,key,label,key==='fogDensity'?.6:.25,key==='fogDensity'?1.2:1,1,['stormAppearance',key])
  channel(optics,'rainFogDensity','Densidade na chuva',.6,1.2,1,['rainFogDensity'])
  const actions=row(box),note=element('output',box)
  note.setAttribute('role','status')
  function update(reset){
    try{
      const data=environmentValues(world())
      for(const k of ['cloudProfile','stormAppearance','rainFogDensity'])delete data[k]
      if(!reset)for(const {f,path} of inputs){
        if(path.at(-1)==='skyOvercast'&&!overcast.checked)continue
        if(!Number.isFinite(f.valueAsNumber)||f.valueAsNumber<Number(f.min)||f.valueAsNumber>Number(f.max)){
          f.closest('details').open=true
          f.focus()
          throw Error('Informe um valor entre '+f.min+' e '+f.max+'.')
        }
        const parent=path.slice(0,-1).reduce((node,k)=>node[k]??={},data)
        parent[path.at(-1)]=f.valueAsNumber
      }
      commit(doc=>{doc.environment=data})
      note.textContent=reset?'Céu original restaurado.':'Perfil salvo no ambiente.'
    }catch(error){note.textContent=error.message}
  }
  button(actions,'cloud-save','Aplicar perfil',()=>update(false))
  button(actions,'cloud-reset','Restaurar céu',()=>update(true))
  let last
  return ()=>{
    const env=environmentValues(world())
    const value=JSON.stringify([env.cloudProfile,env.stormAppearance,env.rainFogDensity])
    if(value===last)return
    last=value
    for(const {f,value,path} of inputs)f.value=path.reduce((node,k)=>node?.[k],env)??value
    overcast.checked=env.cloudProfile?.clear.skyOvercast!==undefined
    overcast.onchange()
    note.textContent=''
  }
}
