import test from 'node:test'
import assert from 'node:assert/strict'
import {CAMPAIGN_COLLECTION,CAMPAIGN_LINKS,FIRST_LINK,campaignLinkFor,campaignBridgeLayout,campaignRoutePlan} from '../src/campaign-bridge-layout.js'
import {extent} from '../src/relevo.js'
import {layout} from '../src/mundo.js'
import {readCampaign,storageScope} from '../campaign.js'
import {schema} from '../schema.js'
const original=[['selva-aqueronte','guarda','arauto'],['aqueronte-vendaval','guarda','arauto'],['vendaval-cocito','arauto','guarda'],['cocito-sete-marcas','guarda','arauto'],['sete-marcas-eden','guarda','loba'],['eden-esferas','loba','onça'],['esferas-empireo','arauto','guarda']].map(([id,a,b],from)=>({id,from,to:from+1,offsetZ:-260,mouth:extent,entry:-43,arrival:43,width:6.4,farewell:from===4?'v10':null,encounter:[{id:8001+10*from,kind:a,fraction:.31},{id:8002+10*from,kind:b,fraction:.47}]}))
test('generic scene collection resolves all seven exact former link records, native paths and progression identities',()=>{
 assert.deepEqual(CAMPAIGN_LINKS,original);assert.equal(FIRST_LINK,CAMPAIGN_LINKS[0]);assert.deepEqual(CAMPAIGN_COLLECTION.order,['selva','aqueronte','vendaval','cocito','sete-marcas','eden','esferas','empireo'])
 for(const [index,old] of original.entries()){
  const link=campaignLinkFor(index);assert.equal(link,CAMPAIGN_LINKS[index]);const ref=CAMPAIGN_COLLECTION.transition(link.id);assert.equal(ref.mode,'continuous');assert.equal(CAMPAIGN_COLLECTION.scene(ref.from.scene).document,'chapter-'+index);assert.equal(CAMPAIGN_COLLECTION.scene(ref.to.scene).document,'chapter-'+(index+1))
  const a=layout(index,234890+index),b=layout(index+1,234891+index),before=campaignBridgeLayout(a.field,b.field,old),after=campaignBridgeLayout(a.field,b.field,link)
  assert.equal(before.shift,after.shift);assert.equal(before.far,after.far);assert.equal(before.route.length,after.route.length);assert.deepEqual(campaignRoutePlan(before.route),campaignRoutePlan(after.route))
  const first=before.route.section(0,before.route.count),second=after.route.section(0,after.route.count);assert.deepEqual(second.vertices,first.vertices);assert.deepEqual(second.indices,first.indices)
  assert.deepEqual(after.route.stations.map(s=>[s.s,...s.point.toArray()]),before.route.stations.map(s=>[s.s,...s.point.toArray()]))
 }
 for(const bad of [-1,7,8,.5,'0',NaN,undefined])assert.equal(campaignLinkFor(bad),null)
})
test('legacy authored campaign is still its exact chapter snapshot schema and revision, not implicitly a scene collection',()=>{
 const raw={version:1,game:schema.game,type:'campaign',chapters:[schema.initial(),...Array(7).fill(null)]},loaded=readCampaign(raw)
 assert.deepEqual(loaded,raw);assert.equal(loaded.transitions,undefined);assert.equal(storageScope(loaded),storageScope(readCampaign(JSON.stringify(raw))))
 assert.throws(()=>readCampaign(CAMPAIGN_COLLECTION.definition),/inválido/)
})

import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
import {planCampaignLink,prepareCampaignLink,adoptCampaignLink,campaignEntryAllowed,completeCampaignFarewell,readCampaignLink} from '../src/campaign-bridge-state.js'
import {spawnSync} from 'node:child_process'

