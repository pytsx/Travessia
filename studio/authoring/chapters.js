import {editStudioSceneCollectionDraft as edit} from '../scene-collection-authoring.js'
import {campaignData,campaignWorld,sceneDoc,entrance} from '../campaign.js'
import {blank} from '../world.js'

function append(raw,title,world){
  const {draft,selection}=edit(raw,{type:'add-scene',title,world})
  const added=edit(draft,{type:'add-anchor',scene:selection,label:'Saída',spawn:entrance(world)})
  return {collection:added.draft,id:selection}
}
export function authorChapter(doc,command){
  let data=campaignData(doc)
  if(command.type==='start'){
    if(data)throw Error('Este projeto já tem capítulos.')
    const {collection,id}=append(null,command.chapter,doc)
    data={document:collection,id:command.id,title:command.title,active:id}
  }else if(!data)throw Error('Inicie a campanha primeiro.')
  else if(command.type==='open')data.active=command.scene
  else if(command.type==='append'){
    const from=data.collection.order.at(-1)
    const previous=sceneDoc(data.document,from)
    const next=blank()
    next.seed=doc.seed+data.document.scenes.length
    next.playerSpawn={version:1,x:0,z:7,yaw:0}
    if(doc.environment)next.environment=structuredClone(doc.environment)
    if(doc.model)next.model=doc.model
    const {collection,id}=append(data.document,command.chapter,next)
    const {draft}=edit(collection,{type:'add-link',mode:'discrete',
      from:{scene:from,anchor:previous.anchors[1].id},to:{scene:id,anchor:sceneDoc(collection,id).anchors[0].id}})
    data.document=draft;data.active=id
  }else if(command.type==='mission'){
    const item=sceneDoc(data.document,data.active)
    item.title=command.chapter
    data.title=command.title
    item.world.mission=structuredClone(command.mission)
  }else throw Error('Operação de campanha desconhecida.')
  const next=campaignWorld(data,data.active)
  for(const key of Object.keys(doc))delete doc[key]
  Object.assign(doc,next)
}
