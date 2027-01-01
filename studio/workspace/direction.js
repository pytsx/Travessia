import {sceneStrip} from './scene-strip.js'
import {beatEditor} from './story-beats.js'
import {$,lab} from './adapter.js'
import {icon} from './icons.js'
import {revealControl} from './context.js'
import {storyMap} from './story-map.js'

// A contextual click belongs to the pointer that began it. A new scene or
// unavailable authoring surface cancels that intent; unrelated pointers do not.
export function contextPointerPress(){
  let press=null
  const owner=e=>press!==null&&press.id===e.pointerId
  const distant=e=>Math.hypot(press.x-e.clientX,press.y-e.clientY)>=5
  return {
    start(e,canEdit){
      if(press&&!owner(e))return
      press=e.button===2&&canEdit?{x:e.clientX,y:e.clientY,id:e.pointerId}:null
    },
    move(e){if(owner(e)&&distant(e))press=null},
    cancel(e){if(owner(e))press=null},
    release(e,canEdit){
      if(!owner(e))return false
      const click=e.button===2&&canEdit&&!distant(e)
      press=null
      return click
    },
    reset(){press=null}
  }
}

export function direction({root,api,ui,browse,storyMode,requestRemoval,routes,worldCanvas}){
  const view=$('ws-view'),canvas=lab('canvas')
  const mount=(name,parent=view)=>{
    const node=document.createElement('div')
    node.id='ws-'+name;parent.append(node);return node
  }
  const dock=mount('director'),menu=mount('popup',root),focus=mount('task',$('ws-right'))
  const button=(parent,name,glyph,action,key)=>{
    const b=document.createElement('button')
    b.type='button';b.innerHTML=icon(glyph);b.append(name)
    if(key)b.dataset.action=key
    b.onclick=action;parent.append(b);return b
  }
  menu.hidden=focus.hidden=true
  menu.setAttribute('role','menu')
  dock.setAttribute('role','toolbar');dock.setAttribute('aria-label','Ações no mundo')
  $('ws-properties').before(focus)
  function clear(){
    for(const n of root.querySelectorAll('.ws-omit'))n.classList.remove('ws-omit')
    focus.hidden=true
    root.removeAttribute('data-task')
  }
  function inspect(id,label){
    clear();storyMode(false)
    let field=$(id)
    if(!field)return
    if(field.tagName==='DIV'&&field.querySelector('details'))field=field.querySelector('details')
    const section=field.closest('#lab-landscape,#lab-encounter')??field.closest('details')??field.closest('#lab-transform')??field
    const page=section.closest('#ws-inspector-page,#ws-world-page')
    if(!page)return
    // Keep the original fieldsets, validation, dependency controls and errors.
    for(let child=section;child!==page;child=child.parentElement){
      for(const n of child.parentElement.children)
        if(n!==child&&!n.matches('output,summary,legend'))n.classList.add('ws-omit')
    }
    root.dataset.task=id
    focus.replaceChildren();focus.hidden=false
    const title=document.createElement('b');title.textContent=label;focus.append(title)
    button(focus,'Tudo','more',clear,'all')
    const target=field.matches('details')?field.querySelector('summary'):field
    revealControl(ui,target)
  }
  for(const id of ['ws-inspector','ws-world','ws-story','ws-hide-right','ws-panels','ws-layout','ws-context','lab-chapters','ws-property','ws-projects'])
    $(id).addEventListener('click',clear,true)
  $('ws-property').addEventListener('focus',clear)
  const editBeat=beatEditor(root,api)
  const graph=storyMap({api,ui,storyMode,inspect,clear,editBeat})
  const strip=sceneStrip({root,api,button,view,graph})
  const catalogue=(category='',at)=>{
    clear();ui.open('content');browse(category,at)
  }
  $('ws-assets').addEventListener('click',e=>{
    if(e.target.closest('[data-material]')){clear();storyMode(false);if($('ws-left').hidden)inspect('recipe-surface','Material')}
  },true)
  const selected=()=>api.objects().find(e=>e.id===api.selected)
  function dismiss(restore=false){
    if(menu.hidden)return
    menu.hidden=true
    if(restore)canvas.focus({preventScroll:true})
  }
  // A single instance form, docked at the point of work or in the inspector.
  // Keep the original contract, validation, undo, keyboard and error states.
  const card=mount('character',root)
  const personFields=$('cast-person'),origin=document.createComment('character')
  personFields.before(origin)
  card.hidden=true
  const closeCard=()=>{
    if(card.hidden)return
    origin.after(personFields);card.hidden=true
  }
  function motion(learn){
    const who=selected()
    closeCard()
    const title=who?.kind==='actor'?who.name.split(' · ')[0]:'Personagem'
    routes.body({title:title+(learn?' · Tomadas':' · Movimento'),model:who?.model,trial:true,learn})
  }
  button($('ws-projects'),'Avaliar movimentos · A/B','marks',()=>motion(true),'review')
  function character(x,y){
    const who=selected()
    if(who?.kind!=='actor')return
    clear();storyMode(false)
    const title=document.createElement('strong')
    title.textContent=who.name
    const head=document.createElement('header')
    head.append(title);button(head,'Fechar','x',closeCard)
    const actions=document.createElement('div')
    actions.className='ws-person-actions'
    const task=(title,symbol,fn,key)=>button(actions,title,symbol,()=>{closeCard();fn()},key)
    task('Aparência','actor',()=>inspect('lab-actor-model','Aparência'),'look')
    task('Comportamento','path',person,'behavior')
    task('Movimento','move',()=>motion(false),'motion')
    task('Avaliar A/B','marks',()=>motion(true),'review')
    const reply=document.createElement('small');reply.setAttribute('role','status')
    card.replaceChildren(head,personFields,reply,actions);card.hidden=false
    strip.choices(card,closeCard)
    card.style.left=Math.max(8,Math.min(innerWidth-card.offsetWidth-8,x-130))+'px'
    card.style.top=Math.max(54,Math.min(innerHeight-card.offsetHeight-16,y-100))+'px'
    $('cast-name').focus({preventScroll:true})
  }
  $('cast-actor').addEventListener('click',()=>{
    if(!card.hidden)card.querySelector('small').textContent=$('cast-error').value||'Personagem atualizado na cena.'
  })
  window.addEventListener('pointerdown',e=>{if(!card.contains(e.target))closeCard()},true)
  const person=()=>inspect('cast-line','Diálogo e reação')
  const landscape=()=>inspect('land-biome','Paisagem')
  function storyActor(){
    const id=api.selected
    if(!id)return
    if(!selected()?.character)return person()
    graph.open()
    if(!$('story-start').hidden)$('story-start').click()
    if($('story-edit').hidden)return
    if(![...$('story-actor').options].some(o=>o.value===id)){graph.close();api.choose(id);queueMicrotask(person);return}
    $('story-when').value='talk';$('story-when').dispatchEvent(new Event('change'))
    $('story-actor').value=id
    $('story-branch').focus()
  }
  button($('cast-person'),'Ligar fala à história','path',()=>{
    $('cast-actor').click()
    if(!$('cast-error').value){closeCard();queueMicrotask(storyActor)}
  },'connect')
  function popup(x,y,entity,at,hitInfo={}){
    if(!api.state.canEdit||graph.visible()||root.hasAttribute('data-document'))return
    menu.replaceChildren()
    const title=document.createElement('strong')
    title.textContent=entity?.name??(hitInfo.exit?'Saída da missão':at?'Terreno':'Mundo')
    menu.setAttribute('aria-label','Ações · '+title.textContent)
    if(at&&!entity){
      const label=document.createElement('small')
      label.textContent='X '+at.x+'   Z '+at.z
      title.append(label)
    }
    menu.append(title)
    const add=(key,name,glyph,fn,hint)=>{
      const b=button(menu,name,glyph,()=>{dismiss(true);fn()},key)
      b.setAttribute('role','menuitem')
      if(hint){const k=document.createElement('small');k.textContent=hint;b.append(k)}
      return b
    }
    const line=()=>menu.append(document.createElement('hr'))
    if(!entity){
      if(!api.state.voxelWorld){
        if(hitInfo.exit){
          add('editExit','Editar acontecimento','flag',graph.open)
          line()
        }
        if(at){
          const row=document.createElement('div');row.className='ws-quick';menu.append(row)
          for(const [kind,name,glyph] of [['target','Alvo','target'],['block','Bloco','cube'],['guide','Guia','actor'],['enemy','Inimigo','actor']]){
            button(row,name,glyph,()=>{dismiss(true);api.command('placeAt',kind,at)?.catch(e=>{$('ws-sequence').querySelector('output').textContent=e.message})},kind)
          }
          add('event','Criar acontecimento aqui','flag',()=>strip.operation(at))
        }
        add('insert',at?'Adicionar aqui':'Adicionar à cena','plus',()=>catalogue('',at),'A')
        add('actor','Colocar personagem','actor',()=>catalogue('Personagens',at))
        add('trees','Plantar vegetação','tree',()=>catalogue('Natureza',at))
        line()
        if($('ws-ecology')&&!$('ws-ecology').disabled)add('biome','Pintar região','grass',()=>$('ws-ecology').click())
        add('land','Modelar paisagem','hill',landscape)
        if(at){
          const paint=tool=>api.command('landscapeAt',tool,at,'mixed')
          if(hitInfo.mission)add('visit','Criar passagem aqui','flag',()=>editBeat({kind:'visit',at,x,y}))
          add('brush','Plantar bosque aqui','grass',()=>paint('brush'))
          if(api.state.profile)add('path','Começar trilha aqui','path',()=>paint('path'))
          add('arch','Construir arco aqui','cube',()=>paint('arch'))
          add('spawn','Iniciar jogador aqui','target',()=>paint('spawn'))
          if(hitInfo.canMark)add('exit','Marcar saída aqui','flag',()=>{
            storyMode(true)
            $('story-x').value=at.x;$('story-z').value=at.z
            $('story-save').scrollIntoView({block:'center'});$('story-save').focus()
          })
        }
        add('river','Rio e ponte','waves',()=>inspect('land-width','Rio e ponte'))
        line()
        add('ambient','Luz, clima e superfície','world',()=>worldCanvas.open())
        add('lights','Iluminar a cena','fx',()=>inspect('lab-local-lights-mount','Luzes locais'))
        add('story','Dirigir a história','flag',graph.open,'G')
      }else add('voxel','Editar volume','cube',()=>ui.select('world'))
    }else{
      if(['target','block'].includes(entity.kind))add('switch','Criar interação','flag',()=>strip.operation())
      add('frame','Enquadrar','focus',api.focus,'F')
      add('move','Posicionar no solo','move',()=>lab('move').click())
      add('transform','Ajustar medidas','scale',()=>inspect('lab-x','Transformação'))
      line()
      if(entity.kind==='actor'){
        add('person','Editar personagem','actor',()=>character(x,y))
        if(entity.character&&api.command('outline').find(c=>c.active)?.mission){
          add('say','Adicionar fala à cena','actor',()=>editBeat({kind:'say',actor:entity.id,x,y}))
          if(entity.role==='enemy')add('fight','Incluir combate','flag',()=>editBeat({kind:'fight',actor:entity.id,x,y}))
        }
        add('talk','Diálogo e reação','actor',person)
        add('pose','Aparência e movimento','marks',()=>inspect('lab-actor-action','Personagem'))
        add('patrol','Traçar patrulha','path',()=>inspect('lab-npc-patrol','Patrulha'))
        const behavior=api.state.documents.find(d=>d.kind==='behavior'&&d.key==='response-'+entity.id)
        add('behavior','Editar comportamento','group',()=>behavior?api.command('openDocument',behavior.key):inspect('recipe-behavior','Comportamento'))
        add('gesture','Criar gesto','fx',()=>routes.hands())
        add('motor-learning','Treinamento neural · motor','marks',()=>routes.body({title:'Treinamento neural · motor',trial:true,learn:true}))
        if(api.state.documents.some(d=>d.kind==='hands'))add('bind','Vincular gesto','marks',()=>inspect('recipe-library','Gestos e vínculos'))
        add('link','Ligar fala à história','flag',storyActor)
      }else if(entity.kind==='vegetation'){
        add('species','Espécie e tronco','tree',()=>inspect('land-species','Vegetação'))
        if(at)add('scatter','Distribuir em volta','grass',()=>api.command('landscapeAt','brush',at,entity.type))
        add('wind','Física e colisão','sphere',()=>inspect('lab-solid','Física'))
      }else{
        if(entity.kind!=='glb')add('materials','Escolher material','blocks',()=>catalogue('Materiais'))
        else if(!api.state.group.length){
          const owner=strip.surfaceOwner(entity)
          if(Object.hasOwn(hitInfo,'surface')){
            const slot=hitInfo.surface
            if(slot?.eligible){
              const item=add('imported-material','Material · '+slot.label+' · '+slot.id,'blocks',()=>strip.importedMaterial(owner,slot))
              Object.assign(item.style,{whiteSpace:'normal',overflowWrap:'anywhere',minWidth:'0'})
            }
            else {
              const explanation=document.createElement('small')
              explanation.textContent=strip.surfaceReason(slot)
              explanation.setAttribute('role','status');menu.append(explanation)
            }
          }else add('imported-slots','Escolher superfície importada','blocks',()=>strip.importedSlots(owner))
        }
        add('physics','Física e colisão','sphere',()=>inspect('lab-solid','Física'))
        add('event','Criar interação','flag',()=>inspect('ops-panel','Interações'))
      }
      add('timeline','Dirigir no tempo','clock',()=>ui.open('timeline'))
      line()
      add('delete','Apagar','trash',requestRemoval,'Del')
    }
    menu.hidden=false
    menu.style.left=Math.max(6,Math.min(x,innerWidth-menu.offsetWidth-8))+'px'
    menu.style.top=Math.max(6,Math.min(y,innerHeight-menu.offsetHeight-8))+'px'
    menu.querySelector('button')?.focus({preventScroll:true})
  }

  function refresh(){
    const {placing,group,canEdit,voxelWorld}=api.state,entity=selected()
    strip.refresh()
    dock.replaceChildren()
    dock.hidden=(!canEdit&&!placing)||voxelWorld
    if(dock.hidden)return
    const label=text=>{const n=document.createElement('span');n.textContent=text;dock.append(n)}
    const item=(key,text,glyph,action)=>button(dock,text,glyph,action,key)
    if(placing){
      label((api.catalog().find(a=>a.type===placing.type)?.name.split(' · ')[0]??'')+' · '+placing.yaw+'° · '+placing.scale+'×')
      const adjust=a=>()=>api.command('adjust',a)
      if(!['platform','player'].includes(placing.type))item('turn','Girar','rotate',adjust('turn'))
      if(placing.type!=='player'){
        item('smaller','Menor','scale',adjust('smaller'))
        item('larger','Maior','plus',adjust('larger'))
      }
      item('confirm','Confirmar','target',adjust('confirm'))
      item('cancel','Cancelar','x',adjust('cancel'))
      return
    }
    if(entity){
      label(group.length?(group.length+1)+' selecionados':entity.name.split(' · ')[0])
      if(group.length)item('reset','Desagrupar seleção','group',()=>api.choose(entity.id))
      else if(entity.kind==='actor')item('talk','Personagem','actor',e=>{
        const r=e.currentTarget.getBoundingClientRect();character(r.left,r.top)
      })
      else if(entity.kind==='vegetation')item('species','Espécie','tree',()=>inspect('land-species','Vegetação'))
      else if(entity.kind!=='glb')item('materials','Material','blocks',()=>strip.material(()=>catalogue('Materiais')))
      else {const owner=strip.surfaceOwner(entity);item('imported-slots','Material','blocks',()=>strip.importedSlots(owner))}
      if(!group.length)strip.tools(dock,entity)
      item('actions','Ações','more',e=>{const r=e.currentTarget.getBoundingClientRect();popup(r.left,r.top-330,entity)})
      item('clear','Limpar','x',()=>api.choose(''))
    }else{
      item('create','Adicionar','plus',()=>catalogue())
      item('land','Paisagem','hill',landscape)
      item('actor','Personagem','actor',()=>catalogue('Personagens'))
      item('story','História','path',graph.open)
    }
  }
  let hover
  const contextPress=contextPointerPress()
  const hit=e=>api.command('hit',e.clientX,e.clientY)
  canvas.addEventListener('contextmenu',e=>e.preventDefault())
  canvas.addEventListener('pointerdown',e=>{
    contextPress.start(e,api.state.canEdit)
  },true)
  canvas.addEventListener('pointermove',e=>{
    contextPress.move(e)
    if(e.buttons||!api.state.canEdit||hover)return
    hover=requestAnimationFrame(()=>{
      hover=0
      if(!api.state.canEdit||!menu.hidden)return
      canvas.style.cursor=api.command('hover',e.clientX,e.clientY)??'default'
    })
  })
  for(const type of ['pointercancel','lostpointercapture','pointerleave'])canvas.addEventListener(type,e=>contextPress.cancel(e))
  canvas.addEventListener('pointerup',e=>{
    if(!contextPress.release(e,api.state.canEdit))return
    const h=hit(e)
    if(!h)return
    const revision=api.state.revision
    if(h.id!==api.selected)api.choose(h.id)
    queueMicrotask(()=>{
      if(api.state.revision!==revision||api.selected!==h.id||!api.state.canEdit)return
      popup(e.clientX,e.clientY,selected(),h.at,h)
    })
  })
  window.addEventListener('pointerdown',e=>{if(!menu.contains(e.target))dismiss()},true)
  window.addEventListener('resize',()=>dismiss(true))
  window.addEventListener('blur',()=>{contextPress.reset();dismiss()})
  window.addEventListener('keydown',e=>{
    if(root.hasAttribute('data-adventure'))return
    if(!card.hidden&&e.key==='Escape'){closeCard();e.preventDefault();e.stopImmediatePropagation();return}
    if(api.playing||api.posing||root.hasAttribute('data-document')||document.querySelector('dialog[open]'))return
    const stop=()=>{e.preventDefault();e.stopImmediatePropagation()}
    if(!menu.hidden){
      const buttons=[...menu.querySelectorAll('button')],i=buttons.indexOf(document.activeElement)
      if(e.key==='Escape'){stop();dismiss(true);return}
      if(e.key==='Tab'){dismiss(true);return}
      if(['ArrowUp','ArrowDown','Home','End'].includes(e.key)){
        stop();buttons[e.key==='Home'?0:e.key==='End'?buttons.length-1:(i+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length].focus()
        return
      }
      if(!['Enter',' '].includes(e.key)){stop();return}
      e.stopImmediatePropagation();return
    }
    if(e.key==='Escape'&&graph.visible()){stop();graph.close();return}
    if(e.target.matches('input,textarea,select,[contenteditable]')||e.ctrlKey||e.metaKey||e.altKey||e.repeat)return
    if(api.state.placing&&e.key==='Enter'&&e.target===canvas){stop();api.command('adjust','confirm');return}
    if(!api.state.canEdit)return
    if(e.key==='ContextMenu'||e.shiftKey&&e.key==='F10'){
      stop()
      const r=canvas.getBoundingClientRect()
      popup(r.x+r.width/2,r.y+r.height/2,selected())
    }else if(e.key.toLowerCase()==='g'){stop();$('ws-graph').click()}
    else if(e.key.toLowerCase()==='a'&&!graph.visible()){stop();catalogue()}
  },true)
  api.subscribe((a,b)=>{
    if(a.playing||a.posing||!a.active)canvas.style.cursor=''
    if(a.playing||a.posing||!a.active||a.revision!==b.revision||a.selected!==b.selected||!a.canEdit){contextPress.reset();dismiss()}
    if(a.selected!==b.selected||a.active!==b.active||a.playing||a.posing)closeCard()
    if(a.selected!==b.selected||a.active!==b.active)clear()
    if(a.canEdit!==b.canEdit||a.revision!==b.revision||a.selected!==b.selected||a.group.join()!==b.group.join()||
       JSON.stringify(a.placing)!==JSON.stringify(b.placing))refresh()
  })
  refresh()
}
