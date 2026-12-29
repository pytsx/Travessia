import { actors } from '@travessia/engine/humans'
import { compileHandSequence, handChannels, handJointLimits, handSequenceRegistry } from '@travessia/engine/hand-poses'
import { presentationControls } from '@travessia/engine/presentation-controls'
import { handStage } from './hand-stage.js'
import { history } from './history.js'
import { markup } from './hand-view.js'
import { style } from './hand-style.js'
import { round, timeline } from './hand-timeline.js'
import { codec, digits, label, example, addClip, clipTitle, full, channels, catalogFor, groups, nextId } from './hand-document.js'

const storageKey='travessia.hand-sequence.v1'
const fields=['hand','priority','start','duration','speed','intensity','fadeIn','fadeOut','curve']
const normalize=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
const jointTitle=ch=>ch==='wrist'?'Punho':digits[ch.split('-')[0]]+' · '+ch.at(-1)
const key=doc=>doc.id+'@'+doc.revision
function button(parent,text,click) {
  const el=document.createElement('button')
  el.textContent=text
  el.onclick=click
  parent.append(el)
  return el
}
function readLibrary(){
  const store=handSequenceRegistry()
  store.register(example)
  const saved=JSON.parse(localStorage.getItem(storageKey)??'[]')
  for(const doc of saved) store.register(doc)
  return store
}
export async function handEditor(panel){
  panel.innerHTML='<style>'+style+'</style>'+markup
  const ui=Object.fromEntries([...panel.querySelectorAll('[id]')].map(el=>[el.id.slice(5),el]))
  let edits=history(example,codec)
  const dock=panel.animationDock, drafts=new Map()
  let tabId,baseline,root=panel
  if(dock)root=dock.mount(panel)
  const data=await actors()
  let stage, model, plan, frame, drawHead, world, first, anchor, doc, store
  let savedSelection, selected='indicadores', reference=false, marker, joints, message=''
  const transport=presentationControls(ui.transport,{
    prefix:'hand',
    render(state) {
      frame=state
      drawHead?.(state.progress)
      draw()
      if(state.cancelled) status('Cancelado')
    },
    onMarker({id}){status('Marco · '+id)},
  })
  const current=()=>doc.clips.find(c=>c.id===selected)
  const time=()=>transport.elapsed*doc.speed
  function status(text,error=false) {
    ui.status.toggleAttribute('data-error',error)
    ui.status.textContent=text
  }
  function draw(){
    if(!stage || panel.hidden || !frame) return
    stage.render(()=>{
      world?.sample(frame.elapsed,{cancelAt:frame.cancelAt})
      first?.sample(frame.elapsed,{cancelAt:frame.cancelAt})
    },{detail:ui.detail.checked,angle:Number(ui.angle.value),lookDown:true})
  }
  function seek(t) {
    transport.seek(t/doc.speed)
    status(reference?'Referência A':current()?clipTitle(current()):'Edição')
  }
  function refresh(at=time()){
    if(panel.hidden)return
    doc=reference?anchor:edits.document
    if(!stage||model!==doc.model){
      stage?.dispose()
      model=doc.model
      stage=handStage(ui.screen,{body:data[model],clips:data.clips})
    }
    plan=doc.clips.length?compileHandSequence(doc):null
    world=plan?.bind(stage.world,data.clips)
    first=plan?.bind(stage.first,data.clips)
    if(!current())selected=doc.clips.at(-1)?.id
    for(const k of ['model','id','revision'])ui[k].value=doc[k]
    ui.rate.value=doc.speed
    ui.release.value=doc.cancel.release
    ui.undo.disabled=!edits.canUndo||reference
    ui.redo.disabled=!edits.canRedo||reference
    ui.compare.disabled=!anchor
    ui.compare.setAttribute('aria-pressed',String(reference))
    ui.compare.textContent=reference?'Voltar a B':'A / B'
    for(const k of ['id','revision','model','rate','release','pin','addpose','new','register','project','save','mark'])
      ui[k].disabled=reference||(!plan&&['pin','register','project','save','mark'].includes(k))
    ui.transport.inert=!plan
    ui.transport.style.opacity=plan?1:.4
    ui.summary.textContent=doc.clips.length+' clipes · '+doc.markers.length+' marcos'
    ui.warning.textContent=doc.clips.some(c=>c.gesture==='interlace')?
      'Entrelaçamento parcial · sem colisão física':'Prévia visual · sem colisão física'
    catalog()
    inspect()
    renderTimeline()
    transport.load(plan??{duration:1},plan?at/doc.speed:0)
    status(message||(reference?'Referência A':current()?clipTitle(current()):'Nova composição'))
    if(tabId)dock.change(tabId,{dirty:JSON.stringify(edits.document)!==baseline})
    message=''
  }
  function edit(command,at=time()){
    if(reference)return
    try {edits.edit(command)}
    catch(error) {
      refresh()
      status(error.message.includes('overlapping')?'Conflito de juntas. Altere a prioridade.':
        'Alteração inválida. Verifique os limites e as rampas.',true)
      return false
    }
    refresh(at)
    return true
  }
  function choose(clip){
    selected=clip.id
    inspect()
    renderTimeline()
    seek(clip.start+.7*clip.duration/clip.speed)
  }
  function update(id,field,value){
    selected=id
    edit(d=>{d.clips.find(c=>c.id===id)[field]=value})
  }
  function renderTimeline(){
    drawHead=timeline(ui.timeline,{doc,zoom:+ui.zoom.value,title:clipTitle,channels:c=>channels(doc,c),
      selected,select:choose,seek,readonly:reference,mark:openMarker,
      move:(clip,field,value)=>update(clip.id,field,value)})
    if(frame)drawHead(frame.progress)
  }
  function catalog(){
    const scroll=ui.list.scrollTop
    ui.list.replaceChildren()
    let count=0
    const term=normalize(ui.search.value)
    for(const [group,items] of Object.entries(groups(doc))){
      if(ui.category.value && ui.category.value!==group)continue
      const matches=items.filter(c=>normalize(clipTitle(c)+' '+(c.gesture??c.pose)).includes(term))
      if(!matches.length)continue
      const title=document.createElement('h3')
      title.textContent=group
      ui.list.append(title)
      for(const source of matches){
        count++
        const btn=button(ui.list,clipTitle(source),()=>{
          const at=round(time())
          edit(d=>{selected=addClip(d,source,at).id},at+.95)
        })
        btn.disabled=reference
        btn.dataset.source=source.gesture??source.pose
        const side=document.createElement('small')
        side.textContent=source.gesture?.endsWith('-r')?'D':source.gesture?.endsWith('-l')?'E':'E + D'
        btn.append(side)
        btn.title='Inserir no cursor · '+btn.dataset.source
      }
    }
    ui.count.textContent=count+' gestos'
    if(!count)ui.list.textContent='Nenhum gesto encontrado.'
    ui.list.scrollTop=scroll
  }
  function inspect(){
    const clip=current()
    ui.help.hidden=!!clip
    ui.fields.hidden=!clip
    ui.fields.disabled=reference
    ui.remove.disabled=!clip||reference
    if(!clip)return
    ui.title.textContent=clipTitle(clip)
    for(const k of fields)ui[k].value=clip[k]
    ui.weight.value=Math.round(100*clip.intensity)+'%'
    const allowed=full(doc,clip),active=channels(doc,clip)
    ui.mask.replaceChildren()
    for(const [digit,name] of Object.entries({...digits,wrist:'punho'})){
      const members=allowed.filter(ch=>ch.split('-')[0]===digit)
      if(!members.length)continue
      const row=document.createElement('div')
      ui.mask.append(row)
      function toggle(keys,text){
        const on=keys.every(k=>active.includes(k))
        const value=on?active.filter(ch=>!keys.includes(ch)):[...new Set([...active,...keys])]
        const b=button(row,text,()=>update(clip.id,'mask',value))
        b.setAttribute('aria-pressed',String(on))
        b.setAttribute('aria-label',keys.length===1?jointTitle(keys[0]):name)
        b.disabled=!value.length
        b.dataset.mask=keys.length>1?digit:keys[0]
      }
      toggle(members,name)
      if(members.length>1) for(const ch of members)toggle([ch],ch.at(-1))
    }
  }
  for(const k of fields)ui[k].onchange=()=>update(selected,k,ui[k].type==='select-one'?ui[k].value:ui[k].valueAsNumber)
  ui.intensity.oninput=()=>{ui.weight.value=Math.round(100*ui.intensity.value)+'%'}
  ui.all.onclick=()=>edit(d=>{delete d.clips.find(c=>c.id===selected).mask})
  ui.remove.onclick=()=>edit(d=>{
    d.clips=d.clips.filter(c=>c.id!==selected)
    if(!d.clips.length)d.markers=[]
  })
  for(const k of ['id','model','revision'])ui[k].onchange=()=>edit(d=>{d[k]=k==='revision'?+ui[k].value:ui[k].value})
  ui.rate.onchange=()=>edit(d=>{d.speed=+ui.rate.value})
  ui.release.onchange=()=>edit(d=>{d.cancel.release=+ui.release.value})
  ui.angle.oninput=ui.detail.onchange=draw
  ui.zoom.oninput=renderTimeline
  ui.search.oninput=ui.category.onchange=()=>{ui.list.scrollTop=0;catalog()}
  ui.undo.onclick=()=>{edits.undo();refresh()}
  ui.redo.onclick=()=>{edits.redo();refresh()}
  ui.new.onclick=()=>edit(d=>Object.assign(d,{...example,model:d.model,id:'minha-sequencia',clips:[],markers:[],poses:{}}),0)
  ui.pin.onclick=()=>{anchor=doc;ui.compare.disabled=false;status('Referência A fixada')}
  ui.compare.onclick=()=>{
    if(reference)selected=savedSelection
    else savedSelection=selected
    reference=!reference
    refresh()
  }
  function openMarker(m) {
    transport.pause()
    marker=m
    ui.markerId.setCustomValidity('')
    ui.markerId.value=m?.id??nextId('marco',doc.markers)
    ui.at.value=m?.at??Math.min(plan.duration*doc.speed,round(time()))
    ui.at.max=plan.duration*doc.speed
    ui.delete.hidden=!m
    ui.markerDialog.showModal()
  }
  ui.mark.onclick=()=>openMarker()
  ui.close.onclick=()=>ui.markerDialog.close()
  ui.delete.onclick=()=>{
    edit(d=>{d.markers=d.markers.filter(m=>m.id!==marker.id)})
    ui.markerDialog.close()
  }
  ui.markerForm.onsubmit=e=>{
    e.preventDefault()
    const value={id:ui.markerId.value,at:ui.at.valueAsNumber}
    if(edit(d=>{
      if(marker) d.markers[d.markers.findIndex(m=>m.id===marker.id)]=value
      else d.markers.push(value)
    },value.at))ui.markerDialog.close()
    else {ui.markerId.setCustomValidity('Confira o identificador e a posição.');ui.markerId.reportValidity()}
  }
  ui.markerId.oninput=ui.at.oninput=()=>ui.markerId.setCustomValidity('')
  const axes={flex:'Flexão',roll:'Rotação',spread:'Abertura'}
  for(const ch of handChannels.digits)ui.joint.add(new Option(jointTitle(ch),ch))
  function adjustment(){
    ui.adjust.replaceChildren()
    const joint=ui.joint.value
    for(const [axis,max] of Object.entries(handJointLimits(joint))){
      const row=document.createElement('label'),input=document.createElement('input')
      const output=document.createElement('output')
      input.type='range'
      input.min=-max
      input.max=max
      input.step=.005
      input.value=joints[joint]?.[axis]??0
      output.value=(+input.value).toFixed(3)
      input.disabled=!max
      input.id='hand-'+axis
      input.oninput=()=>{
        const values=joints[joint]??={}
        values[axis]=input.valueAsNumber
        output.value=values[axis].toFixed(3)
        ui.poseId.setCustomValidity('')
      }
      row.append(axes[axis],input,output)
      ui.adjust.append(row)
    }
  }
  ui.addpose.onclick=()=>{
    transport.pause()
    joints={}
    ui.poseId.setCustomValidity('')
    ui.poseId.value=nextId('pose',Object.keys(doc.poses).map(id=>({id})))
    ui.base.replaceChildren()
    for(const key of Object.keys(catalogFor(doc).poses))
      ui.base.add(new Option(({flat:'Plana',tip:'Ponta',woven:'Trama',lifted:'Elevada',grip:'Preensão'})[key]??label(key),key))
    ui.joint.value='index-1'
    adjustment()
    ui.poseDialog.showModal()
  }
  ui.poseId.oninput=ui.base.onchange=()=>ui.poseId.setCustomValidity('')
  ui.joint.onchange=adjustment
  ui.back.onclick=()=>ui.poseDialog.close()
  ui.poseForm.onsubmit=e=>{
    e.preventDefault()
    const id=ui.poseId.value
    if(Object.hasOwn(doc.poses,id)||!edit(d=>{d.poses[id]={base:ui.base.value,joints}})){
      ui.poseId.setCustomValidity('Verifique o nome e os limites das articulações.')
      ui.poseId.reportValidity()
      return
    }
    ui.poseDialog.close()
    ui.category.value='Minhas poses'
    ui.search.value=''
    catalog()
  }
  function libraryList(){
    ui.library.replaceChildren(new Option('Composições…',''))
    for(const item of store.list())ui.library.add(new Option(item.id+' · v'+item.revision,key(item)))
  }
  try{store=readLibrary()}catch{store=handSequenceRegistry();store.register(example)}
  libraryList()
  ui.register.onclick=()=>{
    try {
      const updated=readLibrary()
      updated.register(doc)
      localStorage.setItem(storageKey,JSON.stringify(updated.list().slice(1)))
      store=updated
      libraryList()
      status('Registrada · '+key(doc))
    } catch {
      status(store.get(doc.id,doc.revision)?'Versão existente. Aumente a revisão.':'Registro indisponível. Salve o JSON.',true)
    }
  }
  function open(value){
    const loaded=codec.load(value)
    reference=false
    selected=loaded.clips[0].id
    edit(d=>Object.assign(d,loaded),0)
  }
  ui.library.onchange=()=>{
    const chosen=store.list().find(s=>key(s)===ui.library.value)
    ui.library.value=''
    if(chosen)open(chosen)
  }
  ui.return.onclick=()=>document.getElementById('lab-panel').workspaceRoutes.scene()
  ui.project.onclick=()=>{
    try{
      const port=document.getElementById('lab-panel').handProject
      port.save(ui.key.value,codec.load(doc))
      baseline=JSON.stringify(edits.document)
      if(tabId)dock.change(tabId,{title:ui.key.value,key:ui.key.value,dirty:false})
      status('Salva no projeto · '+ui.key.value)
    }catch(error){status(error.message,true)}
  }
  ui.save.onclick=()=>{
    const a=document.createElement('a')
    a.href=URL.createObjectURL(new Blob([JSON.stringify(doc,null,2)+'\n'],{type:'application/json'}))
    a.download=doc.id+'-v'+doc.revision+'.json'
    a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),1000)
  }
  ui.open.onclick=()=>ui.file.click()
  ui.file.onchange=async()=>{
    const [file]=ui.file.files
    ui.file.value=''
    if(!file)return
    try {
      if(file.size>256*1024)throw RangeError()
      const value=JSON.parse(await file.text())
      if(!panel.hidden) open(value)
    }catch{status('Arquivo incompatível. A edição foi preservada.',true)}
  }
  root.addEventListener('keydown',e=>{
    if(panel.hidden||root.querySelector('dialog[open]'))return
    if(e.key==='Escape')transport.cancel()
    if(e.target.matches('input,select'))return
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){
      e.preventDefault()
      ;(e.shiftKey?ui.redo:ui.undo).click()
    }
    if(e.key==='Delete')ui.remove.click()
  })
  window.addEventListener('resize',draw)
  function retain(){
    if(tabId)drafts.set(tabId,{edits,selected,anchor,reference,savedSelection,baseline,at:doc?time():0,key:ui.key.value})
  }
  dock?.closed('hands',id=>{drafts.delete(id);if(tabId===id){tabId=undefined;baseline=undefined}})
  return (visible,item,nextId)=>{
    if(visible){
      const connected=!!document.getElementById('lab-panel').handProject
      ui.project.hidden=ui.destination.hidden=!connected
      if(nextId&&tabId!==nextId){
        retain();transport.stop();tabId=nextId
        const draft=drafts.get(tabId)
        if(draft){({edits,selected,anchor,reference,savedSelection,baseline}=draft);ui.key.value=draft.key;refresh(draft.at)}
        else {edits=history(item?.data??example,codec);selected=edits.document.clips[0]?.id;reference=false;anchor=undefined;savedSelection=undefined;
          ui.key.value=item?.key??'gesto';baseline=JSON.stringify(edits.document);refresh(item?0:5.38)}
      }else{
        refresh(doc?time():5.38)
        if(item&&!nextId){ui.key.value=item.key;open(item.data)}
      }
    }else {retain();transport.stop();stage?.dispose();stage=null}
  }
}
