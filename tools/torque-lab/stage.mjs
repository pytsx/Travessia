import {actors} from '@travessia/engine/humans'
import {prepareCharacters} from '@travessia/engine/character-controller'
import {bodyStage,bindProfile} from '../../studio/body-stage.js'
import {compileNpc,npcDocument} from '../../studio/body-npc.js'

const W=704,H=622
const movie=document.createElement('canvas')
movie.width=W*2+32
movie.height=846
const g=movie.getContext('2d')
const rect=(x,y,w,h,c)=>{g.fillStyle=c;g.fillRect(x,y,w,h)}
const label=(v,x,y,sz,c='#f9f5ed',weight=500)=>{g.font=weight+' '+sz+'px "Segoe UI",sans-serif';g.fillStyle=c;g.fillText(v,x,y)}
const stages={protect:'proteção',balance:'equilíbrio',settle:'acomodação',yield:'amortecimento',rest:'repouso',brace:'apoio',press:'pressão',gather:'recolhimento',transfer:'transferência',extend:'extensão','settle-up':'estabilização'}
const library=await actors()
await prepareCharacters()
const sides=[0,1].map(i=>{
 const c=document.createElement('canvas');c.style.cssText='width:'+W+'px;height:'+H+'px'
 document.body.append(c)
 return {c,stage:bodyStage(c,library)}
})
const light='#b3c3c7',accent='#6ce0c0',gold='#fac47c'
let lens,idx,title,desc,left,variant
const signal=(q,cam,x,color)=>{
 const p=q.clone().project(cam)
 g.beginPath();g.arc(x+(1+p.x)*W/2,126+(1-p.y)*H/2,5,0,Math.PI*2)
 g.fillStyle=color;g.fill();g.strokeStyle='#1b2b34';g.lineWidth=1.5;g.stroke()
}
globalThis.snapshot=(renderer,scene,cam,physical)=>{
 const side=sides[idx]
 side.physical=physical
 if(!idx)lens=cam.clone()
 else renderer.render(scene,lens)
 const x=12+idx*(W+8),f=physical.frame
 if(!f)return
 const b=f.balance,c=physical.state.correction
 g.drawImage(side.c,x,126,W,H)
 const m=f.margin===undefined?f.base.margin:f.margin
 const state=side.lab.last?.command?.tau&&b?'torques nas juntas':stages[f.control?.stage]??(f.mode==='handoff'?'retomada':c?.id?(c.landed?'passo apoiado':'passo corretivo'):'apoio')
 const tags=[physical.state.owner.toUpperCase(),state,m==null?'sem base de pés':'margem '+Math.round(m*1000)+' mm']
 label(tags.join('   /   '),x+10,784,22,'#f1f5f4',600)
 if(b){
  const load=id=>Math.round(b.patches.reduce((s,p)=>s+(p.id===id?p.normalN*p.normal.y:0),0))
  const nums=body=>['l','r'].map(k=>load(body+'_'+k)).join(' / ')
  const aux=side.lab.last?.aux.reduce((a,b)=>a+b,0)??0
  label('PÉS E/D  '+nums('foot')+' N      MÃOS E/D   '+nums('hand')+' N      AUX   '+Math.round(aux*60)+' Nm',x+10,818,16,light)
  for(const p of b.patches)if(p.normal.y>0)signal(p.point,lens,x,accent)
 }else{
  label('IK   /   pés apoiados  '+f.contacts.filter(c=>c.planted).length+'   /   sem leitura de carga',x+10,818,18,light)
 }
 signal(f.center,lens,x,gold)

 side.f={state,margin:m,owner:physical.state.owner,t:side.stage.ticks,world:f.center.toArray(),phase:f.state}
}
globalThis.prepare=(mode,terrain,force,angle,name,sub,kind)=>{
 variant=kind
 title=name;desc=sub;left=mode
 const doc=npcDocument(bindProfile(library,'man'),{terrain,action:'free'})
 doc.commands=[...(terrain==='steps'?[{tick:1,move:1,turn:0},{tick:52,move:0,turn:0}]:[]),
  {tick:terrain==='steps'?97:40,move:0,turn:0,force,angle}]
 for(idx=0;idx<2;idx++){
  const s=sides[idx],spec=compileNpc(doc)
  s.lab=globalThis.__torqueLab={mode:idx?'qp':mode,browser:true,
    record(row){this.last=row;return false},
    solve(d){
      if(this.ready?.key!==JSON.stringify(d))throw Error('state drift')
      this.pending=null
      return this.ready.output
    }}
  spec.preventive=true
  s.stage.reset(spec,spec.npc.model,false)
  s.stage.advanceTo(1/60);s.stage.render()
 }
}
globalThis.draw=async(t,slow)=>{
 rect(0,0,movie.width,movie.height,'#101e27')
 label(title,22,43,30,'#f7f4ed',700)
 label(desc,22,77,20,light)
 label('N = projeção vertical bruta do contato',978,77,17,light,500)
 label('●  CM',910,43,18,gold,600);label('●  contato carregado',994,43,18,accent,600)
 label((slow?'⅓×':'1×')+'    t '+t,1250,43,23,'#f7f4ed',600)
 label(left==='current'?'A    /    #347 com passo preventivo':'A    /    Rapier com assistência original',22,113,22,light,700)
 label('B    /    Pinocchio + TSID  ·  '+(variant?'controle da sola':'sem auxílio externo'),W+30,113,22,accent,700)
 for(idx=0;idx<2;idx++){
  const s=sides[idx],meter=globalThis.__torqueLab=s.lab
  while(s.stage.ticks<=t){
    const k=s.stage.ticks
    s.stage.advanceTo((k+1)/60)
    if(s.stage.ticks===k)throw Error('clock')
    if(meter.pending){
      meter.ready={key:JSON.stringify(meter.pending),output:await window.hq(meter.pending,variant)}
      meter.pending=null
    }
  }
  s.stage.render()
  if(s.stage.ticks!==t+1)throw Error('clock')
 }
 return {data:movie.toDataURL('image/jpeg',.96).split(',')[1],states:sides.map(s=>s.f)}
}