test('one living real campaign follows all seven collection links; future planning and wrong/reverse/mode gates cannot mutate authority',()=>{
 const data=fresh('Collection chain');data.origin='ice';data.seeds=Object.fromEntries(Array.from({length:8},(_,i)=>[i,234890+i]));data.choices={1:2,2:1,5:2};data.stars=[0]
 const events=[],g=new Game(data,type=>events.push(type));g.mode='play';g.time=42
 const p=g.p,book=g.book,loadout=g.loadout,view=g.view,footfall=g.footfall;Object.assign(p,{hp:73,mana:62,energy:48,yaw:.3,pitch:-.1});book.cooldowns.set('ice',45)
 for(const [i,expected] of CAMPAIGN_LINKS.entries()){
  assert.equal(g.i,i);assert.equal(campaignLinkFor(i),expected)
  // Resolving the next ref and constructing a future stage cannot itself
  // grant mission completion, equip, emit a save, or replace live terrain.
  const before=structuredClone(g.data),field=g.field,scenery=g.scenery,oldMobs=g.mobs,oldEvents=events.length
  g.data.free=true;const free=structuredClone(g.data);assert.equal(planCampaignLink(g),null);assert.equal(prepareCampaignLink(g),null);assert.deepEqual(g.data,free);g.data.free=false
  const plan=planCampaignLink(g);assert.equal(plan.link,expected);assert.equal(plan.next.i,i+1);assert.deepEqual(g.data,before);assert.equal(g.field,field);assert.equal(g.scenery,scenery);assert.equal(g.mobs,oldMobs);assert.equal(events.length,oldEvents)
  const prepared=prepareCampaignLink(g,plan);assert.equal(prepared,plan);assert.equal(g.i,i);assert.equal(g.p,p)
  Object.assign(p,{x:0,z:-43});g.mode='talk';assert.equal(campaignEntryAllowed(g,expected),false);g.mode='play'
  assert.equal(g.mission.finished,false);assert.throws(()=>adoptCampaignLink(g,plan.next,expected),/Unfinished/)
  g.level.taken.push(...g.items.map(x=>x.id));g.items.forEach(x=>x.taken=true);g.level.dead.push(g.mission.bossId);g.level.heard=true;g.mission.refresh()
  if(expected.farewell){g.data.blessing=2;assert.equal(campaignEntryAllowed(g,expected),false);g.mode='outro';assert.equal(completeCampaignFarewell(g,expected),true)}
  if(g.mount){g.mount.rider=p;assert.equal(campaignEntryAllowed(g,expected),false);assert.throws(()=>adoptCampaignLink(g,plan.next,expected),/Unfinished/);g.mount.rider=null}
  assert.equal(campaignEntryAllowed(g,expected),true)
  const saved={id:expected.id,version:1,seeds:[data.seeds[i],data.seeds[i+1]],checkpoint:'entry',defeated:[]};data.connection=saved;assert.equal(readCampaignLink(data).id,expected.id);assert.equal(readCampaignLink({...data,connection:{...saved,id:'reverse-link'}}),null)
  // The existing host's arrive transaction adopts the actual prepared stage,
  // then sets its physical field; no generic link lookup can do this itself.
  adoptCampaignLink(g,plan.next,expected);g.field=plan.layout.destination;g.obstacles=plan.next.obstacles;delete data.connection
  assert.equal(g.i,i+1);assert.equal(data.chapter,i+1);assert.equal(g.p,p);assert.equal(g.book,book);assert.equal(g.loadout,loadout);assert.equal(g.view,view);assert.equal(g.footfall,footfall);assert.deepEqual([p.hp,p.mana,p.energy,p.yaw,p.pitch],[73,62,48,.3,-.1]);assert.equal(book.remaining('ice',42),3)
  const arrived=structuredClone(data);assert.throws(()=>adoptCampaignLink(g,plan.next,expected),/Unfinished/);assert.deepEqual(data,arrived,'old/reverse transition has no authority')
 }
 const terminal=structuredClone(data);assert.equal(g.i,7);assert.equal(planCampaignLink(g),null);assert.equal(prepareCampaignLink(g),null);assert.equal(campaignEntryAllowed(g),false);assert.deepEqual(data,terminal)
})

test('actual embedded scene/campaign modes do not prewarm official continuous links',()=>{
 // Separate module graph is necessary: custom/campaign mode is determined
 // by the actual document at import, not by a mutable test switch.
 const code=`import {schema} from './games/divina-comedia/schema.js';\nconst mode=process.env.CAMPAIGN_COLLECTION_MODE,chapter=schema.initial();\nglobalThis.document={getElementById(id){if(id==='travessia-scene'&&mode==='custom')return {textContent:JSON.stringify(chapter)};if(id==='travessia-campaign'&&mode==='campaign')return {textContent:JSON.stringify({version:1,game:schema.game,type:'campaign',chapters:[chapter,...Array(7).fill(null)]})};return null}};\nconst {Game}=await import('./games/divina-comedia/src/jogo.js'),{fresh}=await import('./games/divina-comedia/src/memoria.js'),{custom,campaign}=await import('./games/divina-comedia/src/mundo.js'),{planCampaignLink,prepareCampaignLink}=await import('./games/divina-comedia/src/campaign-bridge-state.js');\nconst assert=(await import('node:assert/strict')).default;assert.equal(!!custom,mode==='custom');assert.equal(!!campaign,mode==='campaign');const data=fresh('Embedded mode');data.seeds={0:234890,1:234891};const g=new Game(data),before=structuredClone(data),field=g.field;assert.equal(planCampaignLink(g),null);assert.equal(prepareCampaignLink(g),null);assert.deepEqual(data,before);assert.equal(g.field,field);`
 for(const mode of ['custom','campaign']){
  const child=spawnSync(process.execPath,['--import','./tools/test-physics.mjs','--input-type=module','-e',code],{env:{...process.env,CAMPAIGN_COLLECTION_MODE:mode},encoding:'utf8'})
  assert.equal(child.status,0,child.stderr||child.stdout)
 }
})
