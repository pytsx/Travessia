// The ruler projects document seconds onto the shared transport. No clock.
export const round = n => Math.round(n*1000)/1000
export const end = c => c.start+c.duration/c.speed
const names = {l:'Esquerda',r:'Direita',digits:'Dedos',wrist:'Punho',base:'Base dos dedos'}
function element(parent,tag,cls,label='') {
  const node=document.createElement(tag)
  node.className=cls
  node.textContent=label
  parent.append(node)
  return node
}
export function timeline(root, {doc,zoom,title,channels,selected,select,seek,move,mark,readonly,lanes}) {
  const length=Math.max(1,...doc.clips.map(end))
  const pct=t=>(t/length*100)+'%'
  const previous=root.scrollLeft
  root.replaceChildren()
  const sheet=element(root,'div','hs-sheet')
  sheet.style.width=(100*zoom)+'%'
  const step=length/zoom>25?5:length/zoom>12?2:length/zoom<3?.25:1
  function lane(key,text) {
    const row=element(sheet,'div','hs-lane')
    row.dataset.lane=key
    row.style.backgroundSize=pct(step)+' 100%'
    element(row,'span','hs-label',text)
    row.onclick=e=>{
      if(e.target===row) seek(Math.min(length,e.offsetX/row.clientWidth*length))
    }
    return row
  }
  const ruler=lane('time','Segundos')
  ruler.classList.add('hs-ruler')
  for(let i=0;i<length-.001;i+=step) {
    element(ruler,'span','hs-tick',String(i)).style.left=pct(i)
  }
  for(const m of doc.markers) {
    const btn=element(ruler,'button','hs-marker','◆ '+m.id)
    btn.style.left=pct(m.at)
    btn.title='Ir ao marco · clique duplo para editar'
    btn.onclick=()=>seek(m.at)
    btn.ondblclick=()=>{if(!readonly)mark(m)}
    btn.onkeydown=e=>{if(!readonly&&e.key==='Enter')mark(m)}
  }
  const rows=lanes?Object.fromEntries(Object.keys(lanes.names).map(key=>[key,[]])):{l:[],r:[],digits:[],wrist:[],base:[]}
  const clips=[...doc.clips].sort((a,b)=>a.start-b.start)
  for(const clip of clips) {
    const mask=channels?.(clip)??[]
    const keys=lanes?lanes.keys(clip):mask.length===15 && clip.priority<0?['base']:
      mask.length===1 && mask[0]==='wrist'?['wrist']:
      !mask.includes('wrist')?['digits']:clip.hand==='both'?['l','r']:[clip.hand]
    for(const key of keys) {
      let band=rows[key].find(group=>end(group.at(-1))<=clip.start+1e-9)
      if(!band) rows[key].push(band=[])
      band.push(clip)
    }
  }
  for(const [key,bands] of Object.entries(rows)){
    if(!bands.length && key==='base') continue
    if(!bands.length) bands.push([])
    for(const [index,items] of bands.entries()) {
      const row=lane(key,(lanes?.names[key]??names[key])+(index?' · '+(index+1):''))
      for(const clip of items) {
        const btn=element(row,'button','hs-clip')
        const text=title(clip).replace('Elevar indicadores entrelaçados','Indicadores')
        element(btn,'span','',text)
        const grip=element(btn,'i','')
        btn.title=text+' · '+round(clip.start)+' – '+round(end(clip))+' s · Arraste a borda para ajustar'
        btn.dataset.clip=clip.id
        btn.setAttribute('aria-current',String(selected===clip.id))
        btn.style.left=pct(clip.start)
        btn.style.width=pct(clip.duration/clip.speed)
        btn.onclick=e=>{if(e.detail===0)select(clip)}
        btn.onkeydown=e=>{
          if(readonly || !['ArrowLeft','ArrowRight'].includes(e.key))return
          e.preventDefault()
          const by=e.key==='ArrowLeft'?-.05:.05
          move(clip,e.shiftKey?'duration':'start',round(e.shiftKey?clip.duration+by:clip.start+by))
          root.querySelector('[data-clip="'+clip.id+'"]')?.focus()
        }
        btn.onpointerdown=e=>{
          if(e.button!==0)return
          e.preventDefault()
          btn.setPointerCapture(e.pointerId)
          const resize=e.target===grip, start=e.clientX
          const linked=[...sheet.querySelectorAll('[data-clip="'+clip.id+'"]')]
          const field=resize?'duration':'start'
          let value=clip[field]
          btn.onpointermove=event=>{
            if(readonly||Math.abs(event.clientX-start)<3)return
            const dx=(event.clientX-start)*length/row.clientWidth
            const delta=Math.round(dx*20)/20
            value=round(resize?Math.max(.05,clip.duration+delta*clip.speed):Math.max(0,clip.start+delta))
            for(const node of linked) node.style[resize?'width':'left']=pct(resize?value/clip.speed:value)
          }
          function finish(commit) {
            btn.onpointerup=btn.onpointermove=btn.onpointercancel=null
            if(commit && value!==clip[field])move(clip,field,value)
            else select(clip)
          }
          btn.onpointerup=()=>finish(true)
          btn.onpointercancel=()=>finish(false)
        }
      }
    }
  }
  const head=element(sheet,'div','')
  head.id='hand-head'
  root.scrollLeft=previous
  return progress=>{
    head.style.left='calc(var(--gutter) + (100% - var(--gutter) - 2px) * '+progress+')'
  }
}
