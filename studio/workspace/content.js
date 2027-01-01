import {$,lab} from './adapter.js'
import {matches} from './model.js'
import {icon} from './icons.js'
const symbols={player:'actor',guide:'actor',ally:'actor',enemy:'actor',actor:'actor',ball:'sphere',platform:'group',target:'target',block:'cube',
  forest_oak_young:'tree',forest_oak_crooked:'tree',forest_oak_mature:'tree',forest_oak_spreading:'tree',tree_small_02:'tree',shrub_02:'grass',grass_bermuda_01:'grass',rock_07:'rock',glb:'cube',import:'open'}
const category=type=>type.startsWith('material:')?'Materiais':({player:'Personagens',guide:'Personagens',ally:'Personagens',enemy:'Personagens',actor:'Personagens',glb:'Modelos GLB',import:'Importação',
  forest_oak_young:'Natureza',forest_oak_crooked:'Natureza',forest_oak_mature:'Natureza',forest_oak_spreading:'Natureza',tree_small_02:'Natureza',shrub_02:'Natureza',rock_07:'Natureza',grass_bermuda_01:'Natureza'})[type] || 'Objetos'
const short=name=>name.split(' · ')[0].replace(' com fundação','').replace(' articulado','')
export function outliner(api,onPick) {
  const list=$('ws-list'),search=$('ws-search'),filter=$('ws-kind'),closed=new Set()
  let previous='',selected='',entities=[]
  function refresh(force=false) {
    for(const chapter of lab('chapters').children){
      chapter.hidden=!matches(search.value,chapter.textContent,chapter.title,chapter.dataset.search)
    }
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
    for(const row of list.querySelectorAll('[data-entity]'))row.toggleAttribute('data-member',api.state.group.includes(row.dataset.entity))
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
    if(e.key==='Enter'){const row=list.querySelector('button')??lab('chapters').querySelector('button:not([hidden])');row?.click();row?.focus()}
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
// A catalogue drag is an intent on one authoring revision, and its source
// tile owns the completion. Returning to edit mode is not a new drag.
export function catalogDragIntent(){
  let current
  const editable=state=>state.canEdit&&!state.playing
  return {
    start(type,source,state){
      if(!editable(state))return false
      current={type,source,revision:state.revision}
      return true
    },
    read(state){return current&&editable(state)&&current.revision===state.revision?current:undefined},
    get active(){return !!current},
    end(source){
      if(!current||source!==undefined&&source!==current.source)return false
      current=undefined
      return true
    }
  }
}
export function library(api,preferences,save,arm,onMaterial) {
  const search=$('ws-find'),filter=$('ws-filter'),grid=$('ws-assets')
  const catalogue=api.catalog()
  const canvas=lab('canvas')
  const drag=catalogDragIntent()
  let anchor
  const leave=()=>{if(drag.active)api.command('dragOver','',0,0)}
  const cancel=source=>{if(drag.end(source))api.command('dragOver','',0,0)}
  canvas.addEventListener('dragleave',leave)
  canvas.addEventListener('dragover',event=>{
    const intent=drag.read(api.state)
    if(intent){
      event.preventDefault();event.dataTransfer.dropEffect='copy'
      api.command('dragOver',intent.type,event.clientX,event.clientY)
    }
  })
  canvas.addEventListener('drop',async event=>{
    const intent=drag.read(api.state)
    if(!intent){cancel();return}
    event.preventDefault()
    // Resolve the ray before closing the drawer changes viewport dimensions.
    const type=intent.type
    cancel()
    if(event.shiftKey){
      const hit=api.command('hit',event.clientX,event.clientY)
      if(hit?.at){await api.command('insertAt',type,hit.at);arm(type);return}
    }
    if(await api.command('drop',type,event.clientX,event.clientY))arm(type)
  })
  for(const key of new Set(catalogue.map(({type})=>category(type))))filter.add(new Option(key,key))
  // Lazy native previews and albedo samples share the bounded visible queue.
  // No second material generator is bundled into the workspace shell.
  const thumbs=new Map(),queue=[]
  let scheduled=false
  const idle=fn=>globalThis.requestIdleCallback?requestIdleCallback(fn,{timeout:500}):setTimeout(fn,0)
  function next(){
    if(scheduled||!queue.length)return
    scheduled=true;idle(async()=>{
      const image=queue.shift()
      if(image?.isConnected&&image.closest('#ws-assets')?.getClientRects().length){
        const material=image.dataset.materialThumbnail,key=material?'material:'+material:image.dataset.preview
        try{
          if(!thumbs.has(key))thumbs.set(key,await api.command(material?'materialThumbnail':'preview',material??key))
          image.src=thumbs.get(key)
          image.hidden=false
          image.parentElement.querySelector('svg')?.remove()
        }catch{image.hidden=true}
      }
      else if(image?.isConnected)observer.observe(image.parentElement)
      scheduled=false;next()
    })
  }
  const observer=new IntersectionObserver(entries=>{
    for(const entry of entries)if(entry.isIntersecting){observer.unobserve(entry.target);queue.push(entry.target.querySelector("img"))}
    next()
  },{root:grid})
  function display(){
    observer.disconnect();queue.length=0;grid.replaceChildren()
    for(const {type,name,source,material} of catalogue){
      const list=preferences.favorites,starred=list.includes(type)
      if(filter.value==='favorites'?!starred:filter.value&&category(type)!==filter.value)continue
      if(!matches(search.value,name,source,category(type),material??''))continue
      const tile=document.createElement('div')
      tile.className='ws-item'
      tile.dataset.symbol=material?'material':symbols[type]
      tile.innerHTML='<button class="ws-asset">'+(material?'':icon(symbols[type]))+'<span></span></button><button class="ws-star">'+icon('star')+'</button>'
      const button=tile.firstElementChild,fav=tile.lastElementChild
      button.dataset.asset=type
      if(material){
        button.dataset.material=material
        button.title=name+' · '+source+' · Abrir material e aplicar à seleção'
        button.setAttribute('aria-label',name+' · Material')
        const image=document.createElement('img');image.className='ws-material-thumb';image.alt='Amostra de albedo';image.dataset.materialThumbnail=material
        button.prepend(image)
        if(thumbs.has(type))image.src=thumbs.get(type);else observer.observe(button)
        button.onclick=()=>{onMaterial();api.command('material',material)}
      }else{
        button.dataset.insert=type
        if(type!=='import'){
          const image=document.createElement('img')
          image.className='ws-object-thumb';image.dataset.preview=type;image.alt='';image.draggable=false
          button.prepend(image)
          if(thumbs.has(type)){image.src=thumbs.get(type);button.querySelector('svg')?.remove()}
          else observer.observe(button)
          button.draggable=true
          button.ondragstart=e=>{
            if(!drag.start(type,button,api.state)){e.preventDefault();return}
            e.dataTransfer.effectAllowed='copy';e.dataTransfer.setData('text/plain',name)
          }
          button.ondragend=()=>cancel(button)
        }
        button.title=name+' · '+source+' · '+(type==='import'?'Selecione um arquivo incorporado':'Clique e posicione no terreno')
        button.onclick=()=>{
          if(anchor&&type!=='import')api.command('insertAt',type,anchor)
          else api.insert(type)
          anchor=undefined;arm(type)
        }
      }
      button.querySelector('span').textContent=short(name)
      fav.setAttribute('aria-pressed',String(starred))
      fav.setAttribute('aria-label','Favorito · '+name)
      fav.onclick=()=>{
        preferences.favorites=starred?list.filter(v=>v!==type):[...list,type]
        save();display()
        const item=grid.querySelector('[data-asset="'+CSS.escape(type)+'"]')
        ;(item?.nextElementSibling??filter).focus()
      }
      grid.append(tile)
    }
    if(!grid.childElementCount)grid.innerHTML='<p>Nenhum item com este filtro.</p>'
  }
  search.oninput=filter.onchange=display
  $('ws-content').addEventListener('click',()=>{anchor=undefined})
  api.subscribe((a,b)=>{
    if(a.revision!==b.revision||a.playing||a.selected!==b.selected)anchor=undefined
    if(drag.active&&!drag.read(a))cancel()
  })
  display()
  return (category='',point)=>{
    anchor=point
    search.value='';filter.value=category;display();grid.scrollLeft=0;search.focus()
  }
}
