import {mountMotor} from './motor/panel.js'
import {npcInput} from './npc-input.js'
import {npcDocument} from './body-npc.js'
import {exportNpcPlayer} from './body-player.js'
import {npcFields,npcInspector,physicalFields,physicalSummary,physicalInspector,fitAnatomy} from './body-inspector.js'
import {actors} from '@travessia/engine/humans'
import {prepareCharacters} from '@travessia/engine/character-controller'
import {bodyCatalog} from '@travessia/engine/body-catalog'
import {facialRecipe,facialCatalog} from '@travessia/engine/facial'
import {Display} from '@travessia/engine/graphics'
import {presentationControls} from '@travessia/engine/presentation-controls'
import {history} from './history.js'
import {timeline,round} from './hand-timeline.js'
import {style} from './hand-style.js'
import {bodyStage,bindProfile} from './body-stage.js'
import {examples,previewRecipe} from './body-preview.js'
import {portrait} from './facial.js'
import {facialScore,faceScoreSampler} from './animation-score.js'
import {previewVoice} from './facial-speech.js'
const faceNames={neutral:'Neutro',blink:'Piscar',squint:'Semicerrar',raise:'Erguer sobrancelhas',doubt:'Dúvida',glanceLeft:'Olhar à esquerda',glanceRight:'Olhar à direita',smile:'Sorriso',sadness:'Tristeza',anger:'Raiva',fear:'Medo',surprise:'Surpresa',focus:'Concentração',fatigue:'Cansaço',pain:'Dor'}
const bodyNames={rest:'Repouso',crouch:'Cócoras',sit:'Sentar',seated:'Sentado',stand:'Levantar',kneel:'Ajoelhar',kneeling:'De joelhos','rise-knee':'Erguer-se',reach:'Alcançar',pickup:'Pegar',carry:'Carregar',brace:'Apoiar',push:'Empurrar',pull:'Puxar',release:'Soltar',wave:'Acenar',beckon:'Chamar',point:'Apontar',greet:'Cumprimentar',surprise:'Surpresa',imbalance:'Desequilíbrio',stumble:'Tropeço',recover:'Recuperar'}
const faceLayer=emotion=>structuredClone(facialRecipe({version:1,layers:[{emotion}]}).layers[0])
const initialFace=()=>({version:1,cues:[{at:0,layer:faceLayer('surprise')}]})
const bodyCodec={load:x=>{previewRecipe(x);return structuredClone(x)},validate:previewRecipe}
const faceCodec={load:x=>{facialScore(x);return structuredClone(x)},validate:facialScore}
const faceChannels={closure:'Fechamento',yaw:'Olhar lateral',pitch:'Olhar vertical',brow:'Elevação',tilt:'Inclinação',asymmetry:'Assimetria',jaw:'Mandíbula',smile:'Sorriso',frown:'Cantos baixos',cheek:'Bochechas',press:'Compressão',round:'Arredondar',stretch:'Alargar',bite:'Contato com os dentes',tongue:'Língua'}
const safeName=x=>String(x).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
function make(parent,tag,text=''){const n=document.createElement(tag);n.textContent=text;parent.append(n);return n}
// Same shell slots, same timeline and PresentationDirector; native body/face adapters only.
export function animationEditor(type,dock,project,builtGame,playGame){
  const body=type==='body',names=body?bodyNames:faceNames,codec=body?bodyCodec:faceCodec
  const root=document.createElement('div');root.className='ws-channel-editor'
  root.innerHTML=`<style>${style.replaceAll('#hand-screen','#'+type+'-screen').replaceAll('#hand-timeline','#'+type+'-timeline').replaceAll('#hand-head','#'+type+'-head')}</style>
  <div class="hs-bar"><strong>${body?'Corpo inteiro':'Expressões'}</strong><button data-control="new">Nova</button><button data-control="undo">↶</button><button data-control="redo">↷</button><label>Nome no projeto <input data-control="key" maxlength="48"></label><button data-control="store">Salvar no projeto</button><button data-control="open">Importar</button><input type="file" accept=".json" data-control="file" hidden><button data-control="save">Salvar JSON</button><button data-control="return">Voltar à cena</button></div>
  <div class="hs-work"><aside class="hs-shelf"><div class="hs-row"><h2>Catálogo</h2><span data-control="count"></span></div><input data-control="search" type="search" placeholder="Buscar ${body?'ação':'expressão'}…"><div data-control="catalog" class="channel-list"></div></aside>
  <div class="hs-center"><div class="hs-row hs-tools"><select data-control="model"><option value="man">Rig masculino</option><option value="woman">Rig feminino</option></select><button data-control="a">Fixar A</button><button data-control="b">A / B</button><span class="hs-spacer"></span>${body?'<select aria-label="Interpretação do movimento" data-control="version"><option value="classic">A · Atual</option><option value="observed">B · Estudo</option></select><label>Ensaio <select data-control="preset"></select></label>':'<label>Ângulo <input data-control="angle" type="range" min="-65" max="65" value="0"></label>'}</div><div id="${type}-screen" class="channel-screen"><canvas></canvas></div>${body?'<div class="hs-views"><span>1ª pessoa</span><span>3ª pessoa</span></div>':''}<div class="hs-row hs-note"><output data-control="status" role="status"></output><small data-control="support"></small></div></div>
  <aside class="channel-inspector"><div class="hs-row"><h2>Propriedades</h2><button data-control="remove">Excluir</button></div><strong data-control="title"></strong><div data-control="fields" class="hs-grid"></div><div data-control="extra"></div>${body?physicalFields:""}<details><summary>JSON avançado</summary><textarea data-control="json" rows="10"></textarea><button data-control="apply">Aplicar JSON</button></details></aside></div>
  <div class="hs-bottom"><div data-control="transport" class="hs-row"></div><div class="hs-row hs-options"><h2>Linha do tempo</h2><span data-control="summary"></span><span class="hs-spacer"></span><label>Zoom <input data-control="zoom" type="range" min="1" max="4" step=".25" value="1"></label></div><div id="${type}-timeline" class="channel-timeline"></div></div>`
  const ui=Object.fromEntries([...root.querySelectorAll('[data-control]')].map(el=>[el.dataset.control,el]))
  const screen=root.querySelector('#'+type+'-screen'),ruler=root.querySelector('#'+type+'-timeline')
  for(const [key,node] of Object.entries(ui))node.id=type+'-editor-'+key
  const inspectBody=body&&physicalInspector(root.querySelector('#body-physical'),change=>edit(change))
  if(body)root.querySelector('.channel-inspector').insertAdjacentHTML('afterbegin',npcFields)
  const views=root.querySelector('.hs-views')
  const npc=body&&npcInspector(root.querySelector('.npc-panel'),{
    edit,redraw(reset){if(reset){input.bind(compare||npc.base?null:plan);stage.reset()}clock.seek(clock.elapsed)},
    exportNpc(){exportNpcPlayer(read())},
  })
  const motor=body&&mountMotor(root,{
    playGame,pause:()=>{input.release();clock.pause()},host:()=>stage?.renderer,library:()=>library,read:()=>read(),
    commit:next=>edit(d=>replaceDocument(d,next),0),refresh:()=>clock.seek(clock.elapsed)
  })
  dock.mount(root,type)
  const drafts=new Map();let id,edits,baseline,index=0,reference,compare=false,stage,model,last=0,drawHead,plan,frame,visible=false,generation=0,library,voice
  const source=()=>body?examples.social:initialFace()
  let doc
  function status(text,error=false){ui.status.textContent=text;ui.status.toggleAttribute('data-error',error)}
  const read=()=>compare?reference:edits.document
  function clips(){return body?plan.recipe.steps.map((s,i)=>({id:String(i),start:s.at,duration:s.duration,speed:1,action:s.action})):doc.cues.map((c,i)=>({id:String(i),start:c.at,duration:c.layer.duration,speed:1,action:c.layer.emotion}))}
  function closeStage(){stage?.dispose();stage=undefined;model=undefined;voice?.stop()}
  function makeStage(){
    if(!library)return
    closeStage();model=ui.model.value
    if(body){
      const native=bodyStage(screen.querySelector('canvas'),library)
      stage={renderer:native.renderer,anatomy:native.anatomy,get ticks(){return native.ticks},reset(){
        model=plan.npc?.model??ui.model.value
        native.reset(plan,model,!!plan.npc&&npc.base)
        last=0
      },sample(t){
        if(t<last)stage.reset()
        if(plan.npc)native.advanceTo(t)
        else native.advance(t-last)
        last=t
        native.showContacts(npc.overlay)
        const row=native.render()
        if(__TEST__)screen.querySelector('canvas').__studioChannelProof=Object.freeze(JSON.parse(JSON.stringify(row)))
        if(plan.npc){npc.telemetry(row.articulation);input.show(row.articulation)}
        ui.support.textContent=physicalSummary(row.articulation)||row.rows?.map(r=>r.action+(r.fallback?' · '+r.fallback:'')).join(' / ')||'Repouso'
      },dispose:()=>native.dispose()}
    }
    else{const display=new Display(screen.querySelector('canvas'),{fov:27,near:.01,far:4}),native=portrait(display,library,model,()=>Number(ui.angle.value));let sampler
      stage={reset(){sampler?.reset();sampler=faceScoreSampler(native.face,plan);last=0},sample(t){const speech=voice?.sample(),reducedMotion=matchMedia('(prefers-reduced-motion: reduce)').matches,pose=sampler.sample(t,{speech,reducedMotion});native.render();if(__TEST__)screen.querySelector('canvas').__studioChannelProof=Object.freeze(JSON.parse(JSON.stringify({time:t,speech,pose,reducedMotion,capabilities:native.face.capabilities})));ui.support.textContent='Olhos e sobrancelhas rígidas · expressão e visemas na pele procedural'},dispose(){native.dispose();display.dispose()}}}
    stage.reset()
  }
  const clock=presentationControls(ui.transport,{prefix:type+'-editor',render(state){frame=state;drawHead?.(state.progress);if(visible&&stage){if(state.cancelled){stage.reset();stage.sample(0);status('Cancelado')}else stage.sample(state.elapsed)}}})
  const input=body&&npcInput(screen.parentElement,clock,{
    ticks:()=>stage.ticks,active:()=>visible&&!!stage&&!motor.visible&&!compare&&!npc.base,
    save(commands){
      // Commit through normal validation and history, without retiring
      // a live Rapier lease or seeking back through the take on key-up.
      edits.edit(d=>{d.commands=commands})
      doc=edits.document
      ui.json.value=JSON.stringify(doc,null,2)
      ui.undo.disabled=!edits.canUndo
      ui.redo.disabled=!edits.canRedo
      renderTimeline()
      dock.change(id,{dirty:JSON.stringify(doc)!==baseline})
    },
  })
  function normalize(d){if(body){const compiled=previewRecipe(d);d.steps=compiled.recipe.steps.map(s=>Object.fromEntries(['action','at','duration','intensity','transition','priority','side','target'].filter(k=>s[k]!==undefined).map(k=>[k,s[k]])))}return d}
  function refresh(at=clock.elapsed){
    doc=read();plan=body?previewRecipe(doc):facialScore(doc);ui.json.value=JSON.stringify(doc,null,2)
    index=Math.max(0,Math.min(index,clips().length-1));ui.undo.disabled=compare||!edits.canUndo;ui.redo.disabled=compare||!edits.canRedo;ui.b.disabled=!reference;ui.b.setAttribute('aria-pressed',String(compare));ui.remove.disabled=compare||clips().length<=1
    for(const key of ['new','store','open','apply','save'])ui[key].disabled=compare
    if(body){
      ui.version.value=doc.style??'classic'
      ui.version.disabled=compare||!!plan.npc
      inspectBody(plan,compare)
      if(plan.impulse){
        ui.store.disabled=true
        status('Ensaio físico · Salvar JSON exporta o corpo e o impulso')
      }else if(ui.status.textContent.startsWith('Ensaio físico'))status('')
    }
    if(body){
      motor.available(!!plan.npc&&!compare)
      npc.refresh(plan.npc,compare)
      input.bind(compare||npc.base?null:plan)
      if(plan.npc){
        ui.model.value=plan.npc.model
        ui.preset.value='npc'
        status('')
      }else if(ui.preset.value==='npc')ui.preset.value=''
      ui.model.disabled=compare
      views.hidden=!!plan.npc
      screen.classList.toggle('npc-screen',!!plan.npc)
    }
    ui.summary.textContent=clips().length+' clipes';catalog();inspect();renderTimeline()
    if(stage)stage.reset();clock.load({duration:body?plan.recipe.duration:plan.duration},at)
    if(id)dock.change(id,{dirty:JSON.stringify(edits.document)!==baseline})
  }
  function edit(fn,at=clock.elapsed){if(compare)return;try{edits.edit(d=>{normalize(d);fn(d)
      if(body&&d.npc)bindProfile(library,d.npc.model,d.articulation)
      if(body && d.impulse)Object.assign(d,fitAnatomy(stage,model,d,previewRecipe(d)))
    });refresh(at)}catch(e){status(e.message,true)}}
  function catalog(){ui.catalog.replaceChildren();const term=safeName(ui.search.value);let count=0;for(const [key,label] of Object.entries(names)){
    if(!safeName(label+' '+key).includes(term))continue
    const b=make(ui.catalog,'button','＋ '+label);b.dataset.source=key;b.disabled=compare||!!plan.npc&&!['rest','wave','point','greet','beckon'].includes(key);b.onclick=()=>edit(d=>{const at=round(clock.elapsed);if(body){const def=bodyCatalog.actions[key],step={action:key,at,duration:def.duration,intensity:def.intensity,transition:def.transition,priority:Math.max(-1,...d.steps.map(x=>x.priority??0))+1,side:'r'};if(def.target==='required')step.target=def.ik==='seat'?'seat':'case';d.steps.push(step);index=d.steps.length-1}else{d.cues.push({at,layer:faceLayer(key)});index=d.cues.length-1}},clock.elapsed);count++
  }ui.count.textContent=count+' opções'}
  function update(field,value){edit(d=>{if(body)d.steps[index][field==='start'?'at':field]=value;else if(field==='start')d.cues[index].at=value;else d.cues[index].layer[field]=value})}
  function inspect(){ui.fields.replaceChildren();ui.extra.replaceChildren();const s=body?plan.recipe.steps[index]:doc.cues[index]?.layer;if(!s)return;ui.title.textContent=names[body?s.action:s.emotion];const fields=body?{start:'Início · s',duration:'Duração · s',intensity:'Intensidade',transition:'Transição',priority:'Prioridade',side:'Lado'}:{start:'Início · s',duration:'Duração · s',intensity:'Intensidade',fadeIn:'Entrada · s',fadeOut:'Saída · s',priority:'Prioridade',blend:'Mescla',attention:'Atenção'}
    for(const [key,label] of Object.entries(fields)){const l=make(ui.fields,'label',label);const select=key==='side'||key==='blend',input=make(l,select?'select':'input');input.id=type+'-field-'+key;if(select)for(const value of (key==='side'?['l','r']:['mix','add']))input.add(new Option(value,value));else{input.type='number';input.step='any'}input.value=key==='start'?(body?s.at:doc.cues[index].at):s[key];input.disabled=compare;input.onchange=()=>update(key,select?input.value:input.valueAsNumber)}
    if(!body){const m=make(ui.extra,'div');make(m,'strong','Máscara');for(const key of faceLayer('neutral').mask){const l=make(m,'label',faceChannels[key]??key),c=make(l,'input');c.type='checkbox';c.checked=s.mask.includes(key);c.disabled=compare;c.onchange=()=>update('mask',Array.from(m.querySelectorAll('input:checked')).map(n=>n.dataset.channel));c.dataset.channel=key}}
  }
  function renderTimeline(){
    const free=body&&plan.commands
    const markers=free?plan.commands.filter(c=>c.force).map(c=>({at:c.tick/60,id:c.force+' N·s'})):[]
    const d={clips:clips(),markers}
    drawHead=timeline(ruler,{doc:d,zoom:+ui.zoom.value,mark:m=>clock.seek(m.at),
      title:c=>free&&c.action==='rest'?'Controle livre':names[c.action],selected:String(index),select:c=>{index=+c.id;inspect();renderTimeline();clock.seek(c.start+c.duration*.5)},seek:t=>clock.seek(t),move:(c,key,value)=>{index=+c.id;update(key,value)},readonly:compare,lanes:{names:{[type]:body?'Corpo':'Rosto'},keys:()=>[type]}});const head=ruler.querySelector('#hand-head');if(head)head.id=type+'-head';if(frame)drawHead(frame.progress)}
  ui.search.oninput=catalog;ui.zoom.oninput=renderTimeline;ui.model.onchange=()=>{
    if(body&&plan.npc)edit(d=>{
      d.npc.model=ui.model.value
      const fit=bindProfile(library,d.npc.model)
      d.articulation.supports=fit.supports
      for(const s of d.articulation.segments)if(s.end){
        const next=fit.segments.find(v=>v.from===s.from)
        if(next?.end)s.end=next.end
      }
    },0)
    else{makeStage();clock.seek(clock.elapsed)}
  };if(ui.angle)ui.angle.oninput=()=>clock.seek(clock.elapsed)
  function replaceDocument(d,next){
    // Optional fields belong to one document only, even on a change of preset.
    for(const key of Object.keys(d))if(!Object.hasOwn(next,key))delete d[key]
    Object.assign(d,next)
  }
  if(body)ui.version.onchange=()=>edit(d=>{
    if(ui.version.value==='classic')delete d.style
    else d.style='observed'
  })
  if(body){for(const key of Object.keys(examples))ui.preset.add(new Option(({sport:'Esporte · agachamento',impulse:'Impacto físico',recovery:'Queda e retomada',load:'Transporte',balance:'Equilíbrio',social:'Gestos sociais',posture:'Posturas',force:'Apoio e força'})[key],key));ui.preset.add(new Option('NPC físico','npc'))
    ui.preset.value='social'
    ui.preset.onchange=()=>edit(d=>replaceDocument(d,ui.preset.value==='npc'?
      npcDocument(bindProfile(library,model),{model}):structuredClone(examples[ui.preset.value])),0)
  }
  ui.new.onclick=()=>edit(d=>replaceDocument(d,structuredClone(source())),0);ui.undo.onclick=()=>{edits.undo();refresh()};ui.redo.onclick=()=>{edits.redo();refresh()};ui.remove.onclick=()=>edit(d=>{(body?d.steps:d.cues).splice(index,1)});ui.a.onclick=()=>{reference=edits.document;ui.b.disabled=false;status('Referência A fixada')};ui.b.onclick=()=>{compare=!compare;refresh()}
  ui.apply.onclick=()=>{try{const next=codec.load(JSON.parse(ui.json.value));edit(d=>replaceDocument(d,next),0)}catch(e){status(e.message,true)}}
  ui.open.onclick=()=>ui.file.click();ui.file.onchange=async()=>{try{const file=ui.file.files[0];ui.file.value='';if(!file||file.size>65536)return;const raw=JSON.parse(await file.text());const next=codec.load(!body&&raw.layers?{version:1,cues:raw.layers.map(layer=>({at:0,layer}))}:raw);edit(d=>replaceDocument(d,next),0)}catch(e){status(e.message,true)}}
  ui.save.onclick=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(edits.document,null,2)],{type:'application/json'}));a.download=type+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}
  ui.store.onclick=()=>{try{project.save(type,ui.key.value,edits.document);baseline=JSON.stringify(edits.document);dock.change(id,{key:ui.key.value,title:ui.key.value,dirty:false});status('Salva no projeto · '+ui.key.value)}catch(e){status(e.message,true)}}
  ui.return.onclick=()=>document.getElementById('lab-panel').workspaceRoutes.scene()
  if(!body&&builtGame){voice=previewVoice(builtGame);const select=make(ui.extra,'select'); // speech remains optional audition, not authored score
    // Add persistent controls beside the viewport, outside the per-clip inspector.
    const tools=screen.parentElement.querySelector('.hs-tools')
    if(tools){
      const clips=JSON.parse(document.getElementById('studio-speech').textContent)
      tools.append(select)
      for(const [i,clip] of clips.entries())select.add(new Option(clip.caption,i))
      const button=make(tools,'button','Ouvir fala')
      button.onclick=async()=>{
        const clip=clips[+select.value]
        const duration=await voice.play(clip).catch(error=>status(error.message,true))
        if(!duration||!visible||!stage)return
        stage.reset()
        clock.load({duration:Math.max(plan.duration,duration+.15)},0)
        clock.play()
      }
    }
  }
  function retain(){if(id)drafts.set(id,{edits,baseline,index,reference,compare,at:clock.elapsed,key:ui.key.value,model:ui.model.value})}
  return {async show(item,next){const current=++generation
      if(body)motor.close(false)
      visible=true
      library??=await actors()
      if(body)await prepareCharacters()
      if(current!==generation||!visible)return
      if(body&&item?.trial){
        const model=['man','woman'].includes(item.model)?item.model:'man'
        item={...item,data:npcDocument(bindProfile(library,model),{model})}
      }
      if(body&&id!==next)npc.reset()
      if(body&&item?.data?.npc)bindProfile(library,item.data.npc.model,item.data.articulation)
      if(id!==next){retain();id=next;const d=drafts.get(id);if(d){({edits,baseline,index,reference,compare}=d);ui.key.value=d.key;ui.model.value=d.model}else{edits=history(item?.data??source(),codec);baseline=JSON.stringify(edits.document);index=0;reference=undefined;compare=false;ui.key.value=item?.key??(item?.trial?'npc-fisico':body?'postura':'expressao')}}
      refresh(drafts.get(id)?.at??0);makeStage();clock.seek(drafts.get(id)?.at??0)
      if(body&&item?.learn)motor.show(item.focus!==false)
      else if(item?.trial&&!drafts.has(id))clock.play()},hide(){if(body){motor.close(false);input.release()}++generation;retain();visible=false;clock.stop();closeStage();voice?.dispose();voice=undefined},close(tab){drafts.delete(tab);if(id===tab)id=undefined}}
}
