// Isolated preview: a continuous source apron, playable bridge and destination
// apron, not yet production campaign regions. Game/actor/camera remain live.
import * as T from '@travessia/engine/three'
import { continuousScenes } from '@travessia/engine/scene-transition'
import { ribbonSurface } from '@travessia/engine/ribbon-surface'
import { characterWorld,prepareCharacters } from '@travessia/engine/character-controller'
import { indexObstacles, environment } from '@travessia/engine'
import { signalNpc } from './npc-memory.js'
import { atmosphereDome,sceneLighting,dispose,instance,createAreaMarkerLayer,atmosphereVisibilityProfile,setSceneAtmosphereEnvelope,updateSceneAtmosphere } from '@travessia/engine/graphics'
import { gameSpec } from '../game.js'
import { Art, group } from './arte.js'
import { Cast } from './elenco.js'
import { magicEffects } from './magia.js'
import { braziers, skyline } from './luminares.js'

const bridgeFog=atmosphereVisibilityProfile(gameSpec.visuals.atmosphereProfiles.bridge)

export function prototypeRoute() {
  return ribbonSurface([[0,1.5,14],[0,1.5,0],[3,2,-17],[15,4.5,-39],[20,5,-58],[12,2.5,-80],[12,1.5,-96],[12,1.5,-110]],{
    step:.75,width:u=>7+11*(1-T.MathUtils.smoothstep(u,.03,.15)+T.MathUtils.smoothstep(u,.84,.97))+
      2.8*Math.exp(-(((u-.36)/.055)**2))+2.8*Math.exp(-(((u-.63)/.055)**2)),
  })
}

function meshFor(data, material) {
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.BufferAttribute(data.vertices,3))
  geometry.setAttribute('uv',new T.BufferAttribute(data.uv,2))
  geometry.setIndex(new T.BufferAttribute(data.indices,1))
  geometry.computeVertexNormals()
  const deck=new T.Mesh(geometry,material)
  deck.castShadow=deck.receiveShadow=true
  return deck
}

