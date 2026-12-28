import test from 'node:test'
import assert from 'node:assert/strict'
import {blank,validate as validateWorld} from '../studio/world.js'
import {history} from '../studio/history.js'
import {emptyStudioSceneCollection,editStudioSceneCollectionDraft,validateStudioSceneCollection,studioSceneCollectionCodec} from '../studio/scene-collection-authoring.js'
import {mountSceneCollectionPanel} from '../studio/scene-collection-panel.js'
const world=(seed,x=0)=>({...blank(),seed,playerSpawn:{version:1,x,z:7,yaw:0}})
function add(d,title,source){return editStudioSceneCollectionDraft(d,{type:'add-scene',title,world:source})}
const action=(d,op)=>editStudioSceneCollectionDraft(d,op).draft
function pair(){const a=add(emptyStudioSceneCollection(),'Floresta',world(42)),b=add(a.draft,'Rio',world(43,5)),from={scene:a.selection,anchor:a.draft.documents[0].anchors[0].id},to={scene:b.selection,anchor:b.draft.documents[1].anchors[0].id};return {a,b,from,to,draft:action(b.draft,{type:'add-link',from,to,mode:'continuous'})}}
test('real neutral world snapshots and authored anchors compile stable engine refs, strict committed JSON and actual history',()=>{
 const {a,b,from,to,draft}=pair();assert.throws(()=>validateStudioSceneCollection(b.draft),/scene collection/)
 const accepted=validateStudioSceneCollection(draft),copy=studioSceneCollectionCodec.load(JSON.stringify(draft));assert.deepEqual(copy,draft)
 assert.deepEqual(accepted.collection.order,[from.scene,to.scene]);assert.equal(accepted.collection.successor(from.scene).to.anchor,to.anchor)
 assert.equal(accepted.collection.scene(from.scene).document,a.draft.documents[0].id);assert.equal(copy.documents[0].world.seed,42);assert.equal(copy.documents[1].world.playerSpawn.x,5)
 const h=history(draft,studioSceneCollectionCodec),renamed=action(h.document,{type:'rename-scene',scene:from.scene,title:'Bosque'});h.edit(doc=>Object.assign(doc,renamed));assert.equal(h.document.documents[0].title,'Bosque');assert.equal(h.document.scenes[0].id,from.scene);assert.deepEqual(h.document.transitions,draft.transitions)
 h.undo();assert.deepEqual(h.document,draft);h.redo();assert.deepEqual(h.document,renamed)
 const incoming=world(44);const clone=add(draft,'Outra',incoming);incoming.seed=99;assert.equal(clone.draft.documents.at(-1).world.seed,44);assert.equal(validateWorld(blank()).sceneCollection,undefined)
})
test('invalid actual references, anchors, duplicate/dangling collections and unsupported GLB never partially mutate a committed project',()=>{
 const {draft,from,to}=pair(),h=history(draft,studioSceneCollectionCodec),before=JSON.stringify(h.document)
 for(const invalid of [d=>d.documents[1].anchors[0].spawn.x=100,d=>d.documents[1].anchors[0].spawn.yaw=4,d=>d.documents[1].anchors.push(d.documents[1].anchors[0]),d=>d.scenes[1].document='missing',d=>d.scenes[1].document=d.scenes[0].document,d=>d.transitions[0].to.anchor='missing',d=>d.transitions.push({...d.transitions[0],id:'duplicate-directed'}),d=>d.entry='missing',d=>d.documents[0].world.entities.push({kind:'glb',asset:'glb-1'}),d=>d.documents[0].world.script=()=>{},d=>d.documents[0].world.models={'glb-1':'bytes'}]){
  assert.throws(()=>h.edit(invalid));assert.equal(JSON.stringify(h.document),before)
 }
 assert.throws(()=>action(draft,{type:'remove-scene',scene:to.scene}),/ligações/);assert.throws(()=>action(draft,{type:'remove-anchor',scene:from.scene,anchor:from.anchor}),/necessária/)
 assert.throws(()=>add(draft,'GLB',{...world(44),models:{'glb-1':'data'}}),/GLB/)
 const d=action(draft,{type:'add-anchor',scene:from.scene,label:'Saída',spawn:{version:1,x:10,z:7,yaw:.5}}),last=d.documents[0].anchors.at(-1).id
 const updated=action(d,{type:'update-anchor',scene:from.scene,anchor:last,label:'Saída sul',spawn:{version:1,x:11,z:7,yaw:.5}});assert.equal(updated.documents[0].anchors.at(-1).id,last)
 const removed=action(updated,{type:'remove-anchor',scene:from.scene,anchor:last});const added=action(removed,{type:'add-anchor',scene:from.scene,label:'Outra',spawn:{version:1,x:12,z:7,yaw:.5}});assert.notEqual(added.documents[0].anchors.at(-1).id,last,'stable serial never reuses removed ID');validateStudioSceneCollection(added)
})
test('explicit graph allows return links only as refs; sequence rejects them, no native readiness or export fabricated',()=>{
 const {draft,from,to}=pair();const loop=action(draft,{type:'add-link',from:to,to:from,mode:'discrete'});assert.throws(()=>validateStudioSceneCollection(loop),/sequence/)
 const graph=action(loop,{type:'topology',value:'graph'}),accepted=validateStudioSceneCollection(graph);assert.equal(accepted.collection.successor(to.scene).to.scene,from.scene);assert.equal(accepted.collection.order,null);assert.equal(accepted.document.transitions[1].mode,'discrete');assert.equal(accepted.document.runtime,undefined);assert.equal(accepted.document.export,undefined)
})
// Minimal DOM port test for the modular panel; no claim of native Studio UI
// or cross-world runtime. The owner supplies actual existing world data.
class Element{
 constructor(tag){this.tagName=tag;this.children=[];this.value='';this.disabled=false;this.files=[]}
 append(...items){for(const e of items){this.children.push(e);e.parent=this}if(this.tagName==='select'&&!this.value)this.value=this.children[0]?.value??''}
 replaceChildren(...items){this.children=[];this.value='';this.append(...items)}
 setAttribute(){} remove(){this.parent.children=this.parent.children.filter(e=>e!==this)}
 get valueAsNumber(){return this.value===''?NaN:Number(this.value)}
}
test('typed panel keeps disconnected draft outside committed history, exact references and applied JSON only',()=>{
 const prior=globalThis.document;globalThis.document={createElement:tag=>new Element(tag)}
 let committed=null,count=0,saved=null,editable=true,current=world(42);const root=new Element('div'),panel=mountSceneCollectionPanel(root,{read:()=>committed,commit:d=>{committed=studioSceneCollectionCodec.load(d);count++},currentWorld:()=>current,saveJson:s=>saved=JSON.parse(s),canEdit:()=>editable})
 const find=(id,n=root)=>n.id==='lab-collection-'+id?n:n.children.map(c=>find(id,c)).find(Boolean)
 try{
  assert.equal(count,0);assert.equal(find('apply').disabled,true);find('add-scene').onclick();assert.equal(find('apply').disabled,false);find('apply').onclick();assert.equal(count,1);assert.equal(committed.documents[0].world.seed,42)
  const first=committed.scenes[0].id,firstAnchor=committed.documents[0].anchors[0].id
  current=world(43,5);find('add-scene').onclick();assert.equal(count,1);assert.equal(find('apply').disabled,true);assert.equal(find('save').disabled,true)
  const second=committed.serial+1,secondScene='scene-'+second,secondAnchor='anchor-'+(second+2);find('from').value=first+':'+firstAnchor;find('to').value=secondScene+':'+secondAnchor;find('add-link').onclick();assert.equal(find('apply').disabled,false)
  find('apply').onclick();assert.equal(count,2);assert.equal(committed.documents[1].world.seed,43);assert.equal(committed.transitions[0].to.scene,secondScene)
  find('save').onclick();assert.deepEqual(saved,committed)
  find('scene').value=first;find('scene').onchange();find('title').value='Bosque';find('rename').onclick();panel.sync();assert.equal(find('title').value,'Bosque');assert.equal(find('apply').disabled,false)
  find('discard').onclick();assert.equal(committed.documents[0].title,'Cena 1');assert.equal(count,2)
  editable=false;panel.sync();find('add-scene').onclick();assert.equal(count,2);assert.match(find('error').value,/Pause/)
 }finally{panel.dispose();globalThis.document=prior}
})

