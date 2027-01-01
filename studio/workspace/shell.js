import {mountAdventure} from './adventure.js'
import {direction} from './direction.js'
import {context} from './context.js'
import {$,lab,host} from './adapter.js'
import {panels} from './panels.js'
import {outliner,library} from './content.js'
import {layout} from './layout.js'
import {icon} from './icons.js'
import {mountEditorTabs} from './editor-tabs.js'
import {mountBehaviorTrace} from './behavior-trace.js'
import {mountWorldCanvas} from './world-canvas.js'

const {snapSteps,empty}=__CATALOG__
const examples=JSON.parse($('ws-examples').textContent)
const modeNames=['translate','rotate','scale']
const keys=[
  ['W / E / R','Mover, girar, escalar no espaço global'],
  ['Botão direito / Shift + F10','Ações no ponto ou na seleção'],
  ['Shift + clique','Incluir ou retirar da seleção'],
  ['G / A','História ou catálogo de criação'],
  ['F','Enquadrar seleção ou origem'],['M','Maximizar ou restaurar a vista'],
  ['Ctrl + Z','Desfazer'],['Ctrl + Shift + Z','Refazer'],['Ctrl + S','Salvar mundo em JSON'],
  ['Ctrl + F','Buscar na cena'],['Esc','Cancelar operação ou sair do jogo'],
  ['Delete','Pedir exclusão'],['Setas','Navegar na lista ou ajustar o divisor focado'],
  ['WASD / V / E','No jogo, mover, trocar câmera e interagir']
]
function mount(port,routes){
  if(routes?.version!==1)throw Error('Rotas do workspace indisponíveis.')
  const panel=lab('panel')
  const root=document.createElement('div')
  root.id='ws'
  const api=host(port)
  panel.append(root)
  panels(root,snapSteps)
  document.body.classList.remove('ws-boot')
  document.body.classList.add('ws-ready')
  $('ws-entrance')?.remove()
  const ecologyContextChanged=()=>panel.ecologyPanel?.contextChanged()
  const ui=layout(root);mountEditorTabs(root,api,routes,ui,ecologyContextChanged)
  panel.ecologyPanel?.connect(root,ui)
  const worldCanvas=mountWorldCanvas(root,api,ui)
  // A diagnostic transport control, not a playable action. Pause is explicit
  // through the existing authority; opening the drawer never changes time.
  const behaviorButton=document.createElement('button')
  behaviorButton.id='ws-behavior-trace';behaviorButton.type='button';behaviorButton.textContent='NPC · Inspecionar'
  behaviorButton.hidden=true;behaviorButton.setAttribute('aria-expanded','false')
  $('ws-transport').append(behaviorButton)
  let behaviorInspect=false
  const behaviorTrace=mountBehaviorTrace($('ws-console-page'),()=>({
    actorIds:()=>api.state.behaviorIds??[],inspect:id=>api.command('inspectBehavior',id)
  }))
  behaviorButton.onclick=()=>{
    if(!api.playing||api.running||!api.state.behaviorIds?.length)return
    behaviorInspect=!behaviorInspect
    ui.inspect(behaviorInspect);$('ws-drawer').inert=!behaviorInspect
    behaviorButton.setAttribute('aria-expanded',String(behaviorInspect))
  }
  const modal=$('ws-modal'),body=$('ws-modal-body')
  let wasPlaying=false,wasPosing=false,loading=false,previousId='',lastField,returnFocus
  const syncList=outliner(api,()=>ui.select('inspector',false))
  const story=lab('story')
  const storyMode=on=>{
    story.hidden=!on
    $('ws-inspector-page').classList.toggle('editing-story',on)
    if(on){
      ui.select('inspector')
      $('ws-scroll').scrollTop=0
    }
    ui.campaign.sync()
    updateContext?.()
  }
  let updateContext
  storyMode(false)
  $('ws-story').onclick=()=>storyMode(!ui.campaign.visible())
  lab('chapters').addEventListener('click',()=>storyMode(true))
  $('ws-inspector').addEventListener('click',()=>storyMode(false))
  lab('story').addEventListener('click',e=>{if(e.target.id==='story-back')storyMode(false)})
  updateContext=context(root,api,ui,()=>storyMode(false),()=>storyMode(true))
  const browse=library(api,ui.prefs,ui.save,()=>{ui.open('');lab('canvas').focus()},()=>ui.select('inspector'))
  function dialog(title,content,project=false){
    $('ws-title').textContent=title
    $('ws-projects').hidden=!project
    body.replaceChildren(...content)
    modal.showModal()
    $('ws-close').focus()
  }
  $('ws-close').onclick=()=>modal.close()
  $('ws-keys').onclick=()=>dialog('Atalhos do Studio',keys.map(([key,text])=>{
    const row=document.createElement('div')
    row.className='ws-shortcut'
    row.innerHTML='<kbd>'+key+'</kbd><span>'+text+'</span>'
    return row
  }))
  $('ws-file').onclick=()=>dialog('Projeto',[],true)
  $('ws-projects').addEventListener('click',e=>{if(e.target.closest('button'))modal.close()},true)
  $('ws-games').onclick=()=>routes.game(routes.gameDocuments?.()[0])
  $('ws-face').onclick=routes.face
  $('ws-body').onclick=()=>api.command('body')
  $('ws-npc').onclick=()=>routes.body({title:'NPC físico',trial:true})
  $('ws-hands').onclick=()=>routes.hands()
  $('ws-fx').onclick=()=>routes.vfx()
  function busy(value){
    loading=value
    root.toggleAttribute('data-loading',value)
    root.inert=value
    root.setAttribute('aria-busy',String(value))
  }
  async function load(entry){
    if(loading||api.playing||panel.closeAdventure?.()===false)return
    busy(true)
    try{
      const bytes=entry?await new Response(new Blob([Uint8Array.from(atob(entry.data),s=>s.charCodeAt(0))])
        .stream().pipeThrough(new DecompressionStream('gzip'))).blob():JSON.stringify(empty)
      await api.load(new File([bytes],'mundo.json',{type:'application/json'}))
      if(!api.state.message.error){
        const first=api.objects()[0]
        if(entry&&first)api.choose(first.id)
        storyMode(false)
        ui.select('inspector',false)
      }
    }catch(error){
      lab('status').textContent=error.message
      lab('status').setAttribute('data-error','')
    }finally{busy(false)}
  }
  $('ws-new').onclick=()=>load()
  for(const entry of examples){
    const b=document.createElement('button')
    b.textContent=entry.name.replaceAll('-',' ')
    b.onclick=()=>load(entry)
    $('ws-projects').append(b)
  }
  let confirming=false
  const requestRemoval=()=>{
    if(!api.selected||api.playing||api.posing||modal.open)return
    const id=api.selected,stamp=api.state.revision,members=api.state.group.join()
    const cancel=document.createElement('button'),confirm=document.createElement('button')
    cancel.textContent='Cancelar';confirm.textContent='Apagar'
    confirm.id='ws-confirm'
    cancel.onclick=()=>modal.close()
    confirm.onclick=()=>{
      modal.close()
      if(id===api.selected&&stamp===api.state.revision&&members===api.state.group.join()&&api.state.canEdit){
        confirming=true
        try{api.command('remove')}finally{confirming=false}
      }
      if(!api.selected)lab('canvas').focus()
    }
    dialog(api.state.group.length?'Apagar os '+(api.state.group.length+1)+' elementos?':'Apagar o objeto #'+id+'?',[cancel,confirm])
  }
  lab('remove').addEventListener('click',e=>{
    if(!modal.open&&!confirming){e.preventDefault();e.stopImmediatePropagation();requestRemoval()}
  },true)
  $('ws-add').onclick=()=>{ui.open('content');$('ws-find').focus()}
  $('ws-unselect').onclick=()=>api.choose('')
  $('ws-focus').onclick=()=>{api.focus();lab('canvas').focus()}
  $('ws-snap').onclick=()=>{api.command('snap')}
  for(const mode of modeNames)$('ws-'+mode).onclick=()=>{api.mode(mode)}
  direction({root,api,ui,browse,storyMode,requestRemoval,routes,worldCanvas})
  function tools(){
    const {mode,snap:snapped,selected,rotate}=api.state.transform
    for(const key of modeNames){
      const button=$('ws-'+key)
      button.setAttribute('aria-pressed',String(key===mode))
      button.disabled=!selected||(key==='rotate'&&!rotate)
    }
    $('ws-snap').disabled=!selected
    $('ws-snap').setAttribute('aria-pressed',String(snapped))
    $('ws-step').textContent=snapped?String(snapSteps[mode]).replace('.',',')+({rotate:'°',translate:' m',scale:'×'})[mode]:'Livre'
  }
  function refresh(){
    syncList()
    if(api.selected!==previousId){
      if(api.selected){storyMode(false);ui.select('inspector',false)}
      previousId=api.selected
      $('ws-error').textContent=''
    }
    $('ws-world-page').classList.toggle('has-profile',api.state.profile)
    const profile=api.state.profile
    $('ws-domain').textContent=profile?'Perfil autorado · '+api.state.extent+' m jogáveis':
      'Mapa de '+api.state.extent+' × '+api.state.extent+' m'
    tools()
  }
  function transport(){
    const {playing,running,posing}=api
    // The host restores its own authoring state before notifying the shell.
    if(wasPlaying&&!playing){
      wasPlaying=false
      ui.play(false)
      lab('play').disabled=false
      lab('play').focus()
    }
    if(playing&&!wasPlaying){
      wasPlaying=true
      ui.play(true)
      lab('canvas').focus()
    }
    if(wasPosing&&!posing)returnFocus?.focus()
    wasPosing=posing
    root.toggleAttribute('data-play',playing)
    ecologyContextChanged()
    const active=playing||posing||running
    $('ws-transport').classList.toggle('is-running',active)
    $('ws-pause').disabled=!active&&!api.state.elapsed||posing
    $('ws-stop').disabled=$('ws-pause').disabled&&!posing
    $('ws-pause').innerHTML=icon(running||$('ws-pause').disabled?'pause':'play')
    $('ws-pause').title=running?'Pausar':'Continuar'
    $('ws-mode').querySelector('span').textContent=posing?'Prévia de pose':playing?(running?'Jogo':'Jogo pausado'):
      running?'Simulação':$('ws-stop').disabled?'Edição':'Simulação pausada'
    $('ws-mode').classList.toggle('active',active)
    lab('play').disabled=active||api.state.voxelAuthoringOnly===true
    lab('publish').disabled=api.state.voxelAuthoringOnly===true
    for(const id of ['ws-left','ws-right','ws-files','ws-history','ws-bar','ws-tabs','ws-drawer','ws-file'])
      $(id).inert=playing||posing
    const inspectAvailable=playing&&!running&&!posing&&api.state.behaviorIds?.length>0
    behaviorButton.hidden=!playing||!api.state.behaviorIds?.length
    behaviorButton.disabled=!inspectAvailable
    behaviorButton.title=inspectAvailable?'Inspecionar o NPC no passo pausado':'Pause o jogo para inspecionar o NPC'
    if(!inspectAvailable&&behaviorInspect){behaviorInspect=false;ui.inspect(false)}
    behaviorButton.setAttribute('aria-expanded',String(behaviorInspect))
    if(behaviorInspect)$('ws-drawer').inert=false
    behaviorTrace.sync()
    if(playing)$('ws-hints').textContent=api.state.voxelWorld?'WASD mover · Espaço pular · primeira pessoa · Esc sair':'WASD mover · E interagir · V câmera · Esc sair'
    else $('ws-hints').textContent='Clique direito para criar ou editar · Arraste para orbitar · Roda aproxima'
    if(!playing&&!posing)tools()
  }
  lab('pose-preview').addEventListener('click',()=>{returnFocus=lab('pose-preview')},true)
  $('ws-pause').onclick=()=>{
    api.command('pause')
    if(!api.running&&api.playing)lab('canvas').focus()
  }
  $('ws-stop').onclick=()=>{
    api.command('stop')
  }
  // One native event stream, coalesced by the Lab, no DOM observation or frame loop.
  api.subscribe((next,previous)=>{
    if(next.revision!==previous.revision||next.selected!==previous.selected||next.group.join()!==previous.group.join()||
      next.profile!==previous.profile||next.extent!==previous.extent||
      next.transform.mode!==previous.transform.mode||next.transform.snap!==previous.transform.snap)
      refresh()
    if(next.playing!==previous.playing||next.running!==previous.running||
      next.posing!==previous.posing||(next.behaviorIds??[]).join(',')!==(previous.behaviorIds??[]).join(',')||(next.elapsed===0)!==(previous.elapsed===0)||next.active!==previous.active||next.voxelAuthoringOnly!==previous.voxelAuthoringOnly)
      transport()
    $('ws-fps').textContent=next.fps+' FPS'
    if(next.message.sequence!==previous.message.sequence)showError(next)
    if(!previous.active&&next.active){lab('canvas').focus();transport()}
  })
  root.addEventListener('change',event=>{
    lastField=event.target
    if(event.target.matches('#lab-transform input[type=number]'))event.target.dataset.initial=event.target.value
  },true)
  root.addEventListener('focusin',e=>{
    if(e.target.matches('#lab-transform input[type=number]'))e.target.dataset.initial=e.target.value
  })
  root.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&e.target.matches('#lab-transform input[type=number]')){
      e.target.value=e.target.dataset.initial
      lab('canvas').focus()
    }
  })
  function showError(state){
    const error=state.message.error
    $('ws-error').textContent=error&&lastField?.closest('#lab-transform')?state.message.text:''
    if(error&&lastField?.closest('#lab-transform')){
      lastField.setAttribute('aria-invalid','true')
      lastField.setAttribute('aria-describedby','ws-error')
    }else for(const field of root.querySelectorAll('[aria-describedby=ws-error]')){
      field.removeAttribute('aria-invalid')
      field.removeAttribute('aria-describedby')
    }
    lastField=undefined
  }
  const onKey=e=>{
    if(root.hasAttribute('data-adventure')||panel.hidden||e.defaultPrevented||root.hasAttribute('data-document'))return
    if(modal.open||document.querySelector('dialog[open]')||loading){
      e.stopImmediatePropagation()
      return
    }
    if(api.playing||api.posing){
      if(e.metaKey||e.ctrlKey||e.altKey)e.stopImmediatePropagation()
      return
    }
    const key=e.key.toLowerCase(),cmd=e.ctrlKey||e.metaKey
    if(e.target.matches('input,textarea,select,[contenteditable]'))return
    if(e.altKey||e.isComposing){
      e.stopImmediatePropagation()
      return
    }
    if(cmd&&key==='z')return // native history
    if(cmd&&!['s','f'].includes(key)){e.stopImmediatePropagation();return}
    const action=cmd?key==='s'?()=>api.command('save'):()=>{ui.reveal('left',true);$('ws-search').focus()}:
      ({m:ui.toggle,delete:requestRemoval,'?':()=>$('ws-keys').click()})[key]
    if(action){
      e.preventDefault()
      e.stopImmediatePropagation()
      if(!e.repeat)action()
    }else if(['w','e','r'].includes(key))setTimeout(tools,0)
  }
  // Keep native shortcuts outside text fields. Let target listeners handle Enter/search first.
  root.addEventListener('keydown',e=>{
    if(e.target.matches('input,textarea,select,[contenteditable]'))e.stopPropagation()
  })
  window.addEventListener('keydown',onKey,true)

  refresh();transport()
  mountAdventure(root,panel,api,()=>{refresh();transport()})
  if(examples.length){if(api.state.active)load(examples[0]);else {const off=api.subscribe(next=>{if(next.active){off();load(examples[0])}})}}
}
function start(){
  const panel=lab('panel')
  if(!panel||$('travessia-world'))return
  document.body.classList.add('ws-boot')
  const ready=()=>{if(panel.workspacePort)mount(panel.workspacePort,panel.workspaceRoutes)}
  if(panel.workspacePort)ready()
  else panel.addEventListener('workspace-ready',()=>queueMicrotask(()=>queueMicrotask(ready)),{once:true})
}
if(document.readyState==='loading')addEventListener('DOMContentLoaded',start,{once:true})
else start()
