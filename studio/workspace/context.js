import {$,lab} from './adapter.js'
import {matches} from './model.js'
import {icon} from './icons.js'

// Reveal the *existing* control. No shadow forms, cloned ids or draft changes.
export function revealControl(ui,field){
  ui.select(field.closest('#ws-world-page')?'world':'inspector')
  for(let el=field;el;el=el.parentElement)if(el.tagName==='DETAILS')el.open=true
  field.scrollIntoView({block:'center'})
  field.focus({preventScroll:true})
  field.animate?.([{outline:'2px solid #f6bc77'},{outline:'2px solid transparent'}],1000)
}

export function context(root,api,ui,back,showStory) {
  const find=document.createElement('div')
  find.id='ws-properties'
  find.innerHTML='<div class="ws-search">'+icon('search')+'<input type="search" id="ws-property" placeholder="Buscar propriedade" aria-label="Buscar propriedade em toda a cena"></div><div id="ws-hits" hidden></div>'
  $('ws-scroll').before(find)
  const search=$('ws-property'),hits=$('ws-hits')
  const close=()=>{hits.hidden=true;search.value=''}
  function lookup(){
    hits.replaceChildren()
    if(!search.value.trim()){close();return}
    const controls=root.querySelectorAll('#ws-inspector-page :is(input,select,button,summary),#ws-world-page :is(input,select,button,summary)')
    const results=[]
    for(const el of controls){
      const story=el.closest('#lab-story')
      if(el.hidden||el.type==='file'||el.closest(story?'#lab-story [hidden]':'#ws-inspector-page [hidden],#ws-world-page [hidden]'))continue
      const caption=el.closest('label')??el
      const name=caption.getAttribute('aria-label')||[...caption.childNodes].filter(n=>n.nodeType===3||n.nodeName==='SPAN').map(n=>n.textContent.trim()).join(' ').trim()||el.title
      const section=el.closest('details')?.querySelector('summary')?.textContent.trim()
      const group=story?'Campanha':el.closest('#ws-world-page')?'Mundo':'Inspetor'
      if(!name||!matches(search.value,name,section??'',group))continue
      results.push({el,name,where:section&&section!==name?section:group,rank:matches(search.value,name)?0:1})
    }
    for(const {el,name,where} of results.sort((a,b)=>a.rank-b.rank).slice(0,24)){
      const b=document.createElement('button'),s=document.createElement('small')
      s.textContent=where;b.append(name,s)
      b.onclick=()=>{close();if(el.closest('#lab-story'))showStory();else back();revealControl(ui,el)}
      hits.append(b)
    }
    if(!hits.childElementCount)hits.textContent='Sem resultados para a seleção atual.'
    hits.hidden=false
  }
  search.oninput=lookup
  find.onkeydown=e=>{
    const buttons=[search,...hits.querySelectorAll('button')],i=buttons.indexOf(e.target)
    if(e.key==='Enter'&&i===0){e.preventDefault();buttons[1]?.click()}
    if(e.key==='Escape'){close();lab('canvas').focus()}
    if(['ArrowDown','ArrowUp'].includes(e.key)){
      e.preventDefault();buttons[i+(e.key==='ArrowDown'?1:-1)]?.focus()
    }
  }
  find.addEventListener('focusout',e=>{if(!find.contains(e.relatedTarget))close()})
  const quick=document.createElement('div')
  quick.id='ws-context'
  $('ws-pov').after(quick)
  const shortcuts={
    quest:['Missão','flag','story-quest'],next:['Conexão','path','story-location'],
    bridge:['Ponte','path','story-sign'],publish:['Publicação','open','story-subtitle'],
    player:['Jogador','actor','lab-mannequin'],spell:['Feitiço','fx','cast-spell'],
    light:['Clima','world','lab-env-mode'],spawn:['Entrada','target','lab-spawn-z'],
    material:['Material','blocks','recipe-surface'],behavior:['Comportamento','actor','recipe-behavior'],
    patrol:['Patrulha','path','lab-npc-patrol'],build:['Construir','cube','recipe-structure'],
    bind:['Receitas','group','recipe-library'],ops:['Interações','flag','ops-panel']
  }
  function update(){
    const entity=api.objects().find(e=>e.id===api.selected)
    root.dataset.kind=entity?.kind??'scene'
    const campaign=!lab('story').hidden&&!$('story-edit').hidden
    const link=$('story-course').hidden?($('story-location').parentElement.hidden?[]:['next']):['bridge']
    const keys=campaign?['quest',...link,'publish']:!entity?['light','spawn','player','build','spell']:entity.kind==='actor'?['behavior','patrol']:
      entity.kind==='vegetation'?['bind']:['material','ops']
    quick.replaceChildren()
    for(const key of keys){
      const [name,glyph,id]=shortcuts[key],button=document.createElement('button')
      button.innerHTML=icon(glyph)+name;button.title=name
      button.onclick=()=>{
        if(!campaign)back()
        const target=key==='behavior'&&!$('cast-person').hidden?$('cast-response'):$(id)
        revealControl(ui,target.matches('details')?target.querySelector('summary'):target)
      }
      quick.append(button)
    }
    if(!hits.hidden)lookup()
  }
  $('story-location').addEventListener('change',update)
  update()
  api.subscribe((a,b)=>{if(a.selected!==b.selected||a.revision!==b.revision)update()})
  return update
}
