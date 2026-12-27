import {constructionKinds,finishes,planArchitecture} from '@travessia/engine/architecture'
import {transformGroup} from './assemblies.js'
import {check} from './library.js'

const dimensions={wall:[4,2.4,.2],floor:[4,.16,3],column:[.4,3,.4],door:[1.4,2.4,.2],window:[1.6,1.4,.2],
  fence:[3,1,.18],stairs:[3,1.2,1.8],ramp:[4,.6,1.8],walkway:[4,1,2],roof:[4,.9,3],facade:[6,3,.25],
  arch:[3,2.8,.4],canopy:[3,.28,2]}
const label={wall:'Parede',floor:'Piso',stairs:'Escada',ramp:'Rampa',column:'Coluna',door:'Porta',window:'Janela',
  arch:'Arco',canopy:'Cobertura',roof:'Telhado',facade:'Fachada',fence:'Cerca',walkway:'Ponte'}
export function worldPanels(root,{world,commit},{section,field,options,element,button,row,safe,status}){
  const group=section(root,'group','Seleção e conjuntos')
  const many=field(group,'many','Objetos · Ctrl ou Shift para combinar','select')
  many.multiple=true;many.size=5
  const name=field(group,'prefab','Nome do conjunto','text','conjunto')
  const list=field(group,'prefabs','Conjuntos da cena','select')
  const ids=()=>[...many.selectedOptions].map(o=>Number(o.value))
  const choose=values=>{for(const o of many.options)o.selected=values.includes(Number(o.value))}
  list.onchange=()=>choose(world().prefabs?.find(p=>p.name===list.value)?.ids??[])
  const tools=row(group)
  button(tools,'group-save','Guardar seleção',safe(()=>{
    const members=ids()
    commit(d=>{
      const prefabs=d.prefabs??=[]
      check(!prefabs.some(p=>p.name===name.value),'Escolha outro nome para guardar esta seleção.')
      prefabs.push({name:name.value,ids:members})
    })
    list.value=name.value
    status('Conjunto salvo. Cópias reutilizam os materiais e receitas.')
  }))
  button(tools,'group-drop','Esquecer conjunto',safe(()=>{
    if(!list.value)return
    commit(d=>{d.prefabs=d.prefabs.filter(p=>p.name!==list.value);if(!d.prefabs.length)delete d.prefabs})
  }))
  const offset=['x','y','z'].map((k,i)=>field(group,'delta-'+k,'Deslocamento '+k.toUpperCase()+' · m','number',i===0?2:0))
  const snap=field(group,'snap','Ajustar deslocamento à grade','checkbox',true)
  const apply=row(group)
  for(const [id,text] of [['move','Mover'],['copy','Instanciar']])button(apply,id,text,safe(()=>{
    commit(d=>transformGroup(d,ids(),offset.map(f=>f.valueAsNumber),id==='copy',snap.checked))
    status('Conjunto atualizado em uma revisão.')
  }))
  const box=section(root,'structure','Construção paramétrica')
  const current=field(box,'parts','Peça','select')
  const key=field(box,'part-id','ID da peça','text','parede')
  const kind=field(box,'kind','Tipo','select')
  options(kind,Object.keys(constructionKinds).map(k=>[k,label[k]??k]))
  const size=['Largura','Altura','Profundidade'].map((k,i)=>field(box,'size-'+i,k+' · m','number'))
  const turn=field(box,'turn','Giro','select')
  options(turn,[0,1,2,3].map(i=>[i,i*90+'°']))
  const target=field(box,'join','Encaixar em','select')
  const face=field(box,'face','Face do destino','select')
  const via=field(box,'via','Face da peça','select')
  const ports=['left','right','front','back','top','bottom','start','end'].map(id=>[id,id])
  options(face,ports,'right');options(via,ports,'left')
  const pos=['x','y','z'].map((k,i)=>field(box,'at-'+k,k.toUpperCase()+' global · m','number',[4,0,-1][i]))
  const extras={}
  for(const [k,text] of Object.entries({count:'Divisões',jitter:'Variação',open:'Aberto',trim:'Frisos',rails:'Guarda-corpo',railHeight:'Altura do corrimão'})){
    const toggle=['open','trim','rails'].includes(k)
    extras[k]=field(box,'part-'+k,text,toggle?'checkbox':'number',toggle?k==='rails':'')
  }
  const types=()=>{for(const [k,f] of Object.entries(extras))f.parentElement.hidden=!constructionKinds[kind.value].includes(k)}
  kind.onchange=()=>{
    const defaults=dimensions[kind.value]
    if(defaults)size.forEach((input,i)=>input.value=defaults[i])
    for(const f of Object.values(extras))if(f.type==='number')f.value=''
    types()
  }
  kind.onchange()
  target.onchange=()=>{
    for(const f of pos)f.parentElement.hidden=!!target.value
    for(const f of [face,via])f.parentElement.hidden=!target.value
  }
  const parts=()=>world().building?.recipe.elements??[]
  const targets=()=>options(target,[['','Posição livre'],...parts().filter(p=>p.id!==current.value).map(p=>[p.id,p.id])])
  function load(){
    const p=parts().find(e=>e.id===current.value)
    targets()
    key.disabled=!!p
    if(p){
      kind.value=p.kind;key.value=p.id;turn.value=p.turn??0
      size.forEach((f,i)=>f.value=p.size[i])
      target.value=p.join?.to??''
      if(p.at)pos.forEach((f,i)=>f.value=p.at[i])
      if(p.join){face.value=p.join.face;via.value=p.join.via}
      for(const [k,f] of Object.entries(extras)){
        if(f.type==='checkbox')f.checked=p[k]??(k==='rails')
        else f.value=p[k]??''
      }
    }else{key.value='peca-'+(parts().length+1);target.value=''}
    target.onchange();types()
  }
  current.onchange=load
  const controls=row(box)
  button(controls,'build','Aplicar peça',safe(()=>{
    const id=key.value
    const part={id,kind:kind.value,size:size.map(f=>f.valueAsNumber),turn:Number(turn.value)}
    if(target.value)part.join={to:target.value,face:face.value,via:via.value}
    else part.at=pos.map(f=>f.valueAsNumber)
    for(const k of constructionKinds[part.kind]){
      const f=extras[k]
      if(f.type==='checkbox')part[k]=f.checked
      else if(f.value!=='')part[k]=f.valueAsNumber
    }
    commit(d=>{
      const b=d.building??={recipe:{version:1,seed:d.seed,elements:[]},materials:{}}
      const i=b.recipe.elements.findIndex(e=>e.id===current.value)
      if(i<0)b.recipe.elements.push(part)
      else{
        const previous=b.recipe.elements[i]
        if(previous.bind)part.bind=previous.bind
        if(part.join&&previous.join?.offset)part.join.offset=previous.join.offset
        b.recipe.elements[i]=part
      }
    })
    current.value=id;load();status('Peça integrada à cena.')
  }))
  button(controls,'remove-part','Remover peça',safe(()=>{
    if(!current.value)return
    commit(d=>{
      const recipe=d.building.recipe
      recipe.elements=recipe.elements.filter(e=>e.id!==current.value)
      if(!recipe.elements.length)delete d.building
    })
    load()
  }))
  const slot=field(box,'slot','Acabamento','select')
  options(slot,Object.keys(finishes).map(k=>[k,k]))
  const surface=field(box,'finish','Material vinculado','select')
  slot.onchange=()=>{surface.value=world().building?.materials[slot.value]??''}
  button(box,'finish-apply','Aplicar acabamento',safe(()=>{
    commit(d=>{
      check(d.building,'Crie uma peça primeiro.')
      if(surface.value)d.building.materials[slot.value]=surface.value
      else delete d.building.materials[slot.value]
    })
    status('Acabamento aplicado.')
  }))
  const info=element('small',box)
  let previous
  return ()=>{
    const doc=world(),members=ids()
    options(many,doc.entities.map(e=>[e.id,'#'+e.id+' · '+e.kind]))
    choose(members)
    options(list,[['','Escolher conjunto'],...(doc.prefabs??[]).map(p=>[p.name,p.name])])
    options(surface,[['','Padrão da peça'],...(doc.studioRecipes?.items??[]).filter(r=>r.kind==='surface').map(i=>[i.key,i.key])])
    const state=JSON.stringify(doc.building??null)
    if(previous===state)return
    previous=state
    options(current,[['','Nova peça'],...parts().map(p=>[p.id,(label[p.kind]??p.kind)+' · '+p.id])])
    load();slot.onchange()
    const plan=doc.building&&planArchitecture(doc.building.recipe)
    info.textContent=plan?plan.triangles+' triângulos · '+plan.colliders.length+' colisores · erro máx. '+plan.maxError.toFixed(3)+' m':'Alturas em relação à origem do mundo.'
  }
}
