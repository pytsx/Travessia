import {catalogueModelPreview} from '@travessia/engine/catalogue-preview'
import {constructionCatalogue} from '@travessia/engine/construction-catalogue'

export const buildPieces={room:'Casa',floor:'Piso',wall:'Parede',door:'Porta',window:'Janela',stairs:'Escada',roof:'Telhado'}
export const pieces={...buildPieces,erase:'Remover',finish:'Acabamento'}
export const paints=[
  ['Carvalho','wood','#975734'],['Nogueira','wood','#543427'],['Calcário','stone','#d9c4a0'],['Argila','brick','#a9452e'],['Ardósia','stone','#405754'],
]
const symbols={more:'···',rotate:'↻',flat:'◈',roofs:'⌂',level:'⇅',undo:'↶',redo:'↷',close:'✓',erase:'×',finish:'◩'}
const turn=2*Math.PI
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x))

// One passive overlay in CSS pixels. All pointer events, raycasts and
// placement decisions stay on the world viewport.
export function workshopCanvas(plan){
  const layer=document.createElement('canvas'),c=layer.getContext('2d')
  layer.id='workshop'
  layer.setAttribute('role','status')
  document.body.append(layer)
  const samples=constructionCatalogue(plan.session.doc,root=>catalogueModelPreview(root,{size:112}))
  const images={}
  for(const [kind,{image}] of Object.entries(samples))if(image){
    const img=new Image();img.src=image;images[kind]=img
  }
  let menu,status='',error=false,last
  function info(text,bad=false){
    status=text;error=bad
    layer.setAttribute('aria-label',text)
  }
  function open(e,target,state,page=target?.key?'edit':'more'){
    const {level,roofs,flat}=state
    const part=target?.part
    const more={rotate:'Girar',flat:flat?'Perspectiva':'Vista superior',roofs:roofs?'Sem telhado':'Ver telhado',
      level:level?'Térreo':'2º andar',undo:'Desfazer',redo:'Refazer',close:'Concluir'}
    const entries=page==='paint'?paints.map(([name],i)=>['paint'+i,name]):
      page==='edit'?[...['wall','door','window'].includes(part?.kind)?
        ['wall','door','window'].filter(k=>k!==part.kind).map(k=>[k,pieces[k]]):[],
        ['finish','Material'],['erase','Remover'],['more','Opções']]:
      Object.entries(more)
    const radius=Math.min(184,innerWidth*.47,innerHeight*.44)
    let anchorX=e.clientX
    if(target?.key){
      const distance=radius+40
      const right=e.clientX+distance,left=e.clientX-distance
      if(e.clientX<innerWidth/2&&right+radius+3<=innerWidth)anchorX=right
      else if(left-radius-3>=0)anchorX=left
      else if(right+radius+3<=innerWidth)anchorX=right
    }
    menu={page,target,state,event:e,radius,entries,pick:-1,
      x:clamp(anchorX,radius+3,innerWidth-radius-3),y:clamp(e.clientY,radius+3,innerHeight-radius-3)}
    layer.dataset.page=page
    last=null
  }
  function close(){menu=null;delete layer.dataset.page;last=null}
  function hover(e){
    if(!menu)return
    const {x,y,entries,radius}=menu,dx=e.clientX-x,dy=e.clientY-y,r=Math.hypot(dx,dy)
    menu.pick=r<radius*.32||r>radius? -1:
      (Math.round(Math.atan2(dx,-dy)*entries.length/turn)+entries.length)%entries.length
  }
  function choose(e){
    hover(e)
    const {event,target,state,page,entries,pick}=menu,id=entries[pick]?.[0]
    if(id==='more'||id==='finish'){
      open(event,target,state,id==='finish'?'paint':id)
      return
    }
    close()
    if(id)return {id,target:page==='edit'||page==='paint'?target:null}
  }
  function text(value,x,y,size,color='#fff2d9',align='center',bold=500){
    c.textAlign=align;c.textBaseline='middle';c.font=bold+' '+size+'px system-ui, sans-serif'
    c.fillStyle=color;c.fillText(value,x,y)
  }
  function icon(id,x,y,r){
    const image=images[id]
    if(image?.naturalWidth)c.drawImage(image,x-r,y-r,r*2,r*2)
    else if(id.startsWith('paint')){
      c.beginPath();c.arc(x,y,r*.74,0,turn);c.fillStyle=paints[+id.at(-1)][2];c.fill()
      c.strokeStyle='#dfbc80';c.stroke()
    }else text(symbols[id]??'',x,y,r*1.44,id==='erase'?'#ff927a':'#edc88a')
  }
  function disc(){
    const {page,target,x,y,radius:r,entries,pick}=menu,n=entries.length,step=turn/n
    c.fillStyle='#08090b36';c.fillRect(0,0,innerWidth,innerHeight)
    c.save();c.translate(x,y)
    c.shadowColor='#0009';c.shadowBlur=26
    c.fillStyle='#111419fa';c.beginPath();c.arc(0,0,r,0,turn);c.fill();c.shadowBlur=0
    for(const [i,[id,name]] of entries.entries()){
      const a=i*step-Math.PI/2,selected=i===pick
      c.beginPath();c.arc(0,0,r-2,a-step*.5+.006,a+step*.5-.006)
      c.arc(0,0,r*.33,a+step*.5-.006,a-step*.5+.006,true);c.closePath()
      c.fillStyle=selected?'#70442c':'#1c2026';c.fill()
      c.strokeStyle=selected?'#ffcf88':'#9c825957';c.stroke()
      const u=Math.cos(a)*r*.69,v=Math.sin(a)*r*.69
      icon(id,u,v-r*.046,r*.135)
      text(name,u,v+r*.125,Math.max(10,r*.066),selected?'#ffde9e':'#fff2d9')
    }
    text(({edit:pieces[target?.part?.kind],more:'Ações',paint:'Material'})[page],0,-8,Math.max(11,r*.081),'#edc88a','center',600)
    text('Cancelar',0,12,Math.max(10,r*.06),'#b3aba2')
    c.restore()
  }
  function draw({kind,level,angle,automatic,wood,paint}){
    const width=innerWidth,height=innerHeight,dpr=Math.min(devicePixelRatio,2)
    const stamp=[width,height,dpr,status,error,kind,level,angle,automatic,wood,paint,menu?.page,menu?.pick,Object.values(images).filter(i=>i.naturalWidth).length].join('/')
    if(stamp===last)return
    last=stamp
    if(layer.width!==Math.round(width*dpr)||layer.height!==Math.round(height*dpr)){
      layer.width=Math.round(width*dpr);layer.height=Math.round(height*dpr)
    }
    c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,width,height)
    const compact=width<740||height<530
    const band=c.createLinearGradient(0,0,0,104)
    band.addColorStop(0,'#07090aea');band.addColorStop(1,'#07090a00')
    c.fillStyle=band;c.fillRect(0,0,width,104)
    const id=kind==='finish'?'paint'+paint:kind
    icon(id,39,35,24)
    const name=kind==='finish'?paints[paint][0]:pieces[kind]
    text(name+'   ·   '+(level?'2º andar':'Térreo')+'   ·   '+angle+'°'+(automatic?' auto':''),73,24,14,'#ffe4ad','left',600)
    text(wood+' lenha   ·   Grade 2,5 m',73,46,12,'#fff3e2','left')
    if(!compact)text('WASD mover    ·    R girar    ·    V vista    ·    T telhado    ·    B concluir',width-22,32,13,'#f4e8d4','right')
    if(menu){disc();return}
    const bottom=c.createLinearGradient(0,height-100,0,height)
    bottom.addColorStop(0,'#07090a00');bottom.addColorStop(1,'#07090af7')
    c.fillStyle=bottom;c.fillRect(0,height-100,width,100)
    text(status,width/2,height-48,compact?12:15,error?'#ffa388':'#ffe0a8','center',600)
    text(compact?'Escolha ou arraste uma peça · Segure na peça instalada para editar':'Selecione ou arraste do catálogo    ·    Direito na peça para editar    ·    Arraste com o direito para orbitar',width/2,height-21,compact?11:13)
  }
  return {samples,draw,info,open,close,hover,choose,get active(){return !!menu},dispose:()=>layer.remove()}
}
