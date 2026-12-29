import {behaviorSchema} from '@travessia/engine/behavior'
import {history} from '../history.js'
import {behaviorDocumentCodec,initialBehavior,addBehaviorState,renameBehaviorState,removeBehaviorState,addBehaviorEdge,behaviorComparisonOps,initialBehaviorCondition,studioBehaviorKinds,studioBehaviorFacts,studioBehaviorValues} from './behavior-document.js'

const kinds={rest:'Repouso',wait:'Espera',observe:'Observar',alert:'Alerta',abandon:'Esquecer pista'}
const facts={mode:'Percepção',kind:'Tipo de evidência',distance:'Distância · m',age:'Idade da evidência · s',reason:'Motivo da decisão',grounded:'No chão',elapsed:'Tempo no estado · ticks'}
const ops={eq:'=',ne:'≠',gt:'>',lt:'<',gte:'≥',lte:'≤'}
const poses={idle:'Repouso',talk:'Falar',interact:'Interagir',pickup:'Pegar · pose',push:'Empurrar · pose','sit-idle':'Sentado',dance:'Dançar'}
const modeLabels={idle:'Sem pista',track:'Visão atual',investigate:'Memória da pista'}
function element(parent,tag,text){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;parent.append(n);return n}
function button(parent,id,text,click){const n=element(parent,'button',text);n.type='button';if(id)n.id=id;n.onclick=click;return n}
function input(parent,id,label,value,change,{choices,limits,type='text',multiple=false}={}){
  const l=element(parent,'label',label),n=element(l,choices?'select':'input');n.id=id
  if(choices){for(const [v,t] of choices)n.add(new Option(t,v));if(multiple){n.multiple=true;n.size=Math.min(5,choices.length);for(const option of n.options)option.selected=value.includes(option.value)}else n.value=String(value)}
  else{n.type=type;n.value=value;if(limits){n.min=limits.minimum;n.max=limits.maximum;n.step=limits.type==='integer'?1:'any'}}
  n.onchange=()=>change(multiple?[...n.selectedOptions].map(o=>o.value):type==='number'?n.valueAsNumber:type==='checkbox'?n.checked:n.value)
  return n
}
const conditionText=c=>`${facts[c.fact]??c.fact} ${ops[c.op]} ${modeLabels[c.value]??String(c.value)}`
const errorText=e=>String(e.message).replace(/^behavior /,'Contrato de comportamento: ')
// Native compiled behavior is the authority for every edit. The graph is just a projection.
export function behaviorEditor(dock,project){
  const capabilities=project.capabilities,codec=behaviorDocumentCodec(capabilities),root=document.createElement('div')
  root.innerHTML=`
  <div class="hs-bar"><strong>Comportamento</strong><button id="behavior-new">Novo</button><button id="behavior-undo" aria-label="Desfazer comportamento">↶</button><button id="behavior-redo" aria-label="Refazer comportamento">↷</button><label>Nome no projeto <input id="behavior-key" maxlength="48"></label><button id="behavior-store" class="primary">Salvar no projeto</button><button id="behavior-open">Importar JSON</button><input id="behavior-file" type="file" accept=".json" hidden><button id="behavior-save">Salvar JSON</button><button id="behavior-return">Voltar à cena</button></div>
  <div class="hs-work"><aside class="hs-shelf"><div class="hs-row"><h2>Estados</h2><button id="behavior-add-state">＋</button></div><div id="behavior-states"></div><small>Adicione estados ligados ao atual. O compilador impede referências quebradas e ciclos sem condição.</small></aside>
  <div class="hs-center"><div class="hs-row hs-tools"><h2>Grafo contextual</h2><span class="hs-spacer"></span><span id="behavior-summary"></span></div><div id="behavior-graph" aria-label="Grafo de comportamento"></div><div class="hs-row hs-note"><output id="behavior-status" role="status"></output><small>Use Jogar na cena para testar visão, memória e decisão real.</small></div></div>
  <aside class="channel-inspector"><h2>Propriedades</h2><div id="behavior-properties"></div><details><summary>JSON avançado</summary><textarea id="behavior-json" rows="12" spellcheck="false"></textarea><button id="behavior-apply">Aplicar JSON</button></details></aside></div>
  <div class="hs-bottom"><div class="hs-row hs-options"><h2>Transições</h2><span class="hs-spacer"></span><button id="behavior-add-edge">＋ Transição</button></div><div id="behavior-edges"></div></div>`
  const ui=Object.fromEntries([...root.querySelectorAll('[id]')].map(n=>[n.id.slice(9),n]));dock.mount(root,'behavior')
  const drafts=new Map();let id,edits,baseline,selected={type:'state',id:'rest'},visible=false
  function status(text,error=false){ui.status.textContent=text;ui.status.toggleAttribute('data-error',error)}
  const doc=()=>edits.document
  function mutate(fn,selection){
    try{edits.edit(fn);if(selection)selected=selection();refresh();return true}
    catch(e){refresh();status(errorText(e),true);return false}
  }
  function choose(type,key){selected={type,id:key};refresh();document.getElementById('ws-scroll').scrollTop=0}
  function selectState(d){return d.states.find(s=>s.id===selected.id)??d.states[0]}
  function stateRows(d){
    ui.states.replaceChildren();ui.graph.replaceChildren()
    const cards=element(ui.graph,'div');cards.className='behavior-cards'
    for(const s of d.states){
      const row=button(ui.states,undefined,s.id,()=>choose('state',s.id));row.dataset.state=s.id;row.setAttribute('aria-current',String(selected.type==='state'&&selected.id===s.id))
      const card=button(cards,undefined,'',()=>choose('state',s.id));card.className='behavior-card';card.dataset.stateCard=s.id;card.setAttribute('aria-current',String(selected.type==='state'&&selected.id===s.id))
      const name=element(card,'strong',s.id);if(d.initial===s.id)name.append(element(document.createDocumentFragment(),'small',' · Inicial'))
      element(card,'span',kinds[s.action.kind]+' · '+(s.action.capabilities??[]).map(k=>poses[k]??k).join(' / '));element(card,'small',`Permanência ${s.hold??0} ticks`)
      const outgoing=d.transitions.filter(e=>e.from===s.id||e.from==='*')
      element(card,'small',outgoing.length?outgoing.map(e=>'→ '+e.to).join(' · '):'Sem saídas')
    }
    ui.edges.replaceChildren()
    for(const e of [...d.transitions].sort((a,b)=>b.priority-a.priority||a.id.localeCompare(b.id))){
      const row=button(ui.edges,undefined,'',()=>choose('edge',e.id));row.className='behavior-edge';row.dataset.edge=e.id;row.setAttribute('aria-current',String(selected.type==='edge'&&selected.id===e.id))
      element(row,'strong',e.from+' → '+e.to);element(row,'span',e.when.map(conditionText).join(' E ')||'Sem condições');element(row,'small',`Prioridade ${e.priority} · depois ${e.after??0} ticks · recarga ${e.cooldown??0}`)
    }
    ui['add-state'].disabled=d.states.length>=64||d.transitions.length>=256
    ui['add-edge'].disabled=d.states.length<2||d.transitions.length>=256
  }
  function properties(d){
    const p=ui.properties,wasOpen=p.querySelector('details')?.open;p.replaceChildren()
    const basics=element(p,'details');basics.open=wasOpen??false;element(basics,'summary','Perfil e percepção')
    const schema=behaviorSchema.properties
    input(basics,'behavior-profile-id','ID do perfil',d.id,value=>mutate(n=>{n.id=value}))
    input(basics,'behavior-initial','Estado inicial',d.initial,value=>mutate(n=>{n.initial=value}),{choices:d.states.map(s=>[s.id,s.id])})
    for(const [key,label] of Object.entries({range:'Visão · m',halfAngle:'Meio ângulo · rad',memory:'Memória · s',capacity:'Capacidade de fatos'}))
      input(basics,'behavior-sense-'+key,label,d.senses[key],value=>mutate(n=>{n.senses[key]=value}),{type:'number',limits:schema.senses.properties[key]})
    const part=element(p,'section');part.className='behavior-inspector-part'
    if(selected.type==='edge'){
      const e=d.transitions.find(x=>x.id===selected.id);if(!e){selected={type:'state',id:d.initial};return properties(d)}
      element(part,'h2','Transição · '+e.id)
      const set=(key,value)=>mutate(n=>{n.transitions.find(x=>x.id===e.id)[key]=value},()=>({type:'edge',id:key==='id'?value:e.id}))
      input(part,'behavior-edge-id','ID',e.id,value=>set('id',value))
      input(part,'behavior-edge-from','Origem',e.from,value=>set('from',value),{choices:[['*','Qualquer estado'],...d.states.map(s=>[s.id,s.id])]})
      input(part,'behavior-edge-to','Destino',e.to,value=>set('to',value),{choices:d.states.map(s=>[s.id,s.id])})
      for(const key of ['priority','after','cooldown'])input(part,'behavior-edge-'+key,({priority:'Prioridade',after:'Após · ticks',cooldown:'Recarga · ticks'})[key],e[key]??0,value=>set(key,value),{type:'number',limits:schema.transitions.items.properties[key]})
      element(part,'h2','Condições · todas devem ocorrer')
      const list=element(part,'div');list.id='behavior-conditions'
      for(const [i,c] of e.when.entries()){
        const row=element(list,'fieldset');element(row,'legend',String(i+1))
        const condition=(key,value)=>mutate(n=>{const item=n.transitions.find(x=>x.id===e.id);item.when[i][key]=value})
        input(row,`behavior-condition-${i}-fact`,'Fato',c.fact,value=>mutate(n=>{n.transitions.find(x=>x.id===e.id).when[i]=initialBehaviorCondition(value)}),{choices:Object.entries(facts)})
        input(row,`behavior-condition-${i}-op`,'Comparação',c.op,value=>condition('op',value),{choices:behaviorComparisonOps(c.fact).map(k=>[k,ops[k]])})
        const type=studioBehaviorFacts[c.fact],choices=c.fact==='mode'?Object.entries(modeLabels):c.fact==='kind'?studioBehaviorValues.kind.map(k=>[k,k==='sight'?'Visão':'Nenhuma']):type==='boolean'?[[true,'Sim'],[false,'Não']]:undefined
        input(row,`behavior-condition-${i}-value`,'Valor',c.value,value=>condition('value',type==='boolean'?value==='true':value),{type:type==='number'?'number':'text',choices})
        button(row,`behavior-condition-${i}-remove`,'Remover condição',()=>mutate(n=>{n.transitions.find(x=>x.id===e.id).when.splice(i,1)}))
      }
      const add=button(part,'behavior-add-condition','＋ Condição',()=>mutate(n=>{n.transitions.find(x=>x.id===e.id).when.push(initialBehaviorCondition())}));add.disabled=e.when.length>=12
      button(part,'behavior-remove-edge','Excluir transição',()=>mutate(n=>{n.transitions=n.transitions.filter(x=>x.id!==e.id)},()=>({type:'state',id:d.initial})))
    }else{
      const s=selectState(d);element(part,'h2','Estado · '+s.id)
      input(part,'behavior-state-id','ID',s.id,value=>mutate(n=>renameBehaviorState(n,s.id,value),()=>({type:'state',id:value})))
      input(part,'behavior-state-kind','Comando',s.action.kind,value=>mutate(n=>{n.states.find(x=>x.id===s.id).action.kind=value}),{choices:studioBehaviorKinds.map(k=>[k,kinds[k]])})
      input(part,'behavior-state-pose','Posturas (ordem do catálogo)',s.action.capabilities??[],value=>mutate(n=>{const a=n.states.find(x=>x.id===s.id).action;if(value.length)a.capabilities=value;else delete a.capabilities}),{choices:capabilities.map(k=>[k,poses[k]??k]),multiple:true})
      input(part,'behavior-state-hold','Permanência · ticks',s.hold??0,value=>mutate(n=>{n.states.find(x=>x.id===s.id).hold=value}),{type:'number',limits:schema.states.items.properties.hold})
      const remove=button(part,'behavior-remove-state','Excluir estado',()=>mutate(n=>removeBehaviorState(n,s.id),()=>({type:'state',id:d.initial})));remove.disabled=d.states.length===1||s.id===d.initial
    }
    element(p,'small','O host observa o jogador e a memória de visão. Não há eventos de som/dano, conclusão de ações, deslocamento nem solicitações físicas. Interagir, pegar e empurrar são apenas posturas de apresentação.')
  }
  function refresh(){const d=doc();stateRows(d);properties(d);ui.json.value=JSON.stringify(d,null,2);ui.summary.textContent=d.states.length+' estados · '+d.transitions.length+' transições';ui.undo.disabled=!edits.canUndo;ui.redo.disabled=!edits.canRedo;if(id)dock.change(id,{dirty:JSON.stringify(d)!==baseline})}
  ui['add-state'].onclick=()=>{const d=doc(),from=selected.type==='state'?selectState(d).id:d.transitions.find(e=>e.id===selected.id)?.to??d.initial;let next;mutate(n=>{next=addBehaviorState(n,from,capabilities[0])},()=>({type:'state',id:next}))}
  ui['add-edge'].onclick=()=>{const d=doc(),from=selected.type==='state'?selectState(d).id:d.transitions.find(e=>e.id===selected.id)?.to??d.initial,to=d.states.find(s=>s.id!==from).id;let next;mutate(n=>{next=addBehaviorEdge(n,from,to)},()=>({type:'edge',id:next}))}
  ui.undo.onclick=()=>{edits.undo();refresh()};ui.redo.onclick=()=>{edits.redo();refresh()};ui.new.onclick=()=>mutate(n=>Object.assign(n,initialBehavior()),()=>({type:'state',id:'rest'}))
  function load(raw){const next=codec.load(raw);mutate(n=>Object.assign(n,next),()=>({type:'state',id:next.initial}))}
  ui.apply.onclick=()=>{try{load(JSON.parse(ui.json.value))}catch(e){status(errorText(e),true)}}
  ui.open.onclick=()=>ui.file.click();ui.file.onchange=async()=>{const f=ui.file.files[0];ui.file.value='';if(!f)return;try{if(f.size>65536)throw Error('Limite de 64 KiB.');load(JSON.parse(await f.text()))}catch(e){status(errorText(e),true)}}
  ui.save.onclick=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(doc(),null,2)],{type:'application/json'}));a.download='comportamento.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}
  ui.store.onclick=()=>{try{project.save('behavior',ui.key.value,doc());baseline=JSON.stringify(doc());dock.change(id,{title:ui.key.value,key:ui.key.value,dirty:false});status('Salva no projeto · '+ui.key.value)}catch(e){status(errorText(e),true)}}
  ui.return.onclick=()=>document.getElementById('lab-panel').workspaceRoutes.scene()
  function retain(){if(id&&edits)drafts.set(id,{edits,baseline,selected,key:ui.key.value})}
  return {async show(item,next){visible=true;if(id!==next){retain();id=next;const d=drafts.get(id);if(d){({edits,baseline,selected}=d);ui.key.value=d.key}else{edits=history(item?.data??initialBehavior(),codec);baseline=JSON.stringify(doc());selected={type:'state',id:doc().initial};ui.key.value=item?.key??'comportamento'}}refresh();status('Perfil nativo validado.')},hide(){if(visible)retain();visible=false},close(tab){drafts.delete(tab);if(id===tab)id=undefined}}
}
