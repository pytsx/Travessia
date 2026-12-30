import test from 'node:test'
import assert from 'node:assert/strict'
import {defineGameCursorTheme,mountGameCursor} from '../engine/src/game-cursor.js'

class Target {
 constructor(){this.listeners=new Map()}
 addEventListener(type,fn,options){const list=this.listeners.get(type)??[];list.push({fn,options});this.listeners.set(type,list)}
 removeEventListener(type,fn){this.listeners.set(type,(this.listeners.get(type)??[]).filter(v=>v.fn!==fn))}
 emit(type,event={}){for(const {fn} of this.listeners.get(type)??[])fn(event)}
 count(){return [...this.listeners.values()].reduce((n,list)=>n+list.length,0)}
}
class Element extends Target {
 constructor(doc,tag){super();this.ownerDocument=doc;this.tag=tag;this.attrs=new Map();this.dataset={};this.children=[];this.hidden=false;this.style={setProperty(k,v){this[k]=v}};this.animations=[]}
 setAttribute(k,v){this.attrs.set(k,String(v))}
 hasAttribute(k){return this.attrs.has(k)}
 removeAttribute(k){this.attrs.delete(k)}
 append(...nodes){for(const n of nodes){n.parent=this;this.children.push(n)}}
 remove(){if(this.parent)this.parent.children=this.parent.children.filter(n=>n!==this);this.parent=null}
 contains(n){for(;n;n=n.parent)if(n===this)return true;return false}
 closest(selector){
  for(let n=this;n;n=n.parent){
   if(selector.startsWith('input')&&(['input','textarea','select'].includes(n.tag)||n.attrs.has('data-native-cursor')||n.attrs.get('contenteditable')==='true'))return n
   if(selector.startsWith('button')&&(['button','summary','a'].includes(n.tag)||n.attrs.get('role')==='button'))return n
   if(selector.startsWith(':disabled')&&(n.disabled||n.attrs.get('aria-disabled')==='true'))return n
  }
  return null
 }
 animate(frames,options){const record={frames,options,canceled:false,cancel(){this.canceled=true}};this.animations.push(record);return record}
}
function fixture({reduced=false,motion=true,theme}={}){
 const doc=new Target(),win=new Target(),pref=new Target();let clock=100
 doc.defaultView=win;doc.hidden=false;doc.pointerLockElement=null;win.performance={now:()=>clock};win.innerWidth=1000;win.innerHeight=700;pref.matches=reduced;win.matchMedia=()=>pref
 doc.createElement=tag=>new Element(doc,tag);doc.createElementNS=(_,tag)=>doc.createElement(tag)
 doc.head=doc.createElement('head');const root=doc.createElement('body'),surface=doc.createElement('canvas'),button=doc.createElement('button'),input=doc.createElement('input')
 root.append(surface,button,input);doc.under=surface;doc.elementFromPoint=()=>doc.under
 const cursor=mountGameCursor({root,surface,dragButtons:[2],motion,theme})
 const overlay=root.children.at(-1),ring=overlay.children[0],burst=overlay.children[1]
 const event=(type,target=surface,extra={})=>{doc.under=target;doc.emit(type,{target,clientX:100,clientY:200,pointerType:'mouse',isPrimary:true,isTrusted:true,pointerId:1,button:0,buttons:0,...extra})}
 return {doc,win,pref,root,surface,button,input,cursor,overlay,ring,burst,event,clock:n=>{clock=n}}
}
test('cursor theme is bounded/immutable and state does not allocate a new overlay',()=>{
 assert.equal(defineGameCursorTheme().size,28);assert.ok(Object.isFrozen(defineGameCursorTheme()))
 for(const bad of [{size:41},{pressScale:0},{pulseMs:-1},{fill:'url(x)'},{unknown:true}])assert.throws(()=>defineGameCursorTheme(bad))
 const f=fixture()
 assert.ok(f.overlay.hidden);assert.equal(f.root.children.length,4)
 f.event('pointermove')
 assert.equal(f.overlay.style.transform,'translate3d(98.25px,198.25px,0)');assert.equal(f.overlay.attrs.get('aria-hidden'),'true')
 const transform=f.overlay.style.transform
 for(const state of ['action','invalid','build','default']){f.cursor.setSurfaceState(state);assert.equal(f.overlay.dataset.state,state);assert.equal(f.overlay.style.transform,transform)}
 assert.equal(f.root.children.length,4);assert.throws(()=>f.cursor.setSurfaceState('other'))
 f.event('pointermove',f.button);assert.equal(f.overlay.dataset.state,'action')
 f.button.disabled=true;f.event('pointermove',f.button);assert.equal(f.overlay.dataset.state,'invalid')
 f.event('pointermove',f.input);assert.ok(f.overlay.hidden);assert.ok(!f.root.hasAttribute('data-travessia-cursor-active'))
 f.cursor.dispose()
})
test('real press/release shape is stable; orbit drag, cancellation and native exclusions restore safely',()=>{
 const f=fixture()
 f.event('pointerdown',f.surface,{buttons:1});assert.equal(f.overlay.dataset.pressed,'true');const transform=f.overlay.style.transform
 f.event('pointerup');assert.equal(f.overlay.dataset.pressed,'false');assert.equal(f.overlay.style.transform,transform);assert.equal(f.ring.animations.length,1)
 f.event('pointerdown',f.surface,{button:2,buttons:2});assert.equal(f.overlay.dataset.state,'drag');assert.ok(f.ring.animations[0].canceled)
 f.event('pointermove',f.surface,{button:2,buttons:2});assert.equal(f.overlay.dataset.state,'drag')
 f.event('pointerup',f.surface,{button:2});assert.equal(f.overlay.dataset.state,'default');assert.equal(f.ring.animations.length,1)
 f.event('pointerdown',f.surface,{buttons:1});f.event('pointercancel');assert.ok(f.overlay.hidden);assert.equal(f.overlay.dataset.pressed,'false')
 f.event('pointermove',f.surface,{pointerType:'touch'});assert.ok(f.overlay.hidden)
 f.event('pointermove',f.surface,{pointerType:'pen'});assert.ok(f.overlay.hidden)
 f.event('pointermove');assert.ok(!f.overlay.hidden)
 f.doc.pointerLockElement=f.surface;f.doc.emit('pointerlockchange');assert.ok(f.overlay.hidden)
 f.event('pointermove');assert.ok(f.overlay.hidden);f.doc.pointerLockElement=null
 f.doc.fullscreenElement=f.surface;f.doc.emit('fullscreenchange');f.event('pointermove');assert.ok(f.overlay.hidden);f.doc.fullscreenElement=null
 f.event('pointermove');f.win.emit('blur');assert.ok(f.overlay.hidden)
 f.event('pointermove');f.doc.hidden=true;f.doc.emit('visibilitychange');assert.ok(f.overlay.hidden);f.doc.hidden=false
 f.event('pointermove');f.doc.emit('pointerout',{relatedTarget:null});assert.ok(f.overlay.hidden)
 for(const list of f.doc.listeners.values())for(const {options} of list)if(options){assert.equal(options.passive,true);assert.equal(options.capture,true)}
 f.cursor.dispose();f.cursor.dispose();assert.equal(f.root.children.length,3);assert.equal(f.doc.head.children.length,0);assert.equal(f.doc.count()+f.win.count()+f.pref.count(),0)
 assert.ok(!f.root.hasAttribute('data-travessia-cursor-host'))
})
test('reduced motion preference and host override suppress pulse, update live, lost capture cannot stick',()=>{
 const f=fixture({reduced:true})
 f.event('pointerdown',f.surface,{buttons:1});f.event('pointerup');assert.equal(f.overlay.dataset.reduced,'true');assert.equal(f.ring.animations.length,0)
 f.pref.matches=false;f.pref.emit('change');f.event('pointerdown',f.surface,{buttons:1});f.event('pointerup');assert.equal(f.ring.animations.length,1)
 f.event('pointerdown',f.surface,{buttons:1});f.doc.emit('lostpointercapture',{pointerId:1});assert.equal(f.overlay.dataset.pressed,'false')
 f.event('pointerup');assert.equal(f.ring.animations.length,1);f.cursor.dispose()
 const g=fixture({motion:false});g.event('pointerdown',g.surface,{buttons:1});g.event('pointerup');assert.equal(g.ring.animations.length,0);g.cursor.dispose()
})
test('configured organic microburst differentiates admissible, invalid and neutral clicks without confirming actions',()=>{
 const f=fixture({theme:{clickEffect:'ring-burst'}})
 assert.equal(f.burst.children.length,4)
 f.cursor.setSurfaceState('build');f.event('pointerdown',f.surface,{buttons:1});f.event('pointerup')
 assert.equal(f.overlay.dataset.feedback,'admissible');assert.equal(f.burst.animations.length,1)
 assert.ok(f.burst.animations[0].frames[1].transform.includes('scale(1.55)'))
 f.cursor.setSurfaceState('invalid');f.event('pointerdown',f.surface,{buttons:1});f.event('pointerup')
 assert.equal(f.overlay.dataset.feedback,'invalid');assert.equal(f.burst.animations.length,2)
 assert.ok(f.burst.animations[1].frames[1].transform.includes('scale(.64)'))
 assert.equal(f.burst.animations[1].options.duration,190*.75)
 assert.equal(f.burst.style.color,'#e88f78')
 f.cursor.setSurfaceState('default');f.event('pointerdown',f.surface,{buttons:1});f.event('pointerup')
 assert.equal(f.overlay.dataset.feedback,'neutral');assert.equal(f.burst.animations.length,2)
 assert.equal(f.ring.animations.length,3)
 f.event('pointerdown',f.surface,{buttons:1});f.event('pointercancel');f.event('pointerup')
 assert.equal(f.ring.animations.length,3);assert.equal(f.burst.children.length,4);f.cursor.dispose()
 const g=fixture({theme:{clickEffect:'none'}});g.event('pointerdown',g.surface,{buttons:1});g.event('pointerup');assert.equal(g.ring.animations.length+g.burst.animations.length,0);g.cursor.dispose()
})

