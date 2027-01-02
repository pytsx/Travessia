import {$,lab} from './adapter.js'

// A projection of the current chapter. Do not keep a parallel scene list,
// selection or pending edit after switching projects, Undo, Play or a pick.
export function sceneStrip({api,root,button,view,graph}){
  const node=(tag,parent,text)=>{
    const n=document.createElement(tag)
    if(text)n.textContent=text
    parent.append(n);return n
  }
  const bar=node('section',view),tabs=node('nav',bar),fields=node('div',bar),note=node('output',bar)
  const panel=node('section',view)
  bar.id='ws-sequence';panel.id='ws-next';panel.hidden=true
  tabs.setAttribute('aria-label','Cenas da campanha')
  note.setAttribute('role','alert')
  const input=(parent,id,text,value='',type='text')=>{
    const n=node('input',parent)
    n.id='ws-'+id;n.type=type;n.setAttribute('aria-label',text);n.placeholder=text;n.value=value
    return n
  }
  let info,stamp,kind,context,importedTicket
  const hide=()=>{panel.hidden=true;kind=null;context=null;importedTicket=null}
  const open=(task,title,key='')=>{
    if(kind===task&&context===key)return false
    kind=task;context=key;importedTicket=null;panel.hidden=false;panel.replaceChildren()
    panel.className=task
    const header=node('header',panel)
    node('b',header,title);button(header,'Fechar','x',hide)
    return true
  }
  const act=async action=>{
    try{
      const ok=await api.command('sceneAction',stamp,action)
      if(ok)hide()
      return ok
    }catch(e){note.textContent=e.message;return false}
  }
  const start=()=>{
    if(!open('create','Transformar esta cena em campanha'))return
    const title=input(panel,'film','Nome da campanha'),chapter=input(panel,'first','Nome desta cena')
    button(panel,'Iniciar campanha','flag',()=>act({type:'start',id:crypto.randomUUID(),title:title.value.trim(),chapter:chapter.value.trim()}),'start')
    title.focus()
  }
  function mission(){
    if(!open('mission',info.name))return
    const line=node('div',panel),condition=node('select',line)
    condition.id='ws-condition';condition.setAttribute('aria-label','Liberar passagem quando')
    for(const [key,label] of Object.entries({reach:'Chegar à saída',operation:'Cumprir as etapas',talk:'Conversar',defeat:'Vencer o combate'})){
      if(['reach','operation',info.mission.when].includes(key)){
        const opt=node('option',condition,label);opt.value=key
        opt.disabled=key==='operation'&&!info.goals
      }
    }
    condition.value=info.mission.when
    condition.disabled=!!info.mission.routes||!['reach','operation'].includes(info.mission.when)
    node('label',line,'Saída Z').htmlFor='ws-depth'
    const depth=input(line,'depth','Saída Z',info.mission.z,'number');depth.step='any'
    const sequence=node('small',panel)
    const preview=()=>sequence.textContent=condition.value==='operation'?info.steps.join(' → ')+' → Saída':info.goals?'Etapas opcionais · '+info.steps.join(' → '):'Clique direito no terreno ou selecione um alvo para criar etapas.'
    condition.onchange=preview;preview()
    const ending=info.terminal?input(panel,'ending','Epílogo ao chegar · opcional',info.mission.ending??''):null
    const commit=(location=null)=>act({type:location===null?'mission':'append',
      objective:$('ws-objective').value.trim(),when:condition.value,z:depth.valueAsNumber,
      chapter:$('ws-successor')?.value,ending:ending?.value.trim(),location})
    button(panel,'Salvar objetivo','flag',()=>commit(),'mission')
    if(info.terminal){
      node('b',panel,'Criar e ligar a próxima cena')
      const choices=node('div',panel);choices.className='ws-places'
      for(const {key,label} of [{key:'',label:'Cena vazia'},...info.locations]){
        const b=button(choices,label,({shore:'waves',garden:'tree',storm:'fx','river-valley':'waves',dawn:'world'})[key]??'hill',()=>commit(key))
        b.dataset.location=key
      }
    }
    button(panel,'Mapa, pontes e escolhas','path',()=>{hide();graph.open()},'routes')
  }
  function refresh(){
    hide();stamp=api.state.revision
    tabs.replaceChildren();fields.replaceChildren();note.textContent=''
    bar.hidden=!api.state.canEdit||api.state.voxelWorld
    if(bar.hidden)return
    info=api.command('sceneInfo')
    if(info.warnings.length)note.textContent='Sem aproximação física confirmada · '+info.warnings.map(w=>w.label).join(', ')
    if(!info.title){
      button(fields,'Iniciar campanha','flag',start,'begin')
      if(info.steps.length)node('small',fields,info.steps.join(' → '))
      return
    }
    const chapters=api.command('outline')
    for(const c of chapters){
      const b=node('button',tabs,c.title);b.title=c.title;b.dataset.scene=c.id
      b.setAttribute('aria-pressed',String(c.active))
      b.onclick=()=>c.active?mission():act({type:'open',scene:c.id})
    }
    const active=tabs.querySelector('[aria-pressed=true]')
    if(active)tabs.scrollLeft=active.offsetLeft-60
    const objective=input(fields,'objective','Objetivo desta cena',info.mission.title)
    objective.onfocus=objective.onclick=mission
    if(info.terminal){
      const next=input(fields,'successor','＋ Próxima cena')
      next.onfocus=next.onclick=mission
    }
    button(fields,'Mapa','path',graph.open,'map')
  }
  function operation(at){
    if(!open('operation',at?'Quando chegar ao ponto':'Quando interagir com o alvo',at?JSON.stringify([at.x,at.z]):'selection'))return
    const label=input(panel,'operation','Nome do acontecimento',at?'Chegar ao local':'Acender o farol')
    node('small',panel,[...info.steps,'Esta etapa',info.mission.when==='operation'?'Liberar saída':'Concluir percurso'].join(' → '))
    button(panel,'Adicionar etapa','flag',()=>act({type:at?'marker':'interact',...at,label:label.value.trim()}),'step')
    label.select()
  }
  function material(more){
    if(!open('surface','Aplicar à seleção'))return
    button(panel,'Criar ou ajustar material','blocks',()=>{hide();more()})
    const options=node('div',panel);options.className='ws-places'
    for(const item of api.catalog().filter(c=>c.material)){
      const b=node('button',options,item.name)
      b.dataset.surface=item.material
      const image=node('img',b);image.alt='';b.prepend(image)
      image.src=api.command('materialThumbnail',item.material)
      b.onclick=()=>act({type:'material',key:item.material})
    }
  }
  const surfaceScene=()=>api.command('outline').find(c=>c.active)?.id
  function surfaceOwner(entity){
    return Object.freeze({revision:api.state.revision,actor:entity.id,asset:entity.asset,scene:surfaceScene()})
  }
  function ownsSurface(owner){
    const entity=api.objects().find(e=>e.id===owner.actor)
    return api.state.canEdit&&!api.state.group.length&&api.state.revision===owner.revision&&api.selected===owner.actor&&
      entity?.kind==='glb'&&entity.asset===owner.asset&&surfaceScene()===owner.scene
  }
  function importedTitle(slot){return slot.label+' · '+slot.id}
  const surfaceReasons={uv0:'sem coordenadas UV',normal:'sem normais válidas',animated:'modelo animado',skinned:'rig articulado',wind:'vento ativo',morph:'deformação animada',lod:'níveis de detalhe',material:'tipo de material',unmapped:'slot não reconhecido',instanced:'instâncias agrupadas','instance-mismatch':'instância incompatível','non-triangle':'geometria não triangular'}
  function surfaceReason(slot){
    return 'Material original preservado · '+(slot?.reasons?.map(reason=>surfaceReasons[reason]??'superfície incompatível').join(', ')||'superfície indisponível')+'.'
  }
  function importedMaterial(owner,slot){
    if(!ownsSurface(owner)||!slot?.eligible)return false
    const key=JSON.stringify([owner.revision,owner.actor,owner.asset,owner.scene,slot.id])
    if(!open('surface','Material · '+importedTitle(slot),key))return false
    const ticket={};importedTicket=ticket
    Object.assign(panel.querySelector('header b').style,{overflowWrap:'anywhere',minWidth:'0'})
    // A native slot can cover several mesh parts of this instance.
    // Explain the affected scope before the swatches, without a new step.
    if(Number.isSafeInteger(slot.meshCount)&&slot.meshCount>1){
      const scope=node('small',panel,(slot.id.startsWith('material:')?'Este material é compartilhado por ':'Esta superfície é usada por ')+slot.meshCount+' partes deste objeto.')
      scope.dataset.sharedSurface=String(slot.meshCount)
      Object.assign(scope.style,{fontSize:'11px',lineHeight:'1.3'})
    }
    const feedback=node('output',panel);feedback.setAttribute('role','alert')
    Object.assign(feedback.style,{display:'block',fontSize:'12px',lineHeight:'1.35',minHeight:'1.35em'})
    let applying=false
    const current=()=>importedTicket===ticket&&!panel.hidden&&root.contains(panel)&&kind==='surface'&&context===key&&ownsSurface(owner)
    const controls=[]
    const actImported=async action=>{
      if(applying||!current())return false
      applying=true;for(const c of controls)c.disabled=true
      try{
        const ok=await api.command('sceneAction',owner.revision,{...action,target:Number(owner.actor),asset:owner.asset,slot:slot.id})
        if(importedTicket===ticket&&!panel.hidden&&context===key){
          if(ok)hide()
          else feedback.textContent=ownsSurface(owner)?'Material já está nessa condição.':'A cena mudou. Selecione novamente.'
        }
        return ok
      }catch(e){if(importedTicket===ticket&&!panel.hidden)feedback.textContent=e.message;return false}
      finally{applying=false;if(current())for(const c of controls)c.disabled=c.dataset.unavailable==='true'}
    }
    if(slot.bound){
      controls.push(button(panel,'Restaurar material importado','rotate',()=>actImported({type:'restore-imported-material'}),'restore-imported-material'))
    }
    const options=node('div',panel);options.className='ws-places'
    for(const item of api.catalog().filter(c=>c.material)){
      const b=node('button',options,item.name);b.type='button'
      b.dataset.surface=item.material
      const image=node('img',b);image.alt='';b.prepend(image)
      try{image.src=api.command('materialThumbnail',item.material)}
      catch(e){b.dataset.unavailable='true';b.disabled=true;feedback.textContent=e.message}
      b.onclick=()=>actImported({type:'material',key:item.material})
      controls.push(b)
    }
    return true
  }
  function importedSlots(owner){
    if(!ownsSurface(owner))return false
    const payload=api.command('surfaceSlots',owner.actor)
    if(!payload||payload.target!==Number(owner.actor)||payload.asset!==owner.asset||!Array.isArray(payload.slots))return false
    const slots=payload.slots,key=JSON.stringify([owner.revision,owner.actor,owner.asset,owner.scene])
    if(!open('surface','Escolher superfície importada',key))return false
    const ticket={};importedTicket=ticket
    const count=node('small',panel)
    const options=node('div',panel);options.className='ws-places'
    const pages=node('div',panel),pageSize=12
    let page=0,pageEpoch=0
    const current=()=>importedTicket===ticket&&!panel.hidden&&root.contains(panel)&&kind==='surface'&&context===key&&ownsSurface(owner)
    function render(){
      const epoch=++pageEpoch
      options.replaceChildren();pages.replaceChildren()
      const from=page*pageSize,to=Math.min(from+pageSize,slots.length)
      count.textContent=slots.length?(from+1)+'–'+to+' de '+slots.length:'Nenhuma superfície importada reconhecida.'
      for(const slot of slots.slice(from,to)){
        const b=node('button',options,importedTitle(slot));b.type='button';b.dataset.importedSlot=slot.id
        Object.assign(b.style,{overflowWrap:'anywhere',minWidth:'0'})
        b.disabled=!slot.eligible
        if(!slot.eligible){b.title=surfaceReason(slot);b.setAttribute('aria-label',importedTitle(slot)+' · '+b.title)}
        else b.onclick=()=>{if(current()&&epoch===pageEpoch)importedMaterial(owner,slot)}
      }
      const previous=button(pages,'Anterior','left',()=>{if(current()&&epoch===pageEpoch&&page>0){page--;render()}},'previous-slot-page')
      previous.disabled=page===0
      const next=button(pages,'Próxima','right',()=>{if(current()&&epoch===pageEpoch&&to<slots.length){page++;render()}},'next-slot-page')
      next.disabled=to===slots.length
    }
    render();return true
  }
  function tools(dock,e){
    if(e.kind==='target'||e.kind==='block')button(dock,'Interação','flag',()=>operation(),'interaction')

    if(e.kind==='actor'){
      const source=lab('actor-outfit'),outfit=source.cloneNode(true)
      outfit.id='ws-outfit';outfit.value=source.value;outfit.setAttribute('aria-label','Vestimenta')
      outfit.onchange=()=>{source.value=outfit.value;source.dispatchEvent(new Event('change',{bubbles:true}))}
      dock.append(outfit)
    }
    for(const key of e.kind==='platform'?['scale']:['yaw','scale']){
      const label=node('label',dock,key==='yaw'?'Giro °':'Escala')
      const n=input(label,'measure-'+key,label.textContent,e[key],'number');n.step=key==='yaw'?5:.1
      n.onchange=()=>{try{api.command('measure',key,n.valueAsNumber)}catch(error){note.textContent=error.message;n.value=e[key]}}
    }
  }
  function choices(parent,close){
    const scene=()=>api.command('outline').find(c=>c.active)?.id
    const owner={revision:stamp,actor:api.selected,scene:scene()}
    const r=info.mission.reply
    node('small',parent,'Respostas e recompensas de cada caminho')
    const box=node('div',parent);box.className='ws-answers'
    const a=input(box,'answer-a','Primeira resposta',r?.first??'Aceitar ajuda')
    const b=input(box,'answer-b','Segunda resposta',r?.second??'Seguir sozinho')
    const yes=input(box,'gain-a','Receber com A',info.mission.reward||'Amuleto')
    const no=input(box,'gain-b','Receber com B',r?.reward??'Coragem')
    const feedback=node('output',parent);feedback.setAttribute('role','alert')
    // Reserve two compact lines before the card is positioned; adding an
    // alert must not move its confirmation button beyond the viewport.
    Object.assign(feedback.style,{display:'block',fontSize:'12px',lineHeight:'1.35',minHeight:'2.7em'})
    button(parent,info.title?'Ligar escolha à cena':'Iniciar campanha com escolha','path',async()=>{
      // The fields belong to the projected actor and chapter at opening.
      // refresh() may advance stamp while the character card stays open.
      if(!api.state.canEdit||api.state.revision!==owner.revision||stamp!==owner.revision||
         api.selected!==owner.actor||scene()!==owner.scene||parent.hidden||!root.contains(parent)){
        feedback.textContent='Cena alterada. Reabra as escolhas. Rascunho preservado.'
        return
      }
      const read=k=>$('cast-'+k).value,name=read('name')
      const ok=await act({type:'dialogue',role:read('role'),options:{name,line:read('line'),response:read('response'),life:+read('life'),strike:+read('strike'),range:+read('sight'),memory:+read('memory')},
        start:info.title?null:{id:crypto.randomUUID(),title:'A jornada',chapter:'Encontro'},
        objective:info.ready?info.mission.title:'Fale com '+name,reply:{first:a.value,second:b.value,reward:no.value},reward:yes.value})
      if(ok)close()
    },'choice')
  }
  window.addEventListener('pointerdown',e=>{
    if(!bar.contains(e.target)&&!panel.contains(e.target))hide()
  },true)
  window.addEventListener('keydown',e=>{
    if(!panel.hidden&&e.key==='Escape'){hide();e.preventDefault();e.stopImmediatePropagation();lab('canvas').focus()}
  },true)
  return {refresh,choices,operation,tools,material,surfaceOwner,surfaceReason,importedMaterial,importedSlots}
}
