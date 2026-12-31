import {authoredRegionLighting} from '../games/divina-comedia/src/regional-lighting.js'
// Source adapter for an authored quest campaign. Only this build step reads
// the reference content. The player takes its complete input from the JSON.
import * as source from '../games/divina-comedia/src/adventure-content.js'
import {gameSpec} from '../games/divina-comedia/game.js'
import {layout} from '../games/divina-comedia/src/mundo.js'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
export function importScore(){
 const {production,...definitions}=source
 const spec=structuredClone(gameSpec)
 const score=structuredClone({
   type:'travessia.adventure',version:1,title:'Divina Comédia',menu:{subtitle:'O nome que voltou',play:'Campanha'},
   hud:{objective:true,vitals:true,direction:true,gifts:true,reticle:true,interaction:true,labels:true,
     life:'#b44744',mana:'#62bcea',energy:'#ecc77c',customColors:false},
   ending:'seu nome voltou inteiro.',spec,...definitions,
   presentation:{vol:.78,music:.55,sensitivity:1,third:false,voices:true,hints:true},
   mix:Object.fromEntries(['slash','clash','dash','hit','cast','ice','roar','hurt','gate','step','burst','bell'].map(id=>[id,1])),
   assets:['capa.webp','tema.mp3','eco.mp3','estrelas.mp3','virgilio.mp3','beatriz.mp3','efeitos.mp3'].map((file,index)=>({
     id:['cover','theme','combat','sky','voice-a','voice-b','effects'][index],file,
     sha256:createHash('sha256').update(readFileSync('games/divina-comedia/assets/'+file)).digest('hex')
   })),spoken:[]
 })
 // The biome field is read from spec.variants; no second copy of its knobs.
 for(const [i,c] of score.regions.entries()){
   const seed=spec.world.seed+i,g=layout(i,seed)
   const {fog,sunlight,rim}=authoredRegionLighting(i,{campaign:true})
   const lock=({x,z})=>({fixed:false,x,z})
   Object.assign(c,{seed,weather:'auto',greeting:'',ordered:!!c.ordered,props:[],brushes:[],cues:[],
     lighting:{fog:fog.density,sun:sunlight.intensity,ambient:sunlight.ambient,rim:rim.intensity},
     anchored:c.spawns.map(()=>false),
     guideAt:{x:-1.45,z:39.8},landmarks:g.items.map(lock),star:lock(g.star),music:i>=4?2:0,
     shots:c.scene.map((_,k)=>({mode:'auto',target:k?'guide':'first',distance:6,height:3.8,angle:0,arc:1.3,fov:k?44:68})),
     perception:Object.fromEntries([...Object.keys(score.guardians),...Object.keys(score.profile)].map(n=>{
       const boss=(score.guardians[n]?.stats??score.profile[n])[0]>200
       return [n,{range:boss?18:12,memory:boss?8:4}]
     }))})
 }
 return score
}
