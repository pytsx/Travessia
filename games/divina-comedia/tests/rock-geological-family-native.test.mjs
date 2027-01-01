import test from 'node:test'
import {strict as assert} from 'node:assert'
import {createHash} from 'node:crypto'
import {layout,layoutSteps,exit,start} from '../src/mundo.js'
import {regions} from '../src/adventure-content.js'
import {materialCatalogue} from '@travessia/engine/material-catalogue'
import {terrainSurfaceSteps} from '../../../engine/src/terrain-surface.js'
import {formationId} from '../src/campaign-genesis.js'
import {genesisCheckpoint} from '../../../engine/src/world-genesis.js'
import {finishSteps,spawnCharacter} from '@travessia/engine'
import {campaignForestManifest} from '../src/campaign-forest.js'
import {createCampaignForestVisit} from '../src/campaign-forest-visit.js'
import {prepareCampaignWoodContact} from '../src/campaign-wood-contact.js'
import {Game} from '../src/jogo.js'
import {gameSpec} from '../game.js'
import {prepareCharacters,characterController} from '../../../engine/src/character-controller.js'
import {advanceAgent} from '../../../engine/src/navigation.js'
test('porous-tuff family is a distinct native formation, not a shader tint or a migrated shale checkpoint',async()=>{
const seed=234890,shaleRecipe={version:1,key:'selva-630-shale-incision/B/1/234890',center:[-40.5,-24],strike:Math.PI/2,halfLength:7.5,halfWidth:6,incisionM:1.25,soilM:.24,soilVariationM:.1,weatheredM:.12,jointSpacingM:3.75,foldWavelengthM:9,phase:.5}
const catalog=materialCatalogue['porous-tuff'].recipe,material={key:'porous-tuff',seed:catalog.seed,version:catalog.version,morphologyVersion:catalog.morphology.version,porosity:catalog.morphology.porosity,fissility:catalog.morphology.fissility,strata:catalog.morphology.strata}
assert.deepEqual([material.seed,material.porosity,material.fissility,material.strata],[49337,.92,.26,.16])
const recipe={...shaleRecipe,version:2,key:'selva-630-tuff-incision/B/2/234890',family:'tuff',material}
const shale=layout(0,seed,1,630,seed,shaleRecipe)
const a=layout(0,seed,1,630,seed),b=layout(0,seed,1,630,seed,recipe)
assert.notEqual(shale.formation,b.formation);assert.notDeepEqual(shale.field.heights,b.field.heights)
const different=shale.field.heights.reduce((n,v,i)=>n+(v!==b.field.heights[i]),0),max=Math.max(...shale.field.heights.map((v,i)=>Math.abs(v-b.field.heights[i])))
assert.ok(different>100&&max>.05,'tuff shape must differ in real native geometry')
console.log('family geometry',JSON.stringify({different,max,shale:shale.field.geologyExposure.receipt,tuff:b.field.geologyExposure.receipt,shaleHash:createHash('sha256').update(Buffer.from(shale.field.heights.buffer)).update(JSON.stringify(shale.scenery)).digest('hex')}))
const maskAt=(x,z,ny,o)=>{o[0]=0;o[1]=1;o[2]=1},meshes=[a,shale,b].map(m=>finishSteps(terrainSurfaceSteps({field:m.field,extent:72,maskAt})))
try{for(const g of meshes){assert.deepEqual(g.index.array,meshes[0].index.array);assert.equal(g.attributes.position.count,meshes[0].attributes.position.count)}}finally{for(const g of meshes)g.dispose()}
const key=o=>[o.kind,o.x,o.z,o.r,o.h,o.spin].join('/'),oldMap=new Map(a.scenery.map(o=>[key(o),o])),newMap=new Map(b.scenery.map(o=>[key(o),o]))
const footprint=b.field.geologyExposure,inside=o=>footprint.intersectsFootprint(o.x,o.z,o.r)
const oldOutside=a.scenery.filter(o=>!inside(o)),newOutside=b.scenery.filter(o=>!inside(o))
console.log('placements',JSON.stringify({A:a.scenery.length,B:b.scenery.length,externalA:oldOutside.length,externalB:newOutside.length,lostExternal:oldOutside.filter(o=>!newMap.has(key(o))).map(key),addedExternal:newOutside.filter(o=>!oldMap.has(key(o))).map(key),oldInside:a.scenery.filter(inside).map(key),newInside:b.scenery.filter(inside).map(key),remainingGeneratedRock:b.scenery.filter(o=>o.kind==='rock'&&inside(o)).map(key)}))
assert.equal(a.formation,formationId(0,seed,630,seed))
assert.equal(b.formation,formationId(0,seed,630,seed,recipe))
assert.notEqual(a.formation,b.formation)
assert.deepEqual(a.items,b.items);assert.deepEqual(a.star,b.star);assert.deepEqual(a.spawns,b.spawns)
assert.deepEqual(oldOutside.map(key),newOutside.map(key));assert.equal(a.scenery.length-b.scenery.length,1)
assert.ok(!b.scenery.some(o=>o.kind==='rock'&&inside(o)));assert.ok(!b.obstacles.some(o=>o.kind==='rock'&&inside(o)))
assert.ok(a.scenery.every(o=>o.formationOrdinal===undefined))
const fixed=[exit,{x:0,z:start},regions[0].guideAt??{x:-1.45,z:start-3.2},...a.items,...a.spawns.map(([,x,z])=>({x,z})),a.star,...a.scenery.filter(o=>o.kind==='gate'||o.kind==='torch'||o.spin===0)]
let hz=0,locked=0;const extent=b.field.step*b.field.resolution/2
for(let j=0;j<=b.field.resolution;j++)for(let i=0;i<=b.field.resolution;i++){
 const k=j*(b.field.resolution+1)+i,x=i*b.field.step-extent,z=j*b.field.step-extent
 if(b.field.bank(x,z)<1.9||Math.abs(x)<6||Math.abs(x-b.field.path(z))<4||Math.max(Math.abs(x),Math.abs(z))>51||fixed.some(p=>Math.hypot(x-p.x,z-p.z)<4+(p.r??0))){
   assert.equal(a.field.heights[k],b.field.heights[k]);locked++
 }
 if(a.field.heights[k]!==b.field.heights[k])hz++
}
assert.ok(hz>0&&locked>20000)
const samples={known:0,unknown:0,initialCandidate:0};for(let z=-31.5;z<=-16.5;z+=.375)for(let x=-46.5;x<=-34.5;x+=.375){const s=footprint.sampleAt(x,z),d=footprint.sampleDeclaredAt(x,z);if(!s)continue;s.known?samples.known++:samples.unknown++;if(d?.known)samples.initialCandidate++}
console.log('host surface',JSON.stringify({hz,locked,samples,receipt:footprint.receipt}))
assert.equal(samples.known,0);assert.ok(samples.unknown>500&&samples.initialCandidate>300,'historical sediment does not establish an exposed material species')
const snap=genesisCheckpoint(b.field.genesis,b.formation)
const restored=finishSteps(layoutSteps(0,seed,1,630,seed,structuredClone(snap),recipe));assert.equal(restored.field.genesis.restored,true);assert.deepEqual(restored.field.heights,b.field.heights);assert.deepEqual(restored.scenery,b.scenery);assert.deepEqual(restored.obstacles,b.obstacles)
assert.throws(()=>finishSteps(layoutSteps(0,seed,1,630,seed,genesisCheckpoint(a.field.genesis,a.formation),recipe)),/outra formação/)
assert.throws(()=>finishSteps(layoutSteps(0,seed,1,630,seed,genesisCheckpoint(shale.field.genesis,shale.formation),recipe)),/outra formação/)
assert.throws(()=>layout(0,seed,1,630,seed,{...recipe,material:{...material,porosity:.4}}),/Foreign lithology catalogue recipe/)
assert.throws(()=>finishSteps(layoutSteps(0,seed,1,630,seed,snap)),/outra formação/)
const bad=structuredClone(snap);bad.grid.delta[100]+=.01;assert.throws(()=>finishSteps(layoutSteps(0,seed,1,630,seed,bad,recipe)),/inválido/)
const altered={...recipe,incisionM:1.3};assert.notEqual(formationId(0,seed,630,seed,altered),b.formation)
assert.throws(()=>finishSteps(layoutSteps(0,seed,1,630,seed,snap,altered)),/outra formação/)
layout(0,seed+1,1,630,seed+1);const aa=layout(0,seed,1,630,seed);assert.deepEqual(aa.field.heights,a.field.heights);assert.deepEqual(aa.scenery,a.scenery);const bb=layout(0,seed,1,630,seed,recipe);assert.deepEqual(bb.field.heights,b.field.heights);assert.deepEqual(bb.scenery,b.scenery)
console.log('reopen and cold exact',createHash('sha256').update(Buffer.from(a.field.heights.buffer)).update(JSON.stringify(a.scenery)).digest('hex'),createHash('sha256').update(Buffer.from(b.field.heights.buffer)).update(JSON.stringify(b.scenery)).digest('hex'))
await prepareCharacters()
const pairs=[];for(const z of [-6,-3,0,3,6])for(const x of [-6,-3,0,3,6]){if(x<6)pairs.push([[x,z],[x+3,z]]);if(z<6)pairs.push([[x,z],[x,z+3]])}
const [cx,cz]=recipe.center,walk=(map,solids)=>{const host=Object.assign(Object.create(Game.prototype),{field:map.field,obstacles:solids?map.obstacles:[],voxelMode:false});host.createMotion();const controller=host.character;const rows=pairs.map(([u,v])=>{const start={x:u[0]+cx,z:u[1]+cz},end={x:v[0]+cx,z:v[1]+cz},actor=spawnCharacter(gameSpec,start);actor.y=0;actor.grounded=true;let tick=0;for(;tick<600&&Math.hypot(actor.x-end.x,actor.z-end.z)>.15;tick++)advanceAgent(controller,actor,end,1/60,{speed:2.35,range:0,index:0,urgent:true});return {error:Math.hypot(actor.x-end.x,actor.z-end.z),ticks:tick}});controller.dispose();return rows}
const na=walk(a,false),nb=walk(b,false)
const sa=walk(a,true),sb=walk(b,true)
console.log('paths',JSON.stringify({terrainA:na.filter(r=>r.error<=.15).length,terrainB:nb.filter(r=>r.error<=.15).length,sceneA:sa.filter(r=>r.error<=.15).length,sceneB:sb.filter(r=>r.error<=.15).length,lost:pairs.map((p,i)=>({p,A:sa[i],B:sb[i]})).filter(r=>r.A.error<=.15&&r.B.error>.15)}))
assert.ok(na.every(r=>r.error<=.15)&&nb.every(r=>r.error<=.15))
const probe=Object.assign(Object.create(Game.prototype),{field:b.field,obstacles:[],voxelMode:false});probe.createMotion();const contacts=[];for(let z=-28;z<=-20;z+=1)for(let x=-43;x<=-38;x+=1){const s=footprint.sampleDeclaredAt(x,z);if(s?.known&&s.geologicalLayer==='porous-tuff'){const hit=probe.character.sweepHeightfieldContact({x,y:s.height+1,z},{x,y:s.height-1,z},.01);if(hit?.contactPoint)contacts.push(Math.abs(hit.contactPoint.y-b.field.bed(hit.contactPoint.x,hit.contactPoint.z)))}}probe.disposeMotion();assert.ok(contacts.length>5&&contacts.every(v=>v<.04));console.log('native tuff contacts',contacts.length,Math.max(...contacts))
assert.ok(sa.every((r,i)=>r.error>.15||sb[i].error<=.15))
const forest=[],identities=[];for(const [arm,map] of [['A',a],['B',b]]){
 const visit=createCampaignForestVisit({...map,i:0,mossEvolutionEnabled:false})
 try{assert.ok(visit.grounding&&!visit.groundingFallback);const native=prepareCampaignWoodContact(visit),rows=[];identities.push(visit.manifest.trees.map(({id,source,variant,leaf})=>({id,source:key(source),variant,leaf})))
 for(const row of visit.manifest.trees){const {descriptor,model}=visit.tree(row.index);assert.ok(model.rootGroundAnchors&&descriptor.rootGrounding);if(row.obstacle)assert.equal(native.rows.get(row.obstacle).rootOffsets,descriptor.rootGrounding.offsets);if(inside(row.source))rows.push({id:row.id,source:key(row.source),maxAbs:descriptor.rootGrounding.maxAbs,material:arm==='B'?footprint.sampleAt(row.source.x,row.source.z)?.reason:undefined})}
 forest.push({arm,trees:visit.manifest.trees.length,maxAbs:visit.grounding.maxAbs,local:rows})
 }finally{visit.dispose()}
}
console.log('native forest',JSON.stringify(forest))
assert.equal(forest[0].trees,forest[1].trees);assert.deepEqual(identities[0],identities[1])
const duplicate=b.scenery.map(o=>({...o})),trees=duplicate.filter(o=>o.kind==='tree');trees[1].formationOrdinal=trees[0].formationOrdinal
assert.throws(()=>campaignForestManifest({...b,scenery:duplicate,chapter:0}),/ordinal/)
const absent=b.scenery.map(o=>({...o}));delete absent.find(o=>o.kind==='tree').formationOrdinal
assert.throws(()=>campaignForestManifest({...b,scenery:absent,chapter:0}),/ordinal/)


})
