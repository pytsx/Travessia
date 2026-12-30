// Optional presentation port. The host owns picking, input and permission;
// this cursor never consumes an event, captures input or confirms an action.
const states=new Set(['default','action','build','invalid','drag'])
const defaults=Object.freeze({fill:'#f8ecd4',outline:'#26362d',action:'#e5b86d',build:'#b3d39e',invalid:'#e88f78',accepted:'#a6dc98',drag:'#ccd8c9',size:28,pressScale:.88,pulseMs:190,clickEffect:'ring'})
const color=v=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v)
const finite=(v,min,max)=>Number.isFinite(v)&&v>=min&&v<=max
export function defineGameCursorTheme(value={}){
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!Object.hasOwn(defaults,k)))throw TypeError('Invalid cursor theme')
 const theme={...defaults,...value}
 if(!['fill','outline','action','build','invalid','accepted','drag'].every(k=>color(theme[k]))||
    !finite(theme.size,20,40)||!finite(theme.pressScale,.7,1)||!finite(theme.pulseMs,0,360)||!['none','ring','burst','ring-burst'].includes(theme.clickEffect))throw RangeError('Invalid cursor theme')
 return Object.freeze(theme)
}
const stylesheet=`
[data-travessia-cursor-host][data-travessia-cursor-active],
[data-travessia-cursor-host][data-travessia-cursor-active] * {cursor:none!important}
.travessia-game-cursor{position:fixed;left:0;top:0;z-index:2147483647;width:var(--tc-size);height:var(--tc-size);pointer-events:none!important;contain:layout style;user-select:none;color:var(--tc-fill)}
.travessia-game-cursor[hidden]{display:none!important}
.travessia-game-cursor svg{display:block;width:100%;height:100%;overflow:visible;transform-origin:var(--tc-spot) var(--tc-spot);transition:transform 75ms ease-out;filter:drop-shadow(0 1px 1px #0006)}
.travessia-game-cursor[data-pressed="true"] svg{transform:scale(var(--tc-press))}
.travessia-game-cursor[data-state="action"]{color:var(--tc-action)}
.travessia-game-cursor[data-state="build"]{color:var(--tc-build)}
.travessia-game-cursor[data-state="invalid"]{color:var(--tc-invalid)}
.travessia-game-cursor[data-state="drag"]{color:var(--tc-drag)}
.travessia-game-cursor [data-glyph]{display:none}
.travessia-game-cursor[data-state="action"] [data-glyph="action"],
.travessia-game-cursor[data-state="build"] [data-glyph="build"],
.travessia-game-cursor[data-state="invalid"] [data-glyph="invalid"],
.travessia-game-cursor[data-state="drag"] [data-glyph="drag"]{display:block}
.travessia-game-cursor .tc-pulse{position:absolute;left:var(--tc-spot);top:var(--tc-spot);width:17px;height:17px;border:1.4px solid currentColor;border-radius:50%;opacity:0;transform:translate(-50%,-50%);pointer-events:none!important}
.travessia-game-cursor .tc-burst{position:absolute;left:var(--tc-spot);top:var(--tc-spot);width:0;height:0;opacity:0;transform-origin:0 0;pointer-events:none!important}
.travessia-game-cursor .tc-burst i{position:absolute;width:3px;height:1.5px;border-radius:1px;background:currentColor;pointer-events:none!important}
.travessia-game-cursor[data-reduced="true"] svg{transform:none;transition:none}
@media(prefers-reduced-motion:reduce){.travessia-game-cursor svg{transform:none!important;transition:none!important}}
`
const nativeTarget='input,textarea,select,[contenteditable]:not([contenteditable="false"]),[data-native-cursor]'
const controls='button,summary,a[href],[role="button"],[role="link"]'
const disabled=':disabled,[aria-disabled="true"]'
const buttonsMask=b=>b===0?1:b===1?4:b===2?2:0

