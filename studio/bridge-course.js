import {terrainDocumentBounds,terrainProfileField} from './terrain-profile.js'
import {riverCrossingCenter} from '@travessia/engine'

const check=(ok,text)=>{if(!ok)throw Error('Ponte · '+text)}
const meters=(n,min,max)=>Number.isFinite(n)&&n>=min&&n<=max
// Only the shared physical owner has entities. The other chapter stores two
// authoring overrides. There is no second copy to go stale after a gizmo edit.
export function packCourse(raw,active,find){
  for(const link of raw.transitions.filter(l=>l.mode==='continuous')){
    const from=link.from.scene,to=link.to.scene,owner=active===to?to:from
    const other=find(raw,owner===to?from:to)
    const {playerSpawn,mission}=other.world
    other.world={sharedWith:owner,playerSpawn,...mission?{mission}:{}}
  }
}
export function expandCourse(raw,active,find){
  const paired=new Set()
  for(const link of raw.transitions.filter(l=>l.mode==='continuous')){
    const from=link.from.scene,to=link.to.scene,owner=active===to?to:from
    check(!paired.has(from)&&!paired.has(to),'uma margem já pertence a outra ponte')
    paired.add(from);paired.add(to)
    const shared=find(raw,owner).world
    const other=find(raw,owner===to?from:to),overlay=other.world
    check(overlay?.sharedWith===owner&&Object.keys(overlay).every(k=>['sharedWith','playerSpawn','mission'].includes(k)),'referência de margem inválida')
    check(shared?.bridgeCourse?.from===from&&shared.bridgeCourse.to===to,'ligação incompatível')
    const {mission,playerSpawn,...base}=shared
    other.world={...structuredClone(base),playerSpawn:overlay.playerSpawn,...overlay.mission?{mission:overlay.mission}:{}}
    const a=find(raw,from).world,b=find(raw,to).world,c=shared.bridgeCourse
    check(a.playerSpawn&&b.playerSpawn&&c.sign*(a.playerSpawn.z-c.center)<=-8&&c.sign*(b.playerSpawn.z-c.center)>=8,'entradas em margens opostas, fora do tabuleiro')
    check(a.mission&&c.sign*(a.mission.z-c.center)>=8,'a saída precisa ficar depois do tabuleiro')
  }
  for(const s of raw.scenes){
    const w=find(raw,s.id).world
    check(!w?.sharedWith&&(!w?.bridgeCourse||paired.has(s.id)),'capítulo sem ligação')
  }
}
export function checkCourse(world){
  const c=world.bridgeCourse
  if(c===undefined)return
  check(world.riverCrossing&&world.terrainProfile?.valley&&!world.sceneSegments&&!world.boundaryTopology,'use o vale com rio e sem partições adicionais')
  const size=terrainDocumentBounds(world).playable
  check(c?.version===1&&[-1,1].includes(c.sign)&&meters(c.center,12-size,size-12)&&
    meters(c.ahead,8,48)&&meters(c.behind,8,48)&&Number.isFinite(c.offset)&&
    c.offset===world.terrainProfile.valley.crossingOffset&&c.seed===world.terrainProfile.seed&&c.variant===world.terrainProfile.valley.variant,
    'confira a posição da ponte e os limites de 8 a 48 m')
  check(c.center===riverCrossingCenter(world.terrainProfile),'a ponte mudou de posição')
  check(Array.isArray(c.pinned)&&new Set(c.pinned).size===c.pinned.length&&
    c.pinned.every(id=>world.entities.some(e=>e.id===id)),'há um membro ausente ou repetido')
}
export function bindCourse(a,b,source,destination,options={}){
  check(a.riverCrossing&&a.terrainProfile?.valley&&a.mission,'crie o rio e aplique a missão da primeira margem')
  const field=terrainProfileField(a.terrainProfile),center=field.crossing
  const sign=options.sign??(a.playerSpawn.z>center?-1:1)
  const start=options.start??a.playerSpawn.z,end=options.end??center+sign*10
  const yaw=sign===-1?0:Math.PI
  check(sign*(start-center)<=-8&&sign*(end-center)>=8,'selecione uma entrada em cada margem')
  const c={version:1,from:source,to:destination,sign,center,seed:a.terrainProfile.seed,offset:a.terrainProfile.valley.crossingOffset,
    variant:a.terrainProfile.valley.variant,ahead:options.ahead??18,behind:options.behind??16,pinned:options.pinned??[]}
  const startPoint={version:1,x:options.x??a.playerSpawn.x,z:start,yaw}
  const endPoint={version:1,x:options.targetX??0,z:end,yaw}
  const point=({x,z})=>({x,z})
  a.playerSpawn=startPoint
  a.mission={...a.mission,...point(endPoint)}
  a.bridgeCourse=c
  a.navigation={version:1,start:point(startPoint),end:point(endPoint),observer:{yaw,range:20,halfAngle:1.4,memory:3}}
  const nextMission=b.mission
  Object.assign(b,structuredClone(a),{playerSpawn:endPoint})
  if(nextMission)b.mission=nextMission
  else delete b.mission
  checkCourse(a)
}

// The two entry poses belong to a single physical world. Resolve them from
// the authoring cursor's packed collection or the host's expanded collection,
// always in link order, and never add derived data to the saved project.
export function courseEcologySpawns(world,collection=world.campaign?.collection){
  const c=world.bridgeCourse
  if(!c)return null
  check(collection,'a ecologia da ponte requer as duas margens da campanha')
  const at=id=>{
    if(world.campaign?.active===id)return world.playerSpawn
    const key=collection.scenes.find(s=>s.id===id)?.document
    return collection.documents.find(d=>d.id===key)?.world?.playerSpawn
  }
  const spawns=[at(c.from),at(c.to)]
  check(spawns.every(p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.z)),'pontos iniciais das margens ausentes')
  return spawns
}

// Native route coordinates increase towards the destination independently
// of the valley's orientation. The KCC always stays in native world space.
export function coursePlan(doc){
  const c=doc.bridgeCourse,limit=terrainDocumentBounds(doc).playable
  const lo=-limit-c.sign*c.center,hi=limit-c.sign*c.center
  return {axis:'z',profile:{version:1,ahead:c.ahead,behind:c.behind,retention:0,zones:[
    {id:c.from,start:lo,end:-8},{id:'bridge-deck',start:-8,end:8},{id:c.to,start:8,end:hi}]}}
}
