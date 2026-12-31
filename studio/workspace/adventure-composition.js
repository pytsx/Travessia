// Compose a new score from an authored outline and reusable content records.
// There is no fallback chapter, objective or title, and a project name never
// selects a profile. The source scene history is retained in its own tab.
import {safe} from './adventure-cues.js'
export const conditions=[
 ['use','Interagir'],['gift','Usar um dom'],['freeze-use','Congelar e interagir'],['freeze-strike','Congelar e golpear'],
 ['mana','Oferecer mana'],['energy','Oferecer energia'],['defend','Defender parado'],['aim','Mirar sem atacar'],
 ['ward','Defender ou usar Véu'],['jump','Saltar'],['dash','Esquivar'],['focus','Sustentar mira'],['ride','Passar a bordo']
]
export function composeAdventure(catalog,profiles,outline,input){
 const {title,subtitle,ending,rows}=input
 if(!title||rows.length!==catalog.chapterIds.length||outline.length!==rows.length)
   throw Error('Confira a quantidade de cenas do perfil.')
 const {regions,decisions,connectionSpecs,stars,spec,menu,spoken,...library}=catalog
 const score=structuredClone({...library,title,menu:{play:menu.play,subtitle},ending,spoken:[],
   spec:{...spec,variants:[]},regions:[],decisions:{},stars:[],connectionSpecs:[]})
 for(const [i,row] of rows.entries()){
   const scene=outline[i],geography=regions[i],cast=regions[row.encounter],text=regions[row.voices],location=regions[row.sky]
   if(!scene.mission?.title||!scene.title||!text||!cast||!location||!profiles[row.pattern])throw Error('Complete a cena '+(i+1))
   const requirements=profiles[row.pattern]
   if(requirements.length!==geography.items.length)throw Error('Quantidade de marcas incompatível')
   const spawns=cast.spawns.map(([type,x,z])=>[type===cast.boss?geography.boss:type,x,z])
   score.spec.variants.push({...spec.variants[i],hour:spec.variants[row.sky].hour})
   score.stars.push(stars[row.star])
   if(decisions[i])score.decisions[i]=decisions[row.choice]
   score.regions.push({
     name:scene.title,objective:scene.mission.title,action:row.action,exit:row.exit,
     seed:row.seed,guide:row.guide,guideAt:geography.guideAt,
     sky:location.sky,weather:row.weather,lighting:location.lighting,
     lore:text.lore,cantica:text.cantica,verse:text.verse,scene:text.scene,shots:text.shots,music:row.music,
     items:geography.items,landmarks:geography.landmarks,star:geography.star,ordered:row.ordered,
     ...(geography.guardPatrol?{guardPatrol:geography.guardPatrol}:{}),
     ...(geography.prompts?{prompts:geography.prompts}:{}),
     ...(geography.stranger?{stranger:geography.stranger}:{}),
     ...(geography.talk!=null?{talk:geography.talk}:{}),
     boss:geography.boss,threats:regions[row.wave].threats,spawns,anchored:spawns.map(()=>false),
     perception:cast.perception,requirements,greeting:'',props:[],brushes:[],cues:[]
   })
   if(i>0)score.connectionSpecs.push([...connectionSpecs[i-1].slice(0,3),...connectionSpecs[row.bridge].slice(3)])
 }
 return structuredClone(score)
}
export function composition(root,api,catalog,profiles,codec,open){
 const form=document.createElement('dialog')
 form.id='adv-compose';root.append(form)
 const link=document.createElement('button')
 link.id='adv-create';link.textContent='Criar aventura a partir das cenas'
 document.getElementById('adv-example').before(link)
 const n=catalog.regions.length
 const labels=items=>items.map((c,j)=>[j,c])
 const option=([k,title])=>'<option value="'+safe(k)+'">'+safe(title)+'</option>'
 function select(name,label,items,value=''){
   return '<label>'+label+'<select required name="'+name+'"><option value="">Escolher…</option>'+
     items.map(([k,t])=>option([k,t]).replace('value=',k===value?'selected value=':'value=')).join('')+'</select></label>'
 }
 const field=(name,label,value='',numbers='')=>'<label>'+label+'<input required name="'+name+'" value="'+safe(value)+'" '+numbers+'></label>'
 const templates=catalog.regions
 let stamp,outline
 link.onclick=()=>{
   if(!api.state.canEdit||root.hasAttribute('data-adventure'))return
   if(stamp===api.state.revision&&form.querySelector('form')){form.showModal();return}
   outline=api.command('outline');stamp=api.state.revision
   const title=api.command('sceneInfo').title
   const intro='<header><b>Compor aventura · '+n+' regiões</b><button type="button" autofocus>Voltar à cena</button></header>'
   form.innerHTML=intro+'<p>Crie uma campanha linear com '+n+' cenas e defina os objetivos. O perfil de travessia usa terrenos, guardiões e pontos de passagem fixos.</p>'
   const ready=outline.length===n&&outline.every(c=>c.mission&&!c.links)
   if(ready){
     form.innerHTML=intro+'<p>Novo documento a partir dos nomes e objetivos. As posições, construções e regras do projeto de origem ficam nele. Cada região recebe sua própria composição.</p>'+
       '<form><section>'+field('subtitle','Subtítulo')+field('ending','Última frase',outline.at(-1).mission.ending??'')+'</section>'+
       outline.map((scene,i)=>{
         const base=templates[i],allowed=profiles.flatMap((v,j)=>v.length===base.items.length&&!v.some(r=>r.kind==='ride'||r.escort)||j===i?
           [[j,v.map(r=>conditions.find(c=>c[0]===r.kind)[1]).filter((s,j,a)=>a.indexOf(s)===j).join(' + ')]]:[])
         return '<article><strong>'+safe(scene.title)+' · '+safe(scene.mission.title)+'</strong><small>'+safe(catalog.spec.variants[i].biome)+' · '+safe(base.boss)+' · '+base.items.length+' marcas</small><section>'+
         field('action','Interação')+field('exit','Saída')+field('seed','Semente',catalog.spec.world.seed+i,'type="number" min="0" max="4294967295"')+
         select('pattern','Condições nos pontos',allowed)+select('ordered','Ordem',[[0,'Livre'],[1,'Em sequência']],0)+
         select('guide','Guia',labels(catalog.names.slice(0,6)))+
         select('encounter','Encontro',labels(templates.map(c=>c.spawns.map(a=>a[0]===c.boss?'Guardião':a[0]).join(' · '))))+
         select('wave','Reforços',labels(templates.map(c=>c.threats.join(' · '))))+
         select('voices','Tomadas e narração',labels(templates.map(c=>catalog.recordings[c.scene[0]][3].slice(0,66))))+
         select('sky','Luz e horário',labels(templates.map((c,k)=>catalog.spec.variants[k].hour+' h · '+c.name)))+
         select('weather','Tempo',[['auto','Regional'],['rain','Chuva'],['fog','Névoa'],['clear','Aberto'],['storm','Tempestade']],'auto')+
         select('music','Trilha',labels(['Caminho','Confronto','Estrelas']),0)+select('star','Estrela',labels(catalog.stars.map(s=>s[2])))+
         (catalog.decisions[i]?select('choice','Decisão',Object.entries(catalog.decisions).map(([k,v])=>[k,v[0]])):'')+
         (i?select('bridge','Vigias da ponte anterior',labels(catalog.connectionSpecs.map(c=>c.slice(3).join(' · ')))):'')+'</section></article>'
       }).join('')+'<footer><output role="alert"></output><button id="adv-build">Criar e dirigir no mundo</button></footer></form>'
     form.querySelector('form').onsubmit=e=>{
       e.preventDefault()
       try{
         if(api.state.revision!==stamp)throw Error('Abra novamente para trazer as alterações da campanha.')
         const fd=new FormData(e.target)
         const rows=[...form.querySelectorAll('article')].map(a=>Object.fromEntries([...a.querySelectorAll('[name]')].map(el=>[
           el.name,el.name==='ordered'?!!+el.value:['action','exit','weather'].includes(el.name)?el.value.trim():+el.value])))
         const score=composeAdventure(catalog,profiles,outline,{title,subtitle:fd.get('subtitle'),ending:fd.get('ending'),rows})
         codec.validate(score);form.close();open(score,true)
       }catch(err){form.querySelector('output').textContent=err.message}
     }
   }
   form.querySelector('header button').onclick=()=>form.close();form.showModal()
 }
}
