import {$,lab} from './adapter.js'
import {icon,brand} from './icons.js'

const tool=(id,key,title,text='')=>`<button id="ws-${id}" title="${title}" aria-label="${title}">${icon(key)}${text?'<span>'+text+'</span>':''}</button>`
const search=(id,label)=>`<div class="ws-search">${icon('search')}<input type="search" id="ws-${id}" placeholder="${label}" aria-label="${label}"></div>`
const split=(id,title)=>`<div id="ws-${id}-split" class="ws-split" role="separator" aria-label="${title}" tabindex="0" aria-orientation="${id==='bottom'?'horizontal':'vertical'}"></div>`
const node=(id,...children)=>$(id).append(...children)
const label=id=>lab(id).closest('label')
const group=(name,key,open,...controls)=>{
  const box=document.createElement('details')
  box.open=open
  box.innerHTML='<summary>'+icon(key)+name+icon('down')+'</summary>'
  box.append(...controls)
  return box
}
function use(key,symbol,title,text) {
  const b=lab(key)
  b.setAttribute('aria-label',title)
  b.title=title
  b.innerHTML=icon(symbol)+(text?'<span>'+text+'</span>':'')
  return b
}

export function panels(root,values){
  const increment=mode=>String(values[mode]).replace('.',',')
  root.innerHTML=`
    <div class="ws-top" id="ws-top">
      <div class="ws-inline">
        <div id="ws-brand">${brand}<b>Travessia</b><span>Studio</span></div>
        ${tool('file','open','Projetos e exemplos','Projeto '+icon('down'))}
        <i></i><div class="ws-inline" id="ws-history"></div>
      </div>
      <div class="ws-inline" id="ws-transport"></div>
      <div class="ws-inline ws-end" id="ws-files">
        ${tool('keys','key','Atalhos e ajuda · ?')}
        ${tool('layout','reset','Restaurar layout')}<i></i>
      </div>
    </div>
    <div class="ws-main">
      <nav class="ws-side" id="ws-left" aria-label="Hierarquia da cena">
        <div class="ws-heading">${icon('group')}Cena <span id="ws-count"></span><em></em>
          ${tool('add','plus','Inserir conteúdo')}${tool('hide-left','left','Recolher cena')}</div>
        ${search('search','Buscar na cena')}
        <div id="ws-list"></div>
        <div class="ws-inline ws-foot"><select aria-label="Filtrar cena por tipo" id="ws-kind"><option value="">Todos os tipos</option></select><em></em>${tool('unselect','x','Limpar seleção')}</div>
      </nav>
      ${split('left','Largura da cena')}
      <div id="ws-center">
        <div id="ws-bar" class="ws-inline">
          ${tool('show-left','left','Mostrar cena')}
          <div id="ws-pov">${icon('cube')} Perspectiva</div>
          <i></i>
          ${tool('translate','move','Mover · W')}${tool('rotate','rotate','Girar · E')}${tool('scale','scale','Escalar · R')}
          <i></i>
          ${tool('snap','snap','Ajuste dos eixos · '+increment('translate')+' m, '+increment('rotate')+'° e '+increment('scale'),'')}
          <span id="ws-step"></span>
          <em></em>
          ${tool('focus','focus','Enquadrar seleção ou origem · F')}
          ${tool('max','max','Maximizar ou restaurar · M')}
          ${tool('show-right','right','Mostrar propriedades')}
        </div>
        <div id="ws-view">
          <div id="ws-mode"><b></b><span></span></div>
          <div id="ws-hud"></div>
        </div>
        <div id="ws-tabs" class="ws-inline">
          ${tool('content','blocks','Biblioteca de conteúdo','Catálogo')}
          ${tool('timeline','marks','Editores e linha do tempo','Animação')}
          ${tool('console','console','Console e métricas','Console')}
          <em></em><span id="ws-fps"></span>
        </div>
        <div id="ws-drawer" hidden>
          ${split('bottom','Altura da gaveta')}
          <div id="ws-content-page">
            <div class="ws-inline">${search('find','Buscar conteúdo')}<select id="ws-filter" aria-label="Filtrar catálogo"><option value="">Todos os tipos</option><option value="favorites">Favoritos</option></select></div>
            <div id="ws-assets"></div>
            <small>Arraste para o terreno ou clique para posicionar · Esc cancela · Natureza Poly Haven, CC0</small>
          </div>
          <div id="ws-timeline-page" hidden>
            <div id="ws-editors" class="ws-inline"></div>
            <p>Abra Gestos como um documento no workspace. Expressões e corpo têm receitas próprias. Para testar uma pose, selecione um humano na cena. Efeitos usam a prévia do Studio.</p>
            <small>Salve gestos e efeitos no projeto. No inspetor, vincule ao alvo ou componha uma ação.</small>
          </div>
          <div id="ws-console-page" hidden></div>
        </div>
      </div>
      ${split('right','Largura das propriedades')}
      <div id="ws-right" class="ws-side" role="region" aria-label="Propriedades">
        <div id="ws-right-tabs" class="ws-inline">
          ${tool('inspector','settings','Inspetor da seleção','Inspetor')}
          ${tool('world','world','Configurar mundo','Mundo')}
          <em></em>${tool('hide-right','right','Recolher propriedades')}
        </div>
        <div id="ws-scroll">
          <div id="ws-inspector-page">
            <div id="ws-none"><p>Selecione no mapa ou arraste um item do catálogo.</p>
              ${tool('configure','world','Configurar mundo','Configurar mundo')}</div>
            <div id="ws-selected">
              <div class="ws-inline ws-identity"><div id="ws-type"></div><div><b id="ws-name"></b><small id="ws-detail"></small></div></div>
              <div id="ws-fields"></div>
              <output id="ws-error" role="alert"></output>
            </div>
            <div id="ws-components"></div>
          </div>
          <div id="ws-world-page" hidden></div>
        </div>
      </div>
    </div>
    <div class="ws-inline" id="ws-footer"><div id="ws-state"></div><em></em><span id="ws-hints">Arraste para orbitar · Botão direito desloca · Roda aproxima</span></div>
    <dialog id="ws-modal" aria-labelledby="ws-title">
      <div class="ws-heading"><b id="ws-title"></b><em></em>${tool('close','x','Fechar')}</div>
      <div id="ws-modal-body"></div>
      <div id="ws-projects" hidden></div>
    </dialog>`
  // The world export template is already captured by laboratory() at this point.
  $('ws-left').querySelector('.ws-search').after(lab('chapters'))
  const story=toolButton('story','flag','Editar a campanha e as missões','Campanha')
  $('ws-left').querySelector('.ws-heading').after(story)
  $('ws-inspector-page').prepend(lab('story'))
  node('ws-view',lab('canvas'),document.querySelector('.studio-crosshair'),lab('authored-hud'))
  node('ws-history',use('undo','undo','Desfazer · Ctrl+Z'),use('redo','redo','Refazer · Ctrl+Shift+Z'))
  node('ws-transport',use('play','play','Jogar no mundo','Jogar'),
    toolButton('pause','pause','Pausar ou continuar'),toolButton('stop','stop','Parar e voltar à edição'))
  node('ws-files',use('save','save','Salvar mundo em JSON','Salvar'),use('publish','export','Exportar HTML jogável','Exportar'))
  node('ws-footer',lab('audio-enable'))
  node('ws-state',lab('status'))
  for(const key of ['player-position','player-motion','performance','player-interaction','player-navigation','player-transition','operations-trace-mount','audio-runtime'])
    node('ws-hud',lab(key))
  node('ws-console-page',lab('command'),lab('metrics'),lab('world-sectors'),lab('river-crossing-runtime'),lab('controls'))
  node('ws-projects',lab('open'),toolButton('new','plus','Novo mundo de 64 m','Novo mundo'),toolButton('games','group','Cenas dos jogos','Cenas dos jogos'))
  node('ws-editors',toolButton('hands','actor','Gestos','Gestos'),toolButton('face','actor','Expressões','Expressões'),
    toolButton('body','actor','Corpo inteiro','Corpo inteiro'),toolButton('npc','actor','Testar NPC físico','NPC físico'),toolButton('fx','fx','Autoria de efeitos','Efeitos'))

  const transform=lab('transform'),coords=Array.from(transform.querySelectorAll(':scope > .studio-coordinate'))
  const hint=document.createElement('small')
  hint.id='ws-rule'
  const solid=group('Física','cube',true,label('solid'),lab('dynamic-field'),lab('rigid-properties-mount'),lab('vegetation-info'))
  const move=use('move','target','Mover no plano','Posicionar'), remove=use('remove','trash','Remover objeto','Apagar')
  const actions=document.createElement('div')
  actions.className='ws-inline ws-actions'
  actions.append(move,remove)
  const axis=['X','Y','Z']
  Array.from(coords[0].querySelectorAll('label')).forEach((l,i)=>{
    l.firstChild.textContent=axis[i]+' (m)'
    l.dataset.axis=axis[i]
  })
  const domain=document.createElement('b')
  domain.id='ws-domain'
  const note=document.createElement('small')
  note.textContent='O perfil autorado substitui as dimensões e o relevo legados. A água rasa exige exterior sem vale; o perfil de rio usa ponte física e visual.'
  const env=lab('env-mode').closest('details')
  // Retain disabled inheritance of the host fieldsets, including the water basin.
  const json=lab('terrain-profile-json').closest('fieldset')
  const more=group('JSON avançado','console',false)
  json.before(more);more.append(json)
  const actor=lab('actor-fields')
  const actorDetails=group('Personagem e pose','actor',true,...actor.children)
  actor.append(actorDetails)
  const all=group('Transformação','move',true,...coords,hint)
  const mode=label('gizmo-mode'),snap=label('gizmo-snap')
  mode.hidden=snap.hidden=true
  const hintNode=lab('gizmo-hint')
  hintNode.hidden=true
  transform.replaceChildren(mode,snap,hintNode,actor,all,solid,lab('wind-field'),lab('wind-status'),actions)
  node('ws-fields',transform)
  $('ws-components').before(lab('landscape'),lab('encounter'))
  node('ws-components',lab('recipes'),$('fx-panel'),lab('operations-mount'),lab('hud-mount'),lab('session-menu-mount'),lab('publication-mount'),lab('audio-mount'))
  node('ws-world-page',group('Terreno','hill',true,domain,label('world-size'),label('relief'),label('seed'),label('amplitude'),note),
    lab('terrain-profile-mount'),lab('river-crossing-mount'),lab('boundary-mount'),lab('segment-mount'),lab('collection-mount'),lab('player-spawn-mount'),env,lab('local-lights-mount'),
    group('Jogador','actor',false,label('mannequin'),label('movement-profile'),label('transition-preview'),label('transition-checkpoint')),
    lab('play-profile-mount'),lab('nav-mount'),group('Teste de física','play',false,
      lab('run'),lab('step'),lab('reset'),lab('kick'),lab('speed').closest('.studio-coordinate'),lab('fire')))
  const groups=['flag','audio','fx','world','flag','waves','settings','path']
  Array.from(root.querySelectorAll('#ws-scroll summary')).filter(s=>!s.querySelector('svg')).forEach((summary,i)=>{
    summary.insertAdjacentHTML('afterbegin',icon(groups[i]||'settings'))
    summary.insertAdjacentHTML('beforeend',icon('down'))
  })
  // Retain the native selector as the authoritative bridge, not another list of entities.
  for(const control of [lab('selection'),lab('vegetation-species'),lab('file'),lab('glb')])control.hidden=true
}
function toolButton(...args){
  const template=document.createElement('template')
  template.innerHTML=tool(...args)
  return template.content.firstElementChild
}