export function mountGameCursor({root,surface,theme:definition,dragButtons=[],motion=true}={}){
 const doc=root?.ownerDocument,win=doc?.defaultView
 if(!doc||!win||!root.contains(surface)||root.hasAttribute('data-travessia-cursor-host')||
    !Array.isArray(dragButtons)||new Set(dragButtons).size!==dragButtons.length||!dragButtons.every(x=>[0,1,2].includes(x))||typeof motion!=='boolean')
    throw TypeError('Invalid cursor host')
 const theme=defineGameCursorTheme(definition),spot=theme.size*2/32,drag=new Set(dragButtons)
 const style=doc.createElement('style');style.textContent=stylesheet
 const overlay=doc.createElement('div');overlay.className='travessia-game-cursor';overlay.hidden=true
 overlay.setAttribute('aria-hidden','true');overlay.dataset.state='default';overlay.dataset.pressed='false'
 for(const k of ['fill','outline','action','build','invalid','drag'])overlay.style.setProperty('--tc-'+k,theme[k])
 overlay.style.setProperty('--tc-size',theme.size+'px');overlay.style.setProperty('--tc-spot',spot+'px');overlay.style.setProperty('--tc-press',String(theme.pressScale))
 const ring=doc.createElement('span');ring.className='tc-pulse'
 const burst=doc.createElement('span');burst.className='tc-burst'
 // Four uneven traces around the tip; none occupy the hotspot.
 for(const [dx,dy,angle] of [[-7,-5,35],[3,-8,-60],[8,1,12],[-2,8,95]]){
  const spark=doc.createElement('i');spark.style.transform='translate('+dx+'px,'+dy+'px) rotate('+angle+'deg)';burst.append(spark)
 }
 const ns='http://www.w3.org/2000/svg',svg=doc.createElementNS(ns,'svg')
 svg.setAttribute('viewBox','0 0 32 32');svg.setAttribute('focusable','false');svg.setAttribute('aria-hidden','true')
 function path(d,attrs,glyph){
  const p=doc.createElementNS(ns,'path');p.setAttribute('d',d);for(const [k,v] of Object.entries(attrs))p.setAttribute(k,v)
  if(glyph)p.setAttribute('data-glyph',glyph);svg.append(p)
 }
 path('M2 2 L20 18 L12.5 19 L10 26 Z',{fill:'currentColor',stroke:'var(--tc-outline)','stroke-width':'2','stroke-linejoin':'round','stroke-linecap':'round'})
 // Same silhouette and hotspot in every state. Small secondary shapes
 // differentiate the action without relying only on the theme's colors.
 const mark={fill:'none',stroke:'var(--tc-outline)','stroke-width':'4','stroke-linecap':'round','stroke-linejoin':'round'}
 const detail={...mark,stroke:'currentColor','stroke-width':'2'}
 for(const [state,d] of [['action','M23 23h.1'],['build','M22 19v8m-4-4h8'],['invalid','M19 20l7 7m0-7-7 7'],['drag','M20 21h6m-6 5h6']]){path(d,mark,state);path(d,detail,state)}
 overlay.append(ring,burst,svg);doc.head.append(style);root.append(overlay);root.setAttribute('data-travessia-cursor-host','')
 const preference=win.matchMedia?.('(prefers-reduced-motion: reduce)')
 let surfaceState='default',target=null,press=null,pulse=null,burstPulse=null,resultReceipt=null,disposed=false,reduced=false,mouseSuspended=false
 let x=NaN,y=NaN
 const listen=[]
 const on=(obj,type,fn,options)=>{if(!obj?.addEventListener)return;obj.addEventListener(type,fn,options);listen.push([obj,type,fn,options])}
 function cancelPulse(){pulse?.cancel();burstPulse?.cancel();pulse=burstPulse=null}
 function motionChanged(){
  reduced=!motion||!!preference?.matches
  overlay.dataset.reduced=String(reduced);if(reduced)cancelPulse()
 }
 function cancelPress(){press=null;overlay.dataset.pressed='false'}
 function hide(){
  target=null;resultReceipt=null;cancelPress();cancelPulse();overlay.hidden=true;root.removeAttribute('data-travessia-cursor-active')
 }
 function validTarget(t){return !!t?.closest&&root.contains(t)&&!t.closest(nativeTarget)}
 function stateFor(t){
  if(press?.drag)return 'drag'
  const control=t.closest(controls)
  if(control)return control.closest(disabled)?'invalid':'action'
  return surface.contains(t)?surfaceState:'default'
 }
 function paint(){
  if(!target||overlay.hidden)return
  const s=stateFor(target);if(overlay.dataset.state!==s)overlay.dataset.state=s
 }
 const eligible=e=>!disposed&&!doc.hidden&&!doc.pointerLockElement&&(!doc.fullscreenElement||doc.fullscreenElement.contains(overlay))&&e.pointerType==='mouse'&&e.isPrimary!==false&&
  Number.isFinite(e.clientX)&&Number.isFinite(e.clientY)&&e.clientX>=0&&e.clientY>=0&&e.clientX<win.innerWidth&&e.clientY<win.innerHeight&&validTarget(e.target)
 function show(e){
  if(!eligible(e)){hide();return false}
  const next=e.target
  if(resultReceipt&&Math.hypot(e.clientX-resultReceipt.x,e.clientY-resultReceipt.y)>2)resultReceipt=null
  if(x!==e.clientX||y!==e.clientY){x=e.clientX;y=e.clientY;overlay.style.transform='translate3d('+(x-spot)+'px,'+(y-spot)+'px,0)'}
  target=next
  if(overlay.hidden){overlay.hidden=false;root.setAttribute('data-travessia-cursor-active','')}
  paint();return true
 }
 // A layout change underneath a stationary mouse can dispatch trusted
 // mouse pointerover after a touch opened a panel (no actual mouse motion).
 // Keep the last deliberate modality until a real mouse move or press.
 function mouseInput(e,resume=false){
  if(e.pointerType!=='mouse'||e.sourceCapabilities?.firesTouchEvents===true){
   mouseSuspended=true;hide();return false
  }
  if(mouseSuspended){
   if(!resume||e.isTrusted!==true||e.isPrimary===false)return false
   mouseSuspended=false
  }
  return true
 }
 function move(e,resume=true){
  if(!mouseInput(e,resume))return
  if(press&&(e.pointerId!==press.id||!(e.buttons&buttonsMask(press.button))))cancelPress()
  show(e)
 }
 function down(e){
  if(!mouseInput(e,true))return
  if(!show(e)||press||!buttonsMask(e.button))return
  const orbit=surface.contains(e.target)&&drag.has(e.button)
  if(e.button!==0&&!orbit)return
  resultReceipt=null;cancelPulse();press={id:e.pointerId,button:e.button,drag:orbit}
  overlay.dataset.pressed='true';paint()
 }
 function up(e){
  if(!mouseInput(e))return
  const previous=press
  const matched=previous&&previous.id===e.pointerId&&previous.button===e.button
  if(matched)cancelPress()
  // During capture the event can still name the old surface. Restore the
  // actual target under the mouse on release, without changing input routing.
  const at=doc.elementFromPoint?.(e.clientX,e.clientY)??e.target
  const shown=show({target:at,pointerType:e.pointerType,isPrimary:e.isPrimary,clientX:e.clientX,clientY:e.clientY})
  if(!shown||!matched||previous.button!==0)return
  // Only a trusted primary release arms a result, and only its synchronous
  // dispatch or matching trusted click may report the actual host outcome.
  // Holding the event reference is bounded (one receipt, replaced on input).
  if(e.isTrusted===true&&Number.isFinite(e.timeStamp))resultReceipt={event:e,at:e.timeStamp,x,y}
  const state=overlay.dataset.state
  feedback(state==='invalid'?'invalid':state==='action'||state==='build'?'admissible':'neutral',state)
 }
 function click(e){
  if(e.sourceCapabilities?.firesTouchEvents===true||(e.pointerType&&e.pointerType!=='mouse')){mouseSuspended=true;hide();return}
  const r=resultReceipt
  if(!r||e.isTrusted!==true||!Number.isFinite(e.detail)||e.detail<=0||e.button!==0||(e.pointerType&&e.pointerType!=='mouse')||
      ![e.timeStamp,e.clientX,e.clientY].every(Number.isFinite)||e.timeStamp<r.at||e.timeStamp-r.at>180||Math.hypot(e.clientX-r.x,e.clientY-r.y)>2)return
  r.event=e
 }
 function feedback(kind,state){
  if(reduced||!theme.pulseMs||theme.clickEffect==='none'||!ring.animate)return
  cancelPulse()
  const invalid=kind==='invalid'||kind==='denied',accepted=kind==='accepted',admissible=kind==='admissible'
  overlay.dataset.feedback=kind
  const tint=accepted?theme.accepted:invalid?theme.invalid:state==='default'?theme.fill:theme[state]??theme.fill
  ring.style.color=burst.style.color=tint
  const duration=invalid?theme.pulseMs*.75:theme.pulseMs
  const start=invalid?1.14:.55,end=invalid ? .68 : accepted ? 1.68 : admissible ? 1.45 : 1.15
  if(theme.clickEffect.includes('ring'))pulse=ring.animate([{opacity:(accepted||admissible||invalid) ? .65 : .38,transform:'translate(-50%,-50%) scale('+start+')'},{opacity:0,transform:'translate(-50%,-50%) scale('+end+')'}],{duration,easing:'ease-out'})
  if(theme.clickEffect.includes('burst')&&kind!=='neutral'&&burst.animate)
    burstPulse=burst.animate([{opacity:.85,transform:invalid?'scale(1.18) rotate(8deg)':'scale(.62) rotate(-8deg)'},{opacity:0,transform:invalid?'scale(.64) rotate(-4deg)':accepted?'scale(1.8) rotate(10deg)':'scale(1.55) rotate(10deg)'}],{duration,easing:'ease-out'})
 }
 function reportResult(result){
  if(result!=='accepted'&&result!=='denied')throw RangeError('Invalid cursor action result')
  const r=resultReceipt,now=win.performance?.now()
  if(!r||disposed||overlay.hidden||doc.pointerLockElement||doc.hidden||
     !r.event.eventPhase||!Number.isFinite(now)||now<r.at||now-r.at>180||Math.hypot(x-r.x,y-r.y)>2)return false
  resultReceipt=null
  // Replaces the single affordance pulse. A renderer/browser animation
  // failure cannot change the host's already committed physical result.
  try{feedback(result,overlay.dataset.state)}catch{cancelPulse()}
  return true
 }
 function releaseCapture(e){if(press?.id===e.pointerId){cancelPress();paint()}}
 // Capture-phase observation only; passive listeners cannot intercept tools,
 // controls, drag capture, text editing, keyboard focus or click authority.
 const passive={capture:true,passive:true}
 on(doc,'pointerover',e=>move(e,false),passive);on(doc,'pointermove',move,passive)
 on(doc,'pointerdown',down,passive);on(doc,'pointerup',up,passive);on(doc,'click',click,passive)
 on(doc,'pointercancel',e=>{if(e.pointerType!=='mouse'||e.sourceCapabilities?.firesTouchEvents===true)mouseSuspended=true;hide()},passive);on(doc,'lostpointercapture',releaseCapture,passive)
 on(doc,'pointerout',e=>{if(!e.relatedTarget||!root.contains(e.relatedTarget))hide()},passive)
 on(doc,'pointerlockchange',hide);on(doc,'fullscreenchange',hide);on(doc,'visibilitychange',()=>{if(doc.hidden)hide()})
 on(win,'blur',hide);on(win,'pagehide',hide);on(preference,'change',motionChanged)
 motionChanged()
 return Object.freeze({
  reportResult,
  setSurfaceState(state){
   if(!states.has(state))throw RangeError('Invalid cursor state')
   if(disposed||state===surfaceState)return
   surfaceState=state;paint()
  },
  dispose(){
   if(disposed)return;disposed=true;hide()
   for(const [obj,type,fn,options] of listen)obj.removeEventListener(type,fn,options)
   root.removeAttribute('data-travessia-cursor-host');overlay.remove();style.remove()
  }
 })
}
