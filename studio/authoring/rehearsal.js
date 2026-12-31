// Prefixes are projections of authored choices, never saved games. An
// inventory can only come from completed predecessors on that exact route.
export function approaches(chapters,target){
  if(!chapters.length||chapters.some(c=>!c.mission))return []
  const byId=new Map(chapters.map((c,i)=>[c.id,{...c,index:i}]))
  const result=[]
  function walk(id,path,items){
    if(id===target){
      result.push({key:JSON.stringify(path.map(s=>[s.id,s.choice])),path,items})
      return
    }
    const ch=byId.get(id)
    if(!ch||path.some(p=>p.id===id))return
    const m=ch.mission
    for(const choice of m.reply?['first','second']:['single']){
      const next=ch.links===undefined?chapters[ch.index+1]?.id:
        (m.routes?ch.links.find(l=>l.id===m.routes[choice]):ch.links[0])?.to
      if(!next)continue
      const item=choice==='second'?m.reply.reward:m.reward
      walk(next,[...path,{id,title:ch.title,choice,reply:m.reply?.[choice],item}],
        item?[...items,item]:items)
    }
  }
  walk(chapters[0].id,[],[])
  return result
}
