import {$,lab} from './adapter.js'
import {preferences} from './model.js'

// The story form may be logically open but not presented because another
// page or the whole right panel is hidden. Navigation toggles only a visible
// Campaign panel; aria-pressed reflects that same visible state.
export function campaignPanelVisibility(story,inspector,right,trigger){
  const visible=()=>!story.hidden&&!inspector.hidden&&!right.hidden
  return Object.freeze({visible,sync(){trigger.setAttribute('aria-pressed',String(visible()))}})
}
export function layout(root) {
  const key='travessia.workspace.ui.v1'
  let stored
  try{stored=JSON.parse(localStorage.getItem(key))}catch{}
  const prefs=preferences(stored)
  const save=()=>{try{localStorage.setItem(key,JSON.stringify(prefs))}catch{}}
  let maximized=false,drawer='',page='inspector',playing=false,inspecting=false
  const narrow=matchMedia('(max-width: 990px)')
  let mobilePanel=''
  const campaign=campaignPanelVisibility(lab('story'),$('ws-inspector-page'),$('ws-right'),$('ws-story'))
  function sync(){
    const full=maximized||playing
    for(const side of ['left','right']){
      const hidden=full||(!root.dataset?.document&&(narrow.matches?mobilePanel!==side:prefs[side+'Hidden']))
      $('ws-'+side).hidden=$('ws-'+side+'-split').hidden=hidden
      $('ws-show-'+side).hidden=!hidden||playing
    }
    $('ws-panels').setAttribute('aria-pressed',String(!$('ws-left').hidden&&!$('ws-right').hidden))
    $('ws-right-tabs').querySelectorAll('button').forEach(b=>{
      if(b.id!=='ws-hide-right') b.setAttribute('aria-pressed',String(b.id==='ws-'+page))
    })
    $('ws-inspector-page').hidden=page!=='inspector'
    $('ws-world-page').hidden=page!=='world'
    campaign.sync()
    $('ws-max').setAttribute('aria-pressed',String(maximized))
    // The paused actor inspector uses the real Console drawer. Its temporary
    // visibility never overwrites the author's chosen drawer or layout prefs.
    $('ws-drawer').hidden=!(playing&&inspecting)&&(full||!drawer)
    for(const tab of ['content','console','timeline']){
      const open=playing&&inspecting?tab==='console':tab===drawer&&!full
      $('ws-'+tab).setAttribute('aria-expanded',String(open))
      $('ws-'+tab+'-page').hidden=!open
    }
    for(const edge of ['left','right','bottom']){
      root.style.setProperty('--ws-'+edge,prefs[edge]+'px')
      $('ws-'+edge+'-split').setAttribute('aria-valuenow',prefs[edge])
    }
  }
  function reveal(side,visible) {
    maximized=false
    if(narrow.matches)mobilePanel=visible?side:''
    else {prefs[side+'Hidden']=!visible;save()}
    sync()
  }
  function select(next,show=true) {
    page=next
    if(show) reveal('right',true)
    else sync()
    $('ws-scroll').scrollTop=0
  }
  const toggle=()=>{maximized=!maximized;sync()}
  function open(next){
    drawer=next
    if(next){maximized=false;mobilePanel=''}
    sync()
  }
  for(const side of ['left','right']){
    $('ws-hide-'+side).onclick=()=>{reveal(side,false);$('ws-show-'+side).focus()}
    $('ws-show-'+side).onclick=()=>{reveal(side,true);$('ws-hide-'+side).focus()}
  }
  for(const edge of ['left','right','bottom']){
    const split=$('ws-'+edge+'-split'),dir=edge==='left'?1:-1
    const coord=edge==='bottom'?'clientY':'clientX'
    let start,size
    function resize(n){
      prefs[edge]=preferences({...prefs,[edge]:n})[edge]
      sync()
    }
    split.setAttribute('aria-valuemin',preferences({[edge]:0})[edge])
    split.setAttribute('aria-valuemax',preferences({[edge]:1000})[edge])
    split.onpointerdown=e=>{
      if(e.button!==0)return
      start=e[coord];size=prefs[edge];split.setPointerCapture(e.pointerId)
    }
    split.onpointermove=e=>{if(split.hasPointerCapture(e.pointerId))resize(size+dir*(e[coord]-start))}
    split.onlostpointercapture=save
    split.onkeydown=e=>{
      const arrows=edge==='bottom'?['ArrowUp','ArrowDown']:['ArrowLeft','ArrowRight']
      if(!arrows.includes(e.key))return
      e.preventDefault()
      resize(prefs[edge]+dir*(e.key===arrows[0]?-12:12))
      save()
    }
  }
  for(const tab of ['content','timeline','console'])$('ws-'+tab).onclick=()=>open(!maximized&&drawer===tab?'':tab)
  $('ws-max').onclick=toggle
  $('ws-panels').onclick=()=>{
    const hide=!$('ws-left').hidden&&!$('ws-right').hidden
    prefs.leftHidden=prefs.rightHidden=hide
    maximized=false
    mobilePanel=narrow.matches?'right':''
    save();sync()
  }
  $('ws-inspector').onclick=()=>select('inspector')
  $('ws-world').onclick=$('ws-configure').onclick=()=>select('world')
  $('ws-layout').onclick=()=>{
    Object.assign(prefs,preferences({favorites:prefs.favorites}))
    mobilePanel=drawer=''
    maximized=false
    save();sync()
  }
  narrow.addEventListener('change',sync)
  sync()
  return {prefs,save,sync,open,select,reveal,toggle,campaign,play(value){playing=value;if(!value)inspecting=false;sync()},inspect(value){inspecting=playing&&value;sync()}}
}
