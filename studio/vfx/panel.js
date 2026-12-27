import ember from './ember.json' with {type:'json'}
import {leaves,addLayer,removeLayer,controls} from './layers.js'
import { compileStudioVfx,studioVfxPalette,textureHaloUnavailable } from './capabilities.js'
import { vfxProperties } from '@travessia/engine/vfx'
import energy from './energy.json' with { type: 'json' }
import dust from './dust.json' with { type: 'json' }

const labels = {
  filament:'Filamento',flow:'Fluxo',shard:'Espigão',fragments:'Fragmentos',decal:'Decalque',sprite:'Sprite',
  arc:'Arco',radialSpikes:'Espigões radiais',
  particles:'Partículas', sphere:'Esfera', core:'Núcleo', halo:'Halo', ring:'Anel',
  wave:'Onda', beam:'Feixe', trail:'Rastro', sparks:'Faíscas', smoke:'Fumaça',
  dust:'Poeira', mist:'Bruma local', dissipate:'Dissipação',
}
const markup = `
  <summary>Efeitos visuais</summary>
  <label>Receita<select id="fx-recipe">
    <option value="energy">Esfera · energia</option><option value="dust">Poeira · fumaça</option>
    <option value="ember">Brasa · emissão v2</option>
    <option value="custom" disabled>Personalizada</option>
  </select></label>
  <label>Vínculo da prévia<select id="fx-anchor">
    <option value="path">Percurso de amostra</option><option value="floor">Solo · origem</option>
    <option value="selected">Objeto selecionado</option>
    <option value="hand_r">Mão direita · humano</option><option value="hand_l">Mão esquerda · humano</option>
    <option value="focus">Entre as mãos</option>
    <option value="impact">Próximos impactos</option>
  </select></label>
  <div class="studio-actions">
    <button class="primary" id="fx-play">Prévia</button><button id="fx-stop">Parar</button>
    <button id="fx-pause">Pausar</button><button id="fx-step">+ 1 quadro</button>
  </div>
  <div class="studio-actions">
    <button id="fx-pin">Fixar A</button><button id="fx-compare" disabled>Ver A</button>
    <button id="fx-reset">Reiniciar</button>
  </div>
  <label>Tempo da receita <output id="fx-time"></output><input type="range" id="fx-seek" min="0" step="0.016666667"></label>
  <label><input type="checkbox" id="fx-loop" checked>Repetir</label>
  <output id="fx-stats"></output>
  <output id="fx-status" role="status"></output>
  <div id="fx-tracks" aria-label="Linha do tempo do efeito"></div>
  <label>Camada<select id="fx-layer"></select></label>
  <div class="studio-coordinate">
    <label>Cor<input id="fx-color" type="color"/></label>
    <label>Raio · m<input id="fx-size" type="number" step=".01" min=".0001" max="100"/></label>
  </div>
  <div class="studio-coordinate">
    <label>Início · s<input id="fx-start" type="number" step=".05" min="0" max="60"/></label>
    <label>Duração · s<input id="fx-duration" type="number" step=".05" min=".001" max="60"/></label>
  </div>
  <div class="studio-coordinate">
    <label>Opacidade<input id="fx-opacity" type="number" step=".05" min="0" max="1"/></label>
    <label>Mescla<select id="fx-blend"><option value="additive">Aditiva</option><option value="alpha">Alfa</option></select></label>
  </div>
  <div class="studio-coordinate" id="fx-emission">
    <label>Taxa · /s<input id="fx-rate" type="number" min="0" max="1200"/></label>
    <label>Rajada<input id="fx-burst" type="number" min="0" max="1024"/></label>
  </div>
  <details id="fx-extra">
    <summary>Movimento e transição</summary>
    <div class="studio-coordinate">
      <label>Entrada · s<input id="fx-fadeIn" type="number" min="0" step=".05"/></label>
      <label>Saída · s<input id="fx-fadeOut" type="number" min="0" step=".05"/></label>
    </div>
    <div id="fx-motion">
      <div class="studio-coordinate">
        <label>Vida · s<input id="fx-life" type="number" min=".001" max="20" step=".05"/></label>
        <label>Vel. · m/s<input id="fx-speed" type="number" min="0" max="500" step=".1"/></label>
      </div>
      <div class="studio-coordinate">
        <label>Origem<select id="fx-shape">
          <option value="point">Ponto</option><option value="disc">Disco</option>
          <option value="ring">Anel</option><option value="sphere">Esfera</option>
        </select></label>
        <label>Raio · m<input id="fx-radius" type="number" min="0" max="100" step=".05"/></label>
      </div>
    </div>
    <label>Semente da receita<input id="fx-seed" type="number" min="0" max="4294967295"/></label>
  </details>
  <details><summary>Vínculos e curvas</summary><div id="fx-bindings"></div></details>
  <label>Componente<select id="fx-type"></select></label>
  <small id="fx-resource-note"></small>
  <div class="studio-actions"><button id="fx-add">Adicionar</button><button id="fx-remove">Remover</button></div>
  <div class="studio-actions"><button id="fx-load">Importar</button><button id="fx-save">Exportar JSON</button></div>
  <label>Nome no projeto<input id="fx-key" value="efeito" maxlength="48"></label>
  <div class="studio-actions"><button id="fx-store" class="primary">Salvar no projeto</button><button id="fx-copy">Duplicar</button></div>
  <input type="file" id="fx-file" accept=".json" hidden/>
`

