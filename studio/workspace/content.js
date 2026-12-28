import {$,lab} from './adapter.js'
import {matches} from './model.js'
import {icon} from './icons.js'
const symbols={actor:'actor',ball:'sphere',platform:'group',target:'target',block:'cube',
  forest_oak_young:'tree',forest_oak_crooked:'tree',forest_oak_mature:'tree',forest_oak_spreading:'tree',tree_small_02:'tree',shrub_02:'grass',grass_bermuda_01:'grass',rock_07:'rock',glb:'cube',import:'open'}
const category=type=>({actor:'Personagens',glb:'Modelos GLB',import:'Importação',
  forest_oak_young:'Natureza',forest_oak_crooked:'Natureza',forest_oak_mature:'Natureza',forest_oak_spreading:'Natureza',tree_small_02:'Natureza',shrub_02:'Natureza',rock_07:'Natureza',grass_bermuda_01:'Natureza'})[type] || 'Objetos'
const short=name=>name.split(' · ')[0].replace(' com fundação','').replace(' articulado','')
export function outliner(api,onPick) {
  const list=$('ws-list'),search=$('ws-search'),filter=$('ws-kind'),closed=new Set()
  let previous='',selected='',entities=[]
  function refresh(force=false) {
    const next=api.objects(),key=JSON.stringify(next)
    const changed=selected!==api.selected
    selected=api.selected
    const pick=changed&&next.find(e=>e.id===selected)
    if(pick){
      if(!matches(search.value,pick.name,'#'+pick.id,category(pick.type))){search.value='';force=true}
      if(filter.value&&filter.value!==category(pick.type)){filter.value='';force=true}
    }
    if (key!==previous||force) {
      const focus=document.activeElement?.dataset.entity
      if(key!==previous){
        const value=filter.value
        filter.replaceChildren(new Option('Todos os tipos',''))
        for(const group of new Set(next.map(e=>category(e.type))))filter.add(new Option(group,group))
        if(Array.from(filter.options).some(o=>o.value===value))filter.value=value
      }
      previous=key
      entities=next
      $('ws-count').textContent=String(next.length)
      const groups=new Map()
      for(const e of next){
        const group=category(e.type)
        if(filter.value&&group!==filter.value)continue
        if(!matches(search.value,e.name,'#'+e.id,group))continue
        if(!groups.has(group))groups.set(group,[])
        groups.get(group).push(e)
      }
      list.replaceChildren()
      for(const [name,items] of [...groups].sort((a,b)=>a[1].length-b[1].length)){
        const group=document.createElement('details'),title=document.createElement('summary')
        group.open=!!search.value||!closed.has(name)
        title.innerHTML=icon('down')+icon('group')+name+'<span>'+items.length+'</span>'
        group.append(title)
        group.ontoggle=()=>{if(group.isConnected&&!search.value)group.open?closed.delete(name):closed.add(name)}
        for(const e of items){
          const row=document.createElement('button')
          row.dataset.entity=e.id
          row.dataset.symbol=symbols[e.type]||'cube'
          row.title=e.name+' #'+e.id+' · Duplo clique para enquadrar'
          row.innerHTML=icon(symbols[e.type])+'<span></span><small></small>'
          row.querySelector('span').textContent=short(e.name)
          row.querySelector('small').textContent='#'+e.id
          row.onclick=()=>{api.choose(e.id);onPick()}
          row.ondblclick=api.focus
          group.append(row)
        }
        list.append(group)
      }
      if(!groups.size)list.innerHTML='<p>'+(next.length?'Nenhum resultado.':'Cena vazia. Use + para inserir um objeto.')+'</p>'
      if(focus)list.querySelector('[data-entity="'+focus+'"]')?.focus({preventScroll:true})
    }
    list.querySelector('[aria-current]')?.removeAttribute('aria-current')
    const active=list.querySelector('[data-entity="'+selected+'"]')
    if(active){
      active.setAttribute('aria-current','true')
      if(changed){active.parentElement.open=true;active.scrollIntoView({block:'nearest'})}
    }
    const entity=entities.find(e=>e.id===selected)
    $('ws-selected').hidden=!entity
    $('ws-none').hidden=!!entity
    $('ws-unselect').disabled=!entity
    if(entity){
      $('ws-type').innerHTML=icon(symbols[entity.type])
      $('ws-name').textContent=short(entity.name)+' #'+entity.id
      $('ws-detail').textContent=category(entity.type)+'  /  '+entity.name
      $('ws-rule').textContent=!api.state.transform.rotate?'A fundação mantém a plataforma alinhada à grade.':'Escala uniforme. Altura relativa ao solo.'
    }
  }
  filter.onchange=search.oninput=()=>refresh(true)
  search.onkeydown=e=>{
    if(e.key==='Enter'){const row=list.querySelector('button');row?.click();row?.focus()}
    if(e.key==='Escape'){search.value='';refresh(true);lab('canvas').focus()}
  }
  list.onkeydown=e=>{
    if(!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return
    const visible=Array.from(list.querySelectorAll('summary,details[open] button'))
    const i=visible.indexOf(e.target),index=e.key==='Home'?0:e.key==='End'?visible.length-1:i+(e.key==='ArrowUp'?-1:1)
    e.preventDefault()
    visible[index]?.focus()
  }
  refresh(true)
  return refresh
}
export function library(api,preferences,save,arm) {
  const search=$('ws-find'),filter=$('ws-filter'),grid=$('ws-assets')
  const catalogue=api.catalog().map(({type,name,source})=>[type,name,source])
  for(const key of new Set(catalogue.map(([type])=>category(type))))filter.add(new Option(key,key))
  function display(){
    grid.replaceChildren()
    for(const [type,name,source] of catalogue){
      const list=preferences.favorites,starred=list.includes(type)
      if(filter.value==='favorites'?!starred:filter.value&&category(type)!==filter.value)continue
      if(!matches(search.value,name,source,category(type)))continue
      const tile=document.createElement('div')
      tile.className='ws-item'
      tile.dataset.symbol=symbols[type]
      tile.innerHTML='<button class="ws-asset">'+icon(symbols[type])+'<span></span></button><button class="ws-star">'+icon('star')+'</button>'
      const button=tile.firstElementChild,fav=tile.lastElementChild
      button.dataset.insert=type
      button.title=name+' · '+source+' · '+(type==='import'?'Selecione um arquivo incorporado':'Clique e posicione no terreno')
      button.querySelector('span').textContent=short(name)
      button.onclick=()=>{api.insert(type);arm(type)}
      fav.setAttribute('aria-pressed',String(starred))
      fav.setAttribute('aria-label','Favorito · '+name)
      fav.onclick=()=>{
        preferences.favorites=starred?list.filter(v=>v!==type):[...list,type]
        save()
        display()
        const item=grid.querySelector('[data-insert="'+CSS.escape(type)+'"]')
        ;(item?.nextElementSibling??filter).focus()
      }
      grid.append(tile)
    }
    if(!grid.childElementCount)grid.innerHTML='<p>Nenhum item com este filtro.</p>'
  }
  search.oninput=filter.onchange=display
  display()
}
