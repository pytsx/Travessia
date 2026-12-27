import {vfxOperators,vfxProperties} from '@travessia/engine/vfx'
import {requireStudioVfxType} from './capabilities.js'

// Index the editable leaves in the same order as compileVfx. Preserve group and preset identities.
export function leaves(doc){
  const result=[]
  function walk(array){
    for(const node of array){
      if(node.children)walk(node.children)
      else result.push({array,node})
    }
  }
  walk(doc.components)
  return result
}
export function addLayer(doc,type){
  requireStudioVfxType(type)
  const layer={type}
  if(doc.version===2||Object.hasOwn(vfxOperators,type)){
    if(doc.version===1){
      doc.version=2;doc.id='effect'
      doc.components.forEach((c,i)=>{c.id='layer'+i})
    }
    let i=0
    while(doc.components.some(n=>n.id==='layer'+i))i++
    layer.id='layer'+i
    if(['filament','flow'].includes(type))Object.assign(layer,{socket:'hand_l',to:'hand_r',size:.014})
  }
  doc.components.push(layer)
  return leaves(doc).length-1
}
export function removeLayer(doc,index){
  const {array,node}=leaves(doc)[index]
  array.splice(array.indexOf(node),1)
  function prune(a){
    for(const group of a.filter(n=>n.children)){
      prune(group.children)
      if(!group.children.length)a.splice(a.indexOf(group),1)
    }
  }
  prune(doc.components)
  return Math.min(index,leaves(doc).length-1)
}
export function controls(parent,c,recipe,sockets,set){
  parent.replaceChildren()
  function input(key,text,value,options){
    const label=document.createElement('label'),field=document.createElement(options?'select':'input')
    field.id='fx-'+key
    if(options)for(const name of new Set([...options,value]))field.add(new Option(name||'Origem',name))
    else {field.type='number';field.step='any'}
    field.value=value
    field.onchange=()=>set(key,options?field.value:field.valueAsNumber)
    label.append(text,field);parent.append(label)
    return field
  }
  const names=['',...sockets,...(recipe.anchors??[]).map(a=>a.id)]
  input('socket','Socket da camada',c.socket??'',names)
  if(['filament','flow'].includes(c.op)){
    input('to','Alvo',c.to,names.filter(Boolean))
    input('control','Controle do arco',c.control??'',names)
  }
  const labels={width:'Largura',segments:'Segmentos',length:'Comprimento',energy:'Emissão',
    bend:'Curvatura',noise:'Ruído',frequency:'Frequência',strands:'Fios',steps:'Divisões',taper:'Ponta',
    gravity:'Gravidade',spread:'Dispersão',turbulence:'Turbulência',aspect:'Proporção',spin:'Giro'}
  const keys=['width','segments','length','gravity','spread']
  if(recipe.version===2){
    keys.push('energy')
    if(['core','halo','sphere'].includes(c.op)){
      labels.power='Potência'
      keys.push('power')
    }
    if(['filament','flow'].includes(c.op))keys.push('bend','noise','frequency','strands','steps','taper')
    if(c.emits)keys.push('turbulence')
    if(['shard','sprite','fragments'].includes(c.op))keys.push('aspect','spin')
  }
  for(const key of keys)if(Number.isFinite(c[key]))input(key,labels[key],c[key])
  for(const [key,label] of [['sizeCurve','Escala'],['opacityCurve','Opacidade']]){
    const row=document.createElement('div'),title=document.createElement('small')
    row.className='recipe-curve'
    title.textContent=label+' ao longo da vida'
    parent.append(title,row)
    const values=c[key]
    values.forEach((v,i)=>{
      const point=document.createElement('input')
      point.type='range';point.min=0;point.max=4;point.step=.01;point.value=v
      point.setAttribute('aria-label',label+' · ponto '+(i+1))
      point.title=String(v)
      point.onchange=()=>set(key,values.with(i,point.valueAsNumber))
      row.append(point)
    })
    for(const [text,value] of [['−',values.slice(0,-1)],['+',values.concat(values.at(-1))]]){
      const b=document.createElement('button')
      b.textContent=text;b.disabled=value.length<2||value.length>16
      b.setAttribute('aria-label',(text==='+'?'Adicionar':'Remover')+' ponto de '+label)
      b.onclick=()=>set(key,value)
      row.append(b)
    }
  }
  if(recipe.version===2){
    dynamics(parent,c,recipe,set)
    const note=document.createElement('small')
    note.textContent='Grafo v2 · '+recipe.components.length+' / '+vfxProperties.layers+' camadas'
    parent.append(note)
  }
}