import {resolveStudioSceneCollectionLink} from '../studio/scene-collection-authoring.js'
import {preflightStudioCollectionLink} from '../studio/scene-collection-preflight.js'
import {sceneTransitionSession} from '@travessia/engine/scene-transition'
import {spawnCharacter} from '@travessia/engine'
import {studioSpec} from '../studio/world.js'
import * as T from '@travessia/engine/three'

test('actual saved snapshots resolve both anchors and sequential native Rapier support without claiming a playable transition',async()=>{
 const {draft,from,to}=pair(),saved=JSON.parse(JSON.stringify(draft)),before=JSON.stringify(saved),link=draft.transitions[0].id
 const reference=resolveStudioSceneCollectionLink(saved,link);assert.equal(reference.source.scene,from.scene);assert.equal(reference.destination.scene,to.scene);assert.equal(reference.source.world.seed,42);assert.equal(reference.destination.world.seed,43);assert.equal(reference.destination.anchor.spawn.x,5)
 reference.source.world.seed=99;assert.equal(saved.documents[0].world.seed,42);assert.throws(()=>resolveStudioSceneCollectionLink(saved,'missing'),/ausente/)
 const receipt=await preflightStudioCollectionLink(saved,link);assert.equal(receipt.status,'anchors-supported');assert.equal(receipt.traversable,false);assert.deepEqual(receipt.remaining,['co-resident-scene-resources','live-actor-lease-handoff','render-origin-continuity','host-authority']);assert.equal(receipt.source.grounded,true);assert.equal(receipt.destination.grounded,true);assert.ok(receipt.source.normal.y>.999&&receipt.destination.normal.y>.999);assert.equal(receipt.destination.point.x,5);assert.equal(JSON.stringify(saved),before)
 const blocked=structuredClone(saved);blocked.documents[1].world.entities.push({id:1,kind:'block',x:5,z:7,y:0,scale:1,yaw:0,solid:true});const no=await preflightStudioCollectionLink(blocked,link);assert.equal(no.source.status,'supported');assert.equal(no.destination.status,'denied');assert.equal(no.traversable,false)
 const wet=structuredClone(saved);const {environmentDefaults}=await import('../studio/environment.js');wet.documents[1].world.environment={...environmentDefaults,mode:'outdoor'};wet.documents[1].world.water={x:5,z:7,size:8,depth:.32,currentX:0,currentZ:0};const submerged=await preflightStudioCollectionLink(wet,link);assert.equal(submerged.destination.status,'denied');assert.match(submerged.destination.reason,/submerso/);assert.equal(submerged.traversable,false)
 const sector=structuredClone(saved);sector.documents[1].world.worldSize=256;const unsupported=await preflightStudioCollectionLink(sector,link);assert.equal(unsupported.destination.status,'unsupported');assert.equal(unsupported.traversable,false)
})
test('existing session leases can retain one actual Three root and actor through a host-owned rebase; no world runtime asserted',()=>{
 const body=spawnCharacter(studioSpec,{x:0,z:7,yaw:0}),root=new T.Group(),source=new T.Scene(),destination=new T.Scene(),camera=new T.PerspectiveCamera();source.add(root,camera);root.position.set(body.x,0,body.z);camera.position.set(0,1.6,7)
 const originalRoot=root.uuid,originalBody=body,events=[],session=sceneTransitionSession({id:'author-preflight',acquire:r=>events.push(['acquire',r.uuid]),release:r=>events.push(['release',r.uuid])})
 session.prepare(()=>{});session.activate(()=>{session.retain('source',[root]);session.retain('destination',[root])});assert.equal(session.references(root),2);assert.equal(events.length,1)
 // Mere capability proof: a real host must use its native state/scene ports
 // to authorize the displacement. No gameplay scene has been attached here.
 const absolute=session.global({x:body.x,y:0,z:body.z})
 session.rebase({x:0,y:0,z:-64},({offset})=>{body.z+=offset.z;root.position.z+=offset.z;camera.position.z+=offset.z;destination.add(root,camera)})
 assert.equal(body,originalBody);assert.equal(root.uuid,originalRoot);assert.equal(root.parent,destination);assert.deepEqual(session.global({x:body.x,y:0,z:body.z}),absolute);assert.equal(camera.position.z,71)
 session.release('source');assert.equal(session.references(root),1);assert.deepEqual(events,[['acquire',originalRoot]]);session.commit(()=>{});session.dispose();assert.deepEqual(events,[['acquire',originalRoot],['release',originalRoot]])
})

