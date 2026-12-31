export function editBeat(mission,operation,beat){
  if(!mission)throw Error('Aplique uma missão nesta cena antes de criar a etapa.')
  const list=mission.beats??=[],index=list.findIndex(b=>b.id===beat.id)
  if(operation==='save'){
    if(index<0)list.push(structuredClone(beat))
    else list[index]=structuredClone(beat)
  }else{
    if(index<0)throw Error('O acontecimento mudou. Selecione a etapa novamente.')
    if(operation==='remove')list.splice(index,1)
    else{
      const next=index+(operation==='up'?-1:1)
      if(!list[next])throw Error('Esta etapa já está no limite.')
      ;[list[index],list[next]]=[list[next],list[index]]
    }
  }
  if(list.length)mission.beats=list
  else delete mission.beats
}
