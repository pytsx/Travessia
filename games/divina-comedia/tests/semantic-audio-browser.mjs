import assert from 'node:assert/strict'

// Use the game's actual native AudioDirector, decoded local atlas and
// production dispatch, with an independent disposable Game simulation.
export async function checkSemanticAudio(page){
 await page.waitForFunction(()=>lab.audio.fxBuffer instanceof AudioBuffer&&lab.audio.ctx.state==='running')
 const result=await page.evaluate(()=>{
  const a=lab.audio,G=lab.game.constructor,events=[],playedBefore=a.played.narration,voiceBefore=a.played.dynamic
  const oldVolume=lab.settings.vol,originalPlay=a.space.play,originalSetSource=a.space.setSource,calls=[],rebased=[]
  a.space.play=(asset,options)=>{calls.push({sameAtlas:asset===a.fxBuffer,options:structuredClone(options)});const id=originalPlay(asset,options);calls.at(-1).id=id;return id}
  a.space.setSource=(id,position)=>{rebased.push({id,position:{...position}});return originalSetSource(id,position)}
  lab.settings.vol=1;a.volume();a.resetScene()
  const g=new G({...structuredClone(lab.game.data),free:true,chapter:0,levels:{},seeds:{0:234890}},(type,event)=>{
   if(type==='sound'){events.push(event);lab.dispatch(type,event)}
  })
  try{
   g.mode='play';g.mobs=[];g.friends=[];g.obstacles=[];a.listen(g,lab.view.cam)
   const start=a.cues.stats()
   for(let i=0;i<55;i++)g.tick(1/60,{z:1})
   const steps=events.filter(e=>e.cue==='step')
   const n=events.length
   g.equip('fire');g.action('primary');g.action('primary')
   const casts=events.slice(n).filter(e=>e.cue==='cast').length
   const enemy=g.enemy('guarda',g.p.x,g.p.z-3,9001);g.mobs.push(enemy)
   g.damage(enemy,3,'fire')
   const impacts=events.filter(e=>e.cue==='clash'&&e.emitter==='actor:9001').length
   const beforeMute=a.cues.stats();const repeated=events.at(-1);lab.dispatch('sound',repeated)
   const duplicate=a.cues.stats().duplicate-beforeMute.duplicate
   lab.dispatch('audio-rebase',{x:0,y:0,z:120})
   const beforeStop=a.cues.stats();lab.dispatch('audio-stop-emitter','actor:9001');const afterStop=a.cues.stats()
   lab.settings.vol=0;a.volume();const mutedStart=a.cues.stats()
   g.fx('step',.49,1,g.p,'stone');const mutedEnd=a.cues.stats()
   lab.settings.vol=1;a.volume();const resumed=a.cues.stats()
   a.setHidden(true);g.fx('step',.49,1,g.p,'stone');a.setHidden(false)
   const suspended=a.cues.stats()
   a.resetScene()
   return {steps:steps.length,materials:steps.map(e=>e.material),contacts:g.environment.effects.map(e=>e.material),casts,impacts,duplicate,
    acceptedEmitted:beforeMute.emitted-start.emitted,rebased,stopped:afterStop.stopped-beforeStop.stopped,atlasCalls:calls.slice(0,beforeMute.emitted-start.emitted),
    originalEvents:events.slice(0,n+casts+impacts),muted:mutedEnd.muted-mutedStart.muted,mutedActive:mutedEnd.active,
    resumed:resumed.emitted-mutedEnd.emitted,suspended:suspended.suspended-resumed.suspended,remaining:a.cues.stats().active,
    speech:[a.played.narration-playedBefore,a.played.dynamic-voiceBefore],native:a.fxBuffer instanceof AudioBuffer}
  }finally{a.space.play=originalPlay;a.space.setSource=originalSetSource;g.disposeMotion();a.resetScene();lab.settings.vol=oldVolume;a.volume();a.listen(lab.game,lab.view.cam)}
 })
 assert.ok(result.steps>0);assert.deepEqual(result.materials,result.contacts)
 assert.equal(result.casts,1);assert.equal(result.impacts,1);assert.equal(result.duplicate,1)
 assert.ok(result.acceptedEmitted>=result.steps+2)
 assert.ok(result.rebased.length>0);assert.equal(result.stopped,1)
 for(const rebased of result.rebased){const original=result.atlasCalls.find(c=>c.id===rebased.id).options.position;assert.deepEqual(rebased.position,{x:original.x,y:original.y,z:original.z+120})}
 const atlas={step:[13.95,.36,.48],cast:[4.81,.83,.52],clash:[1.96,.64,.5]}
 const surfaces={soil:[.94,2250],stone:[1.16,6800],ice:[1.34,9400],wood:[.79,3300],water:[.72,1400],mud:[.76,1050]}
 for(const [i,call] of result.atlasCalls.entries()){
  const e=result.originalEvents[i],o=call.options,[offset,duration,level]=atlas[e.cue],[pitch,cutoff]=surfaces[e.material]??[1,16000]
  assert.equal(call.sameAtlas,true);assert.deepEqual(o.position,e.position)
  assert.deepEqual([o.offset,o.duration,o.level,o.rate,o.cutoff,o.reference],[offset,duration,level*e.gain,e.rate*pitch,cutoff,5])
 }
 assert.deepEqual([result.muted,result.mutedActive,result.resumed,result.suspended,result.remaining],[1,0,0,1,0])
 assert.deepEqual(result.speech,[0,0]);assert.equal(result.native,true)
 console.log('Divina native accepted semantic audio cues:',JSON.stringify({...result,atlasCalls:result.atlasCalls.length,originalEvents:result.originalEvents.length,rebased:result.rebased.length}))
}
