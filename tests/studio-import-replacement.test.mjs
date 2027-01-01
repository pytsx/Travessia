import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {history} from '../studio/history.js'
import {blank,validate} from '../studio/world.js'
import {campaignData,campaignWorld,checkCampaign} from '../studio/campaign.js'
import {requireOperationModelBindings} from '../studio/operation-model-capabilities.js'
import {publishedGameHtml} from '../studio/published-game-shell.js'

// Exercise the exact import transaction and serializer in the native Lab,
// together with real history, document validation and offline packaging.
// The fixtures have no GLB, so they do not simulate asset admission or claim
// browser/file-picker execution. Existing asset staging remains unchanged.
const source=readFileSync(new URL('../studio/lab.js',import.meta.url),'utf8').replace(/\r\n/g,'\n')
const body=source.match(/if\(editor\)edits\.edit\(\(draft\) => \{\n([\s\S]+?)\n    \}\);else publishedDocument/)[1]
const replace=Function('draft','world',body)
const serializer=source.slice(source.indexOf('  function serializeWorld('),source.indexOf('  const saveWorld ='))
const codec={load:validate,validate}
const importDocument=(h,value)=>{const {models,...world}=JSON.parse(value);validate(world);h.edit(d=>replace(d,world))}
const save=(h,publish=false)=>Function('edits','validate','assets','requireOperationModelBindings','operationAssets','campaignData','checkCampaign','campaignWorld','encode',serializer+'\nreturn serializeWorld')(
 h,validate,new Map(),requireOperationModelBindings,()=>undefined,campaignData,checkCampaign,campaignWorld,()=>{throw Error('GLB not in fixture')})(publish)
const published=h=>{
 const html=publishedGameHtml({document:save(h,true),style:'/* fixture */',runtime:'/* fixture */',licenses:''})
 return JSON.parse(html.match(/id="travessia-world">([^<]*)<\/script>/)[1])
}
const first=()=>({...blank(),playerSpawn:{version:1,x:0,z:7,yaw:0},projectNotes:{title:'Projeto A',nested:{tags:['A']}}})
const second=()=>({...blank(),seed:44,worldDescription:{title:'Projeto B',tags:['B']}})
const loaded=d=>({...d,models:{}})

test('abrir B substitui o projeto A inteiro, incluindo metadados próprios; Save e HTML não vazam A',()=>{
 const h=history(blank(),codec),a=first(),b=second()
 importDocument(h,JSON.stringify(a));assert.deepEqual(JSON.parse(save(h)),loaded(a))
 importDocument(h,JSON.stringify(b))
 assert.deepEqual(h.document,b)
 assert.deepEqual(JSON.parse(save(h)),loaded(b))
 assert.deepEqual(published(h),loaded(b))
 assert.equal(Object.hasOwn(h.document,'projectNotes'),false)
 assert.equal(Object.hasOwn(h.document,'playerSpawn'),false)
 h.undo();assert.deepEqual(h.document,a);assert.deepEqual(JSON.parse(save(h)),loaded(a))
 h.redo();assert.deepEqual(h.document,b);assert.deepEqual(published(h),loaded(b))
 // New editor on a plain saved JSON gets the same independent document.
 const reopened=history(blank(),codec);importDocument(reopened,save(h));assert.deepEqual(reopened.document,b)
})
test('chaves JSON próprias não ativam setters de protótipo nem desaparecem em histórico',()=>{
 const h=history(blank(),codec),world={...blank(),...JSON.parse('{"__proto__":{"projectNote":"owned"},"constructor":{"description":"own data"},"prototype":{"description":"own data"}}')}
 validate(world)
 let prototype
 h.edit(d=>{replace(d,world);prototype=Object.getPrototypeOf(d)})
 assert.equal(prototype,Object.prototype)
 assert.equal(({}).projectNote,undefined)
 assert.deepEqual(h.document,world)
 assert.equal(Object.hasOwn(h.document,'__proto__'),true)
 assert.deepEqual(JSON.parse(save(h)),loaded(world))
 assert.deepEqual(published(h),loaded(world))
 h.undo();assert.deepEqual(h.document,blank());h.redo();assert.deepEqual(h.document,world)
})
test('substituição usa apenas dados próprios, nunca propriedades herdadas',()=>{
 const inherited=Object.create({legacyNote:'not owned'})
 Object.assign(inherited,second())
 const draft=first()
 replace(draft,inherited)
 assert.deepEqual(draft,second())
 assert.equal(Object.getPrototypeOf(draft),Object.prototype)
 assert.equal(Object.hasOwn(draft,'legacyNote'),false)
})
test('import inválido e falha de validação preservam revisão, histórico e futura refação',()=>{
 const h=history(blank(),codec),a=first(),b=second()
 importDocument(h,JSON.stringify(a));importDocument(h,JSON.stringify(b));h.undo();assert.deepEqual(h.document,a)
 assert.throws(()=>importDocument(h,JSON.stringify({...b,seed:-1})))
 assert.deepEqual(h.document,a);assert.equal(h.canRedo,true)
 assert.throws(()=>h.edit(d=>replace(d,{...b,seed:-1})))
 assert.deepEqual(h.document,a);assert.equal(h.canRedo,true)
 h.redo();assert.deepEqual(h.document,b)
})
test('importação legada sem perfil não herda perfil nem campos modernos; cópia pertence ao histórico',()=>{
 const h=history(first(),codec),legacy={...blank(),seed:17}
 delete legacy.movementProfile
 h.edit(d=>replace(d,legacy));const after=structuredClone(legacy)
 legacy.seed=3;legacy.entities.push({id:99})
 assert.deepEqual(h.document,after)
 assert.equal(Object.hasOwn(h.document,'movementProfile'),false)
 assert.deepEqual(JSON.parse(save(h)),loaded(after))
 h.undo();assert.deepEqual(h.document,first());h.redo();assert.deepEqual(h.document,after)
})
