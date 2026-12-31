// A campaign is a host policy over the engine's reference-only scene
// collection. Explicit link IDs are authoritative; layout order is not.
const check=(ok,why)=>{if(!ok)throw Error('Campanha · '+why)}
export const isGraph=data=>data.document.topology==='graph'
export const graphOrder=collection=>{
 const {scenes,entry}=collection.definition,indegree=new Map(scenes.map(s=>[s.id,0]))
 for(const s of scenes)for(const l of collection.outgoing(s.id))indegree.set(l.to.scene,indegree.get(l.to.scene)+1)
 check(indegree.get(entry)===0,'o mapa de caminhos não permite ciclos nesta versão')
 const ready=[entry],seen=new Set(),order=[]
 while(ready.length){
  const id=ready.shift();if(seen.has(id))continue
  seen.add(id);order.push(id)
  for(const l of collection.outgoing(id)){
   const n=indegree.get(l.to.scene)-1;indegree.set(l.to.scene,n)
   if(n===0)ready.push(l.to.scene)
  }
 }
 check(order.length===scenes.length&&indegree.get(entry)===0,'o mapa de caminhos não permite ciclos nesta versão')
 return order
}
export const campaignOrder=data=>isGraph(data)?graphOrder(data.collection):data.collection.order
export function routeLink(collection,id,mission,choice){
 const links=collection.outgoing(id)
 if(mission?.routes){
  const key=choice==='first'?'first':choice==='second'?'second':null
  return key?collection.transition(mission.routes[key]):null
 }
 return links.length===1?links[0]:null
}
export function checkGraph(data,worldAt){
 const {collection}=data
 const order=graphOrder(collection)
 for(const id of order){
  const m=worldAt(id).mission,links=collection.outgoing(id)
  // A physical pair has a single admitted exit and a shared world. A
  // dialogue's two distinct destinations cannot compete for that crossing.
  if(links.some(l=>l.mode==='continuous'))check(links.length===1&&!m?.routes,'a ponte contínua exige saída física única em '+id)
  if(m?.routes){
   const {first,second}=m.routes
   check(m.reply&&first!==second&&links.length===2&&[first,second].every(k=>links.some(l=>l.id===k))&&links[0].to.scene!==links[1].to.scene,
    'confira os dois destinos do diálogo em '+id)
  }else check(links.length<=1,'mais de uma passagem exige uma escolha explícita em '+id)
 }
 return order
}
// Reconstruct rather than trust an inventory or a guessed topological
// prefix. Each completed visit owns one real outbound link and one choice.
export function graphCheckpoint(data,worldAt,value){
 const {collection}=data,history=value?.path
 if(!Array.isArray(history)||history.length>=collection.definition.scenes.length)return null
 let id=collection.definition.entry
 const completed=[],alternates=[],inventory=[]
 for(const row of history){
  const m=worldAt(id).mission
  if(!row||Object.keys(row).length!==3||row.scene!==id||!m||completed.includes(id)||
    (m.reply?!['first','second'].includes(row.choice):row.choice!=='single'))return null
  const link=routeLink(collection,id,m,row.choice)
  if(!link||link.id!==row.link||link.from.scene!==id)return null
  completed.push(id)
  const alt=row.choice==='second';if(alt)alternates.push(id)
  const reward=alt?m.reply.reward:m.reward;if(reward)inventory.push(reward)
  id=link.to.scene
 }
 if(value.scene!==id||completed.includes(id))return null
 const m=worldAt(id).mission,objective=value.objective
 // The current choice exists only after the native event has completed.
 if(m?.reply&&objective?.current!=='event'){
  if(!['first','second'].includes(value.decision))return null
  if(value.decision==='second')alternates.push(id)
 }else if(value.decision!==null)return null
 return {completed,alternates,inventory}
}
