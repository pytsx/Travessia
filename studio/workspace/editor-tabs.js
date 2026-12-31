// One project workspace; documents carry their own draft/history through the owner port.
export function editorTabs(){
  const tabs=new Map([['scene',{id:'scene',type:'scene',title:'Cena',dirty:false}]])
  let active='scene',serial=0
  return {
    get active(){return active},
    list(){return [...tabs.values()].map(t=>({...t}))},
    open(type,item,id){
      if(type==='scene'){active='scene';return active}
      if(!['hands','body','face','vfx','game','behavior'].includes(type))throw Error('Tipo de documento indisponível.')
      const key=item?.key
      id=id??(key?[...tabs.values()].find(t=>t.type===type&&t.key===key)?.id??type+':'+key:undefined)??type+':new-'+(++serial)
      if(!tabs.has(id))tabs.set(id,{id,type,title:item?.title??key??({hands:'Novo gesto',body:'Nova postura',face:'Nova expressão',behavior:'Novo comportamento',vfx:'Novo efeito',game:'Cena de jogo'}[type]),key,dirty:false,...(item?.learn?{learn:true}:{}),...(item?.experimental?{experimental:true}:{})})
      active=id;return id
    },
    update(id,{title,key,dirty}){const t=tabs.get(id);if(t){if(title!==undefined)t.title=title;if(key!==undefined)t.key=key;if(dirty!==undefined)t.dirty=!!dirty}},
    close(id,discard=false){const t=tabs.get(id);if(!t||id==='scene'||t.dirty&&!discard)return false;tabs.delete(id);if(active===id)active='scene';return true},
  }
}

