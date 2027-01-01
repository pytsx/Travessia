import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFileSync} from 'node:fs'

// Source-bound DOM wiring witness. Integration with the exact C02 Chrome
// renderer is a separate proof; this does not simulate CSS pixels.
const panel=readFileSync(new URL('../studio/motor/panel.js',import.meta.url),'utf8')
const css=readFileSync(new URL('../studio/motor/lab.css',import.meta.url),'utf8')
const start=panel.indexOf('  function focusReview(on){')
const source=panel.slice(start,panel.indexOf('\n  ui.focus.onclick',start))
function fixture(){
 function node(name){
  return {name,hidden:false,parent:null,children:[],textContent:'',
   append(...items){for(const item of items){item.detach();item.parent=this;this.children.push(item)}},
   detach(){if(this.parent){const p=this.parent;p.children.splice(p.children.indexOf(this),1);this.parent=null}},
   before(item){const p=this.parent;assert.ok(p);item.detach();item.parent=p;p.children.splice(p.children.indexOf(this),0,item)},
   replaceWith(item){const p=this.parent;assert.ok(p);item.detach();p.children.splice(p.children.indexOf(this),1,item);item.parent=p;this.parent=null},
   closest(){return this.parent}
  }
 }
 const ui=Object.fromEntries('focus info connection reviewStatus cut restart play prev next tick time rate from to range span judgment votes reason submit teach after consent reviewState suggest receipt'.split(' ').map(k=>[k,node(k)]))
 const shelf=node('shelf'),info=node('info-strip'),top=node('top'),judge=node('judge'),timeline=node('timeline'),feedback=node('feedback')
 info.append(node('prior-info'),ui.info,node('detail'))
 shelf.append(node('prior-connection'),ui.connection,node('archive'))
 top.append(ui.focus,ui.reviewStatus)
 timeline.append(ui.restart,ui.play,ui.prev,ui.next,ui.tick,ui.time,ui.rate,ui.from,ui.to,ui.range,ui.span)
 const reasonLabel=node('reason-label'),consentLabel=node('consent-label')
 reasonLabel.append(ui.reason);consentLabel.append(ui.consent)
 judge.append(ui.votes,reasonLabel,ui.submit,ui.teach)
 feedback.append(consentLabel,ui.reviewState,ui.suggest)
 const root={review:false,toggleAttribute(name,on){assert.equal(name,'data-review');this.review=on}}
 const screen={closest(){return root}},document={createComment(){return node('marker')}}
 const review=node('review');review.append(ui.cut,ui.judgment,ui.after,ui.receipt)
 ui.reviewStatus.hidden=true
 ui.info.textContent='Treino · 100000 · 900 passos a 60 Hz'
 ui.connection.textContent='Python local conectado · CMU/Rapier · 60 Hz'
 const f=new Function('ui','screen','document','review','let focused=false;const moved=[];'+source+';return focusReview')(ui,screen,document,review)
 return {f,ui,root,review,info,shelf,top}
}
test('focused supervision exposes the original scenario and trainer status nodes, not a second status source',()=>{
 const {f,ui,root}=fixture();const scenario=ui.info,trainer=ui.connection
 f(true)
 assert.equal(root.review,true)
 assert.equal(ui.reviewStatus.hidden,false)
 assert.deepEqual(ui.reviewStatus.children,[scenario,trainer])
 assert.equal(scenario.parent,ui.reviewStatus);assert.equal(trainer.parent,ui.reviewStatus)
 assert.equal(scenario.textContent,'Treino · 100000 · 900 passos a 60 Hz')
 assert.equal(trainer.textContent,'Python local conectado · CMU/Rapier · 60 Hz')
})
test('focus toggle restores exact original nodes, order, errors and updates across repeated cycles',()=>{
 const {f,ui,root,info,shelf}=fixture();const originalInfo=[...info.children],originalShelf=[...shelf.children]
 for(let i=0;i<3;i++){
  f(true);assert.equal(ui.info.parent,ui.reviewStatus)
  ui.info.textContent='Falha física de teste '+i
  ui.connection.textContent='Modo offline · abra Treinar.cmd para treinar.'
  f(false)
  assert.equal(root.review,false);assert.equal(ui.reviewStatus.hidden,true)
  assert.deepEqual(info.children,originalInfo);assert.deepEqual(shelf.children,originalShelf)
  assert.equal(ui.info.textContent,'Falha física de teste '+i)
  assert.match(ui.connection.textContent,/Modo offline/)
  assert.equal(ui.reviewStatus.children.length,0)
 }
})
test('status source retains accessibility semantics and compact responsive presentation rules',()=>{
 assert.match(panel,/data-m="info" role="status"/)
 assert.match(panel,/data-m="connection" aria-live="polite"/)
 assert.match(panel,/data-m="reviewStatus"[^>]*hidden/)
 assert.match(css,/\.ml-review-status\s*\{[^}]*flex-wrap:wrap/)
 assert.match(css,/\.ml-review-status\s*\{[^}]*overflow-wrap:anywhere/)
 assert.match(css,/\.ml-review-status\s*\{[^}]*min-width:0/)
 // Existing detailed technical info strip remains hidden in focus;
 // the authoritative same nodes move out before this rule applies.
 assert.match(css,/#ws\[data-review\][^\n]+\.ml-info[^\n]+display:none!important/)
 assert.doesNotMatch(css,/\.ml-review-status[^\n]*display:none/)
})
