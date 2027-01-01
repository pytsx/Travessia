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