export function mountEditorTabs(root,api,routes,layout,contextChanged=()=>{}){
  const doc=editorTabs(),by=id=>document.getElementById(id),slot=(id,parent)=>{const el=document.createElement('div');el.id=id;by(parent).append(el);return el}
  const bar=slot('ws-documents','ws-center');bar.setAttribute('role','tablist');by('ws-center').prepend(bar)
  const tree=slot('ws-project-tree','ws-left');by('ws-list').before(tree)
  const heading=document.createElement('div');heading.textContent='Recursos do projeto';heading.className='ws-heading';tree.append(heading)
  const files=document.createElement('div');files.id='ws-project-files';tree.append(files)
  const left=slot('ws-animation-catalog','ws-left'),view=slot('ws-animation-view','ws-view'),right=slot('ws-animation-inspector','ws-scroll'),bottom=slot('ws-animation-timeline','ws-drawer'),top=slot('ws-animation-tools','ws-top')
  const slots=[left,view,right,bottom,top]
  const panel=by('hand-panel')
  const closers=new Map()
  const btn=(parent,text,click)=>{const b=document.createElement('button');b.textContent=text;b.type='button';b.onclick=click;parent.append(b);return b}
  const group=title=>{
    const label=document.createElement('small');label.className='ws-intent';label.textContent=title;files.append(label)
  }
  function render(){
    bar.replaceChildren()
    for(const t of doc.list()){
      const tab=document.createElement('div');tab.className='ws-doc-tab';tab.dataset.document=t.id;bar.append(tab)
      const b=btn(tab,(t.type==='scene'?'◈ ':'◇ ')+t.title+(t.dirty?' •':''),()=>t.type==='scene'?routes.scene():routes[t.type](t.learn?{learn:true}:undefined,t.id))
      b.setAttribute('aria-selected',String(t.id===doc.active));b.setAttribute('role','tab')
      if(t.type!=='scene'){
        const close=btn(tab,'×',()=>{
          if(t.dirty&&!confirm('Descartar as alterações não salvas deste documento?'))return
          const wasActive=doc.active===t.id
          if(doc.close(t.id,true)){closers.get(t.type)?.(t.id);if(wasActive)routes.scene();render()}
        });close.setAttribute('aria-label','Fechar '+t.title)
      }
    }
    files.replaceChildren()
    btn(files,'Cena',()=>routes.scene())
    group('Personagens · ensaios')
    btn(files,'NPC físico',()=>routes.body({title:'NPC físico',trial:true}))
    btn(files,'Treinamento neural · rodadas',()=>routes.body({title:'Movimento · rodadas',trial:true,learn:true,focus:false}))
    if(api.state.documents?.length)group('Recursos salvos')
    for(const item of api.state.documents??[])if(['hands','body','face','vfx','behavior'].includes(item.kind)){
      const match=/^response-(\d+)$/.exec(item.key)
      const who=match&&api.objects().find(o=>o.id===match[1])?.name
      const label=who?'Reação · '+who:({'cast-vfx':'Efeito da magia','cast-hands':'Gesto da magia'})[item.key]??item.key
      const button=btn(files,label,()=>api.command('openDocument',item.key))
      button.title=label===item.key?item.key:label+' · '+item.key
    }
    group('Criar recurso reutilizável')
    btn(files,'＋ Novo gesto',()=>routes.hands());btn(files,'＋ Corpo inteiro',()=>routes.body());btn(files,'＋ Expressões',()=>routes.face());btn(files,'＋ Efeito',()=>routes.vfx());btn(files,'＋ Comportamento',()=>routes.behavior())
    group('Cenas dos jogos · compatibilidade')
    for(const item of routes.gameDocuments?.()??[])btn(files,'Exemplo · '+item.title,()=>routes.game(item))
  }
  function mode(type){
    if(type==='scene')root.removeAttribute('data-document')
    else {root.dataset.document=type;layout.open('timeline')}
    layout.sync()
    contextChanged()
    for(const s of slots){s.hidden=type==='scene';for(const child of s.children)child.hidden=child.dataset.editorType!==type}
    for(const dialog of root.querySelectorAll('dialog[data-editor-type]'))if(dialog.open&&dialog.dataset.editorType!==type)dialog.close()
    render()
  }
  const dock=Object.freeze({
    enter(type,item,id){const next=doc.open(type,item,id);mode(type);return next},
    scene(){doc.open('scene');mode('scene')},
    mount(source,type='hands'){
      const add=(slot,node)=>{node.dataset.editorType=type;node.hidden=root.dataset.document!==type;slot.append(node)}
      add(left,source.querySelector('.hs-shelf'));add(view,source.querySelector('.hs-center'))
      add(right,source.querySelector('#hand-inspector,.channel-inspector'));add(bottom,source.querySelector('.hs-bottom'));add(top,source.querySelector('.hs-bar'))
      if(type!=='hands')for(const style of source.querySelectorAll('style'))root.append(style)
      for(const dialog of source.querySelectorAll('dialog')){dialog.dataset.editorType=type;root.append(dialog)}
      source.querySelector('.hs-work')?.remove()
      source.dataset.embedded='true'
      return root
    },
    mountVfx(panel,controls){
      const surround=(slot,children)=>{const n=document.createElement('div');n.dataset.editorType='vfx';n.hidden=root.dataset.document!=='vfx';n.append(...children);slot.append(n);return n}
      const catalog=surround(left,[controls.recipe.closest('label'),controls.anchor.closest('label')]);catalog.className='ws-vfx-catalog'
      const toolbar=surround(top,[controls.load,controls.save,controls.key.closest('label'),controls.store,controls.copy,controls.file]);toolbar.className='ws-inline'
      const timeline=surround(bottom,[controls.play.parentElement,controls.pin.parentElement,controls.seek.closest('label'),controls.loop.closest('label'),controls.tracks,controls.stats,controls.status]);timeline.className='ws-vfx-timeline'
      panel.dataset.editorType='vfx';panel.open=true;right.append(panel)
    },
    mountGame(source){
      const add=(slot,node)=>{node.dataset.editorType='game';node.hidden=root.dataset.document!=='game';slot.append(node)}
      const [settings,stage,entities]=source.querySelector('main').children
      const controls=document.createElement('div');controls.className='ws-inline';controls.append(...[...source.querySelector('header').children].filter(n=>n.tagName!=='STRONG'))
      add(top,controls);add(left,settings);add(view,stage);add(right,entities)
      const status=source.querySelector('footer');add(bottom,status)
      source.querySelector('main').remove();source.querySelector('header').remove()
    },
    change(id,state){doc.update(id,state);render()},
    closed(type,fn){closers.set(type,fn)},
    dismissExperimental(id){const t=doc.list().find(t=>t.id===id);if(t?.experimental&&doc.active!==id&&doc.close(id,true)){closers.get(t.type)?.(id);render();return true}return false},
  })
  Object.defineProperty(panel,'animationDock',{value:dock})
  api.subscribe((next,previous)=>{if(next.revision!==previous.revision)render()})
  mode('scene')
  queueMicrotask(()=>panel.dispatchEvent(new Event('studio-documents-ready')))
  return dock
}
