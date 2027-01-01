// One local effects bus per AudioContext. Narrative voice and music stay with the game.
export const footsteps = Object.freeze({
  soil: [0.94, 2250],
  'river-sand': [0.90, 2850],
  stone: [1.16, 6800],
  ice: [1.34, 9400],
  wood: [0.79, 3300],
  water: [0.72, 1400],
  mud: [0.76, 1050],
})
export function spatialAudio(output, { limit = 16, blocked = () => false } = {}) {
  const c = output?.context
  if (!c?.createPanner || !c.listener || !c.createConvolver) return null
  if (!Number.isInteger(limit) || limit < 1 || limit > 64) throw new RangeError('voices')
  const voices = new Map(),
    bus = c.createGain(),
    send = c.createGain(),
    room = c.createConvolver()
  bus.connect(output)
  const impulse = c.createBuffer(1, Math.ceil(c.sampleRate * 0.82), c.sampleRate)
  const samples = impulse.getChannelData(0)
  let seed = 731
  for (let i = Math.floor(c.sampleRate * 0.027); i < samples.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    samples[i] = (seed / 2147483648 - 1) * (1 - i / samples.length) ** 3
  }
  room.channelCountMode = 'explicit'
  room.channelCount = 2
  room.buffer = impulse
  send.gain.value = 0
  send.connect(room).connect(bus)
  let next = 0,
    muted = false,
    disposed = false,
    last = -Infinity,
    space = 0
  const ear = { x: 0, y: 0, z: 0 }
  function stop(id) {
    const voice = voices.get(id)
    if (!voice) return
    voices.delete(id)
    voice.node.onended = null
    try { voice.node.stop() } catch { /* ended or start rejected */ }
    for (const n of [voice.node, voice.env, voice.filter, voice.gain, voice.pan]) n?.disconnect()
  }
  function locate(obj, x, y, z) {
    if (obj.positionX) {
      obj.positionX.value = x
      obj.positionY.value = y
      obj.positionZ.value = z
    } else obj.setPosition(x, y, z)
  }
  function refresh(v) {
    const occluded = !v.listener && !!blocked(ear, v.pos)
    if (v.occluded === occluded) return
    v.occluded = occluded
    v.filter.frequency.setTargetAtTime(
      occluded ? Math.min(740, v.cutoff) : v.cutoff,
      c.currentTime,
      0.035,
    )
    v.gain.gain.setTargetAtTime(v.level * (occluded ? 0.35 : 1), c.currentTime, 0.035)
  }
  function moveVoice(v, { x, y = 0, z }) {
    v.pos.x=x;v.pos.y=y;v.pos.z=z
    locate(v.pan, x, y, z)
  }
  function setSource(id, {x,y=0,z}) {
    const v = voices.get(id)
    if (!v) return false
    // An explicit source position is always world-owned, even when the
    // original play() omitted its position.
    const wasListener=v.listener
    v.listener=false
    moveVoice(v,{x,y,z})
    if(wasListener)refresh(v)
    return true
  }
  function setListener({ position, quaternion: q }, amount = 0) {
    if (disposed) return
    const { x, y, z, w } = q,
      l = c.listener
    const moved=ear.x!==position.x||ear.y!==position.y||ear.z!==position.z
    Object.assign(ear, { x: position.x, y: position.y, z: position.z })
    locate(l, ear.x, ear.y, ear.z)
    // Listener-anchored one-shots stay at the current ear, not the camera
    // position captured when play() began. World sources remain unchanged.
    if(moved)for (const v of voices.values()) if (v.listener) moveVoice(v,ear)
    const fx = -2 * (x * z + w * y),
      fy = 2 * (w * x - y * z),
      fz = 2 * (x * x + y * y) - 1,
      ux = 2 * (x * y - w * z),
      uy = 1 - 2 * (x * x + z * z),
      uz = 2 * (y * z + w * x)
    if (l.forwardX) {
      l.forwardX.value = fx
      l.forwardY.value = fy
      l.forwardZ.value = fz
      l.upX.value = ux
      l.upY.value = uy
      l.upZ.value = uz
    } else l.setOrientation(fx, fy, fz, ux, uy, uz)
    if (space !== amount) {
      space = amount
      send.gain.setTargetAtTime(amount, c.currentTime, 0.09)
    }
    if (c.currentTime - last >= 0.1) {
      for (const v of voices.values()) refresh(v)
      last = c.currentTime
    }
  }
  function play(
    buffer,
    {
      position,
      level = 1,
      rate = 1,
      offset = 0,
      duration,
      loop = false,
      reference = 4,
      cutoff = 16000,
    } = {},
  ) {
    if (!buffer || disposed || muted) return
    if (voices.size >= limit) {
      let oldest
      for (const [id, v] of voices)
        if (!v.node.loop) {
          oldest = id
          break
        }
      if (oldest === undefined) return
      stop(oldest)
    }
    const id = ++next,
      node = c.createBufferSource(),
      pan = c.createPanner(),
      filter = c.createBiquadFilter(),
      gain = c.createGain()
    node.buffer = buffer
    node.loop = loop
    node.playbackRate.value = rate
    pan.panningModel = 'equalpower'
    pan.distanceModel = 'inverse'
    pan.refDistance = reference
    pan.maxDistance = 180
    filter.type = 'lowpass'
    filter.frequency.value = cutoff
    gain.gain.value = level
    // Smooth short atlas slices and procedural noise at the cut points.
    let env = null
    if (!loop) {
      env = c.createGain()
      const now = c.currentTime,
        span = (duration ?? buffer.duration - offset) / rate
      env.gain.setValueAtTime(0, now)
      env.gain.linearRampToValueAtTime(1, now + Math.min(0.006, span * 0.2))
      env.gain.setValueAtTime(1, now + span - Math.min(0.09, span * 0.4))
      env.gain.linearRampToValueAtTime(0, now + span)
      node.connect(env).connect(filter)
    } else node.connect(filter)
    filter.connect(gain).connect(pan).connect(bus)
    pan.connect(send)
    const v = { node, env, pan, filter, gain, pos: {}, level, cutoff, listener:position==null }
    voices.set(id, v)
    try {
      moveVoice(v, position ?? ear)
      refresh(v)
      node.onended = () => stop(id)
      if (duration !== undefined) node.start(c.currentTime, offset, duration)
      else node.start(c.currentTime, offset)
    } catch (error) { stop(id); throw error }
    return id
  }
  function clear() {
    for (const id of voices.keys()) stop(id)
  }
  function mute(value) {
    if (muted === value) return
    muted = value
    bus.gain.value = muted ? 0 : 1
    if (muted) clear()
  }
  return {
    play,
    stop,
    clear,
    setListener,
    setSource,
    has: id => voices.has(id),
    setGain(id, level) {
      const v = voices.get(id)
      if (!v || !Number.isFinite(level) || level < 0) return false
      v.level = level
      v.gain.gain.setTargetAtTime(level * (v.occluded ? 0.35 : 1), c.currentTime, 0.035)
      return true
    },
    mute,
    limit,
    get count() {
      return voices.size
    },
    get room() {
      return space
    },
    dispose() {
      disposed = true
      clear()
      send.disconnect()
      room.disconnect()
      bus.disconnect()
    },
  }
}

