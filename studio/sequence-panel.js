import {sequenceKinds} from './sequence.js'
export function sequencePanel({edit,read}){
  const panel=document.createElement('div')
  panel.id='lab-sequence'
  panel.innerHTML=`
    <div class="ws-inline">
      <select id="seq-kind" aria-label="Tipo de faixa"></select>
      <input id="seq-label" aria-label="Texto ou nome" value="A chegada" maxlength="120">
      <label>Início (s)<input id="seq-at" type="number" min="0" step=".1" value="0"></label>
      <label>Duração (s)<input id="seq-duration" type="number" min=".1" step=".1" value="3"></label>
      <label>Força (%)<input id="seq-strength" type="number" min="0" max="100" value="40"></label>
      <select id="seq-link" aria-label="Vínculo do objeto"></select>
      <button id="seq-add">Adicionar</button><button id="seq-remove" hidden>Excluir</button><button id="seq-new" hidden>Nova</button>
    </div>
    <div id="seq-media" hidden>Arquivo autorizado, até 1 MB <input id="seq-file" type="file" accept="audio/*"></div>
    <output id="seq-error" role="alert"></output><div id="seq-lanes"></div>`
  const get=k=>panel.querySelector('#seq-'+k)
  for(const [id,name] of Object.entries(sequenceKinds))get('kind').add(new Option(name,id))
  let selected=-1,version
  const media=()=>['voice','music'].includes(get('kind').value)
  const form=()=>{
    get('strength').parentElement.hidden=!['light','camera'].includes(get('kind').value)
    get('media').hidden=!media()
    get('link').hidden=get('kind').value!=='binding'
    get('new').hidden=get('remove').hidden=selected<0
    get('add').textContent=selected<0?'Adicionar':'Aplicar'
  }
  get('kind').onchange=form
  get('new').onclick=()=>{selected=-1;get('file').value='';form()}
  function apply(fn){try{get('error').value='';edit(fn)}catch(e){get('error').value=e.message}}
  get('remove').onclick=()=>apply(d=>{
    d.sequence.cues.splice(selected,1)
    if(!d.sequence.cues.length)delete d.sequence
  })
  get('add').onclick=async()=>{
    const cue={kind:get('kind').value,at:get('at').valueAsNumber,duration:get('duration').valueAsNumber,label:get('label').value}
    if(['camera','light'].includes(cue.kind))cue.strength=get('strength').valueAsNumber
    if(cue.kind==='binding'&&get('link').value)Object.assign(cue,JSON.parse(get('link').value))
    if(media()){
      const file=get('file').files[0],initial=version
      if(file){
        if(file.size>1000000){get('error').value='Arquivo acima de 1 MB.';return}
        const reader=new FileReader()
        try{cue.data=await new Promise((resolve,reject)=>{reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(file)})}
        catch{get('error').value='Não foi possível ler o áudio.';return}
        if(initial!==version){get('error').value='A cena mudou. Escolha o arquivo de novo.';return}
      }else cue.data=read().sequence?.cues[selected]?.data
    }
    apply(d=>{
      const seq=d.sequence??={version:1,cues:[]}
      seq.cues[selected<0?seq.cues.length:selected]=cue
    })
  }
  function sync(doc,revision){
    if(version===revision)return
    version=revision;selected=-1;form();get('file').value=''
    const cues=doc.sequence?.cues??[],end=Math.max(5,...cues.map(c=>c.at+c.duration))
    const links=doc.studioRecipes?.links??[]
    get('link').replaceChildren(...links.filter(l=>Number.isInteger(l.target)&&
      ['hands','body','face','vfx'].includes(doc.studioRecipes.items.find(i=>i.key===l.key)?.kind))
      .map(({key,target})=>new Option(key+' · #'+target,JSON.stringify({key,target}))))
    const lanes=get('lanes');lanes.replaceChildren()
    for(const [i,c] of cues.entries()){
      const row=document.createElement('div'),title=document.createElement('span'),track=document.createElement('div'),bar=document.createElement('button')
      title.textContent=sequenceKinds[c.kind]
      bar.textContent=c.at+' s · '+c.label
      bar.title=c.label+' · '+c.at+'–'+(c.at+c.duration)+' s'
      bar.style.marginLeft=100*c.at/end+'%';bar.style.width=100*c.duration/end+'%'
      bar.onclick=()=>{
        selected=i
        for(const k of ['kind','at','duration','label','strength'])if(c[k]!==undefined)get(k).value=c[k]
        if(c.kind==='binding')get('link').value=JSON.stringify({key:c.key,target:c.target})
        get('file').value='';form()
      }
      track.append(bar);row.append(title,track);lanes.append(row)
    }
  }
  return {panel,sync}
}
