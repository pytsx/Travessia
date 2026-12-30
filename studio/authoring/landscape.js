import {defaultRiverCrossing} from '@travessia/engine/river-crossing'
import {vegetationCatalogue} from '@travessia/engine/vegetation-catalogue'
import {environmentValues} from '../environment.js'
import {terrainProfilePreset} from '../terrain-profile-panel.js'
import {terrainDocumentBounds,terrainProfileField} from '../terrain-profile.js'

export function landscape(doc,tool,options){
  if(doc.voxelTerrain||doc.water||doc.worldSize===256)throw Error('Este pincel exige terreno de superfície residente sem bacia.')
  const {biome,amplitude,width}=options
  const env=environmentValues(doc)
  if(tool==='terrain'||tool==='river'){
    const river=tool==='river'
    if(!river&&doc.riverCrossing)throw Error('Desative a ponte antes de trocar o vale.')
    const profile=terrainProfilePreset(river?'valley':'hills')
    profile.biome=biome
    profile.seed=doc.terrainProfile?.seed??doc.seed
    profile.hour=env.mode==='outdoor'?env.hour:15
    profile.weather=env.weather
    if(river){
      Object.assign(profile.valley,{crossingOffset:0,amplitude,radius:width/2,grade:0,variant:0})
      doc.riverCrossing={...defaultRiverCrossing,columns:160,rows:28}
      const field=terrainProfileField(profile)
      // Keep a custom start. The default approach follows the generated bridge.
      doc.playerSpawn??={version:1,x:0,z:field.crossing+10,yaw:0}
    }else{
      profile.relief[0].amplitude=amplitude*.8
      profile.relief[1].amplitude=amplitude*.2
      delete profile.paths
    }
    doc.terrainProfile=profile
    doc.environment={...env,mode:'outdoor',hour:profile.hour,surface:biome==='rocky'?'rocky':'forest',surfaceFinish:'mapped'}
    return
  }
  if(tool==='spawn'){doc.playerSpawn={version:1,...options.at,yaw:doc.playerSpawn?.yaw??0};return}
  const field=doc.terrainProfile&&terrainProfileField(doc.terrainProfile)
  if(tool==='path'){
    if(!field)throw Error('Crie o terreno antes de traçar a trilha.')
    const {from,at}=options
    ;(doc.terrainProfile.paths??=[]).push({from:[from.x,from.z],to:[at.x,at.z],width})
    return
  }
  if(tool==='arch'){
    const b=doc.building??={recipe:{version:1,seed:doc.seed,elements:[]},materials:{}}
    const {x,z}=options.at
    let i=1
    while(b.recipe.elements.some(e=>e.id==='arco-'+i))i++
    b.recipe.elements.push({id:'arco-'+i,kind:'arch',size:[5,3.8,.7],at:[x,field?.height(x,z)??0,z],turn:0})
    return
  }
  if(tool!=='brush'&&tool!=='grove')throw Error('Ferramenta inválida.')
  const {at={x:0,z:0},radius,count,asset}=options
  if(!Number.isInteger(count)||count<1||count>80||!Number.isFinite(radius)||radius<1||radius>48)throw Error('Use de 1 a 80 plantas e raio de 1 a 48 m.')
  const limit=terrainDocumentBounds(doc).playable-4
  let seed=(doc.terrainProfile?.seed??doc.seed)^doc.entities.length
  const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
  const ids=new Set(doc.entities.map(e=>e.id))
  const start=doc.entities.length
  const species=Object.keys(vegetationCatalogue).filter(id=>vegetationCatalogue[id].procedural)
  const onPath=(x,z)=>doc.terrainProfile?.paths?.some(({from:[a,b],to:[c,d],width})=>{
    const u=c-a,v=d-b,t=Math.max(0,Math.min(1,((x-a)*u+(z-b)*v)/(u*u+v*v)))
    return Math.hypot(x-a-t*u,z-b-t*v)<width/2+1
  })
  for(let i=0;i<count*35&&doc.entities.length-start<count;i++){
    const angle=random()*Math.PI*2,r=Math.sqrt(random())*radius
    const x=at.x+Math.cos(angle)*r,z=at.z+Math.sin(angle)*r
    if(Math.max(Math.abs(x),Math.abs(z))>limit||Math.abs(x-(field?.path?.(z)??0))<3||
       (field?.bank?.(x,z)??2)<1||onPath(x,z)||doc.entities.some(e=>Math.hypot(x-e.x,z-e.z)<2.2)||
       Math.hypot(x-(doc.playerSpawn?.x??0),z-(doc.playerSpawn?.z??7))<2)continue
    const kind=asset==='mixed'?(random()<.65?species[Math.floor(random()*species.length)]:['shrub_02','rock_07','grass_bermuda_01'][i%3]):asset
    if(!Object.hasOwn(vegetationCatalogue,kind))throw Error('Espécie desconhecida.')
    let id=1
    while(ids.has(id))id++
    ids.add(id)
    const tree=!!vegetationCatalogue[kind].procedural
    doc.entities.push({id,kind:'vegetation',asset:kind,x,y:0,z,scale:tree?.95+random()*.65:.75+random()*.55,yaw:random()*360,solid:tree,...tree?{trunk:.22}:{}})
  }
  if(start===doc.entities.length)throw Error('Área ocupada, trilha ou margem. Escolha outra região.')
}
