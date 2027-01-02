// A canvas HUD drawn in logical pixels. Native controls at the same bounds
// provide keyboard focus, range gestures and accessible names.
const icons={
  ruler:'M4 3h16v18H4Z M4 7h5M4 12h8M4 17h5M16 3v18',
  shirt:'M8 3 2 6l2 6 3-1v10h10V11l3 1 2-6-6-3a4 4 0 0 1-8 0Z',
  hair:'M4 14Q1 6 8 4Q17-1 20 9L21 16Q18 15 16 10Q10 14 6 10L4 16ZM6 14Q6 19 12 22Q17 20 18 15M5 9Q7 5 12 5',
  features:'M2 12Q12 1 22 12Q12 23 2 12ZM15 12a3 3 0 1 1-6 0a3 3 0 1 1 6 0',
  body:'M10 2h4l1 3 5 2 2 8-2 1-4-7-1 4 1 9h-3l-1-7-1 7H8l1-9-1-4-4 7-2-1 2-8 5-2Z',
  face:'M5 10C3 1 17-1 19 8l-1 8-4 5q-2 2-4 0l-4-5Z M7 10l3 .5m4 0 3-.5m-5 2-.6 2h1m-2 3h3',
  torso:'M9 2v2L3 6l3 6 1 5-2 4h14l-2-4 1-5 3-6-6-2V2 M7 8l5 1 5-1m-5 6v2',
  arm:'M2 18l3-13 4-3 4 2-1 3H9l-1 6q4-4 7 0 3-3 6 0v5q-6 5-14 2Z M8 13l2 2',
  hand:'M7 13V6a1.5 1.5 0 0 1 3 0v5-8a1.5 1.5 0 0 1 3 0v8-6.5a1.5 1.5 0 0 1 3 0V12 8a1.5 1.5 0 0 1 3 0v8q-1 6-7 6-3 0-5-3l-4-6q-1-3 2-2l3 3',
  foot:'M12 2v7l-3 5-6 3q-2 4 2 4h6l5-2h4q3-1 1-5l-2-6V2M6 17l1 1',
  volume:'M4 17q8-18 16 0M2 20h20M12 9V1m-3 3 3-3 3 3',
  move:'M12 2v20M2 12h20M9 5l3-3 3 3m4 4 3 3-3 3m-4 4-3 3-3-3m-4-4-3-3 3-3',
  erase:'M9 21l-6-6L15 3l7 7-11 11Zm-2-10 7 7m-3 3h10',
  mirror:'M12 2v4m0 4v4m0 4v4M8 5 2 18h6Zm8 0v13h6Z',
  turn:'M7 4 3 8l4 4M3 8h11a7 7 0 1 1-5 12',
  undo:'M4 5v6h6M4 11Q9 3 16 8q5 3 3 10',
  next:'M15 6l6 5-6 5 M21 11H8q-8 0-4 7',
  dice:'M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2ZM7 7h.5m9 0h.5m-5 5h.5M7 17h.5m9 0h.5',
  check:'M4 12l5 5L20 6',x:'M6 6l12 12M6 18 18 6',down:'M6 9l6 6 6-6',
  file:'M5 2h9l5 5v15H5ZM14 2v6h5M9 12h6m-6 4h4',
  play:'M6 3v18l15-9Z',
  bones:'M8 21l4-6 4 6M12 15V7M3 13l4-5h10l4 5M12 2a2 2 0 1 0 .01 4A2 2 0 0 0 12 2Z',
  width:'M2 12h20 M6 8l-4 4 4 4m12-8 4 4-4 4 M12 4v3m0 10v3',
  brush:'M3 21l4-1L21 6l-3-3L4 17Z M15 6l3 3M5 17l2 2',
  reset:'M4 10a8 8 0 1 1 1 7 M4 4v6h6',
  profile:'M6 22v-6Q-1 4 10 2q8-1 8 7l3 5h-3l-1 5h-5v3M14 10h1',
  plus:'M5 12h14M12 5v14',minus:'M5 12h14',
}
const paths=new Map()
export const ink='#153d51',teal='#087565',sea='#207581',muted='#406478'
export const glass='rgba(250,255,255,.72)'
export function canvasTools(dialog){
  const canvas=document.createElement('canvas')
  canvas.setAttribute('aria-hidden','true')
  canvas.className='hud-surface'
  dialog.append(canvas)
  const ctx=canvas.getContext('2d')
  const controls=new Map()
  let over='',focus='',dirty=true,used=new Set(),width=0,height=0,dpr
  function redraw(){dirty=true}
  function begin(w,h){
    const ratio=Math.min(2,devicePixelRatio)
    if(w!==width||h!==height||dpr!==ratio){
      width=w;height=h;dpr=ratio
      canvas.width=Math.floor(w*ratio);canvas.height=Math.floor(h*ratio)
      ctx.scale(ratio,ratio)
      redraw()
    }
    if(!dirty)return false
    dirty=false
    used.clear()
    ctx.clearRect(0,0,w,h)
    ctx.lineCap='round'
    ctx.lineJoin='round'
    return true
  }
  function end(){
    for(const [key,el] of controls)if(!used.has(key))el.hidden=true
  }
  function box(x,y,w,h,r,fill=glass,border='#ffffffa8',shadow=0){
    ctx.beginPath()
    ctx.roundRect(x,y,w,h,r)
    ctx.fillStyle=fill
    if(shadow){
      ctx.shadowBlur=shadow*dpr;ctx.shadowColor='#13496824';ctx.shadowOffsetY=4*dpr
    }
    ctx.fill()
    ctx.shadowBlur=ctx.shadowOffsetY=0
    if(border){ctx.lineWidth=1;ctx.strokeStyle=border;ctx.stroke()}
  }
  function label(str,x,y,size=14,color=ink,weight=560,align='left'){
    ctx.fillStyle=color
    ctx.font=weight+' '+size+'px "Segoe UI",system-ui,sans-serif'
    ctx.textBaseline='middle'
    ctx.textAlign=align
    ctx.fillText(str,x,y)
  }
  function icon(id,x,y,size=22,color=ink,reverse=false){
    if(!paths.has(id))paths.set(id,new Path2D(icons[id]))
    ctx.save()
    ctx.translate(x,y)
    ctx.scale((reverse?-1:1)*size/24,size/24)
    ctx.translate(-12,-12)
    ctx.lineWidth=1.75
    ctx.strokeStyle=color
    ctx.stroke(paths.get(id))
    ctx.restore()
  }
  function target(key,title,x,y,w,h,tag='button'){
    let el=controls.get(key)
    if(!el){
      el=document.createElement(tag)
      el.className=key
      if(tag==='button'){el.type='button';el.textContent=title}
      el.addEventListener('pointerenter',()=>{over=key;redraw()})
      el.addEventListener('pointerleave',()=>{over='';redraw()})
      el.onfocus=()=>{focus=key;redraw()}
      el.onblur=()=>{focus='';redraw()}
      dialog.append(el)
      controls.set(key,el)
    }
    el.hidden=false
    el.title=title
    el.setAttribute('aria-label',title)
    Object.assign(el.style,{left:x+'px',top:y+'px',width:w+'px',height:h+'px'})
    if(focus===key&&el.matches(':focus-visible')){
      ctx.strokeStyle=ink;ctx.lineWidth=2;ctx.beginPath();ctx.roundRect(x-2,y-2,w+4,h+4,10);ctx.stroke()
    }
    used.add(key)
    return el
  }
  function button(key,title,x,y,w,h,fn,{symbol,caption,active=false,disabled=false,reverse=false,
    radius=h/2,fill=glass,color=ink,sz=19,font=13,pressed}={}){
    const el=target(key,title,x,y,w,h)
    el.disabled=disabled
    el.onclick=fn
    if(pressed!==undefined)el.setAttribute('aria-pressed',pressed)
    ctx.globalAlpha=disabled?.43:1
    const hover=key===over&&!disabled
    box(x,y,w,h,radius,active?teal:hover?'#fff':fill,active?'#cffff7':fill==='transparent'?'transparent':'#ffffffbd',active?12:hover?7:0)
    const text=active?'white':hover?teal:color
    if(symbol)icon(symbol,x+(caption?21:w/2),y+h/2,sz,text,reverse)
    if(caption)label(caption,x+(symbol?37:w/2),y+h/2,font,text,620,symbol?'left':'center')
    ctx.globalAlpha=1
    return el
  }
  function select(key,title,items,value,x,y,w,h,fn,symbol,caption){
    const el=target(key,title,x,y,w,h,'select')
    if(!el.options.length)for(const [k,text] of Object.entries(items))el.add(new Option(text,k))
    el.value=value;el.onchange=()=>fn(el.value)
    box(x,y,w,h,h/2,over===key?'white':glass)
    if(symbol)icon(symbol,x+19,y+h/2,16)
    label(caption??items[value],x+(symbol?34:12),y+h/2,13)
    icon('down',x+w-16,y+h/2,15)
  }
  function slider(key,title,value,min,max,step,x,y,w,fn,vertical=false){
    const el=target(key,title,vertical?x-14:x-7,vertical?y-7:y-11,vertical?28:w+14,vertical?w+14:22,'input')
    if(el.type!=='range'){
      Object.assign(el,{type:'range',min,max,step,name:key})
      if(vertical){el.style.writingMode='vertical-lr';el.style.direction='rtl'}
    }
    if(+el.value!==value)el.value=value
    el.oninput=()=>fn(el.valueAsNumber)
    const d=(value-min)/(max-min)*w
    const tx=vertical?x:x+d,ty=vertical?y+w-d:y
    const r=vertical?4:2
    box(x-r,y-r,vertical?2*r:w+2*r,vertical?w+2*r:2*r,r,'#386c8333',null)
    box(x-r,ty-r,vertical?2*r:d+2*r,vertical?d+2*r:2*r,r,teal,null)
    const handle=vertical?10:6
    box(tx-handle,ty-handle,2*handle,2*handle,handle,over===key?'#d9fff6':'white',teal,6)
  }
  return {ctx,begin,end,redraw,label,icon,box,target,button,slider,select,
    hover:key=>over===key,element:key=>controls.get(key)}
}
