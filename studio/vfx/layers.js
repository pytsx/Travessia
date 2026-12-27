import {vfxOperators,vfxProperties} from '@travessia/engine/vfx'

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
    const note=document.createElement('small')
    note.textContent='Grafo v2 · '+recipe.components.length+' / '+vfxProperties.layers+' camadas'
    parent.append(note)
  }
}
