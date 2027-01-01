import test from 'node:test'
import assert from 'node:assert/strict'
import {sceneStrip} from '../studio/workspace/scene-strip.js'

// Exact shell callbacks under a minimal DOM contract, not a browser claim.
class Element{
 constructor(tag){this.tagName=tag.toUpperCase();this.children=[];this.dataset={};this.style={};this.attrs={};this.value='';this.hidden=false;this.disabled=false}
 append(...nodes){this.children.push(...nodes)}
 prepend(node){this.children.unshift(node)}
 replaceChildren(...nodes){this.children=[...nodes]}
 setAttribute(k,v){this.attrs[k]=String(v)}
 walk(){return [this,...this.children.flatMap(n=>n.walk())]}
 contains(node){return this.walk().includes(node)}
 querySelector(selector){return this.walk().find(n=>selector==='[aria-pressed=true]'&&n.attrs['aria-pressed']==='true')}
 select(){this.selected=true} focus(){this.focused=true}
 get valueAsNumber(){return this.value===''?NaN:Number(this.value)}
}
function fixture(){
 const priorDocument=globalThis.document,priorWindow=globalThis.window
 const root=new Element('main'),view=new Element('div'),canvas=new Element('canvas')
 canvas.id='lab-canvas';root.append(view,canvas)
 const listeners=new Map()
 globalThis.document={createElement:t=>new Element(t),getElementById:id=>root.walk().find(n=>n.id===id)}
 globalThis.window={addEventListener(type,fn){const list=listeners.get(type)??[];list.push(fn);listeners.set(type,list)}}
 const fire=(type,event)=>{for(const f of listeners.get(type)??[])f(event)}
 const escape=()=>fire('keydown',{key:'Escape',target:canvas,preventDefault(){},stopImmediatePropagation(){}})
 const get=id=>root.walk().find(n=>n.id===id),count=id=>root.walk().filter(n=>n.id===id).length
 const button=(parent,txt,icon,action,key)=>{const n=new Element('button');n.textContent=txt;n.onclick=action;n.dataset.action=key;parent.append(n);return n}
 const commands=[],api={state:{revision:1,canEdit:true,voxelWorld:false},command(k,...args){
   if(k==='sceneInfo')return info
   if(k==='outline')return [{id:'scene-1',title:'Margem',active:true}]
   if(k==='sceneAction'){commands.push(args);return true}
   if(k==='materialThumbnail')return 'data:image/png;base64,'
 },catalog:()=>[{material:'stone',type:'material:stone',name:'Pedra'}]}
 let info={title:'',name:'',goals:0,steps:[],locations:[],warnings:[],terminal:true,mission:{when:'reach',title:'Encontre a saída',z:8}}
 const strip=sceneStrip({api,root,view,button,graph:{open(){}}});strip.refresh()
 const action=key=>root.walk().find(n=>n.dataset.action===key)
 return {root,canvas,get,count,action,strip,commands,escape,info,refresh:()=>strip.refresh(),dispose(){
  if(priorDocument===undefined)delete globalThis.document;else globalThis.document=priorDocument
  if(priorWindow===undefined)delete globalThis.window;else globalThis.window=priorWindow
 }}
}
test('reativar início não duplica campos e preserva rascunho; Esc fecha e reabrir cria formulário novo',()=>{
 const f=fixture()
 try{
  f.action('begin').onclick();f.get('ws-film').value='Rascunho';f.get('ws-first').value='Margem'
  f.action('begin').onclick()
  assert.equal(f.count('ws-film'),1);assert.equal(f.count('ws-first'),1)
  assert.equal(f.get('ws-film').value,'Rascunho');assert.equal(f.get('ws-first').value,'Margem')
  f.escape();assert.equal(f.get('ws-next').hidden,true);assert.equal(f.canvas.focused,true)
  f.action('begin').onclick();assert.equal(f.count('ws-film'),1);assert.equal(f.get('ws-film').value,'')
 }finally{f.dispose()}
})
test('mesmo ponto preserva rascunho; novo ponto substitui formulário e confirma somente o local atual',async()=>{
 const f=fixture()
 try{
  f.strip.operation({x:2,z:4});f.get('ws-operation').value='Ponto escolhido';f.strip.operation({x:2,z:4})
  assert.equal(f.count('ws-operation'),1);assert.equal(f.get('ws-operation').value,'Ponto escolhido')
  f.strip.operation({x:9,z:10});assert.equal(f.count('ws-operation'),1);assert.equal(f.get('ws-operation').value,'Chegar ao local')
  f.get('ws-operation').value='Nova passagem';await f.action('step').onclick()
  assert.deepEqual(f.commands,[[1,{type:'marker',x:9,z:10,label:'Nova passagem'}]])
  assert.equal(f.get('ws-next').hidden,true)
  f.strip.operation();f.get('ws-operation').value='Ativar alvo';await f.action('step').onclick()
  assert.deepEqual(f.commands[1],[1,{type:'interact',label:'Ativar alvo'}])
 }finally{f.dispose()}
})
test('reativar materiais mantém catálogo único, fechar/reabrir e aplicar continuam funcionando',async()=>{
 const f=fixture()
 try{
  f.strip.material(()=>{});f.strip.material(()=>{})
  const tiles=()=>f.root.walk().filter(n=>n.dataset.surface==='stone')
  assert.equal(tiles().length,1)
  f.escape();assert.equal(f.get('ws-next').hidden,true)
  f.strip.material(()=>{});assert.equal(tiles().length,1)
  await tiles()[0].onclick();assert.deepEqual(f.commands,[[1,{type:'material',key:'stone'}]])
  assert.equal(f.get('ws-next').hidden,true)
 }finally{f.dispose()}
})
test('missão continua preservando ajuste quando foco e clique atuam no mesmo campo',async()=>{
 const f=fixture()
 try{
  f.info.title='Jornada';f.info.name='Margem';f.refresh()
  const objective=f.get('ws-objective');objective.onfocus();f.get('ws-depth').value='11'
  objective.onclick();assert.equal(f.count('ws-depth'),1);assert.equal(f.get('ws-depth').value,'11')
  objective.value='Outra saída';await f.action('mission').onclick()
  assert.deepEqual(f.commands,[[1,{type:'mission',objective:'Outra saída',when:'reach',z:11,chapter:'',ending:'',location:null}]])
 }finally{f.dispose()}
})
