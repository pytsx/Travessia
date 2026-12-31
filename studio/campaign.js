import {runStore} from './run-save.js'
import {rewardSources} from './reward-links.js'
import {expandCourse,packCourse} from './bridge-course.js'
import {createObjectiveRun} from '@travessia/engine'
import {validateStudioSceneCollection} from './scene-collection-authoring.js'
import {terrainDocumentBounds} from './terrain-profile.js'
import {resolvePlayerSpawn} from './player-spawn.js'
import {makeWorld,simulate} from './world.js'

const requireValue=(ok,reason)=>{if(!ok)throw Error('Campanha · '+reason)}
const name=(s,n=80)=>typeof s==='string'&&s.trim().length&&s.length<=n
export const entrance=world=>world.playerSpawn??{version:1,x:0,z:7,yaw:0}
export function sceneDoc(collection,id){
  const key=collection.scenes.find(s=>s.id===id)?.document
  const item=collection.documents.find(d=>d.id===key)
  requireValue(item,'cena ausente')
  return item
}
export function validateMission(world){
  const m=world.mission
  if(m===undefined)return
  const bound=terrainDocumentBounds(world).playable
  requireValue(name(m?.title)&&['reach','talk','defeat','operation'].includes(m.when)&&
    [m.x,m.z,m.radius].every(Number.isFinite)&&Math.max(Math.abs(m.x),Math.abs(m.z))<=bound-.36&&
    m.radius>=.5&&m.radius<=10&&typeof m.reward==='string'&&m.reward.length<=50,'confira o objetivo e o raio da saída')
  if(m.reply!==undefined){
    const r=m.reply
    requireValue(m.when==='talk'&&name(r?.first,42)&&name(r.second,42)&&r.first.trim()!==r.second.trim()&&
      typeof r.reward==='string'&&r.reward.length<=50&&(r.reward!==m.reward||m.opponent),
      'dê nomes diferentes às respostas e defina consequências distintas')
  }
  if(m.echo!==undefined)requireValue(m.when==='talk'&&name(m.echo?.item,50)&&name(m.echo.line,180),
    'confira o objeto e a fala condicional')
  if(m.opponent!==undefined){
    const e=world.entities.find(e=>e.id===m.opponent)
    requireValue(m.when==='talk'&&m.actor!==m.opponent&&e?.character?.role==='enemy'&&e.solid&&world.spell,
      'escolha um inimigo diferente do interlocutor e crie um feitiço')
  }
  if(m.when==='operation')requireValue(world.operations?.objectives?.length,'adicione interações com objetivos')
  if(['talk','defeat'].includes(m.when)){
    const a=world.entities.find(e=>e.id===m.actor)?.character
    requireValue(a&&(m.when==='talk'?a.line.trim():a.role==='enemy'&&world.spell),'confira o personagem, sua fala ou o feitiço')
  }
}

// While editing, the active world lives only in the host. Fill its slot on
// a detached copy to validate through the existing engine collection codec.
export function campaignData(world){
  const c=world.campaign
  if(c===undefined)return
  requireValue(c?.version===1&&name(c.title)&&typeof c.id==='string'&&/^[a-z0-9-]{8,64}$/.test(c.id),'identidade inválida')
  const raw=structuredClone(c.collection)
  requireValue(raw?.topology==='sequence'&&Array.isArray(raw.documents)&&
    raw.documents.every(d=>d?.world?.campaign===undefined),'use cenas sem campanhas aninhadas')
  const current=sceneDoc(raw,c.active)
  requireValue(current.world===null,'cena ativa duplicada')
  const {campaign,models,...scene}=world
  current.world=scene
  expandCourse(raw,c.active,sceneDoc)
  for(const d of raw.documents){
    requireValue(d.world&&d.world.voxelTerrain===undefined,'use cenas de superfície para ligar capítulos')
    if(d.anchors.length===2){
      d.anchors[0].spawn=entrance(d.world)
      const m=d.world.mission
      if(m)d.anchors[1].spawn={version:1,x:m.x,z:m.z,yaw:0}
    }
  }
  const {document,collection}=validateStudioSceneCollection(raw)
  requireValue(document.transitions.every(l=>sceneDoc(document,l.from.scene).anchors[1]?.id===l.from.anchor&&
    sceneDoc(document,l.to.scene).anchors[0]?.id===l.to.anchor),'ligação sem entrada e saída compatíveis')
  return {id:c.id,title:c.title,active:c.active,document,collection}
}
export function campaignWorld(data,id){
  const collection=structuredClone(data.document),item=sceneDoc(collection,id)
  const world=item.world
  packCourse(collection,id,sceneDoc)
  item.world=null
  return {...world,campaign:{version:1,id:data.id,title:data.title,active:id,collection}}
}
export function campaignRewardChapters(data){
  return data.collection.order.map(id=>{const {title,world}=sceneDoc(data.document,id);return {id,title,mission:world.mission}})
}
export function checkCampaign(data){
  if(!data)return
  // campaignVisit begins with an empty inventory; its only producers are
  // completed chapter rewards (also checked by runStore). Legacy documents
  // can open/save unchanged, but an unreachable condition is not publishable.
  const chapters=campaignRewardChapters(data)
  for(const {id,title,mission:m} of chapters)if(m?.echo&&!rewardSources(chapters,id,m.echo.item).length)
    throw Error(title+' · Condição sem origem anterior: '+m.echo.item)
  for(const id of data.collection.order){
    const {world,title}=sceneDoc(data.document,id)
    requireValue(world.mission,'defina uma missão em '+title)
    let sim
    try{
      const terrain=makeWorld(world)
      if(world.bridgeCourse)requireValue(terrain.field.crossing===world.bridgeCourse.center,'a ponte mudou de posição')
      sim=simulate(world,terrain)
      const obstacles=sim.colliders(true)
      resolvePlayerSpawn(entrance(world),{field:terrain.field,obstacles})
      const m=world.mission
      resolvePlayerSpawn({version:1,x:m.x,z:m.z,yaw:0},{field:terrain.field,obstacles})
    }catch(e){throw Error(title+' · '+e.message)}
    finally{sim?.dispose()}
  }
}

