import { fixedStep } from '@travessia/engine'
import { compileVfx } from '@travessia/engine/vfx'

// Scene references only. The host supplies a trusted recipe/target registry,
// an exclusively owned native pool and accepted facts after its real tick.
const kinds = new Set(['start','impact','interaction','marker'])
const name = v => typeof v === 'string' && /^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(v)
const targetId = v => name(v) || (Number.isSafeInteger(v) && v > 0 && v <= 2147483647)
const record = (v,keys) => v && Object.getPrototypeOf(v) === Object.prototype && Object.keys(v).every(k=>keys.includes(k))
const position = p => p && ['x','y','z'].every(k=>Number.isFinite(p[k]) && Math.abs(p[k]) <= 10000)
const bound = p => p?.isObject3D && typeof p.getWorldPosition==='function' || position(p)
const copyPosition = p => ({x:p.x,y:p.y,z:p.z})
function check(ok,description){if(!ok)throw new RangeError('Invalid scene VFX '+description)}
function compile(document,{recipes,targets}){
 check(recipes instanceof Map && targets instanceof Map,'trusted registries')
 if(document===undefined)return {document:undefined,compiled:[]}
 check(record(document,['version','bindings'])&&document.version===1&&Array.isArray(document.bindings)&&document.bindings.length<=32,'document')
 const ids=new Set(),bindings=[],compiled=[]
 for(const input of document.bindings){
  check(record(input,['id','recipe','parameters','target','trigger'])&&name(input.id)&&!ids.has(input.id)&&name(input.recipe)&&recipes.has(input.recipe)&&kinds.has(input.trigger),'binding')
  ids.add(input.id)
  const target=input.target
  check(record(target,['id','mode','socket'])&&targetId(target.id)&&targets.has(target.id)&&['follow','position','event-position'].includes(target.mode),'target')
  const registered=targets.get(target.id)
  check(registered && ['entity','position'].includes(registered.kind) && Array.isArray(registered.sockets) && registered.sockets.length<=128 && new Set(registered.sockets).size===registered.sockets.length && registered.sockets.every(name),'target registry')
  check((target.mode==='position')===(registered.kind==='position'),'target mode')
  check(target.mode!=='event-position'||input.trigger==='impact','impact anchor')
  check(target.socket===undefined||(target.mode==='follow'&&registered.sockets.includes(target.socket)),'socket')
  const parameters=input.parameters===undefined?{}:input.parameters
  check(record(parameters,Object.keys(recipes.get(input.recipe)?.parameters??{})), 'parameters')
  const recipe=compileVfx(recipes.get(input.recipe),parameters)
  const sockets=[...new Set(recipe.components.map(c=>c.socket).filter(Boolean))]
  check(!sockets.length||(target.mode==='follow'&&sockets.every(s=>registered.sockets.includes(s))),'recipe socket')
  const schema={id:input.id,recipe:input.recipe,...(input.parameters===undefined?{}:{parameters:{...parameters}}),target:{...target},trigger:input.trigger}
  bindings.push(schema);compiled.push({schema,recipe,sockets})
 }
 return {document:{version:1,bindings},compiled}
}

// This is intentionally just an optional scene field, not editor state, game
// rules or a new recipe compiler. Existing documents without it stay absent.
export function validateSceneVfxBindings(document,registries){return compile(document,registries).document}

/** The scene host leases its one native createVfx pool exclusively here for
 * this phase. Only this adapter updates/freezes/rebases/resets/disposes it.
 * Each play-mode step is exactly one authoritative fixed simulation tick;
 * no render FPS, independent timer, game logic or command can emit effects.
 * The editor may explicitly preview one binding in its separate owned phase.
 * The trusted host resolves live target handles and stops them on removal.
 */
