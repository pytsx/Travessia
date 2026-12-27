import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {history} from '../studio/history.js'
import {validateTerrainProfile,terrainProfileField} from '../studio/terrain-profile.js'
import {createTerrainProfileAuthor,mountTerrainProfilePanel,sampleTerrainProfile,terrainProfilePreset} from '../studio/terrain-profile-panel.js'
const source=JSON.parse(readFileSync(new URL('./fixtures/selva-terrain-profile-v1.json',import.meta.url),'utf8'))
function setup(initial={world:'fixture',seed:42}){
 let editable=true,calls=0;const codec={load:value=>structuredClone(value),validate:doc=>validateTerrainProfile(doc.terrainProfile)},h=history(initial,codec)
 const ports={document:()=>h.document,edit:fn=>{calls++;h.edit(fn)},legacyProfile:doc=>({...terrainProfilePreset('flat'),seed:doc.seed}),canEdit:()=>editable}
 return {h,ports,author:createTerrainProfileAuthor(ports),editMode:value=>editable=value,get calls(){return calls}}
}
test('legacy read has no commit, exact imported data and validated atomic history with undo/reopen and no-op',()=>{
 const s=setup();assert.deepEqual(s.author.read(),{authored:false,profile:terrainProfilePreset('flat')});assert.equal(s.calls,0)
 const d={...source,version:2};assert.throws(()=>s.author.apply(d),/version/);assert.equal(s.calls,0)
 assert.equal(s.author.apply(source),true);assert.equal(s.calls,1);assert.deepEqual(s.h.document.terrainProfile,source)
 const reordered=Object.fromEntries(Object.entries(source).reverse());assert.equal(s.author.apply(reordered),false);assert.equal(s.calls,1)
 assert.deepEqual(validateTerrainProfile(JSON.parse(JSON.stringify(s.h.document)).terrainProfile),source)
 assert.equal(s.author.reset(),true);assert.equal(s.h.document.terrainProfile,undefined)
 s.h.undo();assert.deepEqual(s.h.document.terrainProfile,source);s.h.redo();assert.equal(s.h.document.terrainProfile,undefined)
 assert.equal(s.author.reset(),false);assert.equal(s.calls,2);assert.equal(s.h.document.world,'fixture')
})
test('numeric diagnostic is the real native profile sample, not render or fabricated river collision; no history on preview/invalid/blocked edits',()=>{
 const s=setup(),p=sampleTerrainProfile(source,0,16),f=terrainProfileField(source)
 assert.deepEqual([p.playable,p.extent,p.step,p.vertices,p.bridge,p.bed,p.walk,p.waterDepth],[56,72,.75,37249,true,f.bed(0,16),f.height(0,16),f.depth(0,16)])
 assert.notEqual(p.bed,p.walk);assert.equal(sampleTerrainProfile(source,60,0).insidePlayable,false);assert.throws(()=>sampleTerrainProfile(source,73,0),/domínio físico/)
 const neutral=terrainProfilePreset('hills'),r=sampleTerrainProfile(neutral,2,3);assert.equal(r.bridge,false);assert.equal(r.bed,r.walk);assert.equal(r.paths,1)
 assert.notEqual(terrainProfilePreset('valley').seed,source.seed);assert.equal(s.calls,0)
 s.author.apply(neutral);s.h.undo();s.editMode(false);assert.throws(()=>s.author.apply(source),/Finalize/);assert.throws(()=>s.author.reset(),/Finalize/);assert.equal(s.calls,1);assert.equal(s.h.canRedo,true)
})
// Minimal DOM contract for modular control wiring. Native browser and
// full playable document integration remain separate gates.
class Element{
 constructor(tag,ownerDocument){this.tagName=tag;this.ownerDocument=ownerDocument;this.children=[];this.value='';this.dataset={};this.listeners={}}
 append(...elements){for(const el of elements){this.children.push(el);el.parent=this}}
 prepend(el){this.children.unshift(el);el.parent=this}
 replaceChildren(...elements){this.children=[];this.append(...elements)}
 setAttribute(){}
 addEventListener(name,fn){this.listeners[name]=fn}
 remove(){this.parent.children=this.parent.children.filter(el=>el!==this)}
 get valueAsNumber(){return this.value===''?NaN:Number(this.value)}
}
test('modular panel draft/import/diagnostic before Apply; exact Selva roundtrip, invalid draft preserves previous and undo/reset sync',()=>{
 const s=setup(),reports=[],dom={createElement:tag=>new Element(tag,dom)},container=dom.createElement('div')
 const panel=mountTerrainProfilePanel(container,{...s.ports,onReport:v=>reports.push(v)})
 const find=(id,node=container)=>node.id==='lab-terrain-profile-'+id?node:node.children.map(el=>find(id,el)).find(Boolean)
 const json=find('json'),apply=find('apply'),sample=find('diagnose'),output=find('sample'),err=find('error')
 assert.equal(find('size').value,'64');assert.equal(find('reset').disabled,true);assert.equal(s.calls,0)
 json.value=JSON.stringify(source);find('read-json').onclick();assert.equal(find('size').value,'112');assert.equal(find('kind').value,'valley');assert.equal(s.calls,0)
 find('sample-x').value='0';find('sample-z').value='16';sample.onclick();assert.equal(output.dataset.bridge,'true');assert.equal(Number(output.dataset.width),144);assert.equal(s.calls,0)
 find('write-json').onclick();assert.deepEqual(JSON.parse(json.value),source)
 apply.onclick();assert.deepEqual(s.h.document.terrainProfile,source);assert.equal(s.calls,1)
 find('resolution').value='2048';panel.element.listeners.input();assert.equal(output.dataset.bridge,undefined);apply.onclick();assert.match(err.value,/Invalid terrain profile/);assert.equal(s.calls,1);assert.equal(find('resolution').value,'2048','invalid draft remains visible for correction')
 s.h.undo();panel.sync();assert.equal(find('size').value,'64');assert.equal(s.h.document.terrainProfile,undefined)
 s.h.redo();panel.sync();assert.equal(find('kind').value,'valley');apply.onclick();assert.equal(s.calls,1,'same exact profile no-op')
 // A distinct neutral example's optional x/z remain omitted, route persists.
 find('preset').value='hills';find('load-preset').onclick();find('write-json').onclick();assert.deepEqual(JSON.parse(json.value),terrainProfilePreset('hills'));assert.equal(s.calls,1)
 apply.onclick();assert.deepEqual(s.h.document.terrainProfile,terrainProfilePreset('hills'));assert.equal(s.calls,2)
 s.editMode(false);panel.sync();assert.equal(apply.disabled,true);apply.onclick();assert.equal(s.calls,2)
 s.editMode(true);panel.sync();find('reset').onclick();assert.equal(s.h.document.terrainProfile,undefined);assert.equal(s.calls,3)
 assert.ok(reports.some(r=>r.state==='sample'&&r.sample.bridge));panel.dispose();assert.equal(container.children.length,0)
})