export function pieces(route,first,last,art,zone) {
  const root=new T.Group();root.name=zone.id
  const stone=art.mat('#635345'), dark=art.mat('#423b40'), trim=art.mat('@#ba8951')
  const material=new T.MeshPhongMaterial({map:art.tex.tiles[1],bumpMap:art.tex.tiles[1],bumpScale:.14,color:0xaaa09b,shininess:10,side:T.DoubleSide})
  const deck=meshFor(route.section(first,last),material)
  root.add(deck)
  const solids=[],fires=[]
  for(let i=first;i<last;i++){
    const a=route.stations[i],b=route.stations[i+1]
    for(const side of [-1,1]){
      const left=route.edge(a,side),right=route.edge(b,side)
      const midpoint=left.clone().lerp(right,.5), direction=right.clone().sub(left)
      const angle=Math.atan2(direction.x,direction.z)
      const rail=art.mesh(root,'box',stone,midpoint.x,midpoint.y+.63,midpoint.z,.42,1.34,direction.length()+.10)
      rail.rotation.y=angle
      solids.push({id:zone.id+'-rail-'+i+'-'+side,x:midpoint.x,z:midpoint.z,bottom:midpoint.y-.08,top:midpoint.y+1.30,halfX:.21,halfZ:direction.length()/2+.05,yaw:angle})
      if(i%6===0){
        art.mesh(root,'rod',dark,midpoint.x,midpoint.y+.7,midpoint.z,.3,1.6,.3)
        art.mesh(root,'ball',trim,midpoint.x,midpoint.y+1.52,midpoint.z,.15)
        if(i%18===0&&side===(Math.floor(i/18)%2?1:-1)){
          const y=midpoint.y+1.58
          art.mesh(root,'rod',trim,midpoint.x,y,midpoint.z,.38,.22,.38)
          art.glow(root,'#ff8b32',midpoint.x,y+.48,midpoint.z,2.1,.8)
          fires.push({x:midpoint.x,y:y+.26,z:midpoint.z})
        }
      }
    }
    // Structural ribs beneath the curved deck; genuine silhouette and
    // textured stone, all supported by the same sampled cross sections.
    if(zone.id==='bridge'&&i%9===0){
      const p=a.point
      const support=art.mesh(root,'box',dark,p.x,p.y-10,p.z,2.4,19,2.4)
      support.rotation.y=Math.atan2(a.tangent.x,a.tangent.z)
      for(const side of [-1,1]){
        const left=p.clone().addScaledVector(a.normal,side*(a.width/2-.15))
        art.beam(root,[p.x,p.y-5,p.z],[left.x,left.y-.22,left.z],.24,stone,'rod')
      }
      art.mesh(root,'box',stone,p.x,p.y-1.1,p.z,a.width+.6,1.4,1.2).rotation.y=Math.atan2(a.tangent.x,a.tangent.z)
    }
  }
  // Larger gateway silhouette at both ends. It is sculptural, not a portal.
  if(zone.id!=='bridge'){
    const station=zone.id==='selva'?route.stations[Math.max(first,last-6)]:route.stations[Math.min(last,first+10)]
    const p=station.point
    for(const side of [-1,1]){
      const v=p.clone().addScaledVector(station.normal,side*(station.width/2+.65))
      art.mesh(root,'box',dark,v.x,v.y+6,v.z,2.4,12,2.4)
      art.mesh(root,'spike',stone,v.x,v.y+13.9,v.z,2.05,4.4)
      for(let k=0;k<3;k++)art.mesh(root,'box',trim,v.x,v.y+2.4+k*3.6,v.z,2.5,.19,2.5)
    }
  }
  if(zone.id!=='bridge'){
    // Shore cliffs at the two approaches frame the open abyss; the deck
    // itself remains the only authoritative walking surface.
    for(let i=first;i<=last;i+=5){
      const a=route.stations[i]
      for(const side of [-1,1]){
        const p=a.point.clone().addScaledVector(a.normal,side*(a.width/2+2.5))
        const rock=art.mesh(root,'rock',dark,p.x,p.y-5,p.z,4.5,9,5)
        rock.rotation.y=i*.61
      }
    }
  }
  if(zone.id==='aqueronte'){
    const terminal=route.stations[last],p=terminal.point.clone().addScaledVector(terminal.tangent,3)
    const cathedral=group(root,p.x,p.y,p.z)
    cathedral.rotation.y=Math.atan2(-terminal.tangent.x,-terminal.tangent.z)
    for(const side of [-1,1]){
      art.mesh(cathedral,'box',dark,side*9,10,-3,5.8,20,7)
      art.mesh(cathedral,'spike',stone,side*9,24,-3,5,8)
      for(let k=0;k<4;k++)art.mesh(cathedral,'box',trim,side*9,5+k*4,-.3,3.9,.2,1.1)
      art.mesh(cathedral,'rod',stone,side*4.5,6,0,.85,12,.85)
    }
    for(let j=0;j<18;j++){
      const a=j*Math.PI/18,b=(j+1)*Math.PI/18
      art.beam(cathedral,[4.5*Math.cos(a),11+5*Math.sin(a),0],[4.5*Math.cos(b),11+5*Math.sin(b),0],.55,stone)
    }
    art.mesh(cathedral,'spike',stone,0,21,-2,4.2,10)
  }
  instance(root)
  return {root,mesh:deck,solids,fires,flicker:braziers(root,fires,'#ff9b42')}
}

