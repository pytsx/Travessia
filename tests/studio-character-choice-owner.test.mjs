import test from 'node:test'
import assert from 'node:assert/strict'
import {history} from '../studio/history.js'
import {blank,validate} from '../studio/world.js'
import {authorChapter} from '../studio/authoring/chapters.js'
import {sceneAction,sceneInfo} from '../studio/authoring/scene-actions.js'
import {characterPreset} from '../studio/encounter-panel.js'
import {campaignData,campaignRewardChapters} from '../studio/campaign.js'
import {sceneStrip} from '../studio/workspace/scene-strip.js'

// Exact workspace handlers and document/history ports under a minimal DOM:
// not a claim of Chromium, visual layout, Play, or published-runtime testing.
class Element{
 constructor(tag){this.tagName=tag.toUpperCase();this.children=[];this.dataset={};this.style={};this.attrs={};this.value='';this.hidden=false;this.disabled=false}
 append(...nodes){this.children.push(...nodes)} prepend(node){this.children.unshift(node)}
 replaceChildren(...nodes){this.children=nodes}
 setAttribute(k,v){this.attrs[k]=String(v)}
 walk(){return [this,...this.children.flatMap(n=>n.walk())]}
 contains(n){return this.walk().includes(n)}
 querySelector(s){return this.walk().find(n=>s==='[aria-pressed=true]'&&n.attrs['aria-pressed']==='true')}
 select(){} focus(){} get valueAsNumber(){return Number(this.value)}
}
function fixture(){
 const previous={document:globalThis.document,window:globalThis.window}
 const root=new Element('main'),view=new Element('div'),canvas=new Element('canvas'),card=new Element('div')
 canvas.id='lab-canvas';root.append(view,canvas,card)
 const get=id=>root.walk().find(n=>n.id===id)
 globalThis.document={createElement:t=>new Element(t),getElementById:get}
 globalThis.window={addEventListener(){}}
 const d=blank()
 for(const id of [1,2])d.entities.push({id,kind:'actor',x:id*2,y:0,z:5,solid:true,scale:1,yaw:0,character:{role:'guide',life:80,strike:0,name:'Guia',line:'Siga o caminho.'}})
 authorChapter(d,{type:'start',title:'Campanha',chapter:'Origem',id:'proof-12345'})
 authorChapter(d,{type:'mission',title:'Campanha',chapter:'Origem',mission:{title:'Escolha',when:'talk',actor:1,x:0,z:1,radius:1,reward:'Chave',reply:{first:'Original',second:'Não',reward:'Folha'}}})
 const h=history(d,{load:validate,validate}),commands=[]
 let revision=1,selected='1',canEdit=true,closed=false
 const api={state:{get revision(){return revision},get selected(){return selected},get canEdit(){return canEdit},voxelWorld:false},get selected(){return selected},
  command(k,...args){
   if(k==='sceneInfo')return {...sceneInfo(h.document),warnings:[]}
   if(k==='outline'){const data=campaignData(h.document);return campaignRewardChapters(data).map(c=>({...c,active:c.id===data.active}))}
   if(k==='sceneAction'){commands.push(args);assert.equal(args[0],revision);h.edit(x=>sceneAction(x,args[1],Number(selected)));revision++;return true}
  },catalog:()=>[]}
 const button=(parent,txt,icon,action,key)=>{const n=new Element('button');n.textContent=txt;n.onclick=action;n.dataset.action=key;parent.append(n);return n}
 const strip=sceneStrip({root,view,api,button,graph:{open(){}}})
 const reopen=()=>{
  card.hidden=false;card.replaceChildren();closed=false
  for(const [k,v] of Object.entries({name:'Guia',role:'guide',line:'Siga o caminho.',response:'talk',life:'80',strike:'0',sight:'8',memory:'2'})){const n=new Element('input');n.id='cast-'+k;n.value=v;card.append(n)}
  strip.refresh();strip.choices(card,()=>{closed=true;card.hidden=true})
 }
 const edit=fn=>{h.edit(fn);revision++;strip.refresh()}
 const submit=()=>card.walk().find(n=>n.dataset.action==='choice').onclick()
 const denied=()=>{const feedback=card.walk().find(n=>n.attrs.role==='alert');assert.match(feedback.textContent,/Reabra.*Rascunho preservado/);assert.equal(feedback.style.display,'block');assert.equal(feedback.style.minHeight,'2.7em')}
 const assertNoWrite=async(before,draft)=>{await submit();assert.deepEqual(h.document,before);assert.equal(commands.length,0);assert.equal(get('ws-answer-a').value,draft);assert.equal(closed,false);denied()}
 return {h,commands,get,reopen,edit,submit,assertNoWrite,card,strip,api,
  undo(){h.undo();revision++;strip.refresh()},
  select(value){selected=value;strip.refresh()},
  block(){canEdit=false;strip.refresh()},
  reopenSave(){return validate(JSON.parse(JSON.stringify(h.document)))},
  closed:()=>closed,
  dispose(){for(const k of Object.keys(previous)){if(previous[k]===undefined)delete globalThis[k];else globalThis[k]=previous[k]}}}
}
function withFixture(fn){return async()=>{const f=fixture();try{await fn(f)}finally{f.dispose()}}}

