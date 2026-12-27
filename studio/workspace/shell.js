import {$,lab,host,watch} from './adapter.js'
import {panels} from './panels.js'
import {outliner,library} from './content.js'
import {layout} from './layout.js'
import {icon} from './icons.js'

const {kinds,snapSteps,empty}=__CATALOG__
const examples=JSON.parse($('ws-examples').textContent)
const modeNames=['translate','rotate','scale']
const keys=[
  ['W / E / R','Mover, girar, escalar no espaço global'],
  ['F','Enquadrar seleção ou origem'],['M','Maximizar ou restaurar a vista'],
  ['Ctrl + Z','Desfazer'],['Ctrl + Shift + Z','Refazer'],['Ctrl + S','Salvar mundo em JSON'],
  ['Ctrl + F','Buscar na cena'],['Esc','Cancelar operação ou sair do jogo'],
  ['Delete','Pedir exclusão'],['Setas','Navegar na lista ou ajustar o divisor focado'],
  ['WASD / V / E','No jogo, mover, trocar câmera e interagir']
]
function mount(){
  const panel=lab('panel')
  const root=document.createElement('div')
  root.id='ws'
  const api=host(kinds)
  panel.append(root)
  panels(root,snapSteps)
  document.body.classList.add('ws-ready')
  const ui=layout(root),modal=$('ws-modal'),body=$('ws-modal-body')
  let wasPlaying=false,wasPosing=false,loading=false,previousId='',lastField,returnFocus
  const syncList=outliner(api,()=>ui.select('inspector',false))
  library(api,ui.prefs,ui.save,()=>{ui.open('');lab('canvas').focus()})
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
  $('ws-games').onclick=()=>$('studio-scenes').click()
  $('ws-face').onclick=()=>$('studio-facial').click()
  $('ws-hands').onclick=()=>$('studio-hands').click()
  $('ws-fx').onclick=()=>{
    ui.select('inspector')
    $('fx-panel').open=true
    $('fx-panel').querySelector('summary').focus()
  }
  function busy(value){
    loading=value
    root.toggleAttribute('data-loading',value)
    root.inert=value
    root.setAttribute('aria-busy',String(value))
  }
  async function load(entry){
    if(loading||api.playing)return
    busy(true)
    try{
      const bytes=entry?await new Response(new Blob([Uint8Array.from(atob(entry.data),s=>s.charCodeAt(0))])
        .stream().pipeThrough(new DecompressionStream('gzip'))).blob():JSON.stringify(empty)
      await api.load(new File([bytes],'mundo.json',{type:'application/json'}))
      if(!lab('status').hasAttribute('data-error')){
        const first=api.objects()[0]
        if(entry&&first)api.choose(first.id)
        ui.select(first?'inspector':'world',false)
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
    const id=api.selected
    const cancel=document.createElement('button'),confirm=document.createElement('button')
    cancel.textContent='Cancelar';confirm.textContent='Apagar'
    confirm.id='ws-confirm'
    cancel.onclick=()=>modal.close()
    confirm.onclick=()=>{
      modal.close()
      if(id===api.selected&&!api.playing){
        confirming=true
        try{lab('remove').click()}finally{confirming=false}
      }
      if(!api.selected)lab('canvas').focus()
    }
    dialog('Apagar o objeto #'+id+'?',[cancel,confirm])
  }
  lab('remove').addEventListener('click',e=>{
    if(!modal.open&&!confirming){e.preventDefault();e.stopImmediatePropagation();requestRemoval()}
  },true)
  $('ws-add').onclick=()=>{ui.open('content');$('ws-find').focus()}
  $('ws-unselect').onclick=()=>api.choose('')
  $('ws-focus').onclick=()=>{api.focus();lab('canvas').focus()}
  $('ws-snap').onclick=()=>{lab('gizmo-snap').click();tools()}
  for(const mode of modeNames)$('ws-'+mode).onclick=()=>{api.mode(mode);tools()}
  function tools(){
    const mode=lab('gizmo-mode').value,snapped=lab('gizmo-snap').checked
    for(const key of modeNames){
      const button=$('ws-'+key)
      button.setAttribute('aria-pressed',String(key===mode))
      button.disabled=lab('transform').disabled||(key==='rotate'&&lab('yaw').disabled)
    }
    $('ws-snap').disabled=lab('transform').disabled
    $('ws-snap').setAttribute('aria-pressed',String(snapped))
    $('ws-step').textContent=snapped?String(snapSteps[mode]).replace('.',',')+({rotate:'°',translate:' m',scale:'×'})[mode]:'Livre'
  }
  function refresh(){
    syncList()
    if(api.selected!==previousId){
      if(api.selected)ui.select('inspector',false)
      previousId=api.selected
      $('ws-error').textContent=''
    }
    $('ws-world-page').classList.toggle('has-profile',lab('world-size').disabled)
    const profile=lab('world-size').disabled
    $('ws-domain').textContent=profile?'Perfil autorado · '+lab('terrain-profile-size').value+' m jogáveis':
      'Mapa de '+lab('world-size').value+' × '+lab('world-size').value+' m'
    tools()
  }
  function transport(){
    const {playing,running,posing}=api
    // A native exit pauses at the current physics tick. Reset once to restore authoring.
    if(wasPlaying&&!playing){
      wasPlaying=false
      lab('reset').click()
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
    const active=playing||posing||running
    $('ws-transport').classList.toggle('is-running',active)
    $('ws-pause').disabled=!active&&!lab('gizmo-hint').textContent.startsWith('Reinicie')||posing
    $('ws-stop').disabled=$('ws-pause').disabled&&!posing
    $('ws-pause').innerHTML=icon(running||$('ws-pause').disabled?'pause':'play')
    $('ws-pause').title=running?'Pausar':'Continuar'
    $('ws-mode').querySelector('span').textContent=posing?'Prévia de pose':playing?(running?'Jogo':'Jogo pausado'):
      running?'Simulação':$('ws-stop').disabled?'Edição':'Simulação pausada'
    $('ws-mode').classList.toggle('active',active)
    lab('play').disabled=active
    for(const id of ['ws-left','ws-right','ws-files','ws-history','ws-bar','ws-tabs','ws-drawer','ws-file'])
      $(id).inert=playing||posing
    if(playing)$('ws-hints').textContent='WASD mover · E interagir · V câmera · Esc sair'
    else $('ws-hints').textContent='Arraste para orbitar · Botão direito desloca · Roda aproxima'
    if(!playing&&!posing)tools()
  }
  lab('pose-preview').addEventListener('click',()=>{returnFocus=lab('pose-preview')},true)
  $('ws-pause').onclick=()=>{
    lab('run').click()
    if(api.running&&api.playing)lab('canvas').focus()
  }
  $('ws-stop').onclick=()=>{
    if(api.playing)lab('exit-player').click()
    else if(api.posing)lab('pose-preview').click()
    else lab('reset').click()
  }
  // One native selection refresh per transaction. Never observe the frame diagnostics.
  watch(lab('selection'),refresh)
  watch(lab('exit-player'),transport,['hidden'])
  watch(lab('run'),transport)
  watch(lab('pose-status'),transport,['data-state'])
  watch(lab('gizmo-hint'),transport)
  watch(lab('metrics'),()=>{
    const field=lab('metrics').textContent.split(' · ')[1]
    if(field&&$('ws-fps').textContent!==field)$('ws-fps').textContent=field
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
  watch(lab('status'),()=>{
    const error=lab('status').hasAttribute('data-error')
    $('ws-error').textContent=error&&lastField?.closest('#lab-transform')?lab('status').textContent:''
    if(error&&lastField?.closest('#lab-transform')){
      lastField.setAttribute('aria-invalid','true')
      lastField.setAttribute('aria-describedby','ws-error')
    }else for(const field of root.querySelectorAll('[aria-describedby=ws-error]')){
      field.removeAttribute('aria-invalid')
      field.removeAttribute('aria-describedby')
    }
    lastField=undefined
  })
  const onKey=e=>{
    if(panel.hidden||e.defaultPrevented)return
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
    const action=cmd?key==='s'?()=>lab('save').click():()=>{ui.reveal('left',true);$('ws-search').focus()}:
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
  watch(panel,()=>{if(!panel.hidden){lab('canvas').focus();transport()}},['hidden'])
  refresh();transport()
  if(examples.length)load(examples[0])
}
function start(){
  const panel=lab('panel')
  if(!panel||new URLSearchParams(location.search).get('view')==='body')return
  const ready=()=>{
    if(panel.inert||!lab('file').onchange||!$('fx-panel'))return
    observer.disconnect()
    mount()
  }
  const observer=watch(panel,ready,['inert','hidden'])
  ready()
}
if(document.readyState==='loading')addEventListener('DOMContentLoaded',start,{once:true})
else start()
