import {defaultProfile,writeProfile} from './authoring/moving-npc-panel.js'
import {bindRecipe,saveRecipe} from './authoring/library.js'
import {postureRecipe} from './authoring/behavior.js'
import {performanceDraft} from './authoring/performance.js'
import ember from './vfx/ember.json' with {type:'json'}

export const roles={guide:'Guia',enemy:'Inimigo',ally:'Aliado'}
export function characterPreset(doc,e,role,options={}){
  const {name=roles[role],line='',life=90,strike=8,range=8,memory=2,response=role==='enemy'?'push':'talk'}=options
  e.character={role,name,line,life,strike}
  const key='response-'+e.id
  const linked=doc.studioRecipes?.links.find(l=>l.target===e.id&&doc.studioRecipes.items.some(i=>i.kind==='behavior'&&i.key===l.key))
  if(linked&&linked.key!==key)throw Error('Este ator já usa um grafo próprio. Edite o comportamento pelo projeto.')
  if(linked&&doc.studioRecipes.links.some(l=>l.key===key&&l!==linked))
    throw Error('Comportamento compartilhado. Edite a receita no projeto.')
  const patrol=doc.npcPatrols?.actors.find(p=>p.actorId===e.id)
  if(response==='chase'){
    if(linked){
      doc.studioRecipes.links=doc.studioRecipes.links.filter(l=>l!==linked)
      doc.studioRecipes.items=doc.studioRecipes.items.filter(item=>item.key!==key)
    }
    writeProfile(doc,e.id,{...patrol??defaultProfile(e),chase:true,range,memory,halfAngle:patrol?.halfAngle??Math.PI})
    return
  }
  if(patrol)throw Error('Retire a patrulha antes de voltar a uma reação parada.')
  if(!linked&&doc.studioRecipes?.items.some(i=>i.key===key))throw Error('Nome de comportamento já usado. Renomeie a receita.')
  saveRecipe(doc,'behavior',key,postureRecipe({range,halfAngle:3.14,memory,hold:30,priority:5,rest:'idle',alert:response}))
  bindRecipe(doc,key,e.id)
}
// Retire only the automatic link created by this inspector. Other bindings
// keep their normal validation and cannot be silently orphaned by deletion.
export function releaseCharacter(doc,id){
  if(doc.mission?.opponent===id||['talk','defeat'].includes(doc.mission?.when)&&doc.mission.actor===id)
    throw Error('A missão depende deste personagem. Troque o personagem na Campanha antes de apagar.')
  if(doc.npcPatrols?.actors.some(p=>p.actorId===id))writeProfile(doc,id)
  const lib=doc.studioRecipes,key='response-'+id
  if(!lib?.links.some(l=>l.target===id&&l.key===key))return
  lib.links=lib.links.filter(l=>l.target!==id||l.key!==key)
  if(!lib.links.some(l=>l.key===key))lib.items=lib.items.filter(r=>r.key!==key)
}
export function configureSpell(doc,{name,damage,range,cost,cooldown},hands){
  let action=doc.studioRecipes?.performance
  if(!action){
    const unique=stem=>{let key=stem,n=1;while(doc.studioRecipes?.items.some(i=>i.key===key))key=stem+'-'+n++;return key}
    const gesture=unique('cast-hands'),effect=unique('cast-vfx')
    saveRecipe(doc,'hands',gesture,hands);saveRecipe(doc,'vfx',effect,ember)
    action=doc.studioRecipes.performance={...performanceDraft(),hands:gesture,vfx:effect,charge:12}
  }
  Object.assign(action,{cost,cooldown:Math.round(cooldown*60)})
  doc.spell={name,damage,range}
}
export function encounterPanel(edit,hands){
  const panel=document.createElement('div')
  panel.id='lab-encounter'
  const input=(label,id,value,type='number')=>'<label>'+label+'<input id="cast-'+id+'" type="'+type+'" value="'+value+'" step="any"></label>'
  panel.innerHTML=`
    <div class="studio-compose" id="cast-person">
      ${input('Nome','name','Guia','text')}
      <label>Papel<select id="cast-role"><option value="guide">Guia</option><option value="enemy">Inimigo</option><option value="ally">Aliado</option></select></label>
      <label>Ao ver o jogador<select id="cast-response"><option value="talk">Falar</option><option value="push">Empurrar</option><option value="interact">Interagir</option><option value="idle">Observar</option><option value="chase">Patrulhar e perseguir</option></select></label>
      ${input('Visão (m)','sight',8)}${input('Memória (s)','memory',2)}
      ${input('Vida','life',90)}${input('Ataque','strike',8)}
      ${input('Fala de encontro','line','','text')}
      <button id="cast-actor">Aplicar comportamento</button>
    </div>
    <div class="studio-compose" id="cast-player">
      <b>Feitiço do jogador · Q</b>
      ${input('Nome','spell','Brasa','text')}${input('Dano','damage',36)}
      ${input('Custo','cost',12)}${input('Recarga (s)','cooldown',.4)}${input('Alcance (m)','range',24)}
      <button id="cast-apply">Criar feitiço</button>
      <small>Segure Q para lançar. Edite o gesto e o efeito em Projeto.</small>
    </div><output role="alert" id="cast-error"></output>`
  // The same actor form can float beside the selected character.
  const controls=new Map(Array.from(panel.querySelectorAll('[id^="cast-"]'),el=>[el.id.slice(5),el]))
  const get=k=>controls.get(k),num=k=>get(k).valueAsNumber
  const safe=fn=>()=>{try{fn();get('error').value=''}catch(e){get('error').value=e.message}}
  get('actor').onclick=safe(()=>edit((doc,id)=>characterPreset(doc,doc.entities.find(e=>e.id===id),get('role').value,{
    name:get('name').value,line:get('line').value,life:num('life'),strike:num('strike'),response:get('response').value,range:num('sight'),memory:num('memory')})))
  get('apply').onclick=safe(()=>edit(doc=>configureSpell(doc,{name:get('spell').value,damage:num('damage'),range:num('range'),cost:num('cost'),cooldown:num('cooldown')},hands)))
  let previous
  return {panel,sync(e,doc,revision){
    const key=revision+'/'+e?.id
    if(previous===key)return
    previous=key
    get('error').value=''
    panel.hidden=!!e&&e.kind!=='actor'||!!doc.voxelTerrain
    get('player').hidden=!!e
    get('person').hidden=!e
    if(e?.kind==='actor'){
      const a=e.character,graph=doc.studioRecipes?.items.find(i=>i.key==='response-'+e.id)?.data
      const patrol=doc.npcPatrols?.actors.find(p=>p.actorId===e.id)
      const chase=get('response').querySelector('[value=chase]')
      chase.disabled=!!(doc.terrainProfile&&!(doc.terrainProfile.valley&&doc.riverCrossing)||doc.voxelTerrain||doc.water||doc.sceneSegments||doc.building||doc.boundaryTopology||doc.worldSize===256)
      chase.textContent=chase.disabled?'Perseguir · use o vale com ponte ou o plano de 64 m':'Patrulhar e perseguir'
      const values={role:a?.role??'guide',name:a?.name??'Guia',line:a?.line??'',life:a?.life??90,strike:a?.strike??8,
        response:graph?.states?.[1]?.action.capabilities?.[0]??'talk',sight:graph?.senses?.range??8,memory:graph?.senses?.memory??2}
      if(patrol?.chase)Object.assign(values,{response:'chase',sight:patrol.range,memory:patrol.memory})
      for(const [k,v] of Object.entries(values))get(k).value=v
    }else if(!e){
      const s=doc.spell,p=doc.studioRecipes?.performance
      const values={spell:s?.name??'Brasa',damage:s?.damage??36,range:s?.range??24,cost:p?.cost??12,cooldown:(p?.cooldown??24)/60}
      for(const [k,v] of Object.entries(values))get(k).value=v
      get('apply').textContent=s?'Atualizar feitiço':'Criar feitiço'
    }
  }}
}
