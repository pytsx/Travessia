import {regionalClimatologyKey} from './climatology.js'

// Storage routing is chosen before opening or generating a world. Never
// overwrite, migrate or silently reinterpret an existing version-2 slot.
export function selectWorldSlot({seed,edition=null,genesis=false,requestedClimatology=null,importMode=null,allowDiagnostics=false,readSlot}){
  if(!Number.isSafeInteger(seed)||seed<0||seed>0xffffffff||typeof readSlot!=='function')throw RangeError('Seed inválida')
  if(importMode!==null&&importMode!=='v1')throw RangeError('Importação desconhecida')
  const explicit=requestedClimatology!==null
  const diagnostic=(typeof __TEST__==='undefined'||__TEST__)&&allowDiagnostics&&['dry-v1','wet-v1'].includes(requestedClimatology)
  if(explicit&&(edition||requestedClimatology!==regionalClimatologyKey&&!diagnostic))throw Error('Climatologia indisponível neste mapa')
  if(explicit&&importMode!==null)throw Error('Importação não altera a climatologia de um save')
  const legacy='travessia:veredas:2:'+seed+(edition?':'+JSON.stringify(edition):'')
  let accessible=true
  const read=slot=>{
    if(!accessible)return null
    try{return readSlot(slot)}catch{accessible=false;return null}
  }
  const finish=(slot,raw,climatologyKey)=>Object.freeze({slot,raw,climatologyKey,accessible,
    importLegacy:importMode==='v1'&&raw===null&&accessible})
  if(genesis){
    if(edition||importMode||explicit&&requestedClimatology!==regionalClimatologyKey)throw Error('Gênese indisponível neste mapa')
    const slot='travessia:veredas:4:'+seed+':genesis-v1'
    return finish(slot,read(slot),regionalClimatologyKey)
  }
  // Authored maps and explicit v1 import always retain original identity.
  if(edition||importMode==='v1')return finish(legacy,read(legacy),null)
  // An ordinary old save is preferred exactly as stored, including an
  // invalid or empty string: load must fail rather than replace its slot.
  if(!explicit){const raw=read(legacy);if(raw!==null)return finish(legacy,raw,null)}
  // A fresh ordinary world is regional; an existing v3 is reopened. The
  // explicit URL selects this slot even when a legacy slot also exists.
  const climatologyKey=requestedClimatology??regionalClimatologyKey,slot='travessia:veredas:3:'+seed+':'+climatologyKey
  return finish(slot,read(slot),climatologyKey)
}


// The exact raw bytes admitted at boot belong to this running visit. Never
// infer a predecessor from a revision/tick or silently re-admit another tab's
// checkpoint. Web Storage offers no atomic cross-tab compare-and-swap; this
// rejects observed conflicts and confirms readback, without promising a lock.
export function createWorldSlotWriter({slot,raw,readSlot,writeSlot}){
  if(typeof slot!=='string'||!slot||(raw!==null&&typeof raw!=='string')||
     typeof readSlot!=='function'||typeof writeSlot!=='function')throw TypeError('Save inválido')
  let previous=raw,blocked=null
  const conflict='Save alterado em outra sessão. Reabra o jogo antes de gravar.'
  const uncertain='Gravação não confirmada. Reabra o jogo para conferir o save.'
  const unavailable='Armazenamento local indisponível. Ação cancelada.'
  const failed='Gravação falhou. Ação cancelada.'
  function stop(message){blocked=message;throw Error(message)}
  function save(snapshot){
    if(blocked)throw Error(blocked)
    let next
    try{next=JSON.stringify(snapshot);if(typeof next!=='string')throw Error('Invalid snapshot')}
    catch{throw Error(failed)}
    let observed
    try{observed=readSlot(slot)}catch{throw Error(unavailable)}
    if(observed!==previous)stop(conflict)
    try{writeSlot(slot,next)}
    catch{
      // A failed Web Storage write normally leaves the key unchanged. If
      // observing it fails or shows another value, do not retry blindly.
      try{observed=readSlot(slot)}catch{stop(uncertain)}
      if(observed!==previous)stop(uncertain)
      throw Error(failed)
    }
    try{observed=readSlot(slot)}catch{stop(uncertain)}
    if(observed!==next)stop(uncertain)
    previous=next
  }
  return Object.freeze({save})
}
