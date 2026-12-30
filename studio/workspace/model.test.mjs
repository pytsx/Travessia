import test from 'node:test'
import assert from 'node:assert/strict'
import {matches, preferences} from './model.js'
import {campaignPanelVisibility} from './layout.js'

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
