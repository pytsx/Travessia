// An optional presentation/input adapter. It produces the existing controller
// sample, never writes game state, synthesizes a key, or owns a simulation.
const validPoint=(x,y)=>Number.isFinite(x)&&Number.isFinite(y)
const validId=id=>Number.isSafeInteger(id)
function bounded(x,z){const n=Math.max(1,Math.hypot(x,z));return [x/n,z/n]}
export function touchAvailable({search=globalThis.location?.search,pointers=globalThis.PointerEvent,
  maxTouchPoints=globalThis.navigator?.maxTouchPoints,coarse=globalThis.matchMedia?.('(pointer: coarse)').matches,
  noHover=globalThis.matchMedia?.('(hover: none)').matches}={}){
  const mode=new URLSearchParams(search).get('mobile'),touch=Number(maxTouchPoints)>0||coarse===true
  if(mode==='0'||typeof pointers!=='function'||!touch)return false
  if(mode==='1')return true
  // Prefer the primary touch-like pointer or no-hover touch device; avoid
  // overlaying normal mouse/keyboard play on a touchscreen laptop by default.
  return coarse===true||(Number(maxTouchPoints)>0&&noHover===true)
}
export function createTouchState({buttons=[],radius=48,rotate=()=>{}}={}){
  if(!Number.isFinite(radius)||radius<16||radius>120||typeof rotate!=='function'||!Array.isArray(buttons)||
    buttons.some(b=>!Number.isInteger(b.button)||b.button<0||b.button>31||typeof b.label!=='string'||!b.label||
      !['edge','hold'].includes(b.mode))||new Set(buttons.map(b=>b.button)).size!==buttons.length)
    throw TypeError('Invalid touch profile')
  const profile=new Map(buttons.map(b=>[b.button,b.mode])),contacts=new Map(),held=new Set(),pulse=new Set()
  let active=false,x=0,z=0,moveId=null,lookId=null,previous=new Set(),sampled=new Set(),pressed=new Set()
  function cancel(){
    contacts.clear();held.clear();pulse.clear();sampled.clear();pressed.clear();previous.clear()
    moveId=lookId=null;x=z=0
  }
  function setActive(next){next=!!next;if(next!==active){cancel();active=next}}
  function begin(id,kind,px,py,button){
    if(!active||!validId(id)||!validPoint(px,py)||contacts.has(id))return false
    if(kind==='move'){if(moveId!==null)return false;moveId=id}
    else if(kind==='look'){if(lookId!==null)return false;lookId=id}
    else if(kind==='button'){
      if(!profile.has(button)||held.has(button))return false
      held.add(button);if(profile.get(button)==='edge')pulse.add(button)
    }else return false
    contacts.set(id,{kind,x:px,y:py,button});return true
  }
  function move(id,px,py){
    const row=contacts.get(id)
    if(!active||!row||!validPoint(px,py))return false
    if(row.kind==='move'){
      [x,z]=bounded((px-row.x)/radius,(row.y-py)/radius)
      if(Math.hypot(x,z)<.08)x=z=0
    }else if(row.kind==='look'){
      const dx=px-row.x,dy=py-row.y;row.x=px;row.y=py
      // CSS pixel deltas, not device pixels. Reject a browser warp; never
      // accumulate corrections after cancellation/rotation.
      if(Math.abs(dx)<=180&&Math.abs(dy)<=180&&(dx||dy))rotate(dx*.004,-dy*.004)
    }
    return true
  }
  function end(id,{cancelled=false}={}){
    const row=contacts.get(id);if(!row)return false
    contacts.delete(id)
    if(row.kind==='move'){moveId=null;x=z=0}
    else if(row.kind==='look')lookId=null
    else {held.delete(row.button);if(cancelled)pulse.delete(row.button)}
    return true
  }
  const state={setActive,begin,move,end,cancel,has:id=>contacts.has(id),
    sample(){
      sampled=new Set([...held,...pulse]);pulse.clear()
      pressed=new Set([...sampled].filter(b=>!previous.has(b)));previous=sampled
      return state
    },
    get active(){return active},get x(){return x},get z(){return z},look:0,tilt:0,
    down:i=>sampled.has(i),pressed:i=>pressed.has(i)}
  return state
}
// Merge physical and touch samples once BEFORE the host's existing release
// gate. A second source cannot create a second edge while the same button is
// already held. Without a touch profile, the actual physical pad is returned.
export function mergeTouchController(pad,touch){
  if(!touch)return pad
  const source=touch.state??touch
  let before=new Set(),held=new Set(),edges=new Set()
  return {sample(...args){
    pad.sample(...args);touch.sample()
    held=new Set();for(let i=0;i<32;i++)if(pad.down(i)||source.down(i))held.add(i)
    edges=new Set([...held].filter(b=>!before.has(b)));before=held
    ;[this.x,this.z]=bounded(pad.x+source.x,pad.z+source.z)
    this.look=pad.look;this.tilt=pad.tilt
    this.releaseMagnitude=Math.max(Math.hypot(pad.x,pad.z),Math.hypot(source.x,source.z),Math.hypot(pad.look,pad.tilt))
    return this
  },x:0,z:0,look:0,tilt:0,releaseMagnitude:0,down:i=>held.has(i),pressed:i=>edges.has(i),
    menu:(...args)=>pad.menu(...args),settings:(...args)=>pad.settings(...args),pulse:(...args)=>pad.pulse(...args)}
}
const css=`
.travessia-touch{position:fixed;inset:0;z-index:5;pointer-events:none;user-select:none;-webkit-user-select:none;font:600 12px system-ui;color:white}
.travessia-touch[hidden]{display:none!important}
.travessia-touch-stick,.travessia-touch button{pointer-events:auto;touch-action:none;border:1px solid #ffffff70;background:#1117229c;color:white;box-shadow:0 2px 12px #0006}
.travessia-touch-stick{position:absolute;left:calc(12px + env(safe-area-inset-left));bottom:calc(12px + env(safe-area-inset-bottom));width:clamp(88px,22vmin,124px);aspect-ratio:1;border-radius:50%;display:grid;place-items:center}
.travessia-touch-knob{width:42%;aspect-ratio:1;border-radius:50%;background:#ffffff6a;pointer-events:none}
.travessia-touch-actions{position:absolute;right:calc(12px + env(safe-area-inset-right));bottom:calc(12px + env(safe-area-inset-bottom));display:grid;grid-template-columns:repeat(3,minmax(58px,auto));gap:6px;align-items:end}
.travessia-touch button{min-width:58px;min-height:44px;padding:6px;border-radius:18px;font:inherit;text-shadow:0 1px 2px #000}
.travessia-touch button[data-held]{background:#b08c4dcc;border-color:white}
.travessia-touch button[data-pad="9"]{position:fixed;right:calc(12px + env(safe-area-inset-right));top:calc(10px + env(safe-area-inset-top))}
@media(max-width:550px){.travessia-touch-actions{grid-template-columns:repeat(2,minmax(52px,auto));gap:4px}.travessia-touch button{min-width:52px;font-size:11px}}
`
export function mountTouchController(canvas,{buttons,canPlay,rotate,enabled=touchAvailable()}={}){
  if(!enabled)return null
  if(typeof canPlay!=='function')throw TypeError('Touch host permission missing')
  const state=createTouchState({buttons,rotate}),doc=canvas.ownerDocument,win=doc.defaultView
  const viewport=doc.querySelector('meta[name=viewport]'),previousViewport=viewport?.content
  if(viewport&&!previousViewport.includes('viewport-fit='))viewport.content=previousViewport+', viewport-fit=cover'
  const style=doc.createElement('style');style.textContent=css;doc.head.append(style)
  const layer=doc.createElement('div');layer.className='travessia-touch';layer.hidden=true;layer.setAttribute('aria-label','Controles por toque')
  const stick=doc.createElement('div');stick.className='travessia-touch-stick';stick.setAttribute('aria-label','Mover')
  const knob=doc.createElement('div');knob.className='travessia-touch-knob';stick.append(knob);layer.append(stick)
  const actions=doc.createElement('div');actions.className='travessia-touch-actions';layer.append(actions)
  const rows=new Map(),listeners=[]
  function on(target,type,fn,options){target.addEventListener(type,fn,options);listeners.push([target,type,fn,options])}
  function refresh(){
    knob.style.transform='translate('+state.x*31+'px,'+(-state.z*31)+'px)'
    for(const [id,row] of rows)row.toggleAttribute('data-held',state.down(id))
  }
  function cancel(){state.cancel();refresh()}
  function sync(){
    const active=!!canPlay()&&!doc.hidden
    state.setActive(active);layer.hidden=!active
    doc.documentElement.classList.toggle('travessia-touch-playing',active)
    if(!active)refresh()
  }
  function begin(el,kind,button){
    on(el,'pointerdown',event=>{
      if(event.pointerType!=='touch'||event.isTrusted===false||!canPlay()||!state.active)return
      event.preventDefault()
      if(state.begin(event.pointerId,kind,event.clientX,event.clientY,button)){
        try{el.setPointerCapture(event.pointerId)}catch{state.end(event.pointerId,{cancelled:true})}
      }
    },{passive:false})
    on(el,'pointermove',event=>{
      if(event.pointerType!=='touch'||!canPlay()||!state.has(event.pointerId))return
      event.preventDefault();state.move(event.pointerId,event.clientX,event.clientY);refresh()
    },{passive:false})
    const end=(event,cancelled)=>{if(state.end(event.pointerId,{cancelled})){event.preventDefault();refresh()}}
    on(el,'pointerup',event=>end(event,false),{passive:false})
    on(el,'pointercancel',event=>end(event,true),{passive:false})
    on(el,'lostpointercapture',event=>end(event,true),{passive:false})
  }
  begin(stick,'move');begin(canvas,'look')
  for(const b of buttons){
    const el=doc.createElement('button');el.type='button';el.tabIndex=-1;el.dataset.pad=b.button;el.textContent=b.label;el.setAttribute('aria-label',b.label)
    actions.append(el);rows.set(b.button,el);begin(el,'button',b.button)
  }
  const previousTouchAction=canvas.style.touchAction;canvas.style.touchAction='none';doc.body.append(layer)
  on(win,'blur',cancel);on(win,'resize',cancel);on(win,'orientationchange',cancel);on(doc,'visibilitychange',()=>{cancel();sync()})
  return {state,sync,cancel,sample(){state.sample();refresh()},dispose(){cancel();for(const l of listeners)l[0].removeEventListener(l[1],l[2],l[3])
    layer.remove();style.remove();if(viewport)viewport.content=previousViewport;canvas.style.touchAction=previousTouchAction;doc.documentElement.classList.remove('travessia-touch-playing')}}
}
