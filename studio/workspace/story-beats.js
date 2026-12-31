import {$,lab} from './adapter.js'

export function beatEditor(root,api){
  const editor=document.createElement('dialog')
  editor.id='beat-editor'
  editor.setAttribute('aria-labelledby','beat-caption')
  editor.innerHTML=`<form>
    <div class="beat-head"><strong id="beat-caption"></strong><button type="button" id="beat-close" aria-label="Fechar">×</button></div>
    <div class="beat-meta"><small id="beat-scene"></small><button type="button" id="beat-locate">Enquadrar</button></div>
    <label>O que o jogador deve fazer?<input id="beat-title" required maxlength="80"></label>
    <label>Quem participa?<select id="beat-actor"></select></label>
    <label>Fala nesta etapa<textarea id="beat-line" rows="3" maxlength="180"></textarea></label>
    <div id="beat-point"><label>X<input type="number" step="any" id="beat-x"></label><label>Z<input type="number" step="any" id="beat-z"></label><label>Raio (m)<input type="number" min=".5" max="10" step="any" id="beat-radius"></label></div>
    <label>Quando acontece?<select id="beat-on"></select></label>
    <output id="beat-error" role="alert"></output>
    <div class="beat-foot"><button type="button" id="beat-up" aria-label="Antecipar etapa">↑</button><button type="button" id="beat-down" aria-label="Adiar etapa">↓</button><button type="button" id="beat-remove">Excluir</button><button id="beat-save" type="submit">Aplicar</button></div>
  </form>`
  root.append(editor)
  const get=id=>$('beat-'+id)
  get('close').onclick=()=>editor.close()
  editor.addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopPropagation();e.preventDefault();editor.close()}})
  function open({kind,actor,at,beat,x,y}){
    if(!api.state.canEdit)return
    const ch=api.command('outline').find(c=>c.active),m=ch?.mission
    if(!m)return
    const revision=api.state.revision
    const people=api.objects().filter(o=>o.character&&(kind!=='fight'||o.role==='enemy'))
    const index=m.beats?.findIndex(b=>b.id===beat?.id)??-1
    const existing=index>=0
    const id=beat?.id??'beat-'+crypto.randomUUID()
    get('caption').textContent=({visit:'Ponto de passagem',say:'Fala em cena',fight:'Combate'})[kind]
    get('scene').textContent=ch.title+' · Etapa '+(existing?index+1:(m.beats?.length??0)+1)+' antes da saída'
    get('locate').hidden=!existing
    get('locate').onclick=()=>{
      editor.close()
      if(!$('ws-map').hidden)$('map-back').click()
      api.command('locateBeat',id)
    }
    get('error').textContent=''
    get('actor').replaceChildren(...people.map(a=>new Option(a.name,a.id)))
    get('actor').value=String(beat?.actor??actor??people[0]?.id)
    get('actor').parentElement.hidden=kind==='visit'
    get('line').parentElement.hidden=kind!=='say'
    get('point').hidden=kind!=='visit'
    for(const field of ['x','z','radius']){
      const el=get(field);el.disabled=kind!=='visit'
      el.value=beat?.[field]??at?.[field]??1.5
    }
    const speaker=()=>people.find(a=>a.id===get('actor').value)
    get('title').value=beat?.title??(kind==='visit'?'Chegue ao ponto marcado':(kind==='say'?'Ouça ':'Vença ')+(speaker()?.name??''))
    get('line').value=beat?.line??speaker()?.line??''
    get('line').required=kind==='say'
    get('on').replaceChildren(new Option(m.reply?'Nas duas respostas':'Após o objetivo','both'))
    if(m.reply)for(const key of ['first','second'])get('on').add(new Option('Só em “'+m.reply[key]+'”',key))
    get('on').value=beat?.on??'both'
    get('on').parentElement.hidden=!m.reply
    for(const cmd of ['up','down','remove']){
      get(cmd).hidden=!existing
      get(cmd).onclick=()=>submit(cmd)
    }
    get('up').disabled=index<=0;get('down').disabled=index===(m.beats?.length??0)-1
    get('save').textContent=existing?'Aplicar':'Incluir na cena'
    function submit(op){
      try{
        const value={id,kind,title:get('title').value.trim(),on:get('on').value}
        if(kind==='visit')for(const key of ['x','z','radius'])value[key]=get(key).valueAsNumber
        else value.actor=Number(get('actor').value)
        if(kind==='say')value.line=get('line').value.trim()
        if(!api.command('reviseBeat',revision,ch.id,op,value))throw Error('Conclua a edição em curso.')
        editor.close()
      }catch(err){get('error').textContent=err.message}
    }
    editor.querySelector('form').onsubmit=e=>{e.preventDefault();submit('save')}
    editor.showModal()
    editor.style.left=Math.max(10,Math.min(x??(innerWidth-editor.offsetWidth)/2,innerWidth-editor.offsetWidth-10))+'px'
    editor.style.top=Math.max(10,Math.min((y??innerHeight/2)-editor.offsetHeight/2,innerHeight-editor.offsetHeight-10))+'px'
    get('title').select()
  }
  lab('canvas').parentNode.addEventListener('click',e=>{
    const id=e.target.closest('[data-beat-pin]')?.dataset.beatPin
    if(!id)return
    const beat=api.command('outline').find(c=>c.active)?.mission?.beats?.find(b=>b.id===id)
    if(beat)open({kind:beat.kind,beat,x:e.clientX,y:e.clientY})
  })
  return open
}
