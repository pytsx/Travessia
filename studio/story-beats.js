// The editor and the visit use the same identifiers. Reordering an event
// does not change its identity or the actor to which it belongs.
import {createObjectiveRun} from '@travessia/engine'

export const playsOn=(beat,second)=>beat.on==='both'||beat.on===(second?'second':'first')
const content=(s,n)=>typeof s==='string'&&s.trim().length>0&&s.length<=n
const check=(ok,message)=>{if(!ok)throw Error('Acontecimento · '+message)}
export function validateBeats(world,bound){
  const m=world.mission,ids=new Set(),reserved=[m.opponent,m.when==='defeat'?m.actor:undefined]
  // Each visit chooses exactly one dialogue path. Keep the existing
  // mission/duel reservation in both paths, but fights on disjoint paths
  // may refer to the same native actor without a respawn or second fight.
  const first=new Set(reserved),second=new Set(reserved)
  if(m.ending!==undefined)check(content(m.ending,200),'escreva o encerramento')
  if(m.beats===undefined)return
  check(Array.isArray(m.beats)&&m.beats.length>0&&m.beats.length<=16,'use de 1 a 16 etapas')
  for(const beat of m.beats){
    check(content(beat?.id,48)&&/^beat-[a-z0-9-]+$/.test(beat.id)&&!ids.has(beat.id),'identidade inválida ou repetida')
    ids.add(beat.id)
    check(content(beat.title,80)&&['visit','say','fight'].includes(beat.kind),'confira o título e o tipo')
    check(beat.on==='both'||(m.reply&&['first','second'].includes(beat.on)),'preserve as respostas usadas pelas etapas')
    const paths=[...(playsOn(beat,false)?[first]:[]),...(m.reply&&playsOn(beat,true)?[second]:[])]
    const keys=['kind','id','title','on']
    if(beat.kind==='visit'){
      keys.push('x','z','radius')
      check([beat.x,beat.z,beat.radius].every(Number.isFinite)&&Math.max(Math.abs(beat.x),Math.abs(beat.z))<=bound-.36&&beat.radius>=.5&&beat.radius<=10,'ponto ou alcance inválido')
    }else{
      const a=world.entities.find(e=>e.id===beat.actor)
      keys.push('actor')
      check(a?.character,'o personagem de “'+beat.title+'” não existe nesta cena')
      if(beat.kind==='say'){
        keys.push('line')
        check(content(beat.line,180)&&paths.every(used=>!used.has(beat.actor)),'confira a fala e a ordem dos encontros')
      }else{
        check(world.spell&&a.character.role==='enemy'&&a.solid&&paths.every(used=>!used.has(beat.actor))&&!(m.when==='talk'&&beat.actor===m.actor),
          'escolha um adversário distinto, com colisão, e aplique um feitiço')
        for(const used of paths)used.add(beat.actor)
      }
    }
    check(Object.keys(beat).every(k=>keys.includes(k)),'dados de outra etapa')
  }
}

// Convert only the chosen sequence to the native, resumable objective run.
export function chapterRun(mission,visit,second,saved){
  const quests=[],handlers={}
  function add(id,handler){
    if(quests.length)quests.at(-1).next=id
    quests.push({id,next:null})
    handlers[id]=handler
  }
  if(mission.when!=='reach')add('event',ctx=>ctx.event)
  if(mission.opponent&&!second)add('duel',ctx=>ctx.event)
  for(const beat of mission.beats??[])if(playsOn(beat,second))add(beat.id,ctx=>ctx.event)
  add('exit',ctx=>ctx.inside)
  return createObjectiveRun({id:'chapter',quests},handlers,{visit,saved})
}
