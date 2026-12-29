// Optional bounded exploration pilot, not a campaign chapter. Real volumetric
// triangles own both rendering and movement; the height API is only a datum.
import {environment,indexObstacles,worldClimate} from '@travessia/engine'
import {sceneLighting,updateSceneAtmosphere} from '@travessia/engine/graphics'
import {createVoxelScene,createVoxelField,voxelRecipe} from '@travessia/engine/voxel-world'
import {createVoxelSnapshotPersistence} from '@travessia/engine/voxel-snapshot-persistence'
import {prototypePhysicalMaterials} from '@travessia/engine/physical-materials'
import {contactStimulus,orderedStimuli} from '@travessia/engine/physical-stimuli'
import {createVoxelEditAdmission} from '@travessia/engine/voxel-edit-admission'
import {gameSpec} from '../game.js'
import {skyDome} from './ceu.js'
import {selvaVoxelVisualAnchors} from './selva-voxel-visual-anchors.js'
import {createSelvaResidency} from './selva-voxel-residency.js'
import {streamedPreviewRecipe,createStreamedPreviewGuard} from './voxel-streamed-preview.js'
import {bakeSelvaVoxelProof} from './selva-voxel-source.js'
import {anchorSelvaVoxelProps,attachSelvaVoxelSolids,selvaVoxelEditAdmission} from './selva-voxel-native.js'
import {authoredRegionLighting,authoredRegionSky} from './regional-lighting.js'
import {materialPlaygroundRecipe,mountMaterialPlayground} from './material-playground.js'

export const previewRecipe=voxelRecipe({version:1,seed:318726,chunks:[3,1,3],cellSize:1.5,
  ground:5.9,relief:.25,cave:{y:2.8,z:12,radius:1.8},materials:['river-sand','dry-loam','fractured-scree'],
  mechanics:{version:1,profiles:prototypePhysicalMaterials}})