function storageKey(data){
  let hash=2166136261
  for(const ch of JSON.stringify(data.document))hash=Math.imul(hash^ch.charCodeAt(0),16777619)
  return 'travessia.run.'+data.id+'.'+(hash>>>0).toString(36)
}
function direction(body,target){
  const angle=Math.atan2(target.x-body.x,body.z-target.z)-(body.yaw??0)
  return ['↑','↗','→','↘','↓','↙','←','↖'][(Math.round(angle*4/Math.PI)+16)%8]
}
export function campaignVisit(data,{storage,restore=false,models=[]}={}){
  const key=storageKey(data),order=data.collection.order
  const store=storage&&runStore(data,storage,id=>sceneDoc(data.document,id).world,models)
  let alternates=[]
  let id=data.active,rewards=[],completed=[],notice='',resume
  if(restore&&store?.entry.status==='ok'){
    resume=store.entry.value
    alternates=resume.alternates??[]
    id=resume.scene;completed=resume.completed;rewards=resume.inventory
    notice='Partida retomada'
  }else if(restore&&store&&store.entry.status!=='missing'){
    notice='Partida local indisponível · progresso preservado'
  }else if(restore&&storage)try{
    const saved=JSON.parse(storage.getItem(key))
    if(saved?.version===1&&saved.id===data.id&&order.includes(saved.scene)&&Array.isArray(saved.completed)&&
       saved.completed.length===order.indexOf(saved.scene)&&saved.completed.every((v,i)=>v===order[i])){
      id=saved.scene;completed=saved.completed
      rewards=completed.map(k=>sceneDoc(data.document,k).world.mission.reward).filter(Boolean)
    }
  }catch{notice='Progresso local indisponível'}
  let run,world,mission,title,dialogue,choice,prompt,deferred=false,done=false,waiting=false,deck=false,region
  function open(scene){
    id=scene
    ;({world,title}=sceneDoc(data.document,id))
    mission=world.mission
    region=scene;deck=false
    dialogue='';choice='';prompt='';deferred=false;waiting=false
    buildRun(resume?.objective)
    if(resume){region=resume.region;deck=resume.deck}
  }
  // Both choices meet at the same physical exit. Only the first requires
  // the optional duel. Keep progress in the engine objective authority.
  function buildRun(saved){
    const quests=[{id:'exit',next:null}],handlers={exit:ctx=>ctx.inside}
    if(mission.opponent&&!alternates.includes(id)){
      quests.unshift({id:'duel',next:'exit'})
      handlers.duel=ctx=>ctx.event
    }
    if(mission.when!=='reach'){
      quests.unshift({id:'event',next:quests[0].id})
      handlers.event=ctx=>ctx.event
    }
    run=createObjectiveRun({id:'chapter',quests},handlers,{visit:id,saved})
  }
  open(id)
  function save(runtime){
    if(!store||done||waiting)return false
    const status=store.write({scene:id,region,deck,completed,alternates,inventory:rewards,objective:run.snapshot(),runtime})
    notice=status==='ok'?'Partida salva':status==='conflict'?'Outra janela já salvou. Reabra o jogo.':'Não foi possível salvar · '+status
    return status==='ok'
  }
  return {
    get resume(){return resume?.runtime},save,
    warn(text){notice=text},
    dormant:actor=>(run.current==='event'||alternates.includes(id))&&actor===mission.opponent,
    get stage(){return run.current},get id(){return id},get region(){return region},get world(){return world},get done(){return done},
    get items(){return [...rewards]},get title(){return title},
    get next(){const link=data.collection.successor(id);return link?.mode==='discrete'?link.to.scene:undefined},
    get message(){return [done?'Campanha concluída':region&&region!==id?sceneDoc(data.document,region).title+' · retorno':title,done?'':prompt||mission.title,dialogue,
      rewards.length?'Inventário · '+rewards.join(' · '):'',notice].filter(Boolean).join('\n')},
    choose(key){if((key==='1'||key==='2')&&dialogue)choice=key},
    step(body,combat,operations,transition,field,actorPosition){
      const c=world.bridgeCourse
      if(c&&body.grounded){
        const zone=transition?.region
        if(zone===c.from){region=c.from;deck=false}
        if(zone==='bridge-deck'&&field?.bridge(body.x,body.z)&&Math.abs(body.z-c.center)<1)deck=true
        if(zone===c.to&&id===c.to)region=c.to
      }
      if(done||waiting)return
      const m=mission
      const distance=Math.hypot(body.x-m.x,body.z-m.z)
      let event=false
      if(run.current==='event'){
        const actor=world.entities.find(e=>e.id===m.actor)
        if(m.when==='talk'){
          // The actual host supplies its resident pose, including patrols.
          // An unavailable provider result is never replaced by the spawn.
          // Legacy headless callers can omit the provider for fixed actors only.
          const at=actorPosition===undefined
            ? (world.npcPatrols?.actors.some(p=>p.actorId===actor.id)?null:actor)
            : actorPosition(actor.id)
          const present=at&&Number.isFinite(at.x)&&Number.isFinite(at.z)
          const near=present&&Math.hypot(body.x-at.x,body.z-at.z)<=4
          const line=m.echo&&rewards.includes(m.echo.item)?m.echo.line:actor.character.line
          const answers=m.reply?'1  '+m.reply.first+'  /  2  '+m.reply.second:'1  Aceitar  /  2  Adiar'
          dialogue=near?actor.character.name+' · '+line+'\n'+answers:''
          prompt=near?m.title:present?m.title+' · Aproxime-se de '+actor.character.name+' '+direction(body,at):m.title+' · '+actor.character.name+' indisponível'
          event=near&&choice==='1'
          if(!near)deferred=false
          if(near&&choice==='2'){
            if(m.reply){alternates.push(id);buildRun();event=true}
            else deferred=true
          }
          if(deferred)dialogue='Conversa adiada · 1  Aceitar quando quiser'
          choice=''
        }else if(m.when==='defeat')event=combat?.health(m.actor)===0
        else event=(operations?.state??operations)?.objective?.current===null
      }else if(run.current==='duel'){
        const enemy=world.entities.find(e=>e.id===m.opponent)
        const life=combat?.health(m.opponent)
        prompt='Vença '+enemy.character.name+' · '+life+' PV\nSegure Q para lançar '+world.spell.name
        event=life===0
      }else prompt=(m.when==='reach'?m.title:'Alcance a saída')+' · '+direction(body,m)+' '+distance.toFixed(1)+' m'
      const arrived=!c||id!==c.from||deck&&transition?.region===c.to
      if(!arrived&&c&&id===c.from&&c.sign*(body.z-c.center)>=8&&!deck)prompt='Cruze pelo centro da ponte'
      const receipt=run.step({event,inside:arrived&&body.grounded&&distance<=m.radius})
      if(receipt?.from==='event'||receipt?.from==='duel'){dialogue='';prompt=run.current==='duel'?'Prepare o feitiço':'Alcance a saída'}
      if(!run.finished)return
      waiting=true
      const reward=alternates.includes(id)?m.reply.reward:m.reward
      if(reward)rewards.push(reward)
      completed.push(id)
      const target=data.collection.successor(id)?.to.scene
      if(!target){
        done=true
        try{store?.clear();storage?.removeItem(key)}catch{notice='Não foi possível limpar a partida.'}
      }
      if(target&&data.collection.successor(id).mode==='continuous'){
        this.enter(target)
        return
      }
      return target
    },
    enter(scene){
      requireValue(waiting&&scene===data.collection.successor(id)?.to.scene,'destino não liberado')
      resume=undefined
      open(scene)
      // The live, continuous host records the actual pose on the bank.
      // Discrete loading has a safe spawn while the new world starts.
      if(!world.bridgeCourse||id===world.bridgeCourse.from)save(null)
    }
  }
}
