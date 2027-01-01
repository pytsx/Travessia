// Optional resident-world patrol host. Existing behavior, Recast and KCC
// retain decision, route and movement ownership; this module binds ports only.
import {behaviorBatch,compileBehavior,createBehavior} from '@travessia/engine/behavior'
import {behaviorMovement} from '@travessia/engine/behavior/navigation'
import {createNavigationMesh,navigationGeometry,routePlanner} from '@travessia/engine/navigation'
import {staticNavigationSolids} from '../navigation.js'
const finite=(n,a,b)=>Number.isFinite(n)&&n>=a&&n<=b
const keys=(o,fields)=>o&&Object.getPrototypeOf(o)===Object.prototype&&Object.keys(o).length===fields.length&&fields.every(k=>Object.hasOwn(o,k))
const paintedWade='wade-painted-river-v1'
const paintedRecipe=doc=>Array.isArray(doc.ecology?.strokes)&&doc.ecology.strokes.some(s=>s?.kind==='river')
export function validateNpcPatrols(doc,extent){
  const profile=doc.npcPatrols
  if(profile===undefined)return []
  const valley=doc.terrainProfile?.valley&&doc.riverCrossing?.version===1&&finite(extent,32,56)
  if(!keys(profile,['version','actors'])||profile.version!==1||!Array.isArray(profile.actors)||profile.actors.length<1||profile.actors.length>4||
    (!valley&&(extent!==32||doc.terrainProfile!==undefined||doc.riverCrossing!==undefined))||doc.worldSize===256||doc.sceneSegments!==undefined||doc.boundaryTopology!==undefined||doc.water!==undefined||doc.voxelTerrain!==undefined||doc.building!==undefined)
    throw Error('Patrulhas requerem cena residente seca de 64 m ou vale com ponte, até quatro humanos.')
  const ids=new Set()
  for(const p of profile.actors){
    const e=doc.entities.find(e=>e.id===p?.actorId)
    if(!keys(p,['actorId','points','speed','range','halfAngle','memory',...(p?.chase===true?['chase']:[]),...(p?.waterMovement===paintedWade?['waterMovement']:[])])||!e||ids.has(p.actorId)||e.kind!=='actor'||!e.solid||e.scale!==1||e.y!==0||
      !Array.isArray(p.points)||p.points.length<2||p.points.length>8||
      !p.points.every(q=>keys(q,['x','z'])&&finite(q.x,-30,30)&&finite(q.z,-30,30))||
      p.points.some((q,i)=>Math.hypot(q.x-p.points[(i+1)%p.points.length].x,q.z-p.points[(i+1)%p.points.length].z)<.8)||
      !finite(p.speed,.3,2)||!finite(p.range,1,12)||!finite(p.halfAngle,.2,Math.PI)||!finite(p.memory,.2,6))
      throw Error('Patrulha inválida: use humano sólido, escala 1, dois a oito pontos separados e limites de movimento.')
    if(p.waterMovement===paintedWade&&(!paintedRecipe(doc)||valley))
      throw Error('A locomoção aquática desta patrulha requer rio pintado residente.')
    if(doc.studioRecipes?.links.some(link=>link.target===p.actorId&&['body','behavior'].includes(doc.studioRecipes.items.find(x=>x.key===link.key)?.kind)))
      throw Error('Uma patrulha não pode competir com um vínculo de corpo ou comportamento.')
    ids.add(p.actorId)
  }
  return profile.actors
}
function recipe(p){
  return compileBehavior({version:1,id:'resident-patrol',initial:'patrol',senses:{range:p.range,halfAngle:p.halfAngle,memory:p.memory,capacity:4},inputs:[],states:[
    {id:'patrol',action:{kind:'patrol',speed:p.speed,radius:.28,points:p.points}},
    {id:'alert',action:p.chase?{kind:'chase',speed:p.speed,radius:1.35}:{kind:'alert',capabilities:['idle']}},
  ],transitions:[
    {id:'notice',from:'patrol',to:'alert',priority:1,when:[{fact:'mode',op:'eq',value:'track'}]},
    {id:'resume',from:'alert',to:'patrol',priority:1,when:[{fact:'mode',op:p.chase?'ne':'eq',value:p.chase?'track':'idle'}]},
  ]})
}
export async function createNpcPatrolSession(doc,{sim,field,physics,extent=32,saved}){
  const profiles=validateNpcPatrols(doc,extent)
  if(!profiles.length)return null
  if(!physics?.sync||!physics?.step||!sim?.claimNpcPose)throw Error('Patrulha sem porta física residente.')
  // The opt-in uses the actual committed painted river's stage. Native
  // valley waves need their own authoritative clock and are not this mode.
  const aquatic=profiles.some(p=>p.waterMovement===paintedWade)
  const river=aquatic?field.ecology?.river:null
  if(aquatic&&(!river||field.riverWater!==river||typeof river.pace!=='function'||typeof river.drift!=='function'))
    throw Error('Patrulha sem autoridade do rio pintado.')
  const geometry=navigationGeometry(field,staticNavigationSolids(doc.entities,sim.colliders()),{extent,spacing:.5})
  const mesh=await createNavigationMesh({...geometry,cellSize:.25,cellHeight:.15,radius:.36,height:1.8,maxStep:.28,maxSlope:45})
  if(!mesh)throw Error('Patrulha sem navegação nativa.')
  const planner=routePlanner(mesh,field,{agents:profiles.length,queries:profiles.length}),batch=behaviorBatch({budget:profiles.length})
  const rows=[],point={id:'player',x:0,y:0,z:0},playerCollider='studio-patrol-player'
  let disposed=false,tick=0
  function dispose(){
    if(disposed)return;disposed=true
    const retired=rows.splice(0).reverse(),errors=[]
    const release=fn=>{try{fn()}catch(error){errors.push(error)}}
    // Each row and the native planner own independent leases. A refusal
    // may follow native mutation, so close admission first, attempt every
    // owner once in the former reverse order, and report the actual errors.
    for(const row of retired){
      release(()=>row.movement?.dispose())
      release(()=>row.behavior?.dispose())
      release(()=>row.lease.dispose())
    }
    release(()=>planner.dispose())
    if(errors.length===1)throw errors[0]
    if(errors.length)throw new AggregateError(errors,'Liberação de patrulhas incompleta.')
  }
  try{
    for(const p of profiles.slice().sort((a,b)=>a.actorId-b.actorId)){
      const e=doc.entities.find(e=>e.id===p.actorId),actor='actor-'+e.id,visit='studio-patrol'
      const body={x:e.x,z:e.z,y:0,yaw:e.yaw*Math.PI/180,grounded:true,r:.36,vy:0,moving:0}
      const restore=saved?.[e.id]
      if(restore){
        const {x,y,z,yaw,vy,grounded,moving,travel}=restore.body
        Object.assign(body,{x,y,z,yaw,vy,grounded,moving,travel})
      }
      const self={...body,y:field.height(body.x,body.z)+body.y+1.5}
      const lease=sim.claimNpcPose(e.id)
      const row={id:e.id,body,self,lease,frame:{self,target:point,capabilities:['idle'],clear:()=>sim.clearSegment(self,point,e.id)}}
      rows.push(row)
      if(restore)lease.move({...body,y:self.y-1.5,travel:body.travel??body.yaw})
      row.behavior=createBehavior(recipe(p),{actor,visit,seed:doc.seed,home:{x:e.x,z:e.z},checkpoint:restore?.behavior})
      row.movement=behaviorMovement({actor,visit,body,planner,index:rows.length-1,controller:{step(body,dt,opts){
        // Same native pace/current used by Studio player movement. No new
        // route engine, support solver, wave clock or swimming policy.
        if(p.waterMovement===paintedWade){
          const pace=river.pace(body),flow=river.drift(body,tick/60,dt)
          if(!finite(pace,0,1)||![flow?.dx,flow?.dz].every(Number.isFinite))
            throw Error('Resposta aquática inválida para patrulha.')
          if(pace!==1||flow.dx!==0||flow.dz!==0)
            opts={...opts,dx:(opts.dx??0)*pace+flow.dx,dz:(opts.dz??0)*pace+flow.dz}
        }
        physics.step(body,dt,{...opts,exceptId:e.id})
      }}})
    }
    return Object.freeze({
      intent(id){return rows.find(r=>r.id===id)?.intent},
      step(player,disabled){
        if(disposed)throw Error('Patrulha encerrada.')
        if(aquatic&&(field.riverWater!==river||field.ecology?.river!==river))
          throw Error('Autoridade aquática da patrulha mudou.')
        if(!player||![player.x,player.y,player.z,player.r].every(Number.isFinite))throw Error('Jogador inválido para patrulha.')
        point.x=player.x;point.z=player.z;point.y=field.height(player.x,player.z)+player.y+1.5
        const occupied={id:playerCollider,x:player.x,z:player.z,r:player.r,bottom:point.y-1.5,top:point.y+.3}
        const sync=()=>physics.sync([...sim.colliders(),occupied])
        sync()
        try{
        planner.begin()
        const intents=batch.step(rows)
        rows.forEach((row,i)=>{
          const {body,self,behavior,movement,lease}=row,intent=intents[i],before={x:body.x,z:body.z,yaw:body.yaw}
          if(!intent)throw Error('Patrulha perdeu o relógio.')
          if(disabled?.(row.id)){
            row.intent=null
            return
          }
          row.intent=intent
          const result=movement.step(intent)
          behavior.feedback(intent,result.status,result.reason)
          const dx=body.x-before.x,dz=body.z-before.z
          body.yaw=Math.hypot(dx,dz)>1e-5?Math.atan2(dx,-dz):before.yaw
          const bottom=field.height(body.x,body.z)+body.y
          lease.move({x:body.x,y:bottom,z:body.z,yaw:body.yaw,moving:body.moving,grounded:body.grounded,travel:body.travel??body.yaw})
          Object.assign(self,{x:body.x,z:body.z,y:bottom+1.5,yaw:body.yaw,grounded:body.grounded})
          sync()
        })
        tick++
        // Remove the transient player query proxy before the player's next
        // native step; actual actor colliders remain synced.
        }finally{physics.sync(sim.colliders())}
      },
      checkpoint(){
        return Object.fromEntries(rows.map(({id,body,behavior})=>{
          const {x,y,z,yaw,vy,grounded,moving,travel}=body
          return [id,{body:{x,y,z,yaw,vy,grounded,moving,travel:travel??yaw},behavior:behavior.checkpoint()}]
        }))
      },
      actorIds(){return disposed?[]:rows.map(r=>r.id)},
      inspectActor(id){const row=rows.find(r=>r.id===id);return row?structuredClone({...row.behavior.inspect(),time:row.behavior.now}):null},
      describe(){return rows.map(r=>'#'+r.id+' · '+(r.intent?.state??'patrol')+' · '+r.body.moving.toFixed(2)+' m/s · X '+r.body.x.toFixed(2)+' / Z '+r.body.z.toFixed(2)).join(' · ')},
      inspect(){return {tick,rows:rows.map(row=>({id:row.id,pose:row.lease.read(),behavior:row.behavior.inspect()})),planner:{...planner.stats}}},
      dispose,
    })
  }catch(error){
    try{dispose()}catch(cleanup){throw new AggregateError([error,cleanup],'Admissão de patrulha e liberação falharam.')}
    throw error
  }
}