export async function buildBridgePrototype(view,game) {
  await prepareCharacters()
  game.disposeMotion()
  const route=prototypeRoute(), first=Math.round(route.count*.16),last=Math.round(route.count*.84)
  const zones=[
    {id:'selva',first:0,last:first,start:0,end:route.stations[first].s},
    {id:'bridge',first:first,last:last,start:route.stations[first].s,end:route.stations[last].s},
    {id:'aqueronte',first:last,last:route.count,start:route.stations[last].s,end:route.length},
  ]
  const field={i:0,spec:gameSpec.world,resolution:192,
    height:(x,z)=>route.height(x,z)??-25,cameraHeight:(x,z)=>route.height(x,z)??-25,
    pace:()=>1,drift:()=>({dx:0,dz:0}),submerged:()=>0,depth:()=>0,bridge:()=>true,
    bed:(x,z)=>route.height(x,z)??-25,bank:()=>4,path:()=>0}
  game.field=field
  game.character=characterWorld(field,{streamedTerrain:true,extent:144,bounds:{x:64,z:144},height:gameSpec.character.height,maxStep:gameSpec.character.maxStep,acceleration:gameSpec.character.acceleration,jumpSpeed:gameSpec.character.jumpSpeed,splitSupport:true})
  game.environment=environment({surface:()=>'stone'});game.crate=null
  game.scenery=[];game.items=[];game.star.taken=true;game.waves=null;game.trial=null;game.mobs=[];game.shots=[];game.warnings=[]
  game.mode='play'
  game.region={...game.region,name:'Travessia · Selva → Aqueronte',threats:['guarda','arauto']}
  // Synthetic pilot checkpoint is separate from every real campaign profile.
  const checkpointKey='travessia.bridge-preview.v1'
  function readCheckpoint(){
    try{
      const value=JSON.parse(sessionStorage.getItem(checkpointKey))
      if(value?.version===1&&Number.isFinite(value.s)&&value.s>=3&&value.s<=route.length&&
        Array.isArray(value.defeated)&&value.defeated.every(id=>id===801||id===802))return value
    }catch{}
    return {version:1,s:3,defeated:[]}
  }
  const checkpoint=readCheckpoint()
  function saveCheckpoint(){try{sessionStorage.setItem(checkpointKey,JSON.stringify(checkpoint))}catch{}}
  const start=route.stationAt(checkpoint.s).point
  Object.assign(game.p,{x:start.x,z:start.z,y:0,vx:0,vz:0,vy:0,support:0,grounded:true,yaw:0,pitch:-.04})
  Object.assign(game.guide,{x:start.x-1.8,z:start.z+2,y:0,grounded:true})
  const encounter=[
    {id:801,type:'guarda',s:route.length*.36},
    {id:802,type:'arauto',s:route.length*.55},
  ]
  const monsters=encounter.map(e=>{
    const p=route.stationAt(e.s).point,m=game.enemy(e.type,p.x,p.z,e.id)
    m.hp=m.max=e.type==='guarda'?80:65
    signalNpc(m,game.time,game.p);m.wait=1
    if(checkpoint.defeated.includes(e.id))m.hp=0
    return m
  })
  const scene=view.scene=new T.Scene(),art=view.art=new Art(view.tex)
  view.game=game;view.age=0;view.warnings=createAreaMarkerLayer(()=>view.scene);view.follow.reset()
  const sky=atmosphereDome(scene,{clouds:art.tex.sky,pole:0x071321,horizon:0x426679,glow:0xa5dfff,cloudDark:0x061120,cloudLight:0x50879b,starDir:[-.35,.55,-1],night:1,name:'Firmamento',offset:.23,speed:.00092})
  const {rig,applyWeather}=sceneLighting(scene,{
    ...gameSpec.visuals,fog:{color:0x263e49,density:.016,layer:gameSpec.visuals.atmosphereWeather},sunlight:{color:0xa2dafa,intensity:3.12,fill:0xc8e5ff,ground:0x2c211b,ambient:1.12,strength:.145},
    rim:{color:0xffca9d,intensity:.55,position:[5,4,16]},nightPalette:true
  },{sky,quality:view.settings.quality})
  const abyss=new T.Mesh(new T.PlaneGeometry(320,320).rotateX(-Math.PI/2),new T.MeshPhongMaterial({color:0x111923,map:art.tex.tiles[1]}))
  abyss.position.y=-26;scene.add(abyss)
  // Far authored vista is resident at negligible cost so the destination
  // skyline does not pop when the playable arrival chunk activates.
  const terminal=route.stations.at(-1),backdrop=group(scene,terminal.point.x,0,terminal.point.z+55)
  skyline(backdrop,game,0x263e49,0xffa34c)
  const lamps=[0,1].map(()=>new T.PointLight(0xffa34c,0,10))
  scene.add(...lamps)
  // Pools are warmed before the first scene enters play; later encounters
  // reuse these actual Divina rigs, never construct on an attack frame.
  game.mobs=monsters
  view.cast=new Cast(scene,art,game)
  for(const job of view.cast.preparation())job()
  view.cast.warm(view.display)
  game.mobs=[]
  view.magic=magicEffects(scene,view.cast.hero.group,view.settings.quality,view.cast.hero.run.viewmodel)
  game.data.kills=checkpoint.defeated.length
  game.level.dead=checkpoint.defeated.slice()
  const active=new Map(), obstacleCircles=[]
  const gateStation=route.stations[last-2], gp=gateStation.point
  const gate={id:'encounter-gate',x:gp.x,z:gp.z,bottom:gp.y,top:gp.y+2.1,halfX:gateStation.width/2,halfZ:.23,yaw:Math.atan2(gateStation.tangent.x,gateStation.tangent.z)}
  const gateMesh=art.mesh(scene,'box',art.mat('#303843'),gp.x,gp.y+1.05,gp.z,gateStation.width,2.1,.45)
  gateMesh.rotation.y=gate.yaw
  let spawned=false,cleared=monsters.every(m=>m.hp<=0),arrived=false,progress=checkpoint.s
  gateMesh.visible=!cleared
  const events=[]
  function sync() {
    const solids=[...active.values()].flatMap(p=>p.solids)
    if(!cleared)solids.push(gate)
    // No crossing into unprepared collision. In the intended run, both
    // neighbouring zones are already activated before this seam.
    for(let j=0;j<zones.length-1;j++){
      const a=zones[j],b=zones[j+1]
      if(active.has(a.id)===active.has(b.id))continue
      const station=route.stations[a.last]
      solids.push({id:'preparation-'+b.id,x:station.point.x,z:station.point.z,bottom:station.point.y,top:station.point.y+2.4,
        halfX:station.width/2,halfZ:.18,yaw:Math.atan2(station.tangent.x,station.tangent.z)})
    }
    game.character.sync(solids)
    obstacleCircles.length=0
    for(const s of solids)if(s!==gate)obstacleCircles.push({x:s.x,z:s.z,r:.24,h:1.4})
    game.obstacles=[...obstacleCircles];indexObstacles(game.obstacles)
    game.motionSolids=game.obstacles
  }
  const stream=continuousScenes(zones,{ahead:30,behind:17,
    async prepare(zone,signal){
      // Normal scene resource preparation, bounded to one zone. No actor,
      // clock, camera or simulation reset; shared textures are cached.
      if(signal.aborted)throw new Error('released')
      return pieces(route,zone.first,zone.last,art,zone)
    },
    activate(zone,value){
      scene.add(value.root);active.set(zone.id,value)
      const data=route.section(zone.first,zone.last)
      game.character.addTerrain(zone.id,data.vertices,data.indices)
      if(zone.id==='bridge'&&!spawned){spawned=true;game.mobs.push(...monsters.filter(m=>m.hp>0))}
      sync();rig.invalidate();events.push(['activate',zone.id,progress])
    },
    release(zone,value){
      if(active.has(zone.id)){
        active.delete(zone.id);game.character.removeTerrain(zone.id);sync();rig.invalidate()
        events.push(['release',zone.id,progress])
      }
      value.root.removeFromParent()
      // Keep shared art geometries/materials/textures; only the unique deck.
      value.mesh.geometry.dispose();value.mesh.material.dispose()
      const flame=value.root.getObjectByName('Braseiros');flame?.geometry.dispose();flame?.material.dispose()
      value.root.traverse(object=>{if(object.isInstancedMesh)object.dispose();if(object.isSprite)object.material.dispose()})
    },
    onError(zone,error){events.push(['error',zone.id]);console.error(error)},
  })
  function update(){
    progress=route.project(game.p.x,game.p.z).s
    stream.update(progress)
    if(progress>=zones[1].start && checkpoint.s<zones[1].start){checkpoint.s=zones[1].start;saveCheckpoint()}
    for(const m of monsters)if(m.hp<=0&&!checkpoint.defeated.includes(m.id)){checkpoint.defeated.push(m.id);saveCheckpoint()}
    if(spawned&&!cleared&&monsters.every(m=>m.hp<=0)){
      cleared=true;checkpoint.s=Math.max(checkpoint.s,progress);saveCheckpoint();gateMesh.visible=false;sync();rig.invalidate();events.push(['encounter-cleared',progress])
    }
    if(!arrived&&cleared&&progress>route.length-4){
      arrived=true;checkpoint.s=progress;saveCheckpoint();events.push(['arrived',progress]);game.send('toast','Chegada ao Aqueronte · piloto concluído')
    }
  }
  update();await stream.settle()
  view.animateLevel=(t,dt,camera)=>{
    applyWeather(game.climate.state);rig.update(t)
    updateSceneAtmosphere(scene,{heightOrigin:field.height(game.p.x,game.p.z),time:game.climate.state.windTravel})
    const fog=T.MathUtils.smoothstep(progress,zones[0].end-12,zones[0].end+8)*(1-T.MathUtils.smoothstep(progress,zones[2].start-8,zones[2].start+12))
    setSceneAtmosphereEnvelope(scene,bridgeFog,fog)
    const fires=[]
    for(const value of active.values()){value.flicker(t);fires.push(...value.fires)}
    fires.sort((a,b)=>Math.hypot(a.x-camera.position.x,a.z-camera.position.z)-Math.hypot(b.x-camera.position.x,b.z-camera.position.z))
    for(let i=0;i<lamps.length;i++){
      const f=fires[i],l=lamps[i];l.intensity=f?12+2*Math.sin(t*6+i):0
      if(f)l.position.set(f.x,f.y+.3,f.z)
    }
  }
  view.animateLevel.daylight=rig
  view.bridgePrototype={route,stream,events,update,get progress(){return progress},get cleared(){return cleared},get arrived(){return arrived},get colliderCount(){return game.character.terrainCount},get checkpoint(){return structuredClone(checkpoint)},async restore(){
    stream.update(checkpoint.s);await stream.settle()
    const p=game.p,at=route.stationAt(checkpoint.s).point
    Object.assign(p,{x:at.x,z:at.z,y:0,vy:0,vx:0,vz:0,support:0,grounded:true,hp:p.max,mana:100,energy:100,hurt:0,swing:0,cast:0,dash:0,shield:false})
    game.shots.length=0;game.warnings.length=0;game.mode='play';update()
  },dispose(){
    stream.dispose();view.magic.dispose();view.cast.restore()
    const shared=new Set([view.tex.sky,view.tex.light,...view.tex.tiles,...Object.values(view.tex.plants).map(a=>a.tex),...view.tex.armor])
    dispose(scene,shared)
    for(const geometry of Object.values(art.g))geometry.dispose()
    for(const material of art.mats.values())material.dispose()
  }}
  game.send('toast','PILOTO · travessia contínua Selva → Aqueronte')
  return view.bridgePrototype
}
