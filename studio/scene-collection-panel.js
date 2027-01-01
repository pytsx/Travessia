import {emptyStudioSceneCollection,editStudioSceneCollectionDraft,validateStudioSceneCollection,studioSceneCollectionCodec} from './scene-collection-authoring.js'

const node=(tag,text)=>{const e=document.createElement(tag);if(text)e.textContent=text;return e}
const option=(value,text)=>{const e=node('option',text);e.value=value;return e}
const signature=value=>JSON.stringify(value??null)
// A modular authoring panel, deliberately not a second workspace or player.
// Host ports supply/capture the existing world document and commit through
// its collection history. Only validated JSON may be shared or reopened.
export function mountSceneCollectionPanel(container,{read,commit,currentWorld,saveJson,canEdit,revision,canUndo=()=>false,canRedo=()=>false,undo=()=>{},redo=()=>{},preflight,openWorld}){
 const panel=node('details'),heading=node('summary','Coleção de cenas · referências'),status=node('output'),error=node('output'),fields=node('fieldset')
 status.id='lab-collection-status';error.id='lab-collection-error';error.setAttribute('aria-live','polite');panel.append(heading,status,fields,error)
 let baseline=signature(read()),draft=structuredClone(read()??emptyStudioSceneCollection()),selected=draft.entry,anchor=null,diagnostic=null,pending=false,seen=revision?.(),importTicket=0
 const controls={};const editable=()=>canEdit()&&!pending;function select(id,title,parent=fields){const label=node('label',title),input=node('select');input.id='lab-collection-'+id;label.append(input);parent.append(label);controls[id]=input;return input}
 function input(id,title,type='text',parent=fields){const label=node('label',title),el=node('input');el.id='lab-collection-'+id;el.type=type;label.append(el);parent.append(label);controls[id]=el;return el}
 function button(id,title,fn,parent=fields){const el=node('button',title);el.id='lab-collection-'+id;el.type='button';el.onclick=()=>attempt(fn);parent.append(el);controls[id]=el;return el}
 const topology=select('topology','Estrutura');topology.append(option('sequence','Sequência ordenada'),option('graph','Grafo com ramificações explícitas'));topology.onchange=()=>attempt(()=>change({type:'topology',value:topology.value}))
 const sceneChoice=select('scene','Cena autorada'),title=input('title','Título da cena');title.maxLength=80
 sceneChoice.onchange=()=>{selected=sceneChoice.value;anchor=null;render()}
 button('add-scene','Adicionar cena atual',()=>change({type:'add-scene',title:'Cena '+(draft.scenes.length+1),world:currentWorld()}))
 button('replace-world','Atualizar instantâneo da cena',()=>change({type:'replace-snapshot',scene:selected,world:currentWorld()}))
 button('open-world','Abrir instantâneo no editor',()=>{if(!openWorld)throw Error('Editor indisponível.');if(signature(draft)!==baseline)throw Error('Aplique ou descarte o rascunho antes de abrir a cena.');return runAsync(()=>openWorld(structuredClone(source(selected).world)))})
 button('rename','Salvar título',()=>change({type:'rename-scene',scene:selected,title:title.value}))
 button('entry','Definir como cena inicial',()=>change({type:'entry',scene:selected}))
 button('remove-scene','Remover cena',()=>change({type:'remove-scene',scene:selected}))
 const anchors=node('fieldset');fields.append(anchors);anchors.append(node('legend','Âncoras de referência'))
 const anchorChoice=select('anchor','Âncora',anchors);anchorChoice.onchange=()=>{anchor=anchorChoice.value;render()}
 const anchorLabel=input('anchor-label','Nome da âncora','text',anchors);anchorLabel.maxLength=80
 const x=input('anchor-x','X (m)','number',anchors),z=input('anchor-z','Z (m)','number',anchors),yaw=input('anchor-yaw','Rumo (graus)','number',anchors)
 for(const e of [x,z])e.step='.1';yaw.step='1';yaw.min='-180';yaw.max='180'
 const spawn=()=>({version:1,x:x.valueAsNumber,z:z.valueAsNumber,yaw:yaw.valueAsNumber*Math.PI/180})
 button('add-anchor','Adicionar âncora',()=>change({type:'add-anchor',scene:selected,label:anchorLabel.value,spawn:spawn()}),anchors)
 button('update-anchor','Atualizar âncora',()=>change({type:'update-anchor',scene:selected,anchor,label:anchorLabel.value,spawn:spawn()}),anchors)
 button('remove-anchor','Remover âncora',()=>change({type:'remove-anchor',scene:selected,anchor}),anchors)
 const links=node('fieldset');fields.append(links);links.append(node('legend','Ligações dirigidas'))
 const from=select('from','Origem',links),to=select('to','Destino',links),mode=select('mode','Intenção de passagem',links)
 mode.append(option('continuous','Contínua · preflight nativo pendente'),option('discrete','Discreta · host ainda necessário'))
 const endpoint=value=>{const [scene,anchor]=value.split(':');return {scene,anchor}}
 button('add-link','Adicionar ligação',()=>change({type:'add-link',from:endpoint(from.value),to:endpoint(to.value),mode:mode.value}),links)
 const linkList=node('ol');linkList.id='lab-collection-links';links.append(linkList)
 const preview=node('output');preview.id='lab-collection-preview';links.append(preview)
 const choice=select('diagnostic-link','Ligação para verificar apoio',links),receipt=node('output');receipt.id='lab-collection-preflight-result';receipt.setAttribute('aria-live','polite');links.append(receipt)
 button('preflight','Verificar âncoras (não jogável)',()=>{if(!preflight||!choice.value)throw Error('Escolha uma ligação.');if(signature(draft)!==baseline)throw Error('Aplique o rascunho antes de verificar.');const source=structuredClone(read()),id=choice.value;diagnostic=null;return runAsync(async()=>{const result=await preflight(source,id);if(signature(read())===signature(source))diagnostic=result;render()})},links)
 button('undo','Desfazer coleção',()=>{if(signature(draft)!==baseline)throw Error('Descarte o rascunho antes de desfazer.');undo();sync()})
 button('redo','Refazer coleção',()=>{if(signature(draft)!==baseline)throw Error('Descarte o rascunho antes de refazer.');redo();sync()})
 const apply=button('apply','Aplicar coleção',()=>{const accepted=validateStudioSceneCollection(draft);commit(accepted.document);baseline=signature(accepted.document);draft=structuredClone(accepted.document);render()})
 button('discard','Descartar rascunho',()=>{draft=structuredClone(read()??emptyStudioSceneCollection());baseline=signature(read());selected=draft.entry;anchor=null;render()})
 const exportButton=button('save','Salvar coleção JSON',()=>{const accepted=validateStudioSceneCollection(draft);if(signature(accepted.document)!==baseline)throw Error('Aplique o rascunho antes de salvar.');saveJson(JSON.stringify(accepted.document,null,2))})
 const file=input('file','Abrir coleção JSON','file');file.accept='.json,application/json'
 file.onchange=async()=>{
  const source=file.files?.[0];file.value='';if(!source)return
  if(!editable()){error.value='Pause antes de abrir.';return}
  const ticket=++importTicket,stamp=revision?.(),before=signature(read()),local=signature(draft)
  return runAsync(async()=>{
   if(source.size>2*1024*1024)throw Error('Coleção maior que 2 MiB.')
   const accepted=studioSceneCollectionCodec.load(await source.text())
   if(ticket!==importTicket||!canEdit()||revision?.()!==stamp||signature(read())!==before||signature(draft)!==local)
    throw Error('A coleção mudou durante a leitura. Abra o arquivo novamente.')
   commit(accepted);diagnostic=null;draft=structuredClone(accepted);baseline=signature(accepted);selected=draft.entry;anchor=null;render()
  })
 }
 function attempt(fn){try{if(!editable())throw Error('Pause antes de editar a coleção.');fn();error.value=''}catch(e){error.value=e.message}}
 async function runAsync(fn){pending=true;render();try{await fn();error.value=''}catch(e){error.value=e.message}finally{pending=false;render()}}
 function change(op){diagnostic=null;const next=editStudioSceneCollectionDraft(draft,op);draft=next.draft;if(op.type.includes('scene')||op.type==='entry'){selected=next.selection??draft.entry;anchor=null}else if(op.type.includes('anchor'))anchor=next.selection??null;render()}
 const source=id=>draft.documents.find(d=>d.id===draft.scenes.find(s=>s.id===id)?.document)
 function render(){
  fields.disabled=!editable();topology.value=draft.topology
  if(!source(selected))selected=draft.entry??draft.scenes[0]?.id??null
  sceneChoice.replaceChildren(...draft.scenes.map(s=>option(s.id,source(s.id).title+(s.id===draft.entry?' · início':''))));sceneChoice.value=selected??''
  const doc=source(selected);title.value=doc?.title??'';for(const id of ['replace-world','rename','entry','remove-scene','open-world'])controls[id].disabled=!doc;controls['add-scene'].disabled=draft.scenes.length>=8;anchors.disabled=!doc
  if(!doc?.anchors.some(a=>a.id===anchor))anchor=doc?.anchors[0]?.id??null
  anchorChoice.replaceChildren(...(doc?.anchors??[]).map(a=>option(a.id,a.label)));anchorChoice.value=anchor??''
  const a=doc?.anchors.find(a=>a.id===anchor);anchorLabel.value=a?.label??'Âncora';x.value=String(a?.spawn.x??0);z.value=String(a?.spawn.z??0);yaw.value=String((a?.spawn.yaw??0)*180/Math.PI)
  controls['add-anchor'].disabled=!doc||doc.anchors.length>=16;controls['remove-anchor'].disabled=!a||doc.anchors.length<=1;controls['update-anchor'].disabled=!a
  const choices=draft.scenes.flatMap(s=>source(s.id).anchors.map(a=>[s.id+':'+a.id,source(s.id).title+' · '+a.label]));for(const el of [from,to]){const before=el.value;el.replaceChildren(...choices.map(([id,name])=>option(id,name)));if(choices.some(([id])=>id===before))el.value=before}
  controls['add-link'].disabled=draft.scenes.length<2||draft.transitions.length>=32;linkList.replaceChildren(...draft.transitions.map(t=>{const line=node('li',`${source(t.from.scene)?.title} · ${source(t.from.scene)?.anchors.find(a=>a.id===t.from.anchor)?.label} → ${source(t.to.scene)?.title} · ${source(t.to.scene)?.anchors.find(a=>a.id===t.to.anchor)?.label} (${t.mode==='continuous'?'contínua':'discreta'}) `);const remove=node('button','Remover');remove.type='button';remove.onclick=()=>attempt(()=>change({type:'remove-link',link:t.id}));line.append(remove);return line}))
  let problem=null;try{const c=validateStudioSceneCollection(draft).collection;preview.value=c.order?'Ordem: '+c.order.map(id=>source(id).title).join(' → '):`${c.definition.transitions.length} ligações · escolha explícita pelo host.`}catch(e){problem=e.message;preview.value='Rascunho incompleto: '+problem}
  const prior=choice.value;choice.replaceChildren(...draft.transitions.map(t=>option(t.id,source(t.from.scene).title+' → '+source(t.to.scene).title)));if(draft.transitions.some(t=>t.id===prior))choice.value=prior
  const dirty=signature(draft)!==baseline;controls.undo.disabled=dirty||!canUndo();controls.redo.disabled=dirty||!canRedo();controls['open-world'].disabled=dirty||!doc||!openWorld;controls.preflight.disabled=dirty||!!problem||!draft.transitions.length||!preflight;receipt.value=diagnostic?`${diagnostic.link} · Origem: ${diagnostic.source.status} ${diagnostic.source.reason??''} · Destino: ${diagnostic.destination.status} ${diagnostic.destination.reason??''} · Transição NÃO jogável: ${diagnostic.remaining.join(', ')}.`:pending?'Verificação em andamento…':'Nenhuma verificação · não comprova passagem entre mapas.';status.value=`${draft.scenes.length} cenas · ${draft.transitions.length} ligações · ${dirty?'rascunho':'salvo'}. Apenas referências/JSON: travessia entre mapas requer preflight físico.`;apply.disabled=!!problem||!dirty;exportButton.disabled=!!problem||dirty
 }
 function sync(){if(!canEdit())importTicket++;if(revision&&seen===revision()){fields.disabled=!editable();return}seen=revision?.();const value=signature(read());if(value!==baseline){diagnostic=null;baseline=value;draft=structuredClone(read()??emptyStudioSceneCollection());selected=draft.entry;anchor=null;render()}fields.disabled=!editable()}
 container.append(panel);render();return {sync,dispose(){importTicket++;panel.remove()}}
}