import {sceneCollectionRegistry} from '../studio/scene-collection-registry.js'
test('collection registry commits/imports atomically, undo and redo preserve snapshots, and legacy world history remains independent',()=>{
 const registry=sceneCollectionRegistry(),legacy=history(world(19),{load:validateWorld,validate:validateWorld})
 assert.equal(registry.document,null);assert.equal(registry.canUndo,false);assert.equal(registry.canRedo,false)
 const {draft}=pair();registry.commit(draft);const before=registry.document
 assert.deepEqual(before,draft);registry.document.documents[0].world.seed=1234;assert.deepEqual(registry.document,before)
 const invalid=structuredClone(before);invalid.transitions[0].to.scene='dangling';assert.throws(()=>registry.commit(invalid));assert.deepEqual(registry.document,before)
 assert.deepEqual(legacy.document,world(19));assert.equal(legacy.canUndo,false)
 const revised=structuredClone(before);revised.documents[0].title='Revisão';registry.commit(JSON.stringify(revised));assert.equal(registry.document.documents[0].title,'Revisão');registry.undo();assert.deepEqual(registry.document,before);registry.undo();assert.equal(registry.document,null);registry.redo();assert.deepEqual(registry.document,before);registry.redo();assert.deepEqual(registry.document,revised)
 legacy.edit(d=>d.seed=20);assert.deepEqual(registry.document,revised);legacy.undo();assert.equal(legacy.document.seed,19);assert.deepEqual(registry.document,revised)
})