export function createSceneVfxSession({document,recipes,targets,resolveTarget,fx,mode='play'}){
 const {compiled}=compile(document,{recipes,targets})
 check(typeof resolveTarget==='function'&&['play','preview'].includes(mode)&&fx&&['play','update','stop','freeze','reset','dispose','rebase'].every(k=>typeof fx[k]==='function'),'host')
 const entries=new Map(compiled.map(e=>[e.schema.id,e])),live=new Map()
 let tick=0,lastId=0,paused=false,disposed=false,accepted=0,duplicates=0,suppressed=0,played=0
 function options(entry,fact){
  const {schema,sockets}=entry,{target}=schema
  const resolved=resolveTarget(target.id)
  if(!resolved)return null
  if(target.mode==='position')return position(resolved.position)?{position:copyPosition(resolved.position)}:null
  if(target.mode==='event-position'){
   // Preview may use the registered target root; accepted impact uses only
   // the copied physical contact point supplied by the host, not a cursor.
   if(fact)return position(fact.position)?{position:copyPosition(fact.position)}:null
   return bound(resolved.root)?{follow:resolved.root}:null
  }
  const getSocket=s=>resolved.sockets instanceof Map?resolved.sockets.get(s):undefined
  const follow=target.socket===undefined?resolved.root:getSocket(target.socket)
  if(!bound(follow))return null
  const bindings=Object.create(null)
  for(const s of sockets){const node=getSocket(s);if(!bound(node))return null;bindings[s]=node}
  return {follow,sockets:bindings}
 }
 function play(entry,fact){
  if(live.size>=128){suppressed++;return 0}
  const opts=options(entry,fact)
  if(!opts){suppressed++;return 0}
  const id=fx.play(entry.recipe,opts)
  if(!id){suppressed++;return 0}
  played++
  live.set(id,{target:entry.schema.target.id,expires:tick+Math.ceil(entry.recipe.duration/fixedStep)+2})
  return id
 }
 function stopTarget(id){
  for(const [handle,binding] of live)if(binding.target===id){fx.stop(handle);live.delete(handle)}
 }
 function reset(){
  if(disposed)return
  fx.reset();live.clear();tick=lastId=accepted=duplicates=suppressed=played=0;paused=false
 }
 function step(next,facts=[],observer){
  if(disposed||paused)return false
  check(Number.isSafeInteger(next)&&next===tick+1&&Array.isArray(facts)&&facts.length<=64,'tick')
  check(observer===undefined||position(observer),'observer')
  check(mode==='play'||facts.length===0,'preview facts')
  // Validate the entire batch before consuming any presentation facts.
  for(const f of facts)check(record(f,['id','tick','kind','targetId','position'])&&Number.isSafeInteger(f.id)&&f.id>0&&f.tick===next&&kinds.has(f.kind)&&targetId(f.targetId)&&(f.position===undefined||position(f.position)),'host fact')
  tick=next
  for(const f of facts){
   // Host promises monotonically ordered accepted IDs within a scene visit.
   // No unbounded event-ID set, no replay on duplicates or lower sequences.
   if(f.id<=lastId){duplicates++;continue}
   lastId=f.id;accepted++
   for(const e of compiled)if(e.schema.trigger===f.kind&&e.schema.target.id===f.targetId)play(e,f)
  }
  fx.update(fixedStep,observer)
  for(const [handle,binding] of live)if(tick>=binding.expires){fx.stop(handle);live.delete(handle)}
  return true
 }
 return {
  step,
  preview(id){if(disposed||paused||mode!=='preview')return 0;check(entries.has(id),'preview binding');return play(entries.get(id))},
  pause(value=true){if(disposed)return;paused=!!value;fx.freeze(paused)},
  stop(handle){if(disposed||!live.has(handle))return false;live.delete(handle);return fx.stop(handle)},
  stopTarget(id){if(!disposed)stopTarget(id)},
  rebase(delta){if(disposed)return;check(position(delta),'rebase');fx.rebase(delta)},
  reset,
  dispose(){if(disposed)return;reset();disposed=true;fx.dispose()},
  get stats(){return Object.freeze({tick,paused,disposed,accepted,duplicates,suppressed,played,tracked:live.size,native:{...fx.stats}})},
 }
}
