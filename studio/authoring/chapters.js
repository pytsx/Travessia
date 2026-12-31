import {bindCourse} from '../bridge-course.js'
import {populateLocation,finishLocation} from './locations.js'
import {defaultPlayProfile} from '../play-profile.js'
import {defaultStudioSessionMenu} from '../session-menu-profile.js'
import {defaultStudioPublicationProfile} from '../publication-profile.js'
import {editStudioSceneCollectionDraft as edit} from '../scene-collection-authoring.js'
import {campaignData,campaignWorld,sceneDoc,entrance,campaignRewardChapters} from '../campaign.js'
import {rewardRenamePlan} from '../reward-links.js'
import {blank} from '../world.js'
import {defineLocalLights} from '@travessia/engine/local-lights'

function append(raw,title,world){
  const {draft,selection}=edit(raw,{type:'add-scene',title,world})
  const added=edit(draft,{type:'add-anchor',scene:selection,label:'Saída',spawn:entrance(world)})
  return {collection:added.draft,id:selection}
}
// A continuous pair owns one physical light budget. The same logical exit
// keeps its ID across repeated styling, preview, save and either active margin.
function exitLightId(scene){
  if(scene.length<=53)return 'exit-light-'+scene
  let hash=2166136261
  for(const c of scene)hash=Math.imul(hash^c.charCodeAt(0),16777619)
  return 'exit-light-'+scene.slice(0,44)+'-'+(hash>>>0).toString(36)
}
function styleCampaign(data,command){
  const paired=new Set()
  for(const link of data.document.transitions.filter(l=>l.mode==='continuous')){
    const from=link.from.scene,to=link.to.scene
    const a=sceneDoc(data.document,from).world,b=sceneDoc(data.document,to).world
    const sourceId=exitLightId(from),targetId=exitLightId(to)
    if(sourceId===targetId)throw Error('Identidades das luzes de saída incompatíveis.')
    paired.add(from);paired.add(to)
    // campaignData expanded a detached copy of the shared physical owner;
    // both authoring margins contribute to ONE list before it is repacked.
    if(a.localLights!==undefined)b.localLights=a.localLights
    finishLocation(a,command.finish,command.light,sourceId)
    if(a.localLights!==undefined)b.localLights=a.localLights
    finishLocation(b,command.finish,command.light,targetId)
    if(b.localLights!==undefined)a.localLights=b.localLights
    defineLocalLights(a.localLights)
  }
  for(const scene of data.document.scenes){
    if(paired.has(scene.id))continue
    const world=sceneDoc(data.document,scene.id).world
    finishLocation(world,command.finish,command.light)
    defineLocalLights(world.localLights)
  }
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
    // New chapters inherit the player's selected locomotion contract.
    // Legacy documents still use blank()'s default; each chapter remains editable.
    if(previous.world.movementProfile!==undefined)next.movementProfile=previous.world.movementProfile
    if(doc.environment)next.environment=structuredClone(doc.environment)
    if(doc.model)next.model=doc.model
    if(doc.playProfile)next.playProfile=structuredClone(doc.playProfile)
    if(doc.hud)next.hud=structuredClone(doc.hud)
    const continuous=command.location==='bridge'
    if(command.location&&!continuous)populateLocation(next,command.location)
    const {collection,id}=append(data.document,command.chapter,next)
    if(continuous)bindCourse(sceneDoc(collection,from).world,sceneDoc(collection,id).world,from,id,command.course)
    const {draft}=edit(collection,{type:'add-link',mode:continuous?'continuous':'discrete',
      from:{scene:from,anchor:previous.anchors[1].id},to:{scene:id,anchor:sceneDoc(collection,id).anchors[0].id}})
    data.document=draft;data.active=id
  }else if(command.type==='course'){
    const {from,to}=doc.bridgeCourse
    bindCourse(sceneDoc(data.document,from).world,sceneDoc(data.document,to).world,from,to,command.course)
  }else if(command.type==='style'){
    styleCampaign(data,command)
  }else if(command.type==='menu'){
    data.title=command.title
    const start=sceneDoc(data.document,data.document.entry).world
    start.sessionMenu={...defaultStudioSessionMenu,...start.sessionMenu,title:data.title,subtitle:command.subtitle,
      help:start.sessionMenu?.help??{label:'Como jogar',text:'WASD para andar. Shift para correr. V troca a câmera. Q carrega o feitiço quando disponível. Escolha 1 para aceitar uma conversa ou 2 para adiar.',backLabel:'Voltar'}}
    start.publicationProfile={...defaultStudioPublicationProfile,...start.publicationProfile,title:data.title}
    for(const {world} of data.document.documents){
      const profile=world.playProfile??=structuredClone(defaultPlayProfile)
      profile.feedback.motion=!command.still
      if(command.hud){
        const hud=world.hud??={version:1,widgets:[]}
        hud.widgets=hud.widgets.filter(w=>w.id!=='journey-speed')
        hud.widgets.push({kind:'label',source:'player-speed',label:'Velocidade',id:'journey-speed',anchor:command.hud})
      }
    }
  }else if(command.type==='mission'){
    const item=sceneDoc(data.document,data.active)
    const mission=structuredClone(command.mission)
    const changes=rewardRenamePlan(campaignRewardChapters(data),data.active,mission)
    item.title=command.chapter
    data.title=command.title
    item.world.mission=mission
    for(const {id,item:name} of changes)sceneDoc(data.document,id).world.mission.echo.item=name
  }else throw Error('Operação de campanha desconhecida.')
  for(const link of data.document.transitions.filter(l=>l.mode==='continuous')){
    const a=sceneDoc(data.document,link.from.scene).world,b=sceneDoc(data.document,link.to.scene).world
    if(a.sessionMenu)b.sessionMenu=structuredClone(a.sessionMenu)
    if(a.publicationProfile)b.publicationProfile=structuredClone(a.publicationProfile)
  }
  const next=campaignWorld(data,data.active)
  for(const key of Object.keys(doc))delete doc[key]
  Object.assign(doc,next)
}
