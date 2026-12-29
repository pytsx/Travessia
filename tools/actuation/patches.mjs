// Two simultaneous witnesses on the same unmodified Studio simulation.
import {actors} from '@travessia/engine/humans'
import {Vector3} from 'three'
import {prepareCharacters} from '@travessia/engine/character-controller'
import {bodyStage,bindProfile} from '../../studio/body-stage.js'
import {compileNpc,npcDocument} from '../../studio/body-npc.js'
const library=await actors()
await prepareCharacters()
const W=704,H=556,film=document.createElement('canvas'),canvas=document.createElement('canvas')
film.width=1440;film.height=850
canvas.style.cssText='width:'+W+'px;height:'+H+'px'
document.body.append(canvas)
const stage=bodyStage(canvas,library),c=film.getContext('2d')
const white='#f7f6ef',muted='#bcd0d2',amber='#ffc47d',green='#79e5c6',pink='#ff9386'
const text=(s,x,y,size,color=white)=>{
  c.fillStyle=color;c.font='550 '+size+'px "Segoe UI",sans-serif';c.fillText(s,x,y)
}
const mm=x=>x==null?'—':(1000*x).toFixed(1).replace('.',',')+' mm'
let config,t,focus,detail,receipts,view
const dot=(v,lens,x,color,r)=>{
  const p=v.clone().project(lens)
  if(p.z>1||p.z< -1||Math.abs(p.x)>.98||Math.abs(p.y)>.98)return
  c.beginPath();c.arc(x+W*(1+p.x)/2,122+H*(1-p.y)/2,r,0,Math.PI*2)
  c.fillStyle=color;c.fill();c.lineWidth=1.5;c.strokeStyle='#16232a';c.stroke()
}
globalThis.onView=(renderer,scene,lens,physical)=>{
  c.drawImage(canvas,12,122,W,H)
  const audit=physical.frame?.supportAudit,points=audit?.points??[],patches=audit?.patches??[]
  const best=patches.filter(p=>p.role===config.role).sort((a,b)=>b.ns-a.ns)
  let link=best.find(p=>p.id===focus)??best[0]
  if(link&&link.id!==focus){
    focus=link.id
    const outside=link.center.clone().sub(physical.frame.center).setY(0).normalize()
    view=outside.multiplyScalar(.54).add(new Vector3(0,.21,0))
    detail=link.center.clone()
  }
  const v=link?.center??physical.frame.center
  if(!detail)detail=v.clone()
  else detail.lerp(v,.36)
  const zoom=lens.clone()
  zoom.position.copy(detail).add(view??new Vector3(.44,.19,.28))
  zoom.lookAt(detail);zoom.updateMatrixWorld()
  renderer.render(scene,zoom)
  c.drawImage(canvas,724,122,W,H)
  for(const p of points)if(p.bears){
    dot(p.point,lens,12,amber,4)
    if(p.id!==focus)continue
    dot(p.point,zoom,724,amber,6)
    if(p.skin)dot(p.skin.point,zoom,724,p.skin.aligned?green:pink,4)
  }
  if(link){
    for(const p of link.hull)dot(p,zoom,724,green,2.8)
    dot(link.center,zoom,724,white,7)
  }
  const sum=role=>Math.round(points.filter(p=>p.bears&&p.role===role).reduce((a,p)=>a+p.vertical,0))
  const probes=points.filter(p=>p.bears&&p.id===focus&&p.skin)
  const closest=Math.min(...probes.map(p=>p.skin.distance))
  const visible=probes.filter(p=>p.skin.aligned).length
  const infinite=probes.filter(p=>Math.abs(p.skin.plane)<.004).length
  const names={sole:'Pé',elbow:'Antebraço',palm:'Mão'}
  text(link?names[link.role]+(focus.endsWith('_l')?(link.role==='palm'?' esquerda':' esquerdo'):link.role==='palm'?' direita':' direito'):'Sem apoio no grupo',728,104,21,green)
  text('Pés   '+sum('sole')+' N      Mãos   '+sum('palm')+' N      Antebraços   '+sum('elbow')+' N',22,716,22)
  text('A   /   Plano da superfície    '+infinite+' de '+probes.length+'   ·   B   /   Ponto local    '+visible+' de '+probes.length,22,758,19,muted)
  text('Componente vertical bruta da reação normal  ·  tolerância visual de 4 mm',22,808,17,muted)
  text('Distância local mínima    '+(Number.isFinite(closest)?mm(closest):'—'),733,716,22)
  text('Resultante compatível com a pele    '+(!link?'—':link.verified?'sim':'não confirmada'),733,758,20,link?.verified?green:muted)
  text('● contato',733,808,18,amber);text('● pele distante',850,808,18,pink);text('● faixa válida',1011,808,18,green);text('● centro de pressão',1166,808,18)
  receipts.push({t,focus,link,contacts:points,patches})
}
globalThis.prepare=sc=>{
  config=sc;focus=detail=view=null;receipts=[]
  const {terrain,force,angle,stop}=sc
  const doc=npcDocument(bindProfile(library,'man'),{action:'free',terrain,recover:true})
  doc.commands=[...(stop?[{tick:1,move:1,turn:0},{tick:stop,move:0,turn:0}]:[]),
    {tick:stop?stop+45:40,move:0,turn:0,force,angle}]
  const spec=compileNpc(doc)
  stage.reset(spec,spec.npc.model,false)
}
globalThis.receipts=()=>receipts
globalThis.draw=k=>{
  t=k
  while(stage.ticks<=k)stage.advanceTo((stage.ticks+1)/60)
  c.fillStyle='#13262b';c.fillRect(0,0,film.width,film.height)
  text(config.title,20,45,32)
  text('TRAVESSIA    /    APOIOS            ⅓×      t '+k,1044,42,19,muted)
  text('Studio     /     '+config.description,20,104,21,amber)
  stage.render()
  return {data:film.toDataURL('image/jpeg',.94).split(',')[1],states:[[k]]}
}