test('host result replaces the affordance only during the matching trusted release/click',()=>{
 const f=fixture({theme:{clickEffect:'ring-burst'}})
 f.cursor.setSurfaceState('action')
 const observed={target:f.surface,clientX:100,clientY:200,pointerType:'mouse',isPrimary:true,pointerId:1,button:0,buttons:0,isTrusted:true,timeStamp:100,eventPhase:1}
 f.event('pointerdown',f.surface,{buttons:1});f.doc.emit('pointerup',observed)
 assert.equal(f.overlay.dataset.feedback,'admissible')
 assert.equal(f.cursor.reportResult('accepted'),true)
 assert.equal(f.overlay.dataset.feedback,'accepted')
 assert.ok(f.ring.animations[0].canceled&&f.burst.animations[0].canceled)
 assert.equal(f.burst.style.color,'#a6dc98');assert.equal(f.cursor.reportResult('denied'),false)
 observed.eventPhase=0;f.cursor.reportResult('accepted')
 assert.equal(f.burst.animations.length,2)
 // Click dispatch is separately accepted; delayed callbacks and keyboard
 // clicks never consume a prior mouse release.
 f.event('pointerdown',f.surface,{buttons:1});const release={...observed,eventPhase:0,timeStamp:100};f.doc.emit('pointerup',release)
 const keyboard={...release,eventPhase:1,detail:0};f.doc.emit('click',keyboard)
 assert.equal(f.cursor.reportResult('accepted'),false)
 const click={...release,eventPhase:1,detail:1,timeStamp:130};f.clock(130);f.doc.emit('click',click)
 assert.equal(f.cursor.reportResult('denied'),true);assert.equal(f.overlay.dataset.feedback,'denied')
 click.eventPhase=0
 f.event('pointerdown',f.surface,{buttons:1});f.doc.emit('pointerup',{...release,eventPhase:0,timeStamp:130});f.clock(350)
 f.doc.emit('click',{...click,eventPhase:1,timeStamp:350});assert.equal(f.cursor.reportResult('accepted'),false)
 f.clock(400);f.event('pointerdown',f.surface,{buttons:1});f.doc.emit('pointerup',{...release,eventPhase:0,timeStamp:400})
 f.event('pointermove',f.surface,{clientX:110});f.event('pointermove',f.surface)
 f.doc.emit('click',{...click,eventPhase:1,timeStamp:410})
 assert.equal(f.cursor.reportResult('accepted'),false)
 f.cursor.dispose()
})

