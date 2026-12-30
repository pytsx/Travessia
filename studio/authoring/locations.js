import {environmentDefaults} from '../environment.js'
import {makeWorld} from '../world.js'
import {landscape} from './landscape.js'

// Editable starting points. The records expand into ordinary scene objects,
// architecture elements and a segmented landscape. No baked game payload.
const locations={
  shore:['Margem com neblina',7,'fog','rocky',6,1],
  storm:['Ruínas sob chuva',16,'rain','rocky',4,2],
  stone:['Galeria de pedra',8,'clear','rocky',2,3],
  court:['Pátio de colunas',17,'clear','forest',5,0],
  garden:['Jardim de carvalhos',10,'clear','forest',16,1],
  dusk:['Terraço ao entardecer',18,'clear','rocky',3,2],
  dawn:['Arcos ao amanhecer',6.8,'clear','forest',7,3]
}
export const locationsList=[...Object.entries(locations).map(([key,[label]])=>({key,label})),{key:'river-valley',label:'Vale com rio e ponte'}]
export function populateLocation(world,id){
  if(id==='river-valley'){
    // A new independent physical owner, not another margin of an existing
    // bridge. Use the same landscape authoring path as the real editor.
    // This template is only applied to the fresh chapter on append.
    landscape(world,'river',{width:6,biome:'dark-forest',amplitude:6})
    const {field}=makeWorld(world)
    world.playerSpawn={version:1,x:0,z:field.crossing+10,yaw:0}
    return
  }
  if(!Object.hasOwn(locations,id))throw Error('Escolha um ambiente conhecido.')
  const [,hour,weather,surface,count,arches]=locations[id]
  world.environment={...environmentDefaults,mode:'outdoor',hour,weather,surface,surfaceFinish:'mapped'}
  world.relief='hills';world.amplitude=.8
  world.sceneSegments={version:1,axis:'z',cuts:[0],ahead:6,behind:6}
  const {field}=makeWorld(world)
  const elements=[]
  const part=(kind,x,z,size)=>elements.push({kind,id:'part-'+(elements.length+1),at:[x,field.height(x,z)-.12,z],size,turn:0})
  for(let i=0;i<arches;i++)part('arch',0,-4-i*6,[5.2,4.3,.8])
  for(let i=0;i<(id==='court'?7:4);i++)for(const x of [-4,4])part('column',x,4-3.2*i,[.62,2+((i+world.seed)%4)*.62,.62])
  world.building={recipe:{version:1,seed:world.seed,elements},materials:{}}
  landscape(world,'grove',{radius:16,count,asset:surface==='forest'?'mixed':'rock_07'})
}

// Campaign-wide finishing is opt-in and only fills unassigned surfaces.
// Reuse a recipe if and only if it is identical to the catalogue entry.
import {materialAsset,materialDraftKey} from '../material-library.js'
import {saveRecipe} from './library.js'
export function finishLocation(world,finish,light,exitLightId='exit-light'){
  const b=world.building
  if(b&&finish){
    if(!['stone','porcelain','local'].includes(finish))throw Error('Escolha um acabamento da lista.')
    const key=finish==='porcelain'?'glazed-porcelain':finish==='stone'?'weathered-rock':
      world.environment?.hour<7?'glazed-porcelain':world.environment?.surface==='rocky'?'fractured-scree':'weathered-rock'
    for(const slot of ['stone','wall']){
      if(b.materials[slot])continue
      const entry=materialAsset(finish==='local'&&slot==='wall'&&world.environment?.hour>=17?'polished-brass':key)
      const name=materialDraftKey(world,entry)
      saveRecipe(world,'surface',name,entry.recipe)
      b.materials[slot]=name
    }
  }
  if(light&&world.mission){
    const {x,z}=world.mission
    const {lights}=world.localLights??={version:1,lights:[]}
    if(!lights.some(l=>l.id===exitLightId))
      lights.push({id:exitLightId,kind:'point',color:0xffc67c,intensity:8,range:5,position:{x,y:1.5,z}})
  }
}
