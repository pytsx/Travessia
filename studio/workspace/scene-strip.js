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
  let info,stamp,kind,context
  const hide=()=>{panel.hidden=true;kind=null;context=null}
  const open=(task,title,key='')=>{
    if(kind===task&&context===key)return false
    kind=task;context=key;panel.hidden=false;panel.replaceChildren()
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
  return {refresh,choices,operation,tools,material}
}
