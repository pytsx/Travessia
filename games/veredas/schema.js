import { gameSpec } from './game.js'
import { recipes,ingredients } from './src/recipes.js'

const costs=Object.values(recipes).map(r=>r.label+' · '+ingredients(r)).join(' / ')
export const schema={
  game:gameSpec.id,name:'Veredas',x:30,z:30,markers:[],
  objective:'start',setting:{key:'seconds',label:'Crescimento ideal do trigo (s)',min:5,max:60},
  hint:'Edite a partida e os recursos adicionais. O tamanho indica unidades. '+costs,
  assets:{start:{name:'Partida',min:1,max:1,fixed:true,color:'#fbc862'},
    twig:{name:'Galhos',min:1,max:6,color:'#c68951'},
    stone:{name:'Pedras',min:1,max:6,color:'#cad1c8'},
    seed:{name:'Sementes',min:1,max:6,color:'#90dc73'}},
  initial(){
    return {version:1,game:gameSpec.id,title:'Veredas',terrain:{seed:gameSpec.world.seed,weather:'auto'},
      mission:{first:'home',seconds:9},entities:[{id:'home',kind:'start',...gameSpec.rules.start,size:1}]}
  },
  validate(d,check){
    check(d.entities.filter(e=>e.kind==='start').length===1,'Selecione uma única partida')
    check(d.entities.every(q=>Number.isInteger(q.size)),'Use unidades inteiras')
    check(d.entities.every((q,i)=>d.entities.slice(0,i).every(
      p=>Math.hypot(p.x-q.x,p.z-q.z)>.6)),'Afaste os recursos')
  }
}
