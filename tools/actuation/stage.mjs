// Paired Studio runtime. Each side has its own world at 60 Hz. Render both
// through the unmodified reference lens. No recorded transforms as inputs.
import {actors} from '@travessia/engine/humans'
import {prepareCharacters} from '@travessia/engine/character-controller'
import {bodyStage,bindProfile} from '../../studio/body-stage.js'
import {compileNpc,npcDocument} from '../../studio/body-npc.js'

const W=704,H=622,film=document.createElement('canvas')
film.width=1440
film.height=890
const c=film.getContext('2d'),white='#f7f6ef',light='#bcd0d2',warm='#ffc47d',green='#79e5c6'
const type=(text,x,y,size,color=white,weight=550)=>{
  c.fillStyle=color
  c.font=weight+' '+size+'px "Segoe UI",sans-serif'
  c.fillText(text,x,y)
}
import {motorStudy} from './cooperation.mjs'
const library=await actors()
await prepareCharacters()
const sides=[0,1].map(()=>{
  const canvas=document.createElement('canvas')
  canvas.style.cssText='width:'+W+'px;height:'+H+'px'
  document.body.append(canvas)
  return {canvas,stage:bodyStage(canvas,library)}
})
const labels={protect:'proteção',balance:'equilíbrio',settle:'acomodação',yield:'amortecimento',rest:'repouso',brace:'apoio',press:'pressão',gather:'recolhimento',transfer:'transferência',extend:'extensão','settle-up':'estabilização'}
let idx,lens,scenario,tick
const dot=(q,x,r,color)=>{
  const p=q.clone().project(lens)
  c.beginPath();c.arc(x+(1+p.x)*W/2,134+(1-p.y)*H/2,r,0,Math.PI*2)
  c.fillStyle=color;c.fill()
  c.lineWidth=1.5;c.strokeStyle='#172a2f';c.stroke()
}
globalThis.onView=(renderer,scene,cam,physical)=>{
  const side=sides[idx],x=12+idx*(W+8),frame=physical.frame
  if(!idx)lens=cam.clone()
  else renderer.render(scene,lens)
  c.drawImage(side.canvas,x,134,W,H)
  const row=physical.dynamic?side.row:null,patches=row?.patches??[]
  const status=row?labels[row.stage]??row.stage:frame.mode==='handoff'?'retomada':'locomoção'
  type(physical.state.owner.toUpperCase()+'    /    '+status,x+10,792,23)
  const first=t=>typeof t==='number'?'t'+t:'—'
  type('Mão   '+first(side.palm)+'      Cabeça   '+first(side.head),x+353,792,20,light)
  const load=role=>Math.round(patches.filter(p=>p.role===role).reduce((a,p)=>a+p.normalN*p.normal.y,0))
  type(row?'Mãos   '+load('palm')+' N       Pés   '+load('sole')+' N':'Sem leitura de carga no KCC',x+10,828,19,light)
  type('Auxiliar acumulado   '+side.aux.toFixed(1).replace('.',',')+' N·m·s',x+349,828,18,light)
  const share=Math.max(0,...(row?.axes.map(a=>a.share)??[]))
  const gap=frame.margin==null?'sem base de pés':'margem   '+Math.round(frame.margin*1000)+' mm'
  type(gap,x+10,862,18,light)
  type(idx?'Alcance dos braços   '+Math.round(100*share)+'%':'Referência da main',x+349,862,18,idx?green:warm)
  for(const p of patches)if(p.normal.y>0)dot(p.point,x,4,green)
  dot(frame.center,x,6,warm)
  side.summary=[tick,physical.state.owner,status,side.palm,side.head,side.aux,share,frame.center.toArray(),frame.tilt,frame.margin]
}
globalThis.prepare=sc=>{
  scenario=sc
  const {terrain='flat',walk=false,force,site='pelvis',angle=0,mode}=sc
  const doc=npcDocument(bindProfile(library,'man'),{action:'free',terrain,recover:true})
  const stairs=terrain==='steps'
  doc.commands=[...(stairs?[{tick:1,move:1,turn:0},{tick:52,move:0,turn:0}]:walk?[{tick:1,move:1,turn:0,speed:1.55}]:[]),
    {tick:stairs?97:40,move:0,turn:0,force,angle,site}]
  for(idx=0;idx<2;idx++){
    const side=sides[idx],spec=compileNpc(doc)
    side.row=side.palm=side.head=null
    side.aux=0
    side.measurements=[]
    side.options=globalThis.studyOptions={testFactory:motorStudy,mode:idx?mode:'observe',record(row){
      side.row=row
      for(const p of row.patches)if(p.role==='palm'||p.role==='head')side[p.role]??=tick
      for(const j of row.impulses)side.aux+=Math.hypot(...j.direct)
      side.measurements.push({tick,stage:row.stage,state:row.state,impulses:row.impulses,
        contacts:row.patches,center:row.center,H:row.angular,K:row.kinetic,tilt:row.tilt,margin:row.margin,
        slip:row.skin,pen:row.pen,anchor:row.gap,share:Math.max(0,...row.axes.map(a=>a.share))})
    }}
    side.stage.reset(spec,spec.npc.model,false)
    side.stage.advanceTo(1/60);side.stage.render()
  }
}
globalThis.receipts=()=>sides.map(s=>s.measurements)
globalThis.draw=(t,slow)=>{
  const {title,description,policy}=scenario
  c.fillStyle='#13262b';c.fillRect(0,0,1440,890)
  type(title,22,42,30,white,680)
  type(description,22,77,20,light)
  type('●  CM',889,42,18,warm,600)
  type('●  contato com carga',977,42,18,green,600)
  type('N = componente vertical bruta da reação normal',944,77,17,light)
  type((slow?'⅓×':'1×')+'      t '+t,1240,42,24,white,650)
  type('A     /     Controle atual',22,117,23,warm,670)
  type('B     /     '+policy,W+30,117,23,green,670)
  for(idx=0;idx<2;idx++){
    const s=sides[idx]
    globalThis.studyOptions=s.options
    while(s.stage.ticks<=t){
      tick=s.stage.ticks
      s.stage.advanceTo((tick+1)/60)
      if(s.stage.ticks!==tick+1)throw Error('Unexpected step')
    }
    s.stage.render()
  }
  return {data:film.toDataURL('image/jpeg',.95).split(',')[1],states:sides.map(s=>s.summary)}
}