export function mountVfxPanel(preview) {
  const panel = document.createElement('details')
  panel.id = 'fx-panel'
  panel.innerHTML = markup
  document.querySelector('#lab-tools .studio-panel h2').after(panel)
  const nodes=Object.fromEntries([...panel.querySelectorAll('[id^=fx-]')].map(n=>[n.id.slice(3),n]))
  const el=id=>nodes[id]
  let dock,tabId,baseline
  const drafts=new Map()
  const changed=()=>{if(tabId)dock.change(tabId,{dirty:JSON.stringify(doc)!==baseline})}
  for (const type of studioVfxPalette) el('type').add(new Option(labels[type]??type,type))
  el('resource-note').textContent=textureHaloUnavailable
  const fields = ['size','color','start','duration','blend','opacity','rate','burst','fadeIn','fadeOut','life','speed','shape','radius']
  let doc, recipe, index = 0, reference, comparing=false, project
  function display() {
    const c = recipe.components[index]
    el('layer').replaceChildren(...recipe.components.map((entry,i) => new Option((i+1) + ' · ' + labels[entry.op??entry.type],i)))
    el('seek').max=recipe.duration
    el('seek').disabled=el('reset').disabled=el('anchor').value==='impact'
    el('tracks').replaceChildren(...recipe.components.map((layer,i)=>{
      const b=document.createElement('button'),bar=document.createElement('span')
      b.type='button'
      b.setAttribute('aria-pressed',String(i===index))
      b.title=labels[layer.op??layer.type]+' · '+layer.start.toFixed(2)+' s'
      b.setAttribute('aria-label',b.title)
      bar.style.marginLeft=layer.start/recipe.duration*100+'%'
      bar.style.width=layer.duration/recipe.duration*100+'%'
      bar.style.backgroundColor='#'+layer.color.getHexString()
      b.onclick=()=>{index=i;display();el('layer').focus()}
      b.append(bar);return b
    }))
    controls(el('bindings'),c,recipe,preview.sockets(),(key,value)=>edit((items,layer)=>{
      if(value==='')delete layer[key]
      else layer[key]=value
      return index
    }))
    el('layer').value = index
    el('emission').hidden = el('motion').hidden = !c.emits
    el('seed').value = recipe.seed
    for (const key of fields) el(key).value = key === 'color' ? '#' + c.color.getHexString() : c[key] ?? ''
    el('remove').disabled = recipe.components.length === 1
    el('add').disabled = recipe.components.length >= vfxProperties.layers
  }
  function status(text) { el('status').textContent = text }
  function buttons() {
    el('pause').textContent = preview.paused ? 'Continuar' : 'Pausar'
    el('pause').disabled = !preview.active
    el('stop').disabled = !preview.active
    el('step').disabled = !preview.active || !preview.paused || el('anchor').value === 'impact'
  }
  function safe(fn) {
    try { status(''); fn() }
    catch (error) { status(error.message); display() }
    buttons()
  }
  function start() {
    comparing=false
    el('compare').textContent='Ver A'
    preview.start(recipe, el('anchor').value,el('loop').checked)
    if (el('anchor').value === 'impact') status('Use Disparar na mira para gerar um contato.')
  }
  function load(next, selection, mode, anchor) {
    const compiled = compileStudioVfx(next)
    doc = next
    index = selection
    recipe = compiled
    el('recipe').value = mode
    el('anchor').value = anchor
    display();changed()
  }
  function preset(id) {
    load(structuredClone({energy,dust,ember}[id]), 0, id, id === 'dust' ? 'floor' : 'path')
    el('key').value=id
  }
  function edit(change) {
    safe(() => {
      const next = structuredClone(doc)
      const {node}=leaves(next)[index]
      const selected = change(next.components,node.use?(node.override??={}):node,next)
      load(next, selected, 'custom', el('anchor').value)
      if (preview.active) start()
    })
  }
  preset('energy')
  buttons()
  panel.ontoggle = () => { if (!panel.open) preview.stop();else display() }
  el('recipe').onchange = () => safe(() => { preset(el('recipe').value); if (preview.active) start() })
  el('anchor').onchange = el('loop').onchange = () => safe(() => { display();if (preview.active) start() })
  const seek=t=>preview.seek(comparing?reference:recipe,el('anchor').value,t,el('loop').checked)
  el('seek').onchange=()=>safe(()=>seek(el('seek').valueAsNumber))
  el('reset').onclick=()=>safe(()=>seek(0))
  el('pin').onclick=()=>safe(()=>{
    reference=recipe;comparing=false
    el('compare').disabled=false;el('compare').textContent='Ver A'
    status('Referência A fixada.')
  })
  el('compare').onclick=()=>safe(()=>{
    comparing=!comparing
    el('compare').textContent=comparing?'Voltar a B':'Ver A'
    el('seek').max=(comparing?reference:recipe).duration
    seek(preview.time)
    status(comparing?'Prévia A · os controles editam B.':'Prévia B')
  })
  el('store').onclick=()=>safe(()=>{
    project.save('vfx',el('key').value,doc)
    baseline=JSON.stringify(doc);if(tabId)dock.change(tabId,{title:el('key').value,key:el('key').value,dirty:false})
    status('Receita salva. Escolha o alvo em Receitas do projeto.')
  })
  el('copy').onclick=()=>safe(()=>{
    el('key').value=project.duplicate('vfx',el('key').value,doc)
    baseline=JSON.stringify(doc);if(tabId)dock.change(tabId,{title:el('key').value,key:el('key').value,dirty:false})
    status('Cópia salva no projeto.')
  })
  el('layer').onchange = () => { index = Number(el('layer').value); display() }
  for (const key of fields) el(key).onchange = () => edit((items, c, next) => {
    const input = el(key)
    const value = input.type === 'number' ? input.valueAsNumber : input.value
    if (typeof c[key] === 'string' && c[key].startsWith('$')) next.parameters[c[key].slice(1)] = value
    else c[key] = value
    return index
  })
  el('seed').onchange = () => edit((items,c,next) => { next.seed = el('seed').valueAsNumber; return index })
  el('add').onclick = () => edit((items,c,next)=>addLayer(next,el('type').value))
  el('remove').onclick = () => edit((items,c,next)=>removeLayer(next,index))
  el('play').onclick = () => safe(start)
  el('pause').onclick = () => safe(preview.toggle)
  el('stop').onclick = () => safe(preview.stop)
  el('step').onclick = preview.step
  el('save').onclick = () => safe(() => {
    const link = document.createElement('a')
    link.download = 'travessia-vfx-v'+doc.version+'.json'
    link.href = URL.createObjectURL(new Blob([JSON.stringify(doc,null,2)],{type:'application/json'}))
    link.click()
    setTimeout(()=>URL.revokeObjectURL(link.href),1000)
  })
  el('load').onclick = () => el('file').click()
  el('file').onchange = async event => {
    const file = event.target.files[0]
    event.target.value = ''
    if (!file) return
    try {
      if (file.size > 65536) throw Error('Limite de 64 KiB por receita.')
      const next = JSON.parse(await file.text())
      load(next, 0, 'custom', el('anchor').value)
      preview.stop()
      status('Receita carregada.')
    } catch (error) { status(error.message) }
  }
  const output = el('stats')
  return {
    buttons, status,refresh:display,
    connect(port){project=port},
    tab(next,item,host){
      if(!dock){dock=host;dock.mountVfx(panel,nodes);dock.closed('vfx',id=>{drafts.delete(id);if(tabId===id)tabId=undefined})}
      if(tabId===next)return
      if(tabId)drafts.set(tabId,{doc,index,anchor:el('anchor').value,key:el('key').value,mode:el('recipe').value,baseline,reference,comparing})
      preview.stop();tabId=next
      const d=drafts.get(next)
      if(d){({baseline,reference,comparing}=d);load(d.doc,d.index,d.mode,d.anchor);el('key').value=d.key}
      else {reference=undefined;comparing=false;const data=structuredClone(item?.data??energy);baseline=JSON.stringify(data);load(data,0,item?'custom':'energy','path');el('key').value=item?.key??'efeito'}
      el('compare').disabled=!reference;el('compare').textContent=comparing?'Voltar a B':'Ver A';panel.open=true
    },
    leave(){if(tabId)drafts.set(tabId,{doc,index,anchor:el('anchor').value,key:el('key').value,mode:el('recipe').value,baseline,reference,comparing});preview.stop()},
    open(item){
      preview.stop()
      load(structuredClone(item.data),0,'custom',el('anchor').value)
      el('key').value=item.key;panel.open=true
      panel.querySelector('summary').focus()
    },
    metrics(s,t=0) {
      el('time').value=t.toFixed(2)+' s'
      if(document.activeElement!==el('seek'))el('seek').value=t
      const drops = s.droppedParticles + s.droppedEffects + s.droppedSegments + s.droppedSpheres+s.droppedInstances+s.droppedCoverage
      const value = s.particles + '/100 partículas · ' + s.drawCalls + ' draws · ' + s.segments +
        '/192 segmentos · '+s.effects+'/4 efeitos · '+s.spheres+'/8 esferas'+(s.lostAnchors?' · vínculos perdidos '+s.lostAnchors:'') + (drops ? ' · ' + drops + ' descartes' : '')
      if (output.value !== value) output.value = value
    },
    clear() { output.value = ''; status(''); buttons() },
  }
}
