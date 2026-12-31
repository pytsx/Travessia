// A derived dependency graph of the campaign's existing named inventory.
// There is no separate item registry, runtime state, or graph document.
export function rewardSources(chapters,target,item){
 const end=chapters.findIndex(c=>c.id===target)
 if(end<0)return []
 const graph=chapters.some(c=>c.links!==undefined),byId=new Map(chapters.map(c=>[c.id,c]))
 function reaches(start){
  const seen=new Set(),queue=[start]
  for(let i=0;i<queue.length;i++){const id=queue[i];if(id===target)return true;if(seen.has(id))continue;seen.add(id)
   for(const link of byId.get(id)?.links??[])queue.push(link.to)
  }
  return false
 }
 return (graph?chapters:chapters.slice(0,end)).flatMap(({id,title,mission:m,links})=>[
  {id,title,choice:'reward',item:m?.reward,label:m?.reply?.first??'Conclusão'},
  {id,title,choice:'alternative',item:m?.reply?.reward,label:m?.reply?.second}
 ].filter(p=>p.item&&(item===undefined||p.item===item)&&(!graph||id!==target&&links.some(l=>
  (!m.routes||l.id===m.routes[p.choice==='reward'?'first':'second'])&&reaches(l.to)))))
}
// The host decorates its detached outline; the shell consumes these references,
// never imports the author/runtime authority or recomputes inventory provenance.
export function projectRewardReferences(chapters){
 return chapters.map(ch=>({...ch,rewardSources:ch.mission?.echo?rewardSources(chapters,ch.id,ch.mission.echo.item):[]}))
}
// Compute all changes before assigning anything in the detached author draft.
// Existing shared names intentionally retain their remaining sources. A sole
// renamed source may migrate an echo; removal or an ambiguous merge cannot.
export function rewardRenamePlan(chapters,source,next){
 const previous=chapters.find(c=>c.id===source)
 if(!previous)throw Error('Capítulo da recompensa não encontrado.')
 const after=chapters.map(c=>c.id===source?{...c,mission:next}:c)
 const old=previous.mission,nextEcho=next?.echo?.item
 if(nextEcho&&nextEcho!==old?.echo?.item&&!rewardSources(after,source,nextEcho).length)
  throw Error('Condição sem origem anterior: '+nextEcho)
 const result=[]
 for(const chapter of chapters.slice(chapters.indexOf(previous)+1)){
  const item=chapter.mission?.echo?.item
  if(!item)continue
  const oldSources=rewardSources(chapters,chapter.id,item)
  if(!oldSources.some(p=>p.id===source)||rewardSources(after,chapter.id,item).length)continue
  const names=oldSources.filter(p=>p.id===source).map(p=>p.choice==='reward'?next?.reward:next?.reply?.reward)
  const name=names[0]
  if(!name||names.some(n=>n!==name)||rewardSources(after,chapter.id,name).some(p=>!oldSources.some(old=>old.id===p.id&&old.choice===p.choice)))
   throw Error('A recompensa "'+item+'" é usada pela condição em "'+chapter.title+'". Ajuste essa condição antes de remover ou reunir as recompensas.')
  result.push({id:chapter.id,item:name})
 }
 return result
}