function dynamics(parent,c,recipe,set){
  function make(tag,root,text){
    const node=document.createElement(tag)
    if(text!==undefined)node.textContent=text
    root.append(node)
    return node
  }
  function button(root,text,action){
    const b=make('button',root,text)
    b.type='button'
    b.onclick=action
    return b
  }
  function field(label,type,value,options){
    const group=make('label',parent,label)
    const f=make(options?'select':'input',group)
    if(options)for(const choice of options)f.add(new Option(choice,choice))
    else{f.type=type;f.step='any'}
    f.value=value
    return f
  }
  const colors=(c.gradient??[]).map(x=>'#'+x.getHexString())
  make('small',parent,'Gradiente da camada')
  colors.forEach((color,i)=>{
    const input=field('Cor '+(i+1),'color',color)
    input.onchange=()=>set('gradient',colors.with(i,input.value))
  })
  const palette=make('div',parent)
  palette.className='studio-actions'
  button(palette,'Adicionar cor',()=>set('gradient',colors.length?[...colors,colors.at(-1)]:
    ['#'+c.color.getHexString(),'#ffffff'])).disabled=colors.length>=vfxProperties.gradientStops
  if(colors.length)button(palette,'Remover cor',()=>set('gradient',colors.length===2?'':colors.slice(0,-1)))

  const bindings=c.bind.map(b=>({field:b.field,input:b.input,range:[b.lo,b.hi],curve:b.curve,ease:b.ease,when:b.when}))
  make('small',parent,'Curvas paramétricas · multiplicadores')
  for(const [i,b] of bindings.entries()){
    const strip=make('div',parent)
    strip.className='recipe-curve'
    b.curve.forEach((v,j)=>{
      const slider=make('input',strip)
      slider.type='range';slider.min=0;slider.max=8;slider.step=.01;slider.value=v
      slider.setAttribute('aria-label',b.field+' por '+b.input+' · ponto '+(j+1))
      slider.title=String(v)
      slider.onchange=()=>set('bind',bindings.with(i,{...b,curve:b.curve.with(j,slider.valueAsNumber)}))
    })
    button(parent,'Remover '+b.field+' × '+b.input,()=>set('bind',bindings.filter((_,j)=>i!==j)))
  }
  const supported=vfxProperties.fields.filter(k=>Number.isFinite(c[k])&&
    (c.emits||!['speed','rate','radius'].includes(k))&&
    (['filament','flow'].includes(c.op)||!['bend','noise','frequency'].includes(k))&&
    (['core','halo','sphere'].includes(c.op)||k!=='power'))
  const output=field('Parâmetro',null,'size',supported)
  const source=field('Entrada',null,'age',[...vfxProperties.derived,...Object.keys(recipe.channels)])
  const ease=field('Interpolação',null,'smooth',['linear','smooth','step'])
  const min=field('Início da entrada','number',0),max=field('Fim da entrada','number',1)
  source.onchange=()=>{
    const range=recipe.channels[source.value]
    min.value=range?.min??0
    max.value=range?.max??(source.value==='time'?recipe.duration:1)
  }
  const add=button(parent,'Vincular curva',()=>set('bind',[...bindings,{
    field:output.value,input:source.value,ease:ease.value,range:[min.valueAsNumber,max.valueAsNumber],curve:[0,1,1,1],
  }]))
  add.id='fx-curve-add'
  add.disabled=bindings.length>=12
}