export const voxelPreviewRequested=search=>new URLSearchParams(search).get('voxelWorld')==='1'
const zero=()=>0
const storageKey='travessia.voxel-material-preview.v1'
function storedPreview(key=storageKey){
  try{return JSON.parse(globalThis.localStorage?.getItem(key)||'null')}catch{return null}
}
function persistPreview(snapshot,key=storageKey){
  try{globalThis.localStorage?.setItem(key,JSON.stringify(snapshot));return true}catch{return false}
}
export function previewField(recipe=previewRecipe){
  const half=recipe.chunks[0]*4*recipe.cellSize,margin=recipe.heightfieldSource&&recipe.cellSize===.5?.75:1.5
  return {i:0,spec:gameSpec.world,resolution:16,bounds:{x:half-margin,z:half-margin},
    height:zero,cameraHeight:zero,pace:()=>1,drift:()=>({dx:0,dz:0}),submerged:zero,depth:zero,
    bridge:()=>false,bed:zero,bank:()=>4,path:zero}
}
// Two explicit spawn entries on the SAME saved terrain. No hidden teleport
// while playing; the preview does not yet author a sloped cave portal.
export function resetPreviewActor(p,entry='surface'){
  const pose=entry==='streamed'?{x:-23,z:-8,y:15.8,yaw:Math.PI/2,pitch:-.12}:entry==='playground'?{x:-3,z:-3,y:6.4,yaw:-Math.PI/4,pitch:-.07}:entry==='cave'?{x:-6,z:0,y:2.7,yaw:Math.PI/2,pitch:0}:{x:0,z:7.5,y:10.6,yaw:0,pitch:-.26}
  Object.assign(p,{...pose,support:0,vx:0,vz:0,vy:0,grounded:false,
    moving:0,dash:0,dashCD:0,cast:0,swing:0,shield:false})
}
export function prepareVoxelGame(game,entry='surface'){
  game.disposeMotion()
  game.voxelMode=true;game.materialPlayground=entry==='playground';game.voxelSelvaFar=entry==='selva-natural-streamed-far';game.voxelSelvaNaturalStreamed=entry==='selva-natural-streamed'||game.voxelSelvaFar;game.voxelStreamed=entry==='streamed'||game.voxelSelvaNaturalStreamed;game.voxelSelvaBlend=entry==='selva-natural-blend';game.voxelSelvaNatural=entry==='selva-natural'||game.voxelSelvaNaturalStreamed||game.voxelSelvaBlend;game.voxelSelvaFine=entry==='selva-fine'||game.voxelSelvaNatural;game.voxelSelva=entry==='selva'||game.voxelSelvaFine
  game.selvaVoxelSource=game.voxelSelva?bakeSelvaVoxelProof({fine:game.voxelSelvaFine,natural:game.voxelSelvaNatural,streamed:game.voxelSelvaNaturalStreamed}):null
  game.voxelEntry=game.voxelSelvaBlend?'selva-natural-blend':game.voxelSelvaFar?'selva-natural-streamed-far':game.voxelSelvaNaturalStreamed?'selva-natural-streamed':game.voxelSelvaNatural?'selva-natural':game.voxelSelvaFine?'selva-fine':game.voxelSelva?'selva':game.voxelStreamed?'streamed':game.materialPlayground?'playground':entry==='cave'?'cave':'surface'
  game.voxelStorageKey=game.voxelSelvaBlend?'travessia.voxel-selva-blend-crop.v1':game.voxelSelvaFar?'travessia.voxel-selva-streamed-far-crop.v1':game.voxelSelvaNaturalStreamed?'travessia.voxel-selva-streamed-sphere-crop.v1':game.voxelSelvaNatural?'travessia.voxel-selva-sphere-crop.v1':game.voxelSelvaFine?'travessia.voxel-selva-fine-crop.v1':game.voxelSelva?'travessia.voxel-selva-crop.v1':game.voxelStreamed?'travessia.voxel-streamed-preview.v1':storageKey
  game.voxelPersistence=null;game.voxelPersistenceStatus=null
  if(game.voxelSelvaBlend||game.voxelSelvaFar){
    game.voxelPersistence=createVoxelSnapshotPersistence({recipe:game.selvaVoxelSource.recipe,key:game.voxelStorageKey})
    const read=game.voxelPersistence.read();game.voxelPersistenceStatus={status:read.status,revision:read.revision,phase:'read'}
    game.voxelSnapshot=read.status==='loaded'?read.snapshot:null
  }else game.voxelSnapshot=game.materialPlayground?null:storedPreview(game.voxelStorageKey)
  game.field=previewField(game.voxelSelva?game.selvaVoxelSource.recipe:game.voxelStreamed?streamedPreviewRecipe:game.materialPlayground?materialPlaygroundRecipe:previewRecipe)
  if(game.voxelSelva){game.seed=game.selvaVoxelSource.recipe.seed;game.climate=worldClimate(game.selvaVoxelSource.original.field.spec)}
  game.obstacles=[];indexObstacles(game.obstacles)
  game.environment=environment({surface:()=>'soil'})
  game.crate=null;game.mount=null;game.riverLoop=null;game.connection=null
  game.scenery=[];game.items=[];game.star.taken=true;game.mobs=[];game.friends=[]
  game.shots=[];game.warnings=[];game.waves=null;game.trial=null
  game.region={...game.region,name:game.voxelSelvaBlend?'Selva Escura · materiais integrados':game.voxelSelvaNatural?'Selva Escura · escavação natural':game.voxelSelvaFine?'Selva Escura · escavação refinada':game.voxelSelva?'Selva Escura · margem seca':game.voxelStreamed?'Terreno volumétrico · regiões carregadas':game.materialPlayground?'Atrito dos materiais':'Materiais do terreno',cantica:'Prévia',threats:[],boss:null}
  game.mode='play';game.entered=1
  resetPreviewActor(game.p,game.voxelEntry)
  if(game.voxelSelva){const [x,y,z]=game.selvaVoxelSource.start;Object.assign(game.p,{x,y:y+.15,z,yaw:0,pitch:-.13})}
}
export function makeVoxelPreview(scene,art,game,quality,{mountSelvaArt}={}){
  // Existing Divina skyline; actual distant geometry, not a painted
  // cover across the volumetric opening. No permanent light follows the player.
  const palette=game.voxelSelva?authoredRegionSky(0):{top:0x314b64,fog:0x778789}
  const sky=skyDome(scene,art.tex.sky,game,palette.top,palette.fog)
  const {rig,applyWeather}=sceneLighting(scene,game.voxelSelva?authoredRegionLighting(0):{
    ...gameSpec.visuals,fog:{color:0x778789,density:.012,layer:gameSpec.visuals.atmosphereWeather},
    sunlight:{color:0xffe2b5,intensity:3.12,fill:0xd3e2f3,ground:0x6d5136,ambient:1.12,strength:.145},
    rim:{color:0xffca9d,intensity:.36,position:[5,4,16]},nightPalette:false
  },{sky,quality})
  if(game.materialPlayground){
    const playground=mountMaterialPlayground({scene,character:game.character,quality})
    game.voxelPreview={...playground,selectTool(){},step(){
      if(game.p.y+(game.p.support||0)<.5)resetPreviewActor(game.p,'playground')
      playground.step()
    }}
    const animate=(t,dt,camera)=>{
      applyWeather(game.climate.state);sky.tint(game.climate.state);rig.update(t)
      for(const ridge of sky.ridges)if(ridge.visible)ridge.userData.cull(camera)
      updateSceneAtmosphere(scene,{heightOrigin:game.p.y+(game.p.support||0),time:game.climate.state.windTravel})
    }
    animate.daylight=rig;return animate
  }
  let pending=null,lastDig=null,tool=0,lastResult=null,lastMagic=null,magicSerial=0
  // Authored game-tool capability, not a real-world human force. A single
  // discrete strike is offered at the same budget to every material.
  const tools=Object.freeze([{label:'Ferramenta leve',workBudget:30000},{label:'Ferramenta forte',workBudget:1000000},
    ...(game.voxelSelvaFar?[{label:'Impacto',workBudget:100000,radiusM:.78},
      {label:'Impacto temporário · 10 s',workBudget:100000,radiusM:.78,durationTicks:600},{label:'Brasa',spell:'fire'}]:[])])
  const format=j=>Math.round(j/1000)+' kJ'
  const materialNames={'river-sand':'Areia','dry-loam':'Terra','fractured-scree':'Pedra'}

  const proof=game.selvaVoxelSource,recipe=proof?proof.recipe:game.voxelStreamed?streamedPreviewRecipe:previewRecipe
  let props=[],selvaArt=null,visual=null
  // This extracted preview uses its own existing scalar weather clock, not
  // the campaign regional field. Its actual fixed-step wetness is uniform.
  const options={recipe,scene,physics:game.character,...(game.voxelSelvaFar?{materialMoistureAt:()=>game.environment.wet}:{}),...(game.voxelSelvaFar?{farVisual:true,farWorkerFactory:game.voxelFarWorkerFactory??null}:{}),...(game.voxelSelvaBlend?{materialTransition:true}:{}),
    quality:Math.min(quality,1),admitEdit:proof?selvaVoxelEditAdmission({proof,game,props:()=>game.voxelSelvaNaturalStreamed?proof.objects:props}):createVoxelEditAdmission({actors:()=>[{x:game.p.x,y:game.p.y+(game.p.support||0),z:game.p.z,r:game.p.r,height:gameSpec.character.height}],rigidWorld:null})}
  if(game.voxelSnapshot)try{createVoxelField(recipe,game.voxelSnapshot)}
  catch(error){if(!(error instanceof RangeError))throw error;game.voxelSnapshot=null;game.send('toast','Prévia anterior incompatível · novo terreno')}
  const voxel=createVoxelScene({...options,snapshot:game.voxelSnapshot??null})
  // Revision increases on every accepted edit and survives reload. A
  // projectile ID is monotonic within a visit; the initial revision keeps
  // its accepted persistent receipt distinct across visits. An unchanged
  // revision has no accepted packet from this visit to collide with.
  const magicSource='dante-voxel-'+voxel.revision
  function saveTerrain(){
    game.voxelSnapshot=voxel.snapshot()
    if(game.voxelPersistence){
      const stored=game.voxelPersistence.write(game.voxelSnapshot)
      game.voxelPersistenceStatus={...stored,revision:voxel.revision,phase:'write'}
      if(game.voxelSelvaFar&&stored.status!=='saved')game.send('toast','Terreno em memória · não foi possível salvar')
    }else persistPreview(game.voxelSnapshot,game.voxelStorageKey)
  }
  const checkpointActive=()=>{if(voxel.activeLeases)saveTerrain()}
  if(proof){
    try{
      if(!game.voxelSelvaNaturalStreamed)props=anchorSelvaVoxelProps(proof,game.character)
      if(game.voxelSelvaFar&&voxel.stats.farVisual.workerStatus==='ready')visual=selvaVoxelVisualAnchors(proof,voxel,voxel.snapshot())
      // Production View supplies the existing renderer's authored art; CPU
      // native host tests may omit this presentation-only port.
      if(mountSelvaArt)selvaArt=mountSelvaArt({scene,art,game,quality,proof,props,sunRig:rig,streamed:game.voxelSelvaNaturalStreamed,visualAnchors:visual?()=>voxel.stats.farVisual.workerStatus==='ready'?visual.anchors:null:null})
      if(!game.voxelSelvaNaturalStreamed)attachSelvaVoxelSolids(game,props)
    }catch(error){voxel.dispose();throw error}
  }
  const guard=game.voxelSelvaNaturalStreamed?createSelvaResidency({voxel,proof,game,onProps:next=>{if(visual)for(const o of next)if(Math.abs(visual.anchors.find(a=>a.id===o.id).y-o.y)>.004)throw Error('Visual prop support diverged from native terrain');props=next;selvaArt?.sync?.(next);rig.invalidate()}}):game.voxelStreamed?createStreamedPreviewGuard(voxel):null
  function toolRay(){const p=game.p,{yaw,pitch}=game.effectiveAim(),from={x:p.x,y:game.eye(p),z:p.z},dir={x:Math.sin(yaw)*Math.cos(pitch),y:Math.sin(pitch),z:-Math.cos(yaw)*Math.cos(pitch)},reach=8;return {from,dir,reach,to:{x:from.x+dir.x*reach,y:from.y+dir.y*reach,z:from.z+dir.z*reach}}}
  // A residency prediction, not collision. Pin only a conservative bounded
  // envelope around the first live shot (or the current aim before launch).
  // Actual admission still checks every closed swept segment independently.
  function spellRay(){
    const {from:eye,dir}=toolRay(),shot=game.shots.find(b=>b.physicalStimulus)
    const from=shot?{x:shot.x,y:shot.y,z:shot.z}:{...eye,y:eye.y-.1}
    const speed=shot?Math.hypot(shot.vx,shot.vy,shot.vz):1
    const travel=shot?{x:shot.vx/speed,y:shot.vy/speed,z:shot.vz/speed}:dir
    const radius=gameSpec.projectiles.friendly.sweeps[0].radius
    const dims=recipe.chunks.map(n=>n*8*recipe.cellSize),min=[-dims[0]/2,0,-dims[2]/2],max=[dims[0]/2,dims[1],dims[2]/2]
    const axes=['x','y','z'];let reach=8
    for(let i=0;i<3;i++){
      const axis=axes[i],p=from[axis],v=travel[axis],lo=min[i]+radius+1e-6,hi=max[i]-radius-1e-6
      if(p<lo||p>hi)return undefined
      if(v>0)reach=Math.min(reach,(hi-p)/v)
      else if(v<0)reach=Math.min(reach,(lo-p)/v)
    }
    if(reach<=0)return undefined
    return {from,radius,to:Object.fromEntries(axes.map(axis=>[axis,from[axis]+travel[axis]*reach]))}
  }

  function fail(message='A edição foi interrompida. Reabra a prévia para recuperar o terreno salvo.'){
    globalThis.removeEventListener?.('pagehide',checkpointActive)
    game.mode='voxel-error'
    if(game.voxelSelvaNaturalStreamed)try{selvaArt?.sync?.(null)}catch{}
    try{voxel.dispose()}catch{}
    game.voxelPreview=null
    game.character?.dispose();game.character=null
    game.send('voxel-error',message)
  }
  function selectToolIndex(next){
    if(pending||next===tool||!tools[next])return false
    // Equip through the same loadout authority; a switch cancels charge.
    const id=tools[next].spell??'sword'
    if(!game.equip(id))return false
    tool=next
    if(tools[tool].spell)game.loadout.spent=true // held input must release before charging in a new slot
    if(tools[tool].spell)game.send('toast','Brasa · clique para lançar · segure direito para Meteoro')
    else game.send('toast',tools[tool].label+' · '+format(tools[tool].workBudget))
    return true
  }
  function magicResult(answer,stimulus,terminal){
    lastMagic=Object.freeze({serial:++magicSerial,status:answer.status??'denied',reason:answer.reason??null,
      revision:voxel.revision,...(stimulus?{stimulus}:{}),...(terminal?{point:terminal.point,contactPoint:terminal.contactPoint}:{}),
      ...(answer.ledger?{ledger:answer.ledger,changed:answer.changed}:{})})
    return lastMagic
  }
  function resolveContacts(terminals){
    if(!game.voxelSelvaFar)return
    // This tick already advanced the world (and expiry) in preview.step.
    // orderedStimuli validates and deduplicates the complete bounded batch
    // before any edit. Voxel field owns persistent receipts, quota and
    // reservation; do not maintain a conflicting second custody ledger.
    let batch
    try{
      const packets=terminals.map(terminal=>{
        const b=terminal.projectile,v=Math.hypot(b.vx,b.vy,b.vz)
        if(terminal.type!=='terminated'||terminal.reason!=='terrain'||terminal.target?.kind!=='terrain'||!terminal.contactPoint||b.physicalStimulus?.sourceId!==magicSource)throw RangeError('Invalid terrain terminal')
        return contactStimulus(terminal,{...b.physicalStimulus,version:1,sourceId:magicSource,tick:voxel.tick,
          direction:[b.vx/v,b.vy/v,b.vz/v],shape:'sphere'})
      })
      batch=orderedStimuli(packets,voxel.tick)
    }
    catch(error){if(error instanceof RangeError||error instanceof TypeError){magicResult({status:'denied',reason:'invalid-batch'});return}throw error}
    const originals=new Map(terminals.map(terminal=>[terminal.contactId,terminal]))
    let changed=false
    try{
      for(const stimulus of batch){
        const answer=voxel.impact({revision:voxel.revision,stimulus})
        magicResult(answer,stimulus,originals.get(stimulus.eventId))
        if(answer.status==='committed'){changed=true;lastDig=null;rig.invalidate()}
        const message=answer.status==='committed'?'Brasa · '+(materialNames[answer.ledger.material]??answer.ledger.material)+' mobilizado':
          answer.reason==='duplicate'?'Contato já resolvido':answer.reason==='quota'?'Limite de estímulos da prévia atingido':answer.reason==='unresident-footprint'?'Terreno fora da região carregada':
          answer.reason==='occupied-or-host-denied'?'Fora da trilha livre ou espaço ocupado':'Material resistente · sem alteração'
        game.send('toast',message)
      }
    }catch(error){
      if(changed)saveTerrain()
      if(error instanceof RangeError&&!voxel.failed){magicResult({status:'denied',reason:'edit-limit'});game.send('toast','Limite de edição da prévia atingido');return}
      fail();return
    }
    if(changed)saveTerrain()
  }
  if(game.voxelSelvaFar)globalThis.addEventListener?.('pagehide',checkpointActive)
  game.voxelPreview={voxel,
    ...(visual?{selvaVisualProps:()=>visual.anchors,selvaVisualStats:visual.stats}:{}),
    ...(proof?{selvaProps:()=>props.map(o=>({id:o.id,kind:o.kind,x:o.x,y:o.y,z:o.z,nativeDelta:o.nativeDelta,solid:o.solid}))}:{}),
    ...(guard?{residency:guard.inspect,beforeTick(dt){
      try{const spell=game.voxelSelvaFar&&(tools[tool].spell||game.shots.some(b=>b.physicalStimulus));const ready=guard.plan(game.p,dt,spell?spellRay():game.voxelSelvaNaturalStreamed&&game.effectiveAim().pitch<-.3?toolRay():undefined);if(!ready)pending=null;return ready}
      catch(error){fail('A prévia foi interrompida. Reabra para recuperar o terreno salvo.');return false}
    },permitsMovement(dt,dx,dz){return guard.permits(game.p,dt,dx,dz)}}:{}),
get tool(){return tools[tool]},get lastResult(){return lastResult},get lastMagic(){return lastMagic},
    selectTool(){return selectToolIndex((tool+1)%tools.length)},
    selectSpell(){const i=tools.findIndex(t=>t.spell==='fire');return i>=0&&selectToolIndex(i)},
    ...(game.voxelSelvaFar?{magicSource,permitsProjectile:(from,to,radius)=>guard.permitsTool(from,to,radius),
      resolveContacts,recordMiss(reason){magicResult({status:'denied',reason})}}:{}),
    queue(mode){if(!pending&&!tools[tool].spell)pending={mode,workBudget:tools[tool].workBudget}},clear(){pending=null},
    step(){
      if(game.voxelSelvaFar){
        try{
          const expired=voxel.advance(voxel.tick+1)
          if(expired.some(r=>r.status==='committed')){rig.invalidate();saveTerrain()}
          else if(voxel.activeLeases&&voxel.tick%60===0)saveTerrain()
        }catch{fail();return}
      }
      if(!guard&&!proof&&game.p.y+(game.p.support||0)<.5){resetPreviewActor(game.p,game.voxelEntry);game.send('toast','Retornou à área de prática')}
      if(!pending)return
      const {mode,workBudget}=pending;pending=null
      const {from,dir,reach,to}=toolRay()
      if(guard&&!guard.permitsTool(from,to)){game.send('toast','Terreno fora da região carregada · aproxime-se');return}
      const hit=game.character.toolOcclusion(from,to,.02)
      let center
      // A freshly excavated cavity can contain only air. Allow fill on the
      // last actual dig cell when the same live ray still points into it,
      // and no nearer solid blocks the tool. No invisible through-wall edit.
      if(mode==='fill'&&lastDig){
        const target=voxel.position(...lastDig),rel=target.map((v,i)=>v-[from.x,from.y,from.z][i])
        const t=rel[0]*dir.x+rel[1]*dir.y+rel[2]*dir.z
        const off=Math.hypot(rel[0]-dir.x*t,rel[1]-dir.y*t,rel[2]-dir.z*t)
        if(t>0&&t<=reach&&off<=recipe.cellSize&&(!hit||hit.fraction*reach>=t-recipe.cellSize))center=lastDig
      }
      if(!center){
        if(!hit){game.send('toast','Aponte para o solo, até 8 m');return}
        const d=hit.fraction*reach+(mode==='dig'?.45:-.45)
        const at=[from.x+dir.x*d,from.y+dir.y*d,from.z+dir.z*d]
        center=voxel.lattice(...at)
      }
      if(center.some((v,i)=>v<=0||v>=recipe.chunks[i]*8)){game.send('toast','Limite protegido da prévia');return}
      let answer
      try{
        const selected=tools[tool]
        if(selected.radiusM&&mode==='dig'){
          const distance=hit.fraction*reach
          // The tool uses the existing native ray. Only the field chooses
          // which material was actually hit and how much can be mobilised.
          answer=voxel.impact({revision:voxel.revision,stimulus:{
            version:1,sourceId:'trail-tool',eventId:'strike-'+voxel.revision,tick:voxel.tick,
            positionM:[from.x+dir.x*distance,from.y+dir.y*distance,from.z+dir.z*distance],
            direction:[dir.x,dir.y,dir.z],shape:'sphere',radiusM:selected.radiusM,
            mode:'impact',energyJ:workBudget,durationTicks:selected.durationTicks??0}})
        }else answer=voxel.edit({revision:voxel.revision,mode,center,radius:game.voxelSelvaFine?2:1,material:1,workBudget})
      }
      catch(error){
        if(error instanceof RangeError&&!voxel.failed){game.send('toast','Limite de edição da prévia atingido');return}
        fail()
        return
      }
      lastResult={...answer,workBudget,center:[...center],mode}
      const work=answer.effort
      if(answer.status==='committed'){
        rig.invalidate();lastDig=mode==='dig'?center:null;saveTerrain()
      }
      const result=answer.status==='committed'?(mode==='dig'?'Escavado':'Preenchido'):
        answer.reason==='insufficient-work'?'Material resistente':answer.reason==='occupied-or-host-denied'?(proof?'Fora da trilha livre ou espaço ocupado':'Espaço ocupado'):answer.reason==='unresident-footprint'?'Terreno fora da região carregada':'Sem mudança'
      game.send('toast',work?result+' · '+work.materials.map(m=>materialNames[m.id]??m.id).join('+')+' · '+format(work.requiredJ)+' / '+format(workBudget)+' disponíveis':result)
    },dispose(){
      pending=null
      globalThis.removeEventListener?.('pagehide',checkpointActive)
      checkpointActive()
      voxel.dispose()
    }}
  let farFrame=0
  const animate=(t,dt,camera)=>{
    applyWeather(game.climate.state);sky.tint(game.climate.state);rig.update(t)
    for(const ridge of sky.ridges)if(ridge.visible)ridge.userData.cull(camera)
    updateSceneAtmosphere(scene,{heightOrigin:game.p.y+(game.p.support||0),time:game.climate.state.windTravel})
    if(game.voxelSelvaFar&&game.voxelPreview?.voxel===voxel)voxel.presentFar(farFrame++,camera.position)
    selvaArt?.(t,camera)
  }
  animate.daylight=rig
  return animate
}