// Semantic audio lifecycle over the existing local Web Audio effects mixer.
// Gameplay owns accepted events; playback/mute/decode never changes simulation.
const finite=Number.isFinite
const ident=x=>typeof x==='string'&&x.length>0&&x.length<=128
const point=p=>p&&finite(p.x)&&finite(p.z)&&finite(p.y??0)
const copy=p=>({x:p.x,y:p.y??0,z:p.z})
const optionsKeys=new Set(['level','rate','offset','duration','reference','cutoff','loop'])
export function createAudioCues(mixer,definitions,{limit=16,seenLimit=512}={}){
  if(!mixer||['play','stop','has','setSource','setGain','mute'].some(k=>typeof mixer[k]!=='function')||
    !Number.isInteger(mixer.count)||mixer.count<0||!Number.isInteger(limit)||limit<1||limit>64||(mixer.limit!==undefined&&limit>mixer.limit)||!Number.isInteger(seenLimit)||seenLimit<1||seenLimit>4096)
    throw new RangeError('Invalid cue runtime')
  const cues=new Map(),gains=new Map(),voices=new Map(),loops=new Map(),seen=new Map(),eventClocks=new Map(),loopClocks=new Map()
  for(const [name,d] of Object.entries(definitions)){
    if(!ident(name)||!ident(d.category)||!Number.isInteger(d.priority)||d.priority<0||d.priority>9||
      typeof d.asset!=='function'||!['world','listener'].includes(d.anchor??'world'))throw new RangeError('Invalid audio cue: '+name)
    const options={...d.options}
    for(const [k,v] of Object.entries(options)){
      if(!optionsKeys.has(k)||(k==='loop'?typeof v!=='boolean':!finite(v)||v<0||
        (['rate','duration','reference','cutoff'].includes(k)&&v===0)))throw new RangeError('Invalid cue option: '+k)
    }
    if(options.loop&&d.anchor==='listener')throw new RangeError('Loop requires world emitter: '+name)
    cues.set(name,{category:d.category,priority:d.priority,anchor:d.anchor??'world',asset:d.asset,options:Object.freeze(options)})
    if(!gains.has(d.category))gains.set(d.category,1)
  }
  const counters={emitted:0,duplicate:0,muted:0,suspended:0,missing:0,failed:0,budget:0,stale:0,stopped:0}
  let muted=false,suspended=false,disposed=false
  function forget(id){
    const v=voices.get(id);if(!v)return
    voices.delete(id);if(v.loopKey)loops.delete(v.loopKey)
  }
  function prune(){for(const id of voices.keys())if(!mixer.has(id))forget(id)}
  function stop(id){if(!voices.has(id))return;forget(id);mixer.stop(id);counters.stopped++}
  function reset(){for(const id of voices.keys())stop(id);seen.clear();eventClocks.clear();loopClocks.clear()}
  function validate(event,loop){
    const cue=cues.get(event?.cue)
    if(!cue||!ident(event.emitter)||!finite(event.at)||(!loop&&!ident(event.id))||
      !!cue.options.loop!==loop||(cue.anchor==='world'&&!point(event.position))||
      (event.material!==undefined&&!ident(event.material))||
      (loop&&(event.gain!==undefined||event.rate!==undefined||event.cutoff!==undefined))||
      (event.gain!==undefined&&(!finite(event.gain)||event.gain<0||event.gain>4))||
      (event.rate!==undefined&&(!finite(event.rate)||event.rate<.1||event.rate>4))||
      (event.cutoff!==undefined&&(!finite(event.cutoff)||event.cutoff<1||event.cutoff>24000)))throw new RangeError('Invalid cue event')
    return cue
  }
  function suppress(status){counters[status]++;return {status}}
  function accepted(event,cue){return Object.freeze({id:event.id,emitter:event.emitter,cue:event.cue,category:cue.category,at:event.at,
    position:cue.anchor==='world'?Object.freeze(copy(event.position)):null,...(event.material?{material:event.material}:{}),
    gain:event.gain??1,rate:event.rate??1,...(event.cutoff!==undefined?{cutoff:event.cutoff}:{})})}
  function launch(event,cue,loopKey){
    prune()
    if(muted||gains.get(cue.category)===0)return suppress('muted')
    if(suspended)return suppress('suspended')
    let buffer
    try{buffer=cue.asset()}catch{return suppress('failed')}
    if(!buffer)return suppress('missing')
    if(!finite(buffer.duration)||buffer.duration<=0||(cue.options.offset??0)>=buffer.duration)return suppress('failed')
    // Never steal loops or a higher-priority one-shot. Existing equal
    // priority behavior is oldest first; an external voice is not ours.
    if(mixer.count>=limit){
      let victim
      for(const [id,v] of voices)if(!v.loopKey&&v.cue.priority<=cue.priority&&
        (!victim||v.cue.priority<victim[1].cue.priority))victim=[id,v]
      if(!victim)return suppress('budget')
      stop(victim[0])
    }
    const position=cue.anchor==='world'?copy(event.position):undefined
    const baseLevel=(cue.options.level??1)*(event.gain??1)
    const level=baseLevel*gains.get(cue.category)
    const options={...cue.options,level,...(event.rate!==undefined?{rate:(cue.options.rate??1)*event.rate}:{}),
      ...(event.cutoff!==undefined?{cutoff:event.cutoff}:{}),...(position?{position}:{})}
    let id
    try{id=mixer.play(buffer,options)}catch{return suppress('failed')}
    if(id==null)return suppress('budget')
    voices.set(id,{cue,event:accepted(event,cue),position,loopKey,baseLevel})
    if(loopKey)loops.set(loopKey,id)
    counters.emitted++
    return {status:'played',id,event:voices.get(id).event}
  }
  // A fixed-tick accepted event may reach playback after a different
  // emitter or a render-time loop update. Only reject older facts of the
  // same emitter stream; no timestamp is rewritten to the render clock.
  function advanceClock(clocks,key,at){
    if(at<(clocks.get(key)??-Infinity))return false
    clocks.delete(key);clocks.set(key,at)
    if(clocks.size>seenLimit)clocks.delete(clocks.keys().next().value)
    return true
  }
  function emit(event){
    if(disposed)return {status:'disposed'}
    const cue=validate(event,false)
    if(seen.has(event.id))return suppress('duplicate')
    if(!advanceClock(eventClocks,event.emitter,event.at))return suppress('stale')
    seen.set(event.id,event.at)
    if(seen.size>seenLimit)seen.delete(seen.keys().next().value)
    return launch(event,cue,null)
  }
  // A continuous emitter is identified by emitter+cue, not by render frame.
  // If muted or ended, it may restart on the current explicit loop update.
  function loop(event){
    if(disposed)return {status:'disposed'}
    const cue=validate(event,true)
    const key=JSON.stringify([event.emitter,event.cue])
    if(!advanceClock(loopClocks,key,event.at))return suppress('stale')
    prune();const id=loops.get(key)
    if(id!==undefined){
      const v=voices.get(id)
      if(cue.anchor==='world'){v.position=copy(event.position);mixer.setSource(id,v.position)}
      return {status:'updated',id}
    }
    return launch(event,cue,key)
  }
  function category(name,gain){
    if(disposed)return false
    if(!gains.has(name)||!finite(gain)||gain<0||gain>2)throw new RangeError('Invalid category gain')
    gains.set(name,gain);prune()
    for(const [id,v] of voices)if(v.cue.category===name){
      if(gain===0)stop(id)
      else mixer.setGain(id,v.baseLevel*gain)
    }
  }
  function mute(value){
    if(disposed)return
    value=!!value;if(muted===value)return
    muted=value;mixer.mute(value);prune()
  }
  function translate(x,y,z){
    if(disposed)return
    if(![x,y,z].every(finite))throw new RangeError('Invalid audio origin shift')
    prune()
    for(const [id,v] of voices)if(v.position){
      v.position={x:v.position.x+x,y:v.position.y+y,z:v.position.z+z};mixer.setSource(id,v.position)
    }
  }
  return {emit,loop,category,mute,translate,reset,suspend(value){if(!disposed)suspended=!!value},
    stopEmitter(emitter){prune();for(const [id,v] of voices)if(v.event.emitter===emitter)stop(id)},
    stats(){prune();return {...counters,active:voices.size,seen:seen.size}},
    dispose(){if(!disposed){reset();disposed=true}}}
}