test('touch modal hit-test boundary cannot wake stationary mouse; real mouse input resumes',()=>{
 const f=fixture(),backdrop=f.doc.createElement('div');f.root.append(backdrop)
 f.event('pointermove',f.button);assert.ok(!f.overlay.hidden)
 // Actual Chromium order: touch opens backdrop, then stationary mouse
 // pointerout + trusted pointerover at the unchanged mouse coordinates.
 f.event('pointerover',f.button,{pointerType:'touch',pointerId:2})
 f.event('pointerdown',f.button,{pointerType:'touch',pointerId:2,buttons:1})
 f.event('pointerup',f.button,{pointerType:'touch',pointerId:2})
 f.doc.emit('click',{pointerType:'touch',isTrusted:true,detail:1})
 f.event('pointerout',f.button,{relatedTarget:backdrop,sourceCapabilities:null})
 f.event('pointerover',backdrop,{sourceCapabilities:null})
 assert.ok(f.overlay.hidden);assert.ok(!f.root.hasAttribute('data-travessia-cursor-active'))
 // Emulated mouse motion/down and an unrelated mouse-up cannot resume.
 for(const type of ['pointermove','pointerdown','pointerup']){
  f.event(type,backdrop,{sourceCapabilities:{firesTouchEvents:true},buttons:type==='pointerdown'?1:0})
  assert.ok(f.overlay.hidden)
 }
 f.event('pointerup',backdrop,{sourceCapabilities:null})
 f.event('pointermove',backdrop,{isTrusted:false})
 assert.ok(f.overlay.hidden);assert.equal(f.overlay.dataset.pressed,'false')
 f.event('pointermove',backdrop,{clientX:110,sourceCapabilities:null})
 assert.ok(!f.overlay.hidden);assert.equal(f.overlay.dataset.state,'default')
 // The next ordinary mouse boundary is again allowed.
 f.event('pointerover',f.button);assert.equal(f.overlay.dataset.state,'action')
 // A deliberate mouse press also resumes without requiring prior motion.
 f.event('pointerdown',f.button,{pointerType:'pen',pointerId:3,buttons:1})
 f.event('pointerover',backdrop);assert.ok(f.overlay.hidden)
 f.event('pointerdown',f.button,{buttons:1,sourceCapabilities:null})
 assert.ok(!f.overlay.hidden);assert.equal(f.overlay.dataset.pressed,'true')
 f.event('pointerup',f.button);assert.equal(f.overlay.dataset.pressed,'false');f.cursor.dispose()
})