test('Undo no mesmo ator não reenfileira a escolha desfeita; rascunho continua intacto',withFixture(async f=>{
 f.edit(x=>authorChapter(x,{type:'mission',title:'Campanha',chapter:'Origem',mission:{...x.mission,reply:{...x.mission.reply,first:'Revisão desfeita'}}}))
 f.reopen();assert.equal(f.get('ws-answer-a').value,'Revisão desfeita')
 f.undo();assert.equal(f.h.document.mission.reply.first,'Original')
 await f.assertNoWrite(f.h.document,'Revisão desfeita')
 assert.deepEqual(f.reopenSave(),f.h.document)
}))
test('trocar seleção rejeita a escolha antiga sem mudar outro ator',withFixture(async f=>{
 f.reopen();f.get('ws-answer-a').value='Rascunho de 1';f.select('2')
 await f.assertNoWrite(f.h.document,'Rascunho de 1')
}))
test('trocar cena com ator de mesmo ID rejeita escolha antiga',withFixture(async f=>{
 f.reopen();f.get('ws-answer-a').value='Rascunho da origem'
 const actor=f.h.document.entities.find(e=>e.id===1)
 const beforeScene=f.h.document.campaign.active
 f.edit(x=>authorChapter(x,{type:'append',chapter:'Destino'}))
 f.edit(x=>{x.entities= x.entities.filter(e=>e.id!==1);x.entities.push(actor)})
 assert.notEqual(f.h.document.campaign.active,beforeScene)
 assert.equal(f.h.document.entities.find(e=>e.id===1).kind,'actor')
 await f.assertNoWrite(f.h.document,'Rascunho da origem')
}))
test('Aplicar comportamento no mesmo cartão preserva o comando já gravado e exige reabrir a escolha',withFixture(async f=>{
 f.reopen();f.get('ws-answer-a').value='Ainda digitando'
 f.edit(x=>characterPreset(x,x.entities.find(e=>e.id===1),'guide',{name:'Guia novo',line:'Nova fala',life:80,strike:0,response:'talk'}))
 assert.equal(f.h.document.entities[0].character.name,'Guia novo')
 await f.assertNoWrite(f.h.document,'Ainda digitando')
}))
test('bloquear edição impede comando de cartão antigo',withFixture(async f=>{
 f.reopen();f.get('ws-answer-a').value='Rascunho';f.block()
 await f.assertNoWrite(f.h.document,'Rascunho')
}))
test('escolha atual confirma uma ação, salva/reabre e Undo restaura exatamente',withFixture(async f=>{
 const original=f.h.document
 f.reopen();f.get('ws-answer-a').value='Escolha nova';await f.submit()
 assert.equal(f.commands.length,1);assert.equal(f.h.document.mission.reply.first,'Escolha nova');assert.equal(f.closed(),true)
 assert.deepEqual(f.reopenSave(),f.h.document)
 f.undo();assert.deepEqual(f.h.document,original)
}))
