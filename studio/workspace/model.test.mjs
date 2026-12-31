import test from 'node:test'
import assert from 'node:assert/strict'
import {matches, preferences} from './model.js'
import {campaignPanelVisibility} from './layout.js'
import {projectRewardReferences} from '../reward-links.js'

test('busca inclui acentos, termos em ordem livre, tipo e id',()=>{
  assert.ok(matches(' #78 ARVore ', 'Árvore · Small', '#78'))
  assert.equal(matches('árvore #71','Árvore',' #78'),false)
  assert.ok(matches('','Objetos'))
})
test('preferências corrompidas não contaminam o projeto nem quebram a área de trabalho',()=>{
  const defaults=preferences()
  assert.deepEqual(preferences(null),defaults)
  const input={left:9000,right:NaN,bottom:-13,leftHidden:'true',favorites:['actor','actor',null],entities:[{}]}
  assert.deepEqual(preferences(input),{...defaults,left:390,bottom:142,favorites:['actor']})
  assert.equal(input.favorites.length,3)
})

test('Campaign trigger follows the presented inspector, not a hidden story form',()=>{
 const story={hidden:false},inspector={hidden:false},right={hidden:false},trigger={pressed:null,setAttribute(k,v){assert.equal(k,'aria-pressed');this.pressed=v}}
 const campaign=campaignPanelVisibility(story,inspector,right,trigger)
 const check=visible=>{campaign.sync();assert.equal(campaign.visible(),visible);assert.equal(trigger.pressed,String(visible))}
 check(true)
 inspector.hidden=true;check(false) // World selected; form is open but not presented.
 inspector.hidden=false;check(true) // Return to visible form.
 right.hidden=true;check(false) // Maximized view, hidden or narrow side panel.
 right.hidden=false;check(true)
 story.hidden=true;check(false) // Explicit close/return to scene.
})

test('a cena inicia sem formulários e as escolhas explícitas de layout sobrevivem',()=>{
  const defaults=preferences()
  assert.ok(defaults.leftHidden&&defaults.rightHidden)
  const saved=preferences({...defaults,rightHidden:false})
  assert.ok(saved.leftHidden&&!saved.rightHidden)
})

test('mapa de direção deriva convergência, duelo, condição e ponte dos dados da visita',async()=>{
  const {events}=await import('./story-map.js')
  const mission={when:'talk',actor:3,opponent:4,title:'Ouvir',x:0,z:0,radius:1,
    echo:{item:'Luz',line:'Voltou!'},reply:{first:'Lutar',second:'Poupar',reward:'Folha'},reward:'Chave'}
  const chapters=[{id:'a',mission,mode:'continuous',cues:[],speaker:'Lia',enemy:'Vigia'},{id:'b',title:'Jardim',cues:[]}]
  const {nodes,edges}=events(projectRewardReferences(chapters))
  const path=(a,b)=>edges.some(([from,to])=>from.kind===a&&to.kind===b)
  assert.ok(path('condition','speech')&&path('speech','choice'))
  assert.ok(path('choice','combat')&&path('combat','exit')&&path('choice','exit'))
  assert.ok(path('next','scene'))
  assert.equal(nodes.filter(n=>n.kind==='reward').length,2)
  assert.equal(nodes.find(n=>n.kind==='speech').actor,3)
  assert.equal(nodes.find(n=>n.kind==='exit').title,'Cruzar a ponte')
})

test('story map traces only preceding reward nodes to conditional speech',async()=>{
 const {events}=await import('./story-map.js')
 const base={when:'talk',actor:1,title:'Ouvir',x:0,z:0,radius:1}
 const chapters=[{id:'a',title:'Bosque',mission:{...base,reward:'Chave',reply:{first:'Sim',second:'Não',reward:'Folha'}},mode:'discrete',cues:[]},
 {id:'b',title:'Rio',mission:{...base,reward:'Folha',echo:{item:'Folha',line:'Voltou!'}},mode:'discrete',cues:[]},
 {id:'c',title:'Jardim',mission:{...base,reward:'Antes',echo:{item:'Ausente',line:'Voltou!'}},cues:[]}]
 const projected=projectRewardReferences(chapters)
 assert.deepEqual(projected.map(c=>c.rewardSources.map(p=>[p.id,p.choice,p.item])),[[],[['a','alternative','Folha']],[]])
 assert(chapters.every(c=>!Object.hasOwn(c,'rewardSources')))
 const {nodes,references}=events(projected)
 assert.equal(references.length,1)
 assert.equal(references[0][0].ch.id,'a');assert.equal(references[0][0].action,'alternative')
 assert.equal(references[0][1].ch.id,'b');assert.equal(references[0][1].missing,false)
 assert(nodes.find(n=>n.kind==='condition'&&n.ch.id==='c').missing)
})

test('DAG graph links each choice to its actual destination and path-specific reward',async()=>{
 const {events}=await import('./story-map.js'),base={when:'talk',actor:1,title:'Ouvir',x:0,z:0,radius:1}
 const chapters=[{id:'a',title:'Bosque',mission:{...base,reward:'Chave',reply:{first:'Sim',second:'Não',reward:'Folha'},routes:{version:1,first:'ab',second:'ac'}},links:[{id:'ab',to:'b'},{id:'ac',to:'c'}],cues:[]},
 {id:'b',title:'Rio',mission:{...base,echo:{item:'Chave',line:'Chave'}},links:[],cues:[]},
 {id:'c',title:'Jardim',mission:{...base,echo:{item:'Folha',line:'Folha'}},links:[],cues:[]}]
 const {edges,references}=events(projectRewardReferences(chapters))
 assert.deepEqual(edges.filter(([a,b])=>a.kind==='next'&&b.kind==='scene').map(([a,b])=>[a.ch.id,b.ch.id]),[['a','b'],['a','c']])
 assert.equal(edges.filter(([a,b])=>a.ch.id==='b'&&b.ch.id==='c').length,0)
 assert.deepEqual(references.map(([a,b])=>[a.action,b.ch.id]),[['reward','b'],['alternative','c']])
})
